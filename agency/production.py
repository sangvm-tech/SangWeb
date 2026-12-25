"""Finite-capacity production proposals. Nothing here operates a physical device."""

from .core import *
from . import shop
from collections import Counter
from decimal import ROUND_CEILING


def clean(value):
    v = norm(str(value or "").strip().replace(",", "."))
    if v.endswith(" mm"):
        v = v[:-3]
    if re.fullmatch(r"\d+(\.\d+)?", v):
        v = str(Decimal(v).normalize())
    return v


def matches(machine, spec):
    for field in ("model", "nozzle", "layer"):
        if spec.get(field) and clean(machine.get(field)) != clean(spec[field]):
            return False
    allowed = machine.get("allowed") or ""
    return (
        not allowed
        or not spec.get("material")
        or clean(spec["material"]) in [clean(x) for x in allowed.split(",")]
    )


def replan(db):
    now_dt = datetime.now(TZ).replace(microsecond=0)
    machines = {m["id"]: dict(m, free=now_dt) for m in db.all("printers") if not m.get("maintenance")}
    materials = {x["id"]: x for x in db.all("materials")}
    free = {k: shop.balance(db, k)["available"] for k in materials}
    products = {x["id"]: x for x in db.all("products")}
    jobs = db.all("production")
    done = Counter()
    loss = Counter()
    for j in jobs:
        if j["state"] == "done":
            done[j["printer"]] += j["accepted"] + j["bad"]
            loss[j["printer"]] += j["bad"]
        if j["state"] == "printing" and j.get("printer") in machines:
            m = machines[j["printer"]]
            if j.get("end") and datetime.fromisoformat(j["end"]) > now_dt:
                m["free"] = datetime.fromisoformat(j["end"])
            else:
                # An overrun has no reliable finish time. Do not invent free capacity.
                del machines[j["printer"]]
    editable = [x for x in jobs if x["state"] in ("pending", "scheduled", "materials", "input", "printer")]
    editable.sort(key=lambda x: (-x.get("priority", 3), x.get("deadline") or "9999-12-31", x["created"]))
    shortages = Counter()
    count = Counter()
    total = Counter()
    for j in editable:
        p = products[j["sku"]]
        v = p["recipe"]
        s = p["spec"]
        needs = shop.needs(p, j["qty"])
        gaps = {k: max(0, n - free[k]) for k, n in needs.items()}
        data = dict(
            needs=needs,
            missing=gaps,
            recipe=v,
            product_v=p["v"],
            printer=None,
            start=None,
            end=None,
            material=s.get("material", ""),
            color=s.get("color", ""),
            priority=j.get("priority", 3),
            risk=False,
            setup_minutes=None,
            reason="",
            duration_minutes=None,
        )
        if not needs or not v.get("hours") or dec(v["hours"]) <= 0:
            data.update(state="input", reason="Thiếu định mức hoặc thời lượng mẻ")
        elif any(gaps.values()):
            data.update(state="materials", reason="Thiếu vật tư sau khi trừ các mẻ được ưu tiên trước")
            shortages.update(needs)
        else:
            batches = (j["qty"] + v["batch"] - 1) // v["batch"]
            minutes = int((dec(v["hours"]) * 60 * batches).to_integral_value(rounding=ROUND_CEILING))
            choices = []
            for mid, m in machines.items():
                if not matches(m, s):
                    continue
                change = any(s.get(k) and clean(s[k]) != clean(m.get(k)) for k in ("color", "material"))
                setup = m.get("change_minutes", 0) if change else 0
                start = m["free"]
                end = start + timedelta(minutes=minutes + setup)
                risk = bool(j.get("deadline") and end.date().isoformat() > j["deadline"])
                fault = loss[mid] * 100 // done[mid] if done[mid] else None
                # Prefer on-time completion, earliest finish, no changeover, then historical yield.
                choices.append((risk, end, change, fault or 0, mid, start, setup, fault))
            if not choices:
                data.update(state="printer", reason="Thiếu máy phù hợp hoặc máy đang quá giờ, cần xác nhận")
            else:
                risk, end, _, _, mid, start, setup, fault = min(choices)
                station = machines[mid]
                station["free"] = end
                for f in ("material", "color"):
                    if s.get(f):
                        station[f] = s[f]
                data.update(
                    state="scheduled",
                    printer=mid,
                    start=start.isoformat(),
                    end=end.isoformat(),
                    risk=risk,
                    setup_minutes=setup,
                    duration_minutes=minutes,
                    cycles=batches,
                    historic_fault_pct=fault,
                    reason="Dự kiến quá hạn" if risk else "Đủ vật tư theo kế hoạch, chờ xác nhận tại xưởng",
                )
                for k, n in needs.items():
                    free[k] -= n
                    total[k] += n
        if any(j.get(k) != v for k, v in data.items()):
            db.put("production", dict(j, **data))
        count[data["state"]] += 1
    for k, qty in shortages.items():
        n = max(0, qty - free[k])
        m = materials[k]
        if not n:
            continue
        bill = (n * m["unit_cost"] + 999) // 1000 if m["group"] == "Nhựa in" else n * m["unit_cost"]
        active = next(
            (
                x
                for x in db.all("requests")
                if x["kind"] == "purchase"
                and x["payload"]["sku"] == k
                and x["state"] in ("pending", "approve")
            ),
            None,
        )
        want = dict(sku=k, qty=n, estimate=bill)
        if not active:
            shop.request(db, "purchase", "print:" + k, want)
        elif active["state"] == "pending" and active["ref"] == "print:" + k and active["payload"] != want:
            db.put("requests", dict(active, payload=want))
    for x in db.all("requests"):
        if (
            x["kind"] == "purchase"
            and x["state"] == "pending"
            and x["ref"].startswith("print:")
            and shortages[x["payload"]["sku"]] <= free[x["payload"]["sku"]]
        ):
            db.put("requests", dict(x, state="superseded"))
    return dict(counts=dict(count), allocated=dict(total), at=now())


def audit_batch(db, j):
    recipe = j["recipe"]
    machine = db.get("printers", j["printer"])
    unknown = []
    costs = {"materials": j["materials_cost"]}

    def amount(k, src):
        if src.get(k) in (None, ""):
            unknown.append(k)
            return Decimal(0)
        return dec(src[k])

    power = amount("kw", machine) * dec(j["actual_hours"]) * amount("kwh", recipe)
    costs["power"] = None if "kw" in unknown or "kwh" in unknown else vnd(power)
    for k in ("labor", "wear", "other"):
        v = amount(k, recipe)
        costs[k] = None if k in unknown else vnd(v * j.get("cycles", 1))
    groups = {db.get("materials", i)["group"] for i in j["used"]}
    if "Nhựa in" not in groups:
        unknown.append("Nhựa thực dùng")
    if "Bao bì" not in groups:
        costs["package"] = (
            vnd(amount("package", recipe) * j["accepted"]) if recipe.get("package") != None else None
        )
        if costs["package"] is None:
            unknown.append("package")
    if not groups - {"Bao bì", "Nhựa in"}:
        costs["components"] = (
            vnd(amount("components", recipe) * (j["good"] + j.get("print_bad", 0)))
            if recipe.get("components") != None
            else None
        )
        if costs["components"] is None:
            unknown.append("components")
    total = None if unknown else sum(costs.values())
    return dict(
        costs=costs,
        missing=unknown,
        total=total,
        per_accepted=vnd(Decimal(total) / j["accepted"]) if total != None and j["accepted"] else None,
        source="Tiêu hao nhân đơn giá khi ghi nhận, giờ chạy nhân kW máy và giá điện. Công, khấu hao và phí khác theo định mức. Không tự ghi vào sổ chi phí.",
        at=now(),
    )
