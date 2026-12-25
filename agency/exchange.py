"""CEO opt-in replication. Credentials and destination are server configuration only."""

import urllib.request, urllib.error, hmac
from urllib.parse import urlsplit
from .core import *
from . import bridge
from .agent import NoRedirect


def config(space):
    url = os.getenv("SANG_SHOP_URL", "").rstrip("/")
    try:
        dest = urlsplit(url)
        dest.port
    except ValueError:
        raise Problem("Địa chỉ cửa hàng chưa hợp lệ")
    check(
        space and not space.endswith(".demo") and space == os.getenv("SANG_SHOP_SPACE"),
        "Cần SANG_SHOP_SPACE trùng vùng chính",
        403,
    )
    check(
        dest.scheme == "https"
        and dest.hostname
        and not (dest.username or dest.password or dest.query or dest.fragment or dest.path),
        "Cần SANG_SHOP_URL HTTPS ở máy chủ",
        403,
    )
    key = os.getenv("AGENCY_SYNC_KEY", "").encode()
    check(
        len(key) >= 32 and key != bridge.secret(), "Cần hai khóa máy chủ khác nhau, ít nhất 32 ký tự", 403
    )
    return url + "/api/agency-sync", key


def status(db):
    db.ceo()
    state = db.q(
        "SELECT enabled,position,next_run,failures,last_success,last_error,target FROM exchanges WHERE space=?"
    ).fetchone()
    info = dict(state) if state else dict(enabled=0, position=0)
    try:
        target, _ = config(db.s)
        info.update(ready=info.get("target", target) == target, host=urlsplit(target).hostname)
        if not info["ready"]:
            info["problem"] = "Địa chỉ cửa hàng thay đổi, cần đối soát lại vùng"
    except Problem as exc:
        info.update(ready=False, problem=exc.desc)
    return info


def configure(db, d):
    db.ceo()
    action = d["action"]
    if action == "disable":
        db.q("UPDATE exchanges SET enabled=0,lease=NULL,expires=NULL WHERE space=?")
    else:
        url, _ = config(db.s)
        check(action in ("enable", "retry"), "Lệnh đồng bộ không hợp lệ")
        cfg = status(db)
        check(cfg["ready"], "Cần đối soát địa chỉ mới")
        if action == "enable":
            check(d.get("consent") is True, "Cần CEO cho phép trao đổi dữ liệu", 403)
            db.q(
                "INSERT INTO exchanges(space,enabled,target) VALUES(?,1,?) ON CONFLICT(space) DO UPDATE SET enabled=1,next_run=0",
                url,
            )
        else:
            check(cfg.get("enabled"), "Chưa bật kết nối")
            db.q("UPDATE exchanges SET next_run=0 WHERE space=?")
    db.log("shop." + action, "exchange")
    return status(db)


def poll_request(db, position, last):
    url, secret = config(db.s)
    rows = bridge.progress_rows(db)
    check(len(rows) <= 1500, "Báo cáo vượt 1500 đơn, cần chia lô trước khi tiếp tục")
    rows.sort(key=lambda x: x["id"])
    fingerprint = digest(dump(rows).encode())
    update = None
    if rows and last != fingerprint:
        # Stable ID on a failed response prevents duplicate shop reports when polling again.
        update = dict(
            id=digest((str(position) + ":" + str(last) + ":" + fingerprint).encode())[:24],
            time=clock() * 1000,
            rows=rows,
        )
    obj = dict(type="agency.poll.v1", id=uid(), time=clock() * 1000, after=position, report=update)
    body = dump(obj)
    return (
        url,
        dict(payload=body, signature=hmac.digest(secret, body.encode(), "sha256").hex()),
        obj,
        fingerprint,
    )


def transport(url, body):
    req = urllib.request.Request(url, dump(body).encode(), {"Content-Type": "application/json"})
    with urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect()).open(
        req, timeout=15
    ) as res:
        b = res.read(6000001)
        check(len(b) <= 6000000 and res.status == 200, "Gói lỗi hoặc quá lớn")
        return json.loads(b)


def apply(db, request, signed, previous):
    packet = bridge.verify_packet(signed)
    check(
        packet["nonce"] == request["id"]
        and packet["after"] == previous
        and packet.get("ack") == (request.get("report") or {}).get("id"),
        "Gói sai phiên hoặc sai mốc đối soát",
        409,
    )
    check(abs(clock() * 1000 - packet["time"]) <= 90000, "Gói đã quá hạn")
    pos = previous
    events = packet["events"]
    check(
        isinstance(events, list)
        and len(events) <= 50
        and {x["ref"] for x in events} == {x["id"] for x in packet["orders"]},
        "Sự kiện không khớp đơn",
    )
    for e in events:
        seq = num(e["seq"], 1, 10**15)
        check(
            seq > pos and e["kind"] in ("order.created", "order.payment"),
            "Sự kiện sai thứ tự hoặc không được hỗ trợ",
            409,
        )
        db.q("INSERT INTO shop_events VALUES(?,?,?,?,?)", seq, e["kind"], key(e["ref"]), now())
        pos = seq
    result = bridge.incoming(db, signed, automated=True)
    check(
        not result.get("unmapped") and not result.get("duplicate"),
        "Có đơn chưa ánh xạ được SKU. Mốc đồng bộ được giữ lại.",
        409,
    )
    return pos, bool(packet.get("more"))


def run_once(space, send=transport):
    lease = uid()
    try:
        with store(space, "shop-worker") as db:
            row = db.q(
                "SELECT * FROM exchanges WHERE space=? AND enabled=1 AND next_run<=? AND (lease IS NULL OR expires<?)",
                clock(),
                clock(),
            ).fetchone()
            if not row:
                return False
            db.c.execute(
                "UPDATE exchanges SET lease=?,expires=? WHERE space=?", (lease, clock() + 120, space)
            )
        with store(space, "shop-worker") as db:
            url, packet, req, hashval = poll_request(db, row["position"], row["sent_hash"])
            check(url == row["target"], "Địa chỉ không khớp", 403)
        response = send(url, packet)
        with store(space, "shop-worker") as db:
            if not db.q(
                "SELECT 1 FROM exchanges WHERE space=? AND lease=? AND enabled=1", lease
            ).fetchone():
                return False
            pos, more = apply(db, req, response, row["position"])
            waiting = pos != row["position"] or more
            db.c.execute(
                "UPDATE exchanges SET lease=NULL,expires=NULL,next_run=?,position=?,sent_hash=?,last_success=?,failures=0,last_error=NULL WHERE space=?",
                (clock() + (2 if waiting else 120), pos, hashval, now(), space),
            )
        return True
    except Exception as exc:
        with store(space, "shop-worker") as db:
            current = db.q("SELECT failures FROM exchanges WHERE space=? AND lease=?", lease).fetchone()
            if not current:
                return False
            fail = current["failures"] + 1
            msg = (
                exc.desc[:200]
                if isinstance(exc, Problem)
                else "Lỗi kết nối hoặc dữ liệu · " + type(exc).__name__
            )
            db.c.execute(
                "UPDATE exchanges SET lease=NULL,expires=NULL,last_error=?,next_run=?,failures=? WHERE space=?",
                (msg, clock() + min(3600, 15 * 2 ** min(8, fail)), fail, space),
            )
            if fail == 1:
                db.note("Tạm dừng đồng bộ · " + msg, "exchange")
        return False


if __name__ == "__main__":
    migrate()
    while True:
        space = os.getenv("SANG_SHOP_SPACE")
        if space and not space.endswith(".demo"):
            run_once(key(space))
        time.sleep(3)
