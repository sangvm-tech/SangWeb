import os, sqlite3, time, json, hashlib, secrets, re, contextlib, unicodedata
from pathlib import Path
from datetime import datetime, timedelta, date
from zoneinfo import ZoneInfo
from decimal import Decimal, ROUND_HALF_UP

ROOT = Path(__file__).resolve().parents[1]
HOME = Path(os.getenv("SANG_HOME", ROOT / ".var")).resolve()
TZ = ZoneInfo("Asia/Ho_Chi_Minh")


def now():
    return datetime.now(TZ).isoformat(timespec="seconds")


def day():
    return now()[:10]


def clock():
    return int(time.time())


def uid():
    return secrets.token_hex(12)


def dump(x):
    return json.dumps(x, ensure_ascii=False, separators=(",", ":"), allow_nan=False)


def digest(b):
    return hashlib.sha256(b).hexdigest()


def norm(s):
    return "".join(
        c for c in unicodedata.normalize("NFD", s.lower().replace("đ", "d")) if not unicodedata.combining(c)
    )


class Problem(Exception):
    def __init__(self, desc, status=422):
        self.desc = desc
        self.status = status
        super().__init__(desc)


def check(test, desc, status=422):
    if not test:
        raise Problem(desc, status)


def text(x, n=300, optional=False):
    check(
        isinstance(x, str) and len(x) <= n and (optional or x.strip()),
        "Thiếu thông tin hoặc văn bản quá dài",
    )
    return x.strip()


def key(x):
    check(
        isinstance(x, str) and re.fullmatch(r"[A-Za-z0-9_.:-]{1,100}", x) and x not in (".", ".."),
        "Mã không hợp lệ",
    )
    return x


def num(x, lo=0, hi=10**12):
    check(
        type(x) in (int, str) and re.fullmatch("-?[0-9]{1,16}", str(x)) and lo <= int(x) <= hi,
        "Số nguyên ngoài giới hạn",
    )
    return int(x)


def dec(x):
    check(re.fullmatch(r"\d{1,11}(\.\d{1,6})?", str(x)), "Đại lượng không hợp lệ")
    return Decimal(str(x))


def vnd(x):
    return int(Decimal(x).quantize(Decimal(1), rounding=ROUND_HALF_UP))


def connect():
    HOME.mkdir(mode=0o700, parents=True, exist_ok=True)
    c = sqlite3.connect(HOME / "agency.sqlite", timeout=15, isolation_level=None)
    c.row_factory = sqlite3.Row
    c.execute("PRAGMA foreign_keys=ON")
    return c


def migrate():
    with contextlib.closing(connect()) as c:
        c.execute("PRAGMA journal_mode=WAL")
        c.execute("CREATE TABLE IF NOT EXISTS migrations(version TEXT PRIMARY KEY,stamp TEXT)")
        for file in sorted((ROOT / "agency/migrations").glob("*.sql")):
            if not c.execute("SELECT 1 FROM migrations WHERE version=?", (file.name,)).fetchone():
                c.executescript("BEGIN IMMEDIATE;\n" + file.read_text())
                c.execute("INSERT INTO migrations VALUES(?,?)", (file.name, now()))
                c.commit()


def password(value, salt):
    return hashlib.scrypt(value.encode(), salt=salt, n=2**15, r=8, p=1, maxmem=64 * 1024 * 1024)


def user(login, value, role="ceo", space="lab"):
    check(not space.endswith(".demo"), "Tên vùng .demo dành riêng cho dữ liệu thử")
    check(len(value) >= 12, "Mật khẩu cần ít nhất 12 ký tự")
    salt = secrets.token_bytes(24)
    with contextlib.closing(connect()) as c:
        c.execute(
            "INSERT INTO users VALUES(?,?,?,?,?)",
            (key(login), key(space), role, salt, password(value, salt)),
        )


def sign(login, pw):
    with contextlib.closing(connect()) as c:
        u = c.execute("SELECT * FROM users WHERE login=?", (login,)).fetchone()
        test = password(pw, u["salt"] if u else bytes(24))
        check(
            u and secrets.compare_digest(u["verifier"], test), "Tên đăng nhập hoặc mật khẩu không đúng", 401
        )
        token = secrets.token_urlsafe(48)
        c.execute("DELETE FROM sessions WHERE expires<?", (clock(),))
        c.execute("INSERT INTO sessions VALUES(?,?,?)", (digest(token.encode()), login, clock() + 43200))
        return token


def auth(token):
    with contextlib.closing(connect()) as c:
        row = c.execute(
            "SELECT u.login,space,role FROM users u JOIN sessions s ON u.login=s.login WHERE s.token=? AND s.expires>?",
            (digest(token.encode()), clock()),
        ).fetchone()
        check(row, "Vui lòng đăng nhập", 401)
        return dict(row)


class Store:
    def __init__(self, c, space, actor="system", role="ceo"):
        self.c, self.s, self.actor, self.role = c, space, actor, role

    def q(self, sql, *args):
        return self.c.execute(sql, (self.s, *args))

    def ceo(self):
        check(self.role == "ceo", "Chỉ CEO được duyệt hành động này", 403)

    def log(self, action, ref="", detail=""):
        self.q(
            "INSERT INTO audit_logs(space,actor,action,ref,detail,stamp) VALUES(?,?,?,?,?,?)",
            self.actor,
            action,
            str(ref)[:150],
            str(detail)[:350],
            now(),
        )

    def get(self, kind, k, required=True):
        r = self.q("SELECT body FROM objects WHERE space=? AND kind=? AND id=?", kind, key(k)).fetchone()
        if required:
            check(r, "Không có dữ liệu trong phạm vi này · " + kind, 404)
        return json.loads(r[0]) if r else None

    def all(self, kind, project=None):
        extra, args = ("", []) if project is None else (" AND project=?", [project])
        return [
            json.loads(r[0])
            for r in self.q(
                "SELECT body FROM objects WHERE space=? AND kind=?" + extra + " ORDER BY rowid", kind, *args
            )
        ]

    def put(self, kind, body, k=None, project=None):
        k = key(k or body.get("id") or uid())
        old = self.get(kind, k, False)
        if old and "v" in body:
            check(body["v"] == old["v"], "Dữ liệu vừa đổi, hãy tải lại", 409)
        stamp = now()
        x = {
            **body,
            "id": k,
            "project": project if project is not None else body.get("project", ""),
            "v": old["v"] + 1 if old else 1,
            "created": old["created"] if old else stamp,
            "updated": stamp,
        }
        content = dump(x)
        self.q(
            "INSERT INTO objects VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(space,kind,id) DO UPDATE SET v=excluded.v,updated=excluded.updated,body=excluded.body,project=excluded.project",
            kind,
            k,
            x["project"],
            x["v"],
            x["created"],
            stamp,
            content,
        )
        self.q(
            "INSERT INTO changes(space,kind,id,version,stamp,actor,body) VALUES(?,?,?,?,?,?,?)",
            kind,
            k,
            x["v"],
            stamp,
            self.actor,
            content,
        )
        if kind in ("memory", "sources", "assets", "messages", "deliverables"):
            self.q("DELETE FROM search_index WHERE space=? AND kind=? AND id=?", kind, k)
            self.q(
                "INSERT INTO search_index VALUES(?,?,?,?,?)",
                x["project"],
                kind,
                k,
                " ".join(str(x.get(f, "")) for f in ("title", "name", "text", "body")),
            )
        self.log(kind + ".save", k, "v" + str(x["v"]))
        return x

    def note(self, title, ref, project=""):
        return self.put("notifications", dict(title=title, ref=ref, seen=False), project=project)

    def once(self, nonce, data, run):
        nonce = digest(dump([self.actor, key(nonce)]).encode())
        h = digest(dump(data).encode())
        r = self.q("SELECT hash,result FROM requests WHERE space=? AND key=?", key(nonce)).fetchone()
        if r:
            check(r[0] == h, "Mã yêu cầu đã dùng", 409)
            return json.loads(r[1])
        result = run()
        self.q("INSERT INTO requests VALUES(?,?,?,?,?)", nonce, h, dump(result), now())
        return result

    def settings(self):
        return {
            "ceo": "Chủ văn phòng",
            "brand": "TinyPop",
            "mode": "semi",
            "parallel": 2,
            "retries": 2,
            "rounds": 3,
            "model": "Qwen3-4B",
            "daily": 0,
            "monthly": 0,
            "max_tokens": 900,
            "tool_limit": 150,
            "agent_limit": 0,
            "alert_drop": 20,
            "alert_fault": 5,
            "alert_margin": 20,
            "min_sample": 3,
            "cooldown": 24,
            "report_hours": ["08:00", "12:00", "21:00"],
            "weekly": "08:00",
            "monthly_at": "09:00",
            **(self.get("settings", "main", False) or {}),
        }


@contextlib.contextmanager
def store(space="lab", actor="system", role="ceo", write=True):
    with contextlib.closing(connect()) as c:
        c.execute("BEGIN IMMEDIATE" if write else "BEGIN")
        try:
            yield Store(c, space, actor, role)
            c.commit()
        except BaseException:
            c.rollback()
            raise
