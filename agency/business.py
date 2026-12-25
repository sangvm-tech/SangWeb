"""Aggregate queries only. No contact fields or shop tokens enter model context."""

from .core import *
from collections import Counter
from . import shop

DEFAULT = dict(
    fields=["Sản phẩm mẫu"], lines={"Danh mục mẫu": ["Mẫu"]},
    style="Tùy chỉnh", colors="Tùy chỉnh", packaging="Tùy chỉnh", source="Mẫu",
)


def brand(db):
    categories = [x["name"] for x in db.all("categories") if x["id"].startswith("shop-")]
    return dict(DEFAULT, name=db.settings()["brand"], categories=categories or shop.CATEGORIES)


def operations(db):
    orders = db.all("orders")
    pending = [o for o in orders if o["status"] in ("production", "payment", "pack", "packed", "shipping")]
    late = [o["id"] for o in pending if o.get("deadline") and o["deadline"] <= day()]
    jobs = db.all("production")
    materials = {m["id"]: shop.balance(db, m["id"]) for m in db.all("materials")}
    return dict(
        late=late,
        materials=materials,
        stages=dict(Counter(x["state"] for x in jobs)),
        order_states=dict(Counter(x["status"] for x in pending)),
        requests=dict(Counter(x["kind"] for x in db.all("requests") if x["state"] == "pending")),
        tickets=dict(
            Counter(x.get("tag", "Khác") for x in db.all("tickets") if x.get("state") != "closed")
        ),
        approvals=len(
            [
                x
                for x in db.all("tasks")
                if x["status"] == "WAITING_CEO" and db.get("projects", x["project"])["tiny"]
            ]
        ),
    )


def trends(db, m):
    def inside(d):
        return m["start"] <= d[:10] <= m["end"]

    done = [j for j in db.all("production") if j["state"] == "done" and inside(j["actual_end"])]
    total = sum(x["accepted"] + x["bad"] for x in done)
    machines = {}
    for j in done:
        a = machines.setdefault(j["printer"], dict(passed=0, bad=0, hours="0"))
        a["passed"] += j["accepted"]
        a["bad"] += j["bad"]
        a["hours"] = str(dec(a["hours"]) + dec(j["actual_hours"]))
    catalog = {p["id"]: p for p in db.all("products")}
    channels = Counter()
    cats = Counter()
    before = 0
    for o in db.all("orders"):
        if o["id"] not in m["ids"]:
            continue
        channels[o["channel"]] += o["total"] - o["refunded"]
        before += sum(l["qty"] * l["price"] for l in o["lines"])
    for sku, v in m["ranking"].items():
        cats[catalog[sku]["category"]] += v["revenue"]
    web = [x for x in db.all("webstats") if inside(x.get("day", x["created"]))]
    campaigns = [
        x for x in db.all("ads") if inside(x["created"]) and db.get("projects", x["project"])["tiny"]
    ]

    def rollup(xs, keys):
        return {k: sum(num(x[k]) for x in xs if k in x) if any(k in x for x in xs) else None for k in keys}

    days = (date.fromisoformat(m["end"]) - date.fromisoformat(m["start"])).days + 1
    forecast = None
    if len(m["daily"]) >= 7 and days >= 14:
        forecast = {
            "next_30_days": vnd(Decimal(m["revenue"]) * 30 / days),
            "formula": "Doanh thu thuần kỳ / số ngày × 30. Giả định đủ dữ liệu và nhu cầu đều, không tính mùa vụ.",
        }
    return dict(
        machines=machines,
        fault_pct=str((Decimal(100) * sum(j["bad"] for j in done) / total).quantize(Decimal(".01")))
        if total
        else None,
        by_channel=dict(channels),
        by_category=dict(cats),
        gross=before if m["ids"] else None,
        website=rollup(web, ["views", "purchases", "visits", "carts"]),
        checkout_errors=sum(bool(x.get("checkout_error")) for x in web) if web else None,
        advertising=rollup(campaigns, ["budget", "spend", "clicks", "orders", "revenue", "views"]),
        forecast=forecast,
    )


def facts(db, role):
    tool = role["tools"][-1]
    m = shop.report(db, {"period": "month"})
    live = m["operations"]
    trends = m["trends"]
    listings = db.all("products")
    products = [
        dict(
            sku=x["id"],
            name=x["name"],
            available=shop.balance(db, x["id"])["available"],
            images=len(x["images"]),
            price=x["price"],
        )
        for x in listings[:30]
    ]
    inventory = {
        x["id"]: {
            "name": x["name"],
            "available": live["materials"][x["id"]]["available"],
            "minimum": x["minimum"],
        }
        for x in db.all("materials")
    }
    alerts = Counter(x["rule"] for x in db.all("alerts") if not x.get("resolved"))
    consent = Counter(str(x.get("consent", False)) for x in db.all("customers"))
    info = {
        "overview": {k: m[k] for k in ("revenue", "profit", "printing", "orders", "priorities", "growth")},
        "conversion": trends["website"],
        "website": dict(
            checkout_errors=trends["checkout_errors"],
            missing_images=[x["sku"] for x in products if not x["images"]],
        ),
        "products": products,
        "issues": dict(alerts),
        "orders": dict(stages=live["order_states"], late=len(live["late"])),
        "inventory": inventory,
        "production": dict(stages=live["stages"], machines=trends["machines"], qty=m["printing"]),
        "tickets": live["tickets"],
        "sales": dict(ranking=m["ranking"], by_category=trends["by_category"]),
        "finance": {
            k: m[k]
            for k in ("revenue", "profit", "cogs", "received", "due", "expenses", "formula", "margin")
        },
        "growth": dict(advertising=trends["advertising"], change=m["growth"], forecast=trends["forecast"]),
        "seo": [(x["name"], len(x["description"]), len(x["images"])) for x in listings[:30]],
        "customers": dict(consent=consent, buyers=m["customers"]),
        "anomalies": dict(alerts=alerts, fault=trends["fault_pct"], forecast=trends["forecast"]),
    }
    check(tool in info, "Thiếu quyền đọc báo cáo cho vai trò này")
    return dict(tool=tool, at=now(), source=m["source"], window=[m["start"], m["end"]], result=info[tool])
