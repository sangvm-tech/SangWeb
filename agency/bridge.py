"""Signed, administrator-mediated exchange with the existing TinyPop v9 store."""

from .core import *
from . import shop
import hmac


def secret():
    k = os.getenv("AGENCY_BRIDGE_KEY", "")
    check(len(k) >= 32, "Thiếu AGENCY_BRIDGE_KEY ở hai máy chủ", 503)
    return k.encode()


def sign_packet(obj):
    payload = dump(obj)
    return dict(payload=payload, signature=hmac.digest(secret(), payload.encode(), "sha256").hex())


def progress_rows(db):
    db.ceo()
    check(not db.s.endswith(".demo"), "Không xuất dữ liệu DEMO sang shop", 403)
    rows = [
        {k: o[k] for k in ("id", "status", "shipping", "production")}
        for o in db.all("orders")
        if o["channel"] == "tinypop-studio"
    ]
    return rows


def outgoing(db):
    rows = progress_rows(db)
    db.log("bridge.export", detail=str(len(rows)))
    return sign_packet(dict(id=uid(), type="agency.fulfillment", time=clock() * 1000, rows=rows))


def verify_packet(data):
    body = text(data["payload"], 3000000)
    check(
        hmac.compare_digest(
            hmac.digest(secret(), body.encode(), "sha256").hex(), text(data["signature"], 64)
        ),
        "Chữ ký không đúng",
        403,
    )
    packet = json.loads(body)
    event = key(packet["id"])
    check(packet["source"] == "tinypop-studio" and packet["type"] == "shop.snapshot", "Sai nguồn dữ liệu")
    stamp = num(packet["time"], 1, 10**14)
    check(abs(clock() * 1000 - stamp) < 86400000, "Gói quá 24 giờ. Xuất lại tệp mới.")
    return packet


def incoming(db, data, automated=False):
    db.ceo()
    packet = verify_packet(data)
    event = packet["id"]
    stamp = packet["time"]
    body = data["payload"]
    if db.q("SELECT 1 FROM sync_inbox WHERE space=? AND event=?", event).fetchone():
        return {"duplicate": True}
    if not automated or packet.get("events"):
        db.q(
            "INSERT INTO sync_inbox VALUES(?,?,?,?,?,?)",
            event,
            "snapshot",
            digest(body.encode()),
            "applied",
            now(),
        )
    count = 0
    for i, label in enumerate(packet["categories"], 1):
        k = "shop-" + str(i)
        old = db.get("categories", k, False) or {}
        if old.get("ts", 0) < stamp and old.get("name") != label:
            db.put("categories", dict(old, name=text(label), ts=stamp), k)
    for x in packet["products"]:
        if x.get("example") and not db.s.endswith(".demo"):
            continue
        sku = "TP-" + str(num(x["id"]))
        p = db.get("products", sku, False)
        if not p:
            shop.unique(db, sku)
        if p and p.get("source") != "tinypop-studio":
            raise Problem("Trùng SKU nội bộ · " + sku, 409)
        if p and p["ts"] >= stamp:
            continue
        catalog_key = digest(dump(x).encode())
        if (
            p
            and p.get("catalog_key") == catalog_key
            and p["name"] == x["name"]
            and p["price"] == x["price"]
            and p["status"] == ("approved" if x["visible"] else "hidden")
            and p["category"] == packet["categories"][num(x["category"], 1, 3) - 1]
            and p.get("description") == x["description"]
            and p.get("images") == x["images"]
        ):
            continue
        p = p or dict(recipe={}, bom=[], spec={}, minimum=0)
        db.put(
            "products",
            dict(
                p,
                catalog_key=catalog_key,
                name=text(x["name"]),
                category=packet["categories"][num(x["category"], 1, 3) - 1],
                price=num(x["price"]),
                description=x["description"],
                images=x["images"],
                status="approved" if x["visible"] else "hidden",
                source="tinypop-studio",
                ts=stamp,
                example=bool(x.get("example")),
            ),
            sku,
        )
        count += 1
    for row in packet.get("funnel", []):
        day_key = date.fromisoformat(row["day"]).isoformat()
        i = num(row["product_id"], -1)
        sku = "TP-" + str(i) if i >= 0 else ""
        if sku and not db.get("products", sku, False):
            continue
        ident = "shop-" + day_key + "-" + str(i)
        old = db.get("webstats", ident, False)
        if old and old["ts"] >= stamp:
            continue
        totals = {k: num(row[k]) for k in ("views", "carts", "visits", "purchases", "failures")}
        if old and all(old.get(k) == n for k, n in totals.items()):
            continue
        db.put(
            "webstats",
            dict(
                totals,
                name=day_key + " · " + (sku or "Lượt mở shop"),
                source="TinyPop v9 · đếm sự kiện trình duyệt",
                sku=sku,
                day=day_key,
                checkout_error=bool(totals["failures"]),
                ts=stamp,
            ),
            ident,
        )
    accepted = 0
    conflicts = []
    for raw in packet["orders"]:
        oid = key(raw["id"])
        lines = json.loads(raw["items"])
        if not lines or any(
            "id" not in l or not db.get("products", "TP-" + str(l["id"]), False) for l in lines
        ):
            conflicts.append(oid)
            continue
        order = db.get("orders", oid, False)
        if not order:
            phone = text(raw["phone"], 32)
            customer = "tp-" + hmac.digest(secret(), phone.encode(), "sha256").hex()[:24]
            if not db.get("customers", customer, False):
                db.put("customers", dict(name=text(raw["customer"]), phone=phone, consent=False), customer)
            order = shop.order(
                db,
                dict(
                    id=oid,
                    lines=[dict(sku="TP-" + str(l["id"]), qty=l["qty"], price=l["price"]) for l in lines],
                    channel="tinypop-studio",
                    discount=raw.get("discount") or 0,
                    method=raw.get("method") or "cod",
                    customer=customer,
                ),
                True,
            )
            order = db.put("orders", dict(order, shop_created=raw["created_at"]))
            accepted += 1
        check(
            order["channel"] == "tinypop-studio" and order["total"] == raw["total"],
            "Cần đối soát đơn · " + oid,
            409,
        )
        check(
            order["method"] == (raw.get("method") or "cod")
            and sorted((x["sku"], x["qty"], x["price"]) for x in order["lines"])
            == sorted(("TP-" + str(l["id"]), l["qty"], l["price"]) for l in lines),
            "Các dòng đơn thay đổi. Cần đối soát lại.",
            409,
        )
        # Acknowledgement can arrive in the same millisecond as checkout.
        # On a tie only allow the transition from unpaid to paid.
        if stamp < order.get("shop_ts", 0) or (
            stamp == order.get("shop_ts", 0) and (order.get("shop_paid") or not raw.get("paid_at"))
        ):
            continue
        if order.get("shop_paid") and not raw.get("paid_at") and stamp > order.get("shop_ts", 0):
            raise Problem("Shop có thay đổi xác nhận đã thu, cần đối soát", 409)
        if raw.get("paid_at") and order["received"] not in (0, order["total"]):
            raise Problem("Đơn đã thu một phần, cần đối soát số dư", 409)
        if raw.get("paid_at") and not order["received"] and order["total"]:
            order = shop.money_event(
                db, order, order["total"], "shop:" + oid, "bank" if order["method"] != "cod" else "cod"
            )
        if stamp >= order.get("shop_ts", 0):
            db.put("orders", dict(order, shop_ts=stamp, shop_paid=raw.get("paid_at")))
    result = dict(products=count, orders=accepted, unmapped=conflicts, at=now(), next=packet.get("next"))
    if not automated or count or packet.get("events"):
        db.put("sync", result, event)
    return result
