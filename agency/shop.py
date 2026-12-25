"""TinyPop. All ledger operations run within one BEGIN IMMEDIATE transaction."""

from .core import *
from collections import Counter, defaultdict
from decimal import ROUND_CEILING

CATEGORIES = ["Clicker", "Móc khóa", "Đèn trang trí"]
GROUPS = ["Nhựa in", "Linh kiện", "Bao bì", "Bán thành phẩm", "Thành phẩm", "Hàng lỗi", "Hàng hoàn"]
EXAMPLE = dict(
    model="Creality SparkX i7",
    nozzle="0.4",
    layer="0.16",
    material="PETG",
    kg=110000,
    alternative=180000,
    kwh=4000,
    grams=375,
    batch=25,
    good=25,
    hours=8,
)


def cost(d, plastic_total=None):
    missing = []

    def val(k, default=None):
        x = d.get(k, default)
        if x in (None, ""):
            missing.append(k)
            return Decimal(0)
        return dec(x)

    batch = num(d.get("batch", 1), 1, 100000)
    good = num(d.get("good", batch), 1, batch)
    grams = val("grams") + val("support", 0) + val("purge", 0)
    plastic = grams * val("kg") / 1000 if plastic_total is None else Decimal(plastic_total) / 1000
    electricity = val("kw") * val("hours") * val("kwh")
    pieces = val("components") * batch
    package = val("package")
    make = plastic + electricity + pieces + val("labor") + val("wear") + val("other")
    unit = make / good + package
    fee = val("fee", 0) / 100
    margin = val("margin", 0) / 100
    check(fee + margin < 1, "Tổng tỷ lệ phí và biên mục tiêu phải nhỏ hơn 100%")
    price = dec(d["price"]) if d.get("price") not in (None, "") else None
    profit = price * (1 - fee) - unit if price is not None and not missing else None
    payback = None
    if (
        profit
        and profit > 0
        and all(d.get(k) for k in ["machines", "hours_day", "investment"])
        and val("hours") > 0
    ):
        capacity = val("hours_day") * val("machines") * good / val("hours")
        if capacity:
            payback = str((val("investment") / (profit * capacity)).quantize(Decimal(".01")))
    return dict(
        grams=str(grams),
        plastic=vnd(plastic) if "kg" not in missing and "grams" not in missing else None,
        power=vnd(electricity) if not set(missing) & {"kw", "hours", "kwh"} else None,
        power_unit=vnd(electricity / good) if not set(missing) & {"kw", "hours", "kwh"} else None,
        batch_cost=None if missing else vnd(make),
        unit=None if missing else vnd(unit),
        suggested=None
        if missing
        else int((unit / (1 - margin - fee)).to_integral_value(rounding=ROUND_CEILING)),
        profit=vnd(profit) if profit is not None else None,
        payback_days=payback,
        missing=missing,
        formula="(Nhựa + điện + linh kiện + nhân công + khấu hao + khác) / số đạt + bao bì. Khối lượng cả mẻ đã gồm hao hụt.",
        source="Thông số nhập · ước tính",
        at=now(),
    )


def balance(db, sku):
    r = db.q("SELECT * FROM inventory WHERE space=? AND sku=?", sku).fetchone()
    return (
        dict(
            stock=r["stock"],
            reserved=r["reserved"],
            locked=r["locked"],
            available=r["stock"] - r["reserved"] - r["locked"],
        )
        if r
        else dict(stock=0, reserved=0, locked=0, available=0)
    )


def move(db, sku, delta, ref, held=0, locked=0):
    key(sku)
    b = balance(db, sku)
    check(
        b["stock"] + delta >= b["locked"] + locked + b["reserved"] + held
        and b["reserved"] + held >= 0
        and b["locked"] + locked >= 0,
        "Không đủ tồn khả dụng · " + sku,
        409,
    )
    db.q(
        "INSERT INTO inventory VALUES(?,?,?,?,?) ON CONFLICT(space,sku) DO UPDATE SET stock=excluded.stock,reserved=excluded.reserved,locked=excluded.locked",
        sku,
        b["stock"] + delta,
        b["reserved"] + held,
        b["locked"] + locked,
    )
    db.q(
        "INSERT INTO stock_movements(space,sku,delta,held,locked,ref,actor,stamp) VALUES(?,?,?,?,?,?,?,?)",
        sku,
        delta,
        held,
        locked,
        ref,
        db.actor,
        now(),
    )
    db.log("stock", sku, f"{ref} · {delta} · giữ {held} · khóa {locked}")
    return balance(db, sku)


def unique(db, sku):
    key(sku)
    check(not any(db.get(k, sku, False) for k in ("products", "materials")), "SKU đã tồn tại", 409)


def request(db, kind, ref, payload):
    for x in db.all("requests"):
        if (x["kind"], x["ref"], x["state"]) == (kind, ref, "pending"):
            check(x["payload"] == payload, "Đã có yêu cầu chờ duyệt cho mục này", 409)
            return x
    x = db.put("requests", dict(kind=kind, ref=ref, payload=payload, state="pending", by=db.actor))
    db.note("Chờ CEO duyệt · " + kind, ref)
    return x


def decide(db, d):
    db.ceo()
    x = db.get("requests", d["id"])
    check(x["state"] == "pending", "Đã xử lý", 409)
    check(d["decision"] in ("approve", "reject"), "Quyết định không hợp lệ")
    if d["decision"] == "approve":
        ref, p = x["ref"], x["payload"]
        if x["kind"] == "price":
            product = db.get("products", ref)
            check(product["price"] == p["old"], "Giá gốc đã thay đổi", 409)
            db.put("products", dict(product, price=p["price"], status="approved"))
        elif x["kind"] == "refund":
            o = db.get("orders", ref)
            check(o["received"] - o["refunded"] >= p["amount"], "Số dư không đủ")
        elif x["kind"] == "promotion":
            db.put("promotions", dict(p, status="approved"), ref)
    x.update(state=d["decision"], reviewer=db.actor, reason=text(d.get("reason", ""), 1000, True))
    return db.put("requests", x)


def receive(db, d):
    db.ceo()
    x = db.get("requests", d["id"])
    check(
        x["state"] == "approve" and x["kind"] == "purchase", "Cần phiếu nhập đã duyệt và chưa ghi sổ", 409
    )
    proof = text(d["proof"], 150)
    check(not any(r.get("receipt") == proof for r in db.all("requests")), "Chứng từ nhập trùng", 409)
    sku = x["payload"]["sku"]
    db.get("materials", sku)
    qty = num(d["qty"], 1, x["payload"]["qty"])
    move(db, sku, qty, proof)
    result = db.put("requests", dict(x, state="received", receipt=proof, received=qty, received_at=now()))
    for job in db.all("production"):
        if (
            job["state"] == "materials"
            and sku in job["missing"]
            and not any(shortage(db, job["sku"], job["qty"]).values())
        ):
            schedule(db, job)
    return result


def reconcile(db):
    db.ceo()
    problems = []
    orders = db.all("orders")
    due = Counter()
    for o in orders:
        for line in o["lines"]:
            due[line["sku"]] += line["reserved"]
        cash = db.q(
            "SELECT coalesce(sum(amount),0) FROM receipts WHERE space=? AND order_id=?", o["id"]
        ).fetchone()[0]
        if cash != o["received"] - o["refunded"]:
            problems.append(["Đối soát tiền", o["id"]])
    for x in db.all("products") + db.all("materials"):
        sku = x["id"]
        b = balance(db, sku)
        sums = db.q(
            "SELECT coalesce(sum(delta),0),coalesce(sum(held),0),coalesce(sum(locked),0) FROM stock_movements WHERE space=? AND sku=?",
            sku,
        ).fetchone()
        if list(sums) != [b["stock"], b["reserved"], b["locked"]]:
            problems.append(["Sổ kho", sku])
        if "recipe" in x and due[sku] != b["reserved"]:
            problems.append(["Giữ hàng", sku])
    return db.put(
        "reports",
        dict(
            title="Đối soát kho và thu chi",
            summary=dict(
                orders=len(orders),
                errors=problems,
                at=now(),
                status="Cần xử lý" if problems else "Khớp sổ nội bộ",
            ),
        ),
    )


def price_data(db, p):
    if not p.get("recipe"):
        return {"unit": None, "missing": ["recipe"]}
    v = p["recipe"].copy()
    parts = pack = 0
    plastics = []
    kinds = set()
    for b in p["bom"]:
        item = db.get("materials", b["sku"])
        kinds.add(item["group"])
        if item["group"] == "Nhựa in":
            plastics.append((b["qty"] * v["batch"], item["unit_cost"]))
        elif item["group"] == "Bao bì":
            pack += b["qty"] * item["unit_cost"]
        else:
            parts += b["qty"] * item["unit_cost"]
    if plastics:
        v.update(grams=sum(g for g, k in plastics), kg=plastics[0][1])
        if len(plastics) > 1:
            check(
                not v.get("purge") and not v.get("support"),
                "BOM nhiều nhựa cần tính hao hụt trực tiếp vào số gram từng loại",
            )
    if "Bao bì" in kinds:
        v["package"] = pack
    if kinds - {"Bao bì", "Nhựa in"}:
        v["components"] = parts
    return cost(dict(v, price=p["price"]), sum(g * k for g, k in plastics) if len(plastics) > 1 else None)


def product(db, d):
    sku = key(d["sku"])
    old = db.get("products", sku, False)
    if not old:
        unique(db, sku)
    else:
        check(d.get("v") == old["v"], "Cần phiên bản hiện tại để sửa", 409)
    bom = []
    for b in d.get("bom", []):
        m = db.get("materials", b["sku"])
        check(m["id"] not in [l["sku"] for l in bom], "Trùng vật tư trong BOM")
        bom.append(dict(sku=m["id"], qty=num(b["qty"], 1, 10**7)))
    recipe = d.get("recipe") or {}
    check(isinstance(recipe, dict), "Công thức không hợp lệ")
    if recipe:
        recipe["batch"] = num(recipe.get("batch", 1), 1, 100000)
    p = dict(
        name=text(d["name"]),
        category=text(d["category"]),
        bom=bom,
        recipe=recipe,
        price=old["price"] if old else None,
        status=old["status"] if old else "draft",
        spec=d.get("spec", {}),
        description=text(d.get("description", ""), 6000, True),
        images=d.get("images", []),
        minimum=num(d.get("minimum", 0)),
    )
    check(isinstance(p["spec"], dict) and isinstance(p["images"], list), "Thông tin sản phẩm không hợp lệ")
    if old:
        p = {**old, **p}
    price_data(db, p)
    p = db.put("products", p, sku)
    if d.get("price") is not None and d["price"] != p["price"]:
        request(db, "price", sku, dict(price=num(d["price"], 1), old=p["price"]))
    return p


def needs(p, qty):
    return {b["sku"]: b["qty"] * qty for b in p["bom"]}


def shortage(db, sku, qty):
    p = db.get("products", sku)
    return {k: max(0, n - balance(db, k)["available"]) for k, n in needs(p, qty).items()}


def schedule(db, j):
    from .production import replan

    replan(db)
    return db.get("production", j["id"])


def production_request(db, o, sku, n):
    j = db.put(
        "production", dict(order=o["id"], sku=sku, qty=n, state="pending", deadline=o["deadline"], agent=84)
    )
    db.note("Cần in " + str(n) + " × " + sku, j["id"])
    return schedule(db, j)


def reserve(db, o):
    waiting = False
    for line in o["lines"]:
        sku = line["sku"]
        hold = min(balance(db, sku)["available"], line["qty"])
        if hold:
            move(db, sku, 0, o["id"], hold)
        line["reserved"] = hold
        if hold < line["qty"]:
            production_request(db, o, sku, line["qty"] - hold)
            waiting = True
    o.update(status="production" if waiting else "pack", production="needed" if waiting else "stock")


def order(db, d, official=False):
    check(
        official or text(d.get("channel", "Nội bộ")) != "tinypop-studio",
        "Kênh này chỉ dành cho đơn đã đối soát",
        403,
    )
    oid = key(d.get("id") or uid())
    check(not db.get("orders", oid, False), "Đơn đã tồn tại", 409)
    check(d["method"] in ("cod", "vietqr", "transfer"), "Chọn COD hoặc trả trước")
    if d.get("customer"):
        db.get("customers", d["customer"])
    lines = []
    total = 0
    for l in d["lines"]:
        sku = key(l["sku"])
        p = db.get("products", sku)
        check(official or p.get("status") == "approved", "Giá chưa được CEO duyệt")
        check(sku not in [x["sku"] for x in lines], "Gộp các dòng có cùng SKU")
        qty = num(l["qty"], 1, 100000)
        price = num(l["price"] if official else p["price"])
        total += qty * price
        lines.append(
            dict(
                sku=sku,
                qty=qty,
                price=price,
                custom=text(l.get("custom", ""), 500, True),
                reserved=0,
                sent=0,
                delivered=0,
                returned=0,
                unit_cost=None,
            )
        )
    check(0 < len(lines) <= 100 and total <= 10**15, "Số dòng hoặc giá trị đơn không hợp lệ")
    discount = num(d.get("discount", 0), 0, total) if official else 0
    deadline = date.fromisoformat(d["deadline"]).isoformat() if d.get("deadline") else None
    o = dict(
        id=oid,
        customer=d.get("customer"),
        method=d["method"],
        channel=text(d.get("channel", "Nội bộ")),
        total=total - discount,
        discount=discount,
        lines=lines,
        received=0,
        refunded=0,
        payment="unpaid",
        shipping="not_sent",
        production="waiting",
        deadline=deadline,
        status="payment" if d["method"] != "cod" else "confirmed",
    )
    if o["method"] == "cod" or not o["total"]:
        reserve(db, o)
    return db.put("orders", o)


def money_event(db, o, amount, ref, source):
    check(source in ("bank", "cod", "gateway"), "Cần đối soát ngân hàng, COD hoặc cổng thanh toán")
    check(
        not db.q("SELECT 1 FROM receipts WHERE space=? AND ref=?", ref).fetchone(), "Trùng giao dịch", 409
    )
    db.q("INSERT INTO receipts VALUES(?,?,?,?,?,?)", ref, o["id"], amount, source, now())
    if amount > 0:
        check(
            o["status"] not in ("cancelled", "refunded", "returned")
            and amount + o["received"] <= o["total"],
            "Thanh toán không hợp lệ",
        )
        o["received"] += amount
        o["payment"] = "paid" if o["received"] == o["total"] else "partial"
        if o["payment"] == "paid" and o["status"] == "payment":
            reserve(db, o)
    else:
        check(-amount <= o["received"] - o["refunded"], "Hoàn vượt số tiền đã nhận")
        o["refunded"] -= amount
        o["payment"] = "refunded" if o["refunded"] == o["received"] else "partial_refund"
    return db.put("orders", o)


def step(db, d):
    o = db.get("orders", d["id"])
    op = d["step"]
    if op == "refund":
        amount = num(d["amount"], 1, o["received"] - o["refunded"])
        return request(db, "refund", o["id"], dict(amount=amount))
    proof = text(d.get("proof", ""), 250)
    if op in ("payment", "refund_confirm"):
        db.ceo()
        if op == "refund_confirm":
            r = db.get("requests", d["approval"])
            check(
                r["kind"] == "refund" and r["ref"] == o["id"] and r["state"] == "approve",
                "Chưa duyệt hoàn tiền",
                403,
            )
            db.put("requests", dict(r, state="recorded"))
            amount = -r["payload"]["amount"]
        else:
            amount = num(d["amount"], 1)
        return money_event(db, o, amount, key(proof), d["source"])
    if op == "cancel":
        check(
            o["status"] in ("payment", "production", "pack", "packed")
            and not any(l["sent"] for l in o["lines"]),
            "Không thể hủy đơn này",
        )
        for j in db.all("production"):
            if j["order"] == o["id"] and j["state"] not in ("done", "cancelled"):
                check(j["state"] not in ("printing", "qc"), "Cần xử lý mẻ đang in hoặc kiểm tra trước")
                db.put("production", dict(j, state="cancelled"))
        for l in o["lines"]:
            if l["reserved"]:
                move(db, l["sku"], 0, o["id"], -l["reserved"])
            l["reserved"] = 0
        o["status"] = "cancelled"
        if o["received"] > o["refunded"]:
            request(db, "refund", o["id"], dict(amount=o["received"] - o["refunded"]))
    elif op == "pack":
        check(o["status"] == "pack", "Đơn chưa đủ hàng")
        o["status"] = "packed"
    elif op == "ship":
        check(o["status"] in ("packed", "shipping"), "Cần xác nhận đóng gói")
        check(not db.get("shipments", proof, False), "Mã vận đơn đã ghi nhận", 409)
        counts = d.get("items") or {l["sku"]: l["reserved"] for l in o["lines"] if l["reserved"]}
        check(counts and set(counts) <= set(l["sku"] for l in o["lines"]), "Dòng giao không hợp lệ")
        for l in o["lines"]:
            if l["sku"] in counts:
                n = num(counts[l["sku"]], 1, l["reserved"])
                move(db, l["sku"], -n, proof, -n)
                l["sent"] += n
                l["reserved"] -= n
        db.put("shipments", dict(order=o["id"], items=counts, state="shipping"), proof)
        o.update(status="shipping", shipping="shipping")
    elif op == "deliver":
        sh = db.get("shipments", d["shipment"])
        check(sh["order"] == o["id"] and sh["state"] == "shipping", "Sai vận đơn hoặc đã xác nhận")
        for l in o["lines"]:
            if l["sku"] in sh["items"]:
                l["delivered"] += int(sh["items"][l["sku"]])
                if l["unit_cost"] is None:
                    l["unit_cost"] = price_data(db, db.get("products", l["sku"]))["unit"]
        db.put("shipments", dict(sh, state="delivered", proof=proof))
        if all(l["delivered"] == l["qty"] for l in o["lines"]):
            o.update(status="delivered", shipping="delivered", delivered_at=now())
            db.note("Đã giao · đề xuất chăm sóc sau mua", o["id"])
        else:
            o["shipping"] = "partial"
    elif op == "return":
        check(o["status"] in ("delivered", "completed", "partial_return"), "Chưa giao xong")
        counts = d.get("items") or {
            l["sku"]: l["delivered"] - l["returned"] for l in o["lines"] if l["returned"] < l["delivered"]
        }
        check(counts and set(counts) <= set(l["sku"] for l in o["lines"]), "Dòng trả không hợp lệ")
        for l in o["lines"]:
            if l["sku"] in counts:
                n = num(counts[l["sku"]], 1, l["delivered"] - l["returned"])
                l["returned"] += n
                move(db, l["sku"], n, proof, locked=n)
        o["status"] = "returned" if all(l["returned"] == l["qty"] for l in o["lines"]) else "partial_return"
        db.put("returns", dict(order=o["id"], items=counts, proof=proof))
    elif op == "close":
        check(o["status"] == "delivered" and o["total"] == o["received"], "Cần đối soát đủ")
        o["status"] = "completed"
    else:
        raise Problem("Bước không hợp lệ")
    if op == "cancel":
        from .production import replan

        replan(db)
    db.log("order." + op, o["id"], proof)
    return db.put("orders", o)


def batch(db, d):
    j = db.get("production", d["id"])
    op = d["step"]
    o = db.get("orders", j["order"])
    p = db.get("products", j["sku"])
    if op == "schedule":
        check(j["state"] in ("materials", "input", "printer", "scheduled"), "Đã bắt đầu in")
        return schedule(db, j)
    proof = text(d.get("proof", ""), 350)
    if op == "start":
        check(j["state"] == "scheduled" and p["v"] == j["product_v"], "Cần lập lại lịch và kiểm tra BOM")
        m = db.get("printers", j["printer"])
        check(not m["maintenance"] and not m.get("current"), "Máy đang bận", 409)
        check(d.get("file_checked") is True, "Cần xác nhận đã kiểm tra file và vật liệu")
        from .production import matches

        check(matches(m, p["spec"]), "Máy không còn phù hợp. Xếp lại lịch")
        earlier = [
            b
            for b in db.all("production")
            if b["state"] == "scheduled" and b.get("printer") == j["printer"] and b["start"] < j["start"]
        ]
        check(not earlier, "Còn mẻ được xếp trước trên máy này. Đổi ưu tiên trước khi xác nhận.", 409)
        for k, n in j["needs"].items():
            move(db, k, 0, j["id"], n)
        db.put(
            "printers",
            dict(
                m,
                current=j["id"],
                color=j.get("color") or m.get("color"),
                material=j.get("material") or m.get("material"),
            ),
        )
        if j.get("duration_minutes"):
            j["end"] = (
                datetime.now(TZ).replace(microsecond=0) + timedelta(minutes=j["duration_minutes"])
            ).isoformat()
        j.update(state="printing", operator=db.actor, start_proof=proof, actual_start=now())
        o["production"] = "printing"
    elif op == "finish":
        check(j["state"] == "printing", "Chưa xác nhận bắt đầu mẻ")
        good = num(d["good"], 0, j["qty"])
        bad = num(d["bad"], 0, j["qty"] - good)
        check(good + bad > 0, "Chưa ghi nhận sản lượng")
        used = d.get("used") or j["needs"]
        check(set(used) == set(j["needs"]), "Cần đối soát tất cả vật tư")
        total = 0
        for k, n in used.items():
            n = num(n)
            move(db, k, -n, j["id"], -j["needs"][k])
            item = db.get("materials", k)
            total += vnd(Decimal(n * item["unit_cost"]) / (1000 if item["group"] == "Nhựa in" else 1))
        if bad:
            move(db, j["sku"], bad, j["id"], locked=bad)
        m = db.get("printers", j["printer"])
        hours = dec(d["hours"])
        db.put("printers", dict(m, current=None, total_hours=str(dec(m.get("total_hours", 0)) + hours)))
        j.update(
            state="qc",
            good=good,
            print_bad=bad,
            bad=bad,
            used=used,
            materials_cost=total,
            actual_hours=str(hours),
            finish_proof=proof,
            actual_end=now(),
        )
        o["production"] = "qc"
    elif op == "qc":
        check(j["state"] == "qc", "Mẻ không chờ QC")
        accepted = num(d["accepted"], 0, j["good"])
        rejected = j["good"] - accepted
        if rejected:
            move(db, j["sku"], rejected, j["id"], locked=rejected)
        if accepted:
            move(db, j["sku"], accepted, j["id"], held=accepted)
        j.update(state="done", accepted=accepted, bad=j["bad"] + rejected, qc_proof=proof, qc_by=db.actor)
        from .production import audit_batch

        j["audit"] = audit_batch(db, j)
        for l in o["lines"]:
            if l["sku"] == j["sku"]:
                l["reserved"] += accepted
        if accepted < j["qty"]:
            production_request(db, o, j["sku"], j["qty"] - accepted)
        if all(l["reserved"] == l["qty"] for l in o["lines"]):
            o.update(status="pack", production="passed")
        else:
            o["production"] = "needed"
    else:
        raise Problem("Bước in không hợp lệ")
    db.put("orders", o)
    finished = db.put("production", j)
    from .production import replan

    replan(db)
    return finished


def window(period, start=None, end=None):
    t = date.fromisoformat(day())
    if period == "custom":
        a, b = date.fromisoformat(start), date.fromisoformat(end)
    elif period in ("7", "30", "90"):
        a, b = t - timedelta(days=int(period) - 1), t
    elif period == "week":
        a, b = t - timedelta(days=t.weekday()), t
    elif period == "lastweek":
        b = t - timedelta(days=t.weekday() + 1)
        a = b - timedelta(days=6)
    elif period == "lastmonth":
        b = t.replace(day=1) - timedelta(days=1)
        a = b.replace(day=1)
    elif period == "month":
        a, b = t.replace(day=1), t
    elif period == "quarter":
        a, b = t.replace(day=1, month=1 + 3 * ((t.month - 1) // 3)), t
    elif period == "year":
        a, b = t.replace(day=1, month=1), t
    elif period == "yesterday":
        a = b = t - timedelta(days=1)
    else:
        a = b = t
    check(a <= b and (b - a).days <= 3660, "Khoảng ngày không hợp lệ")
    return a, b


def analytics(db, a, b, sku="", category="", channel=""):
    def inside(stamp):
        return str(a) <= stamp[:10] <= str(b)

    products = {p["id"]: p for p in db.all("products")}

    def match(l):
        return (not sku or l["sku"] == sku) and (not category or products[l["sku"]]["category"] == category)

    orders = [
        x
        for x in db.all("orders")
        if (not channel or x["channel"] == channel) and any(match(l) for l in x["lines"])
    ]
    opened = [o for o in orders if inside(o["created"])]
    sales = [o for o in orders if o.get("delivered_at") and inside(o["delivered_at"])]
    ranks = defaultdict(lambda: dict(qty=0, revenue=0, cogs=0))
    daily = Counter()
    gross = 0
    unknown = False
    for o in sales:
        raw = sum(l["qty"] * l["price"] for l in o["lines"])
        # Cumulative rounding preserves the exact total after order-level discount.
        value = 0
        allocated = 0
        for l in o["lines"]:
            value += l["price"] * l["qty"]
            cap = vnd(Decimal(value) * (o["total"] - o["refunded"]) / raw) if raw else 0
            share = cap - allocated
            allocated = cap
            if not match(l):
                continue
            r = ranks[l["sku"]]
            r["qty"] += l["qty"] - l["returned"]
            r["revenue"] += share
            gross += share
            daily[o["delivered_at"][:10]] += share
            if l["unit_cost"] is None:
                unknown = True
                r["cogs"] = None
            elif r["cogs"] is not None:
                r["cogs"] += l["qty"] * l["unit_cost"]
    expenses = [x for x in db.all("expenses") if inside(x["date"]) and not x["project"]]
    breakdown = Counter()
    for x in expenses:
        breakdown[x["category"]] += x["amount"]
    all_cost = sum(breakdown.values())
    cogs = None if unknown or not sales else sum(x["cogs"] for x in ranks.values())
    profit = None if cogs is None or sku or category or channel else gross - cogs - all_cost
    cash = [
        x
        for x in db.q("SELECT * FROM receipts WHERE space=?")
        if inside(x["stamp"]) and x["order_id"] in {o["id"] for o in orders}
    ]
    sold = sum(x["qty"] for x in ranks.values())
    result = dict(
        start=str(a),
        end=str(b),
        orders=len(opened) if orders else None,
        sold=sold if sales else None,
        revenue=gross if sales else None,
        cogs=cogs,
        expenses=all_cost if expenses else None,
        gross_profit=gross - cogs if cogs is not None else None,
        profit=profit,
        margin=str((Decimal(profit) * 100 / gross).quantize(Decimal(".01")))
        if gross and profit is not None
        else None,
        aov=vnd(Decimal(gross) / len(sales)) if sales else None,
        received=sum(x["amount"] for x in cash) if cash and not (sku or category) else None,
        due=sum(o["total"] - o["received"] for o in sales) if sales and not (sku or category) else None,
        cancelled=sum(o["status"] == "cancelled" for o in opened) if opened else None,
        returns=sum(o["status"] in ("returned", "partial_return") for o in sales) if sales else None,
        customers=len({o["customer"] for o in sales if o["customer"]}) if sales else None,
        daily=daily,
        breakdown=breakdown,
        ranking=dict(sorted(ranks.items(), key=lambda x: -x[1]["qty"])),
        source="Đơn đã giao · trừ khoản hoàn theo ngày giao. Giá vốn chốt khi giao. Ước tính trừ chi phí đã nhập. Hàng trả cách ly chưa nhập lại giá vốn.",
        at=now(),
        ids=[o["id"] for o in sales],
        formula="Doanh thu thuần − giá vốn đã chốt − chi phí kỳ. Dòng tiền theo ngày đối soát.",
    )
    return result


def report(db, d):
    a, b = window(d.get("period", "today"), d.get("start"), d.get("end"))
    args = [d.get(k, "") for k in ("sku", "category", "channel")]
    m = analytics(db, a, b, *args)
    prev = analytics(db, a - (b - a) - timedelta(days=1), a - timedelta(days=1), *args)
    m["previous"] = prev
    m["growth"] = (
        str((Decimal(m["revenue"] - prev["revenue"]) * 100 / prev["revenue"]).quantize(Decimal(".01")))
        if prev["revenue"] and m["revenue"] != None
        else None
    )
    m["pending"] = [
        x["id"]
        for x in db.all("orders")
        if x["status"] in ("payment", "production", "pack", "packed", "shipping")
    ]
    m["printing"] = sum(x["qty"] for x in db.all("production") if x["state"] not in ("done", "cancelled"))
    m["purchase"] = [
        r["ref"] for r in db.all("requests") if r["state"] == "pending" and r["kind"] == "purchase"
    ]
    from . import business

    m["operations"] = business.operations(db)
    if not any(args):
        m["trends"] = business.trends(db, m)
    priorities = [x["title"] for x in reversed(db.all("alerts")) if not x.get("resolved")]
    for yes, job in [
        (m["operations"]["late"], "Kiểm tra đơn đến hạn"),
        (m["purchase"], "Duyệt đề nghị mua vật tư"),
        (m["printing"], "Xác nhận lịch in"),
        (m["operations"]["tickets"], "Xử lý phản hồi khách hàng"),
        (m["pending"], "Đối soát đơn đang mở"),
    ]:
        if yes:
            priorities.append(job)
    m["priorities"] = priorities[:3]
    return m


def watch(db):
    from .automation import review

    return review(db)
