"""Evidence-triggered internal assignments. No user-defined code or external actions."""

from .core import *
from . import flow

# key, rule, unit, default, lead, advisors, expected action, urgency
CATALOG = [
    (
        "drop",
        "Doanh thu giảm",
        "%",
        20,
        86,
        [88, 37, 49],
        "So sánh kỳ tương đương, tìm chênh lệch theo kênh và đề xuất thử nghiệm tăng trưởng.",
        "high",
    ),
    (
        "conversion",
        "Tỷ lệ mua trên lượt xem thấp",
        "%",
        1,
        79,
        [22, 27, 87, 30],
        "Đánh giá nội dung, hình ảnh, giá và thao tác thêm giỏ. Lập thử nghiệm A/B có tiêu chí đo.",
        "normal",
    ),
    (
        "low",
        "Dự trữ dưới ngưỡng",
        "ngày",
        3,
        83,
        [84],
        "Xem mức tiêu hao, lịch in và phiếu đang chờ. Báo số lượng còn thiếu. Không đặt mua.",
        "high",
    ),
    (
        "margin",
        "Biên gộp thấp",
        "%",
        20,
        87,
        [80, 62],
        "Đối chiếu định mức và giá bán, so sánh phương án giảm giá vốn, không tự đổi giá.",
        "normal",
    ),
    (
        "defect",
        "Mẻ in lỗi",
        "%",
        5,
        62,
        [60, 67],
        "Đối chiếu vật liệu, tệp, thông số và lịch sử lỗi. Nêu cách kiểm lại trước khi in tiếp.",
        "high",
    ),
    (
        "late",
        "Đơn gần hạn",
        "ngày",
        0,
        84,
        [82, 85],
        "Đề xuất đổi lịch, cách xử lý đơn và bản nháp thông báo khách. Không gửi tin.",
        "high",
    ),
    (
        "checkout",
        "Sự cố đặt đơn",
        "lỗi",
        1,
        79,
        [55, 30, 56, 57, 59],
        "Phân loại sự cố checkout, tái hiện trên sandbox, lập tiêu chí sửa và kiểm thử hồi quy. Không sửa production.",
        "critical",
    ),
    (
        "old",
        "Tồn kho lâu",
        "ngày",
        30,
        88,
        [87, 37],
        "Đề xuất combo hoặc nội dung, tính ảnh hưởng lên lợi nhuận trước khi xin duyệt.",
        "normal",
    ),
    (
        "demand",
        "Nhu cầu tăng",
        "%",
        50,
        84,
        [83, 86, 87],
        "Kiểm tra khả năng cung ứng, dự báo nhu cầu, chi phí sản lượng tăng thêm.",
        "normal",
    ),
    (
        "complaint",
        "Khiếu nại cùng nhóm",
        "phản hồi",
        3,
        85,
        [67, 80, 42],
        "Tổng hợp chủ đề, đánh giá chất lượng, đề nghị cải tiến. Không suy đoán nguyên nhân.",
        "high",
    ),
]


def rules(db):
    cfg = db.settings()
    defaults = dict(
        defect=cfg["alert_fault"],
        drop=cfg["alert_drop"],
        margin=cfg["alert_margin"],
        complaint=cfg["min_sample"],
    )
    result = {}
    for k, title, unit, value, owner, staff, expected, priority in CATALOG:
        r = dict(
            id=k,
            title=title,
            unit=unit,
            threshold=defaults.get(k, value),
            owner=owner,
            staff=staff,
            expected=expected,
            priority=priority,
            action="internal",
            sample=cfg["min_sample"],
            days=7,
            cooldown=cfg["cooldown"],
            enabled=True,
        )
        r.update(db.get("rules", k, False) or {})
        result[k] = r
    return result


def configure(db, d):
    db.ceo()
    k = key(d["id"])
    r = rules(db)[k]
    owner = num(d.get("owner", r["owner"]), 1, 91)
    check(str(owner) in flow.ROLES, "Vai trò không tồn tại")
    priority = d.get("priority", r["priority"])
    act = d.get("action", r["action"])
    check(act in ("notify", "internal") and priority in ("critical", "high", "normal"), "Sai chế độ")
    enabled = d.get("enabled", r["enabled"])
    check(type(enabled) == bool, "Cần chọn trạng thái")
    lo = 0 if k == "late" or r["unit"] == "%" else 1
    hi = 100 if r["unit"] == "%" and k != "demand" else 10000
    return db.put(
        "rules",
        dict(
            threshold=num(d.get("threshold", r["threshold"]), lo, hi),
            priority=priority,
            days=num(d.get("days", r["days"]), 1, 365),
            sample=num(d.get("sample", r["sample"]), 1, 100000),
            cooldown=num(d.get("cooldown", r["cooldown"]), 0, 8760),
            owner=owner,
            action=act,
            enabled=enabled,
        ),
        k,
    )


def assign(db, alert, r):
    # The brief only contains operational totals, no customer fields or addresses.
    briefing = (
        r["title"]
        + " · "
        + r["expected"]
        + "\nDữ kiện nội bộ tại "
        + now()
        + " · "
        + dump(alert["evidence"])[:1300]
        + "\nGhi rõ điều chưa biết và cách xác minh. Không khẳng định đã sửa hay liên hệ bên ngoài."
    )
    team = list(dict.fromkeys([r["owner"], *r["staff"]]))
    tasks = []
    for i, person in enumerate(team):
        role = flow.ROLES[str(person)]
        tasks.append(
            dict(
                key="w" + str(i),
                agent=person,
                priority=r["priority"],
                type="AI Agent",
                title=role["title"] + " · " + r["title"],
                deps=["w0"] if i else [],
                expected=r["expected"] + " Chỉ xử lý phần thuộc " + role["title"] + ".",
            )
        )
    tasks.append(
        dict(
            key="summary",
            agent=77,
            type="AI Agent",
            priority=r["priority"],
            title="Kết luận trình CEO · " + r["title"],
            deps=[n["key"] for n in tasks],
            expected="Tổng hợp đề xuất theo căn cứ, việc ưu tiên, hạn, chủ trì và các điểm cần CEO duyệt.",
        )
    )
    deadline = str(
        date.fromisoformat(day()) + timedelta(days={"critical": 0, "high": 1, "normal": 3}[r["priority"]])
    )
    p = flow.plan(
        db,
        dict(
            brief=briefing,
            title=("DEMO · " if db.s.endswith(".demo") else "") + alert["title"][:155],
            tiny=True,
            nodes=tasks,
            template="TinyPop • " + r["title"],
            deadline=deadline,
        ),
    )
    p = db.put("projects", dict(p, alert=alert["id"], priority=r["priority"]))
    jobs = db.all("tasks", p["id"])
    for t in jobs:
        db.put(
            "handoffs",
            dict(
                title=t["title"],
                trigger=alert["id"],
                task=t["id"],
                owner=t["department"],
                agent=t["assigned_agent"],
                parent=r["owner"],
                expected=t["description"],
                evidence=alert["evidence"],
                budget=p["budget"],
                reviewer=t["reviewer"],
                approver=t["approver"],
                deadline=t["deadline"],
            ),
            project=p["id"],
        )
    db.put(
        "messages",
        dict(
            title="Đề nghị phối hợp · " + r["title"],
            body=briefing,
            by="Hệ thống",
            agent=r["owner"],
            channel="chung",
            task=jobs[0]["id"],
        ),
        project=p["id"],
    )
    return db.put("alerts", dict(alert, linked_project=p["id"], tasks=[t["id"] for t in jobs]))


def trigger(db, r, ref, title, evidence):
    if not r["enabled"]:
        return
    aid = digest((r["id"] + ":" + ref).encode())[:24]
    old = db.get("alerts", aid, False)
    if old:
        if not old.get("resolved") or clock() - old["time"] < r["cooldown"] * 3600:
            return
        if old.get("linked_project") and db.get("projects", old["linked_project"])["state"] in [
            "paused",
            "active",
        ]:
            return
        if old.get("evidence") == evidence:
            return
    alert = db.put(
        "alerts",
        dict(
            rule=r["id"],
            ref=ref,
            title=title,
            agent=r["owner"],
            time=clock(),
            resolved=False,
            priority=r["priority"],
            evidence=evidence,
        ),
        aid,
    )
    if r["action"] == "internal":
        alert = assign(db, alert, r)
    db.note(title, aid, alert.get("linked_project", ""))
    return alert


def review(db):
    from . import shop

    r = rules(db)
    found = []
    today = date.fromisoformat(day())

    def start(k):
        return str(today - timedelta(days=r[k]["days"] - 1))

    def send(k, ref, title, **data):
        x = trigger(db, r[k], ref, title, data)
        if x:
            found.append(x)

    for m in db.all("materials") + db.all("products"):
        sku = m["id"]
        b = shop.balance(db, sku)
        qty = b["available"]
        if "unit_cost" in m:
            used = (
                db.q(
                    "SELECT SUM(-delta) FROM stock_movements WHERE space=? AND sku=? AND delta<0 AND stamp>=?",
                    sku,
                    start("low"),
                ).fetchone()[0]
                or 0
            )
            lack = (
                qty <= m.get("minimum", 0) or used and qty * r["low"]["days"] < used * r["low"]["threshold"]
            )
            if lack and r["low"]["enabled"]:
                n = max(1, m.get("minimum", 0) + 1 - qty, used - qty)
                if not any(
                    x["kind"] == "purchase"
                    and x["payload"].get("sku") == sku
                    and x["state"] in ("pending", "approve")
                    for x in db.all("requests")
                ):
                    shop.request(
                        db,
                        "purchase",
                        sku,
                        dict(
                            sku=sku,
                            qty=n,
                            estimate=(n * m["unit_cost"] + 999) // 1000
                            if m["group"] == "Nhựa in"
                            else n * m["unit_cost"],
                        ),
                    )
                send(
                    "low",
                    sku,
                    "Sắp hết · " + m["name"],
                    sku=sku,
                    available=qty,
                    used=used,
                    days=r["low"]["days"],
                    minimum=m.get("minimum", 0),
                )
        else:
            unit = shop.price_data(db, m)["unit"]
            if (
                unit is not None
                and m["price"]
                and (m["price"] - unit) * 100 < m["price"] * r["margin"]["threshold"]
            ):
                send("margin", sku, "Biên thấp · " + sku, sku=sku, unit=unit, price=m["price"])
            last = db.q(
                "SELECT MAX(stamp) FROM stock_movements WHERE space=? AND sku=? AND delta!=0", sku
            ).fetchone()[0]
            if qty and last and last[:10] < str(today - timedelta(days=r["old"]["threshold"])):
                send("old", sku, "Tồn lâu · " + sku, sku=sku, available=qty, last=last)
    for o in db.all("orders"):
        if (
            o.get("deadline")
            and o["deadline"] <= str(today + timedelta(days=r["late"]["threshold"]))
            and o["status"] in ("payment", "production", "pack", "packed", "shipping")
        ):
            send(
                "late",
                o["id"],
                "Đơn có nguy cơ trễ · " + o["id"],
                deadline=o["deadline"],
                stage=o["status"],
                items=[(x["sku"], x["qty"]) for x in o["lines"]],
            )
    for j in db.all("production"):
        if j["state"] == "done":
            count = j["accepted"] + j["bad"]
            if count >= r["defect"]["sample"] and 100 * j["bad"] > count * r["defect"]["threshold"]:
                send(
                    "defect",
                    j["id"],
                    "Tỷ lệ lỗi cao · " + j["sku"],
                    sku=j["sku"],
                    bad=j["bad"],
                    total=count,
                    materials=j["used"],
                )
    periods = {}
    for k in ("drop", "demand"):
        a = start(k)
        if a not in periods:
            periods[a] = shop.report(db, dict(period="custom", start=a, end=day()))
        data = periods[a]
        prev = data["previous"]
        cfg = r[k]
        if k == "drop":
            if (
                data["growth"]
                and min(len(data["ids"]), len(prev["ids"])) >= cfg["sample"]
                and Decimal(data["growth"]) < -cfg["threshold"]
            ):
                send(
                    k,
                    "all",
                    "Doanh thu giảm · " + data["growth"] + "%",
                    start=a,
                    revenue=data["revenue"],
                    previous=prev["revenue"],
                    change=data["growth"],
                )
        else:
            for sku, v in data["ranking"].items():
                prior = prev["ranking"].get(sku, {}).get("qty")
                if (
                    prior
                    and v["qty"] >= cfg["sample"]
                    and v["qty"] * 100 > prior * (100 + cfg["threshold"])
                ):
                    send(k, sku, "Nhu cầu tăng · " + sku, sku=sku, start=a, qty=v["qty"], previous=prior)
    from collections import Counter, defaultdict

    stats = defaultdict(Counter)
    faults = Counter()
    for w in db.all("webstats"):
        stamp = w.get("day", w["created"][:10])
        sku = w["sku"]
        if stamp >= start("checkout") and w.get("checkout_error"):
            faults[sku] += w.get("failures", 1)
        if stamp >= start("conversion") and sku:
            stats[sku].update(views=w["views"], purchases=w["purchases"], carts=w.get("carts", 0))
    for sku, total in faults.items():
        if total >= r["checkout"]["threshold"]:
            send(
                "checkout",
                sku or "shop",
                "Sự cố đặt đơn · " + (sku or "shop"),
                sku=sku,
                failures=total,
                start=start("checkout"),
            )
    for sku, counts in stats.items():
        if (
            counts["views"] >= r["conversion"]["sample"]
            and counts["purchases"] * 100 < counts["views"] * r["conversion"]["threshold"]
        ):
            send(
                "conversion",
                sku,
                "Kiểm tra chuyển đổi · " + sku,
                sku=sku,
                start=start("conversion"),
                **counts,
            )
    for tag, n in Counter(
        x["tag"] for x in db.all("tickets") if x.get("negative") and x["created"][:10] >= start("complaint")
    ).items():
        if n >= r["complaint"]["threshold"]:
            send(
                "complaint", tag, "Khiếu nại lặp · " + tag, category=tag, count=n, start=start("complaint")
            )
    return found
