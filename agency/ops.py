from .core import *
from . import shop, flow, bridge, files, editorial
from collections import Counter
import shutil

KINDS = "handoffs clients brands projects tasks runs agents workflows assets messages meetings reviews approvals sources content deliverables notifications reports memory expenses usage integrations products materials orders shipments returns production printers customers tickets categories requests promotions webstats alerts sync channels campaigns community kol ads events releases".split()
SAFE = "clients brands projects tasks runs agents workflows assets reviews reports content deliverables sources usage campaigns approvals".split()
CONNECTORS = [
    "Qwen3-4B",
    "TinyPop v9",
    "ffmpeg",
    "ffprobe",
    "openscad",
    "tesseract",
    "blender",
    "OpenAI",
    "Gemini",
    "Claude",
    "Web Search",
    "Google Trends",
    "Drive",
    "Docs",
    "Sheets",
    "Slides",
    "Gmail",
    "Calendar",
    "Office",
    "Notion",
    "Canva",
    "Figma",
    "Image Generation",
    "Video Generation",
    "Speech-to-text",
    "CapCut",
    "Premiere",
    "DaVinci Resolve",
    "Meta Graph",
    "Instagram",
    "TikTok",
    "YouTube",
    "Threads",
    "n8n",
    "Webhook",
    "Creality Cloud",
    "Slicer",
    "CadQuery",
]


def connector(name):
    check(name in CONNECTORS, "Không có bộ kết nối")
    state = "Chưa hỗ trợ thao tác trực tiếp"
    if name in ("ffmpeg", "ffprobe", "openscad", "tesseract", "blender"):
        state = "Đã cài" if shutil.which(name) else "Chưa cài"
    if name == "TinyPop v9":
        state = (
            "Sẵn sàng trao đổi tệp ký số"
            if len(os.getenv("AGENCY_BRIDGE_KEY", "")) >= 32
            else "Thiếu AGENCY_BRIDGE_KEY"
        )
    from .connectors import probe, PROBES

    if name in PROBES or name == "Qwen3-4B":
        state = probe(name)
    return dict(name=name, status=state, tested=now())


def settings(db, d):
    db.ceo()
    s = db.settings()
    for k in ["ceo", "brand", "mode", "weekly", "monthly_at"]:
        if k in d:
            s[k] = text(d[k], 60)
    check(s["mode"] in ("auto", "manual", "semi"), "Chế độ không hợp lệ")
    for k, hi in dict(
        parallel=12,
        retries=6,
        rounds=8,
        daily=10**12,
        monthly=10**12,
        agent_limit=10**12,
        max_tokens=4096,
        tool_limit=1000,
        alert_drop=100,
        alert_fault=100,
        alert_margin=100,
        min_sample=100000,
        cooldown=720,
    ).items():
        if k in d:
            s[k] = num(d[k], 1 if k in ("parallel", "max_tokens", "tool_limit", "min_sample") else 0, hi)
    if "report_hours" in d:
        s["report_hours"] = d["report_hours"]
    check(
        len(s["report_hours"]) <= 12
        and all(
            re.fullmatch("([01]\\d|2[0-3]):[0-5]\\d", h)
            for h in [s["weekly"], s["monthly_at"], *s["report_hours"]]
        ),
        "Giờ không hợp lệ",
    )
    return db.put("settings", s, "main")


def create_record(db, d):
    kind = d["kind"]
    fields = {
        "clients": "name industry contact",
        "brands": "name client guideline audience tone products colors avoid website usp",
        "sources": "title url text published confidence verified",
        "memory": "title scope text target source verified client brand",
        "messages": "title body channel task files agent mention",
        "content": "title date body platform pillar angle hook cta hashtags author campaign phase audience visual asset reviewer status discussion",
        "customers": "name phone consent",
        "tickets": "name customer body tag negative state",
        "campaigns": "name date body status",
        "community": "name url rules body",
        "kol": "name url body quote source",
        "ads": "name budget spend clicks views orders revenue",
        "events": "name date body",
        "releases": "name body status",
        "webstats": "name sku views purchases visits carts checkout_error source",
        "categories": "name theme color banner font layout",
        "printers": "name model nozzle layer color kw change_minutes maintenance material allowed",
        "expenses": "name category amount date proof",
        "channels": "name body",
    }
    check(kind in fields, "Không thể tạo loại bản ghi này", 403)
    if kind in (
        "memory",
        "expenses",
        "brands",
        "clients",
        "webstats",
        "ads",
        "categories",
        "printers",
        "customers",
        "sources",
    ):
        db.ceo()
    val = {f: d[f] for f in fields[kind].split() if f in d}
    text(val.get("name") or val.get("title"), 240)
    project = d.get("project", "")
    if project:
        p = db.get("projects", project)
    if kind in ("sources", "content", "campaigns", "community", "kol", "events", "ads", "releases"):
        check(project, "Cần dự án")
    if kind == "messages":
        val.pop("agent", None)
        val["channel"] = text(val.get("channel") or "chung", 80)
        check(all(m["id"] != val["channel"] for m in db.all("meetings")), "Góp ý qua phòng họp")
        text(val.get("body"), 5000)
        if val.get("task"):
            check(db.get("tasks", val["task"])["project"] == project, "Sai dự án", 403)
        for i in val.get("files", []):
            check(db.get("assets", i)["project"] == project and project, "Sai tài liệu", 403)
        val["by"] = db.actor
    if kind == "brands":
        db.get("clients", val["client"])
    if kind == "memory":
        check(
            val["scope"]
            in (
                "company",
                "ceo",
                "client",
                "brand",
                "project",
                "agent",
                "task",
                "department",
                "lesson",
                "tiny",
            ),
            "Phạm vi không hợp lệ",
        )
        text(val["text"], 10000)
        text(val["source"], 500)
        if project:
            val.update(client=p["client"], brand=p["brand"])
        if val.get("brand"):
            val["client"] = db.get("brands", val["brand"])["client"]
        if val.get("client"):
            db.get("clients", val["client"])
        if val["scope"] in ("task", "project"):
            check(project, "Phải có dự án")
        if val["scope"] in ("brand", "client"):
            check(val.get(val["scope"]), "Cần chủ thể của bộ nhớ")
    if kind == "content":
        if val.get("asset"):
            editorial.asset(db, project, val["asset"])
        if val.get("discussion"):
            val["discussion"] = [
                text(x, 400) for x in text(val["discussion"], 2400).splitlines() if x.strip()
            ]
        val["status"] = "draft" if val.get("body") else "planned"
        if val.get("body") and editorial.rules(p):
            issues = editorial.inspect_post(val["body"], val.get("discussion", []))
            check(not issues, ". ".join(issues))
    if kind == "tickets":
        text(val.get("tag"), 100)
    if kind == "tickets" and val.get("customer"):
        db.get("customers", val["customer"])
    if kind == "sources":
        val.setdefault("verified", False)
        check(val["url"].startswith("https://"), "URL nguồn phải là HTTPS")
        text(val["text"], 6000)
        val["accessed"] = day()
    for f in ["date", "published"]:
        if val.get(f):
            date.fromisoformat(val[f])
    for f in ["consent", "verified", "negative", "checkout_error", "maintenance"]:
        if f in val:
            check(type(val[f]) is bool, "Cần kiểu đúng/sai")
    if kind == "ads":
        for field in ("budget", "spend", "clicks", "views", "orders", "revenue"):
            if field in val:
                val[field] = num(val[field])
    if kind == "webstats":
        for field in ("visits", "carts"):
            if field in val:
                val[field] = num(val[field])
        db.get("products", val["sku"])
        text(val["source"])
        val["views"] = num(val["views"])
        val["purchases"] = num(val["purchases"])
    if kind == "printers":
        val["change_minutes"] = num(val.get("change_minutes", 0), 0, 10080)
        if "allowed" in val:
            text(val["allowed"], 160, True)
        if "kw" in val:
            dec(val["kw"])
        val.setdefault("maintenance", False)
    if kind == "customers":
        val.setdefault("consent", False)
    if kind == "expenses":
        val["amount"] = num(val["amount"], 1)
        text(val["proof"])
        text(val["category"])
        date.fromisoformat(val["date"])
    return db.put(kind, val, project=project)


def assistant(db, d):
    q = text(d["question"], 1000)
    s = norm(q)
    period = (
        "month" if "thang" in s else "yesterday" if "hom qua" in s else "week" if "tuan" in s else "today"
    )
    m = shop.report(db, {"period": period})
    team = 77
    template = "TinyPop • Tăng trưởng"
    if "tang gia" in s or "giam gia" in s or "hoan von" in s:
        team = 87
        template = "TinyPop • Tài chính"
        options = [
            p
            for p in db.all("products")
            if norm(p["name"]) in s or norm(p["id"]) in s or norm(p["category"]) in s
        ]
        delta = re.search(r"(?:them|di|khoang|gia)\s*([0-9][0-9.]*)", s)
        ans = "Cần mã sản phẩm, giá hiện tại và mức điều chỉnh. Với máy mới, cần vốn đầu tư, giờ chạy thực tế và lãi mỗi sản phẩm."
        if len(options) == 1:
            prod = options[0]
            base = shop.price_data(db, prod)
            if "hoan von" in s and base.get("payback_days"):
                ans = {
                    "Số ngày hoàn vốn ước tính": base["payback_days"],
                    "Công thức": "Vốn / (lãi đơn vị × số đạt mỗi ngày). Giả định bán hết, chưa trừ chi phí cố định khác.",
                }
            elif delta and prod["price"] and base["unit"] is not None and "hoan von" not in s:
                price = prod["price"] + (-1 if "giam" in s else 1) * num(delta[1].replace(".", ""))
                check(price > 0, "Giá dự kiến phải dương")
                scenario = shop.price_data(db, dict(prod, price=price))
                ans = {
                    "Giá cũ": prod["price"],
                    "Giá thử": price,
                    "Lãi cũ / chiếc": base["profit"],
                    "Lãi thử / chiếc": scenario["profit"],
                    "Công thức": "Giá × (1 − tỷ lệ phí) − giá vốn. Chưa giả định nhu cầu.",
                }
    elif "tre" in s and "don" in s:
        team = 82
        ans = {"Đơn đến hạn chưa hoàn thành": m["operations"]["late"]}
    elif "nhap them" in s:
        team = 83
        ans = {
            "Đề xuất bổ sung": [
                r["payload"]
                for r in db.all("requests")
                if r["kind"] == "purchase" and r["state"] == "pending"
            ]
        }
    elif any(k in s for k in ["nhua", "nguyen lieu", "ton kho", "chi phi san xuat"]):
        team = 83
        template = "TinyPop • Chất lượng"
        match = re.search(r"(?:in|xuat)\s*(\d+)", s)
        candidates = [
            p
            for p in db.all("products")
            if norm(p["name"]) in s or norm(p["id"]) in s or norm(p["category"]) in s
        ]
        prod = candidates[0] if len(candidates) == 1 else None
        if match and prod:
            qty = num(match[1], 1, 100000)
            cost = shop.price_data(db, prod)["unit"]
            ans = (
                {
                    "Cần": shop.needs(prod, qty),
                    "Thiếu": shop.shortage(db, prod["id"], qty),
                    "Giá vốn ước tính": None if cost == None else qty * cost,
                    "SKU": prod["id"],
                }
                if prod["bom"]
                else "Chưa có định mức BOM"
            )
        elif match:
            ans = {"Cần chọn một SKU cụ thể": [x["id"] for x in candidates]}
        else:
            ans = {
                x["name"]: shop.balance(db, x["id"])["available"]
                for x in db.all("materials")
                if all(y not in s or y in norm(dump(x)) for y in ("petg", "pla", "trang", "den", "do "))
            }
    elif "duyet" in s:
        ans = {
            "Đề nghị": m["purchase"],
            "Task": [x["title"] for x in db.all("tasks") if x["status"] == "WAITING_CEO"],
        }
    elif "website" in s or "thieu hinh" in s:
        team = 79
        template = "TinyPop • Cải tiến website"
        ans = {
            "Thiếu hình": [x["name"] for x in db.all("products") if not x["images"]],
            "Sự cố": [x["title"] for x in db.all("alerts") if x["rule"] in ("checkout", "conversion")],
        }
    elif "can in" in s or "tre" in s:
        team = 84
        ans = [
            (x["sku"], x["qty"], x["deadline"])
            for x in db.all("production")
            if x["state"] not in ("done", "cancelled")
        ]
    elif "ban chay" in s or "dang lo" in s:
        team = 86
        ans = {
            k: v
            for k, v in m["ranking"].items()
            if "dang lo" not in s or v["cogs"] != None and v["revenue"] < v["cogs"]
        }
    elif any(x in s for x in ("loi", "lai", "bao cao", "bao nhieu tien", "doanh thu", "ban duoc")):
        team = 87
        ans = {
            k: m[k]
            for k in (
                "start",
                "end",
                "revenue",
                "orders",
                "cogs",
                "profit",
                "margin",
                "received",
                "formula",
                "source",
            )
        }
        template = "TinyPop • Tài chính"
    else:
        template = flow.pick("TinyPop " + q)
        team = flow.blueprint(template)[0]["agent"]
        ans = "Có thể tạo dự án để phân tích yêu cầu này. Cần dữ liệu chi phí và sản lượng cho dự báo."
    return dict(
        question=q,
        answer=ans or "Chưa đủ dữ liệu trong phạm vi này",
        agent=team,
        template=template,
        at=now(),
        source="Sổ TinyPop nội bộ",
    )


def dispatch(db, op, d):
    if op == "report":
        return shop.report(db, d)
    if op == "cost":
        return shop.cost(d)
    if op == "assistant":
        return assistant(db, d)
    if op == "search":
        words = re.findall(r"\w+", text(d["query"], 120))
        check(words, "Nhập từ khóa")
        project = d.get("project", "")
        if project:
            db.get("projects", project)
        return [
            dict(x)
            for x in db.q(
                "SELECT kind,id,snippet(search_index,4,'[',']','…',25) AS excerpt FROM search_index WHERE space=? AND project=? AND search_index MATCH ? LIMIT 30",
                project,
                " AND ".join('"' + w + '"' for w in words),
            )
        ]
    if op == "history":
        db.ceo()
        return [
            json.loads(x[0])
            for x in db.q(
                "SELECT body FROM changes WHERE space=? AND kind=? AND id=? ORDER BY version DESC LIMIT 50",
                d["kind"],
                d["id"],
            )
        ]
    check(db.role != "viewer", "Tài khoản chỉ đọc", 403)
    if op == "record":
        return create_record(db, d)
    if op == "action":
        return flow.action(db, d)
    if op == "order":
        return shop.order(db, d)
    if op == "step":
        return shop.step(db, d)
    if op == "batch":
        return shop.batch(db, d)
    if op == "decide":
        return shop.decide(db, d)
    if op == "contribute":
        return meeting_input(db, d)
    if op == "report.save":
        x = db.put(
            "reports", dict(title="Báo cáo TinyPop · " + day(), summary=shop.report(db, d), agent=77)
        )
        db.note(x["title"], x["id"])
        return x
    if op == "task.support":
        db.ceo()
        p = db.get("projects", d["project"])
        check(p["state"] == "active", "Dự án chưa mở")
        role = flow.agents(db)[str(d["agent"])]
        node = dict(
            key="support",
            agent=role["id"],
            type="AI Agent",
            deps=[],
            title=text(d["title"], 150),
            expected=text(d["body"], 500),
        )
        new = flow.add_task(db, p, node, {"support": uid()}, True)
        db.put(
            "messages",
            dict(
                title=node["title"],
                body=node["expected"],
                task=new["id"],
                agent=role["id"],
                by=db.actor,
                channel="support",
            ),
            project=p["id"],
        )
        flow.advance(db, p)
        return new
    db.ceo()
    if op == "remember":
        t = db.get("tasks", d["task"])
        p = db.get("projects", t["project"])
        check(t["feedback"], "Chưa có góp ý")
        return create_record(
            db,
            dict(
                kind="memory",
                scope="lesson",
                title=t["title"][:200],
                text=text(d["text"], 1800),
                project=p["id"],
                source="CEO · " + t["id"] + " · v" + str(t["version"]),
                verified=True,
            ),
        )
    if op == "draft.posts":
        return editorial.queue_posts(db, d)
    if op == "discuss":
        return discuss(db, d)
    if op == "exchange":
        from .exchange import configure

        return configure(db, d)
    if op == "rule":
        from .automation import configure

        return configure(db, d)
    if op == "schedule.all":
        from .production import replan

        return replan(db)
    if op == "schedule.priority":
        job = db.get("production", d["id"])
        check(
            job["state"] in ("printer", "input", "materials", "scheduled"),
            "Không đổi ưu tiên sau khi bắt đầu",
        )
        db.put("production", dict(job, priority=num(d["priority"], 1, 5)))
        from .production import replan

        return replan(db)
    if op == "config":
        return settings(db, d)
    if op == "policy":
        p = db.get("projects", d["id"])
        check(
            p["mode"] == "auto" and p["state"] in ("active", "paused"),
            "Chỉ đặt trước cho dự án tự động đang mở",
        )
        if d.get("revoke"):
            return db.put("projects", dict(p, policy=None))
        task = db.get("tasks", d["task"])
        check(
            task["project"] == p["id"]
            and not task["final"]
            and task["node"]["type"]
            in (
                "AI Agent",
                "Generate Content",
                "Research",
                "Create Document",
                "Create Spreadsheet",
                "Create Presentation",
            )
            and task["status"] in ("READY", "PLANNED", "WAITING_DEPENDENCY", "IN_PROGRESS"),
            "Chỉ ủy quyền bước nội bộ chưa qua kiểm, không áp dụng cho bước cuối",
        )
        deadline = date.fromisoformat(d["until"]).isoformat()
        check(deadline >= day(), "Thời hạn phải từ hôm nay")
        policy = dict(
            task=task["id"],
            agent=task["assigned_agent"],
            version=task["version"],
            kind=task["node"]["type"],
            until=deadline,
            max_vnd=num(d["max_vnd"]),
            by=db.actor,
        )
        return db.put("projects", dict(p, policy=policy))
    if op == "plan":
        return flow.plan(db, d)
    if op == "workflow":
        flow.validate(db, d["nodes"])
        return db.put(
            "workflows", dict(name=text(d["name"]), nodes=d["nodes"]), key(d["id"]) if d.get("id") else None
        )
    if op == "department":
        name = text(d["name"], 100)
        check(not any(norm(z["name"]) == norm(name) for z in flow.departments(db)), "Đã có phòng")
        return db.put(
            "departments",
            dict(
                name=name, workflow=[text(d["workflow"], 800)], outputs=[text(d["outputs"], 800)], roles=[]
            ),
            str(len(flow.departments(db)) + 1),
        )
    if op == "agent":
        a = flow.ROLES[str(d["base"])]
        department = num(d.get("department", a["department"]), 1, len(flow.departments(db)))
        check(
            department == a["department"] or (a["department"] != 21 and department != 21),
            "Vai trò có dữ liệu kinh doanh cần ở riêng TinyPop",
        )
        prompt = (
            "Bạn là "
            + text(d["name"], 60)
            + ", "
            + text(d["title"])
            + ". "
            + text(d["skill"], 1200)
            + "\n"
            + a["prompt"].split("Viết tiếng Việt.")[-1]
            + " Viết tiếng Việt."
        )
        return db.put(
            "agents",
            dict(
                a,
                id=uid(),
                department=department,
                name=d["name"],
                title=d["title"],
                skill=d["skill"],
                prompt=prompt,
            ),
        )
    if op == "product":
        return shop.product(db, d)
    if op == "material":
        k = key(d["sku"])
        shop.unique(db, k)
        check(d["group"] in shop.GROUPS, "Nhóm kho không hợp lệ")
        x = db.put(
            "materials",
            dict(
                name=text(d["name"]),
                group=d["group"],
                unit_cost=num(d["unit_cost"]),
                minimum=num(d.get("minimum", 0)),
                spec=d.get("spec", {}),
                initial=num(d.get("stock", 0)),
            ),
            k,
        )
        shop.move(db, k, x["initial"], "initial")
        return x
    if op == "material.price":
        m = db.get("materials", d["sku"])
        return db.put("materials", dict(m, unit_cost=num(d["price"])))
    if op == "stock":
        sku = key(d["sku"])
        check(db.get("products", sku, False) or db.get("materials", sku, False), "Sai SKU")
        return shop.move(
            db,
            sku,
            num(d.get("delta", 0), -(10**10)),
            text(d["proof"]),
            locked=num(d.get("locked", 0), -(10**10)),
        )
    if op == "printer":
        p = db.get("printers", d["id"])
        check(not p.get("current"), "Máy đang bận")
        updated = db.put("printers", dict(p, maintenance=bool(d["maintenance"]), proof=text(d["proof"])))
        from .production import replan

        replan(db)
        return updated
    if op == "promotion":
        return shop.request(db, "promotion", uid(), dict(name=text(d["name"]), terms=text(d["terms"], 700)))
    if op == "resolve":
        a = db.get("alerts", d["id"])
        return db.put("alerts", dict(a, resolved=True, time=clock(), reason=text(d["reason"], 500)))
    if op == "receive":
        return shop.receive(db, d)
    if op == "reconcile":
        return shop.reconcile(db)
    if op == "watch":
        return shop.watch(db)
    if op == "sync":
        return bridge.incoming(db, d)
    if op == "connect":
        x = connector(d["name"])
        return db.put("integrations", x, digest(x["name"].encode())[:16])
    if op == "meeting":
        return meeting(db, d)
    if op == "notify.read":
        x = db.get("notifications", d["id"])
        return db.put("notifications", dict(x, seen=True))
    if op == "seed":
        return seed(db)
    raise Problem("Không hỗ trợ yêu cầu này", 404)


def meeting(db, d):
    p = db.get("projects", d["project"])
    check(p["state"] == "active" and d["type"] in flow.MEETINGS, "Cần dự án đang chạy")
    attendees = list(dict.fromkeys(d["attendees"]))
    check(1 <= len(attendees) <= 8, "Chọn 1–8 người")
    roster = flow.agents(db)
    check(all(str(i) in roster for i in attendees), "Không rõ nhân viên")
    objective = text(d["objective"], 350)
    m = db.put(
        "meetings",
        dict(
            title=d["type"],
            objective=objective,
            attendees=attendees,
            chair=p["manager"],
            wait_ceo=d.get("wait_ceo") is True,
            turn_limit=num(d.get("limit", 14), len(attendees) + 1, 30),
            cost_limit=num(d.get("budget", 0)),
            deadline=p["deadline"],
            tasks=[],
        ),
        project=p["id"],
    )
    seq = []
    for i, a in enumerate(attendees + [p["manager"]]):
        seq.append(
            dict(
                agent=a,
                type="AI Agent",
                key="m" + str(i),
                chair_wait=i == len(attendees) and m["wait_ceo"],
                title=d["type"] + " · " + roster[str(a)]["title"],
                expected=(
                    "Biên bản, kết luận, người làm, hạn, điểm cần duyệt. "
                    if i == len(attendees)
                    else "Nêu ý kiến theo chuyên môn, phản biện ý trước. "
                )
                + objective,
                deps=["m" + str(i - 1)] if i else [],
            )
        )
    mapping = {n["key"]: uid() for n in seq}
    for n in seq:
        t = flow.add_task(db, p, n, mapping, n == seq[-1])
        m["tasks"].append(t["id"])
    flow.advance(db, p)
    return db.put("meetings", m)


def meeting_input(db, d):
    db.ceo()
    m = db.get("meetings", d["id"])
    p = db.get("projects", m["project"])
    end = db.get("tasks", m["tasks"][-1])
    check(p["state"] == "active" and end["status"] not in ("COMPLETED", "WAITING_CEO"), "Đã kết luận")
    check(len(m["tasks"]) + len(m["attendees"]) <= m["turn_limit"], "Đã hết lượt họp")
    end.pop("confirmation", None)
    msg = text(d["body"], 380)
    db.put(
        "messages",
        dict(title="Góp ý CEO", body=msg, task=end["id"], channel=m["id"], agent="CEO"),
        project=p["id"],
    )
    for a in m["attendees"]:
        n = dict(
            agent=a,
            type="AI Agent",
            key=uid(),
            title="Phản biện góp ý CEO",
            expected="Phản hồi và phản biện ý kiến này: " + msg,
            deps=end["dependencies"],
        )
        mapping = {dep: dep for dep in end["dependencies"]}
        mapping[n["key"]] = uid()
        t = flow.add_task(db, p, n, mapping)
        end["dependencies"] = [t["id"]]
        m["tasks"].insert(-1, t["id"])
    db.put("tasks", end)
    flow.invalidate(db, p, [end["id"]], msg)
    return db.put("meetings", m)


def seed(db):
    check(db.s.endswith(".demo"), "Chỉ tạo trong DEMO", 403)
    if db.get("clients", "demo", False):
        return {"state": "Đã tạo DEMO"}
    db.put("clients", dict(name="DEMO · kiểm thử"), "demo")
    for name, plan, brief in [
        (
            "HONOR X9e Pro",
            "Community Seeding",
            "200 bài, ba phase 04–18/12, 19–21/12 và 22–31/12/2026. Không dùng Creator.",
        ),
        (
            "HONOR PAD",
            "Content Marketing",
            "40 bài X7b, 60 bài X9b Max. 10 ngày triển khai và 5 ngày theo dõi.",
        ),
        (
            "LENOVO",
            "Creative Design",
            "Kiểm tra hình dáng sản phẩm, đa bối cảnh, quyền sử dụng và trùng ảnh.",
        ),
        (
            "DREAME",
            "Content Marketing",
            "Dưới 180 từ mỗi bài. 3–5 câu thảo luận. Chỉ dùng trải nghiệm được cung cấp.",
        ),
        ("XƯỞNG BÉ XÍU", "Video Production", "Cần footage, địa điểm, USP, storyboard, phụ đề và CTA."),
        (
            "TinyPop",
            "TinyPop • Ra mắt sản phẩm",
            "Clicker matcha chasen. Header card, tem tròn, thiệp cảm ơn. Beige, trắng và đỏ rượu.",
        ),
    ]:
        p = flow.plan(
            db,
            dict(
                title="DEMO · " + name,
                brief=brief,
                template=plan,
                client="" if name == "TinyPop" else "demo",
            ),
        )
        flow.action(db, dict(op="pause", id=p["id"]))
        if not name.startswith("HONOR"):
            continue
        entries = []
        for i in range(200 if name.endswith("Pro") else 100):
            if name.endswith("Pro"):
                model = name
                offset = i * 28 // 200
                phase = 1 if offset < 15 else 2 if offset < 18 else 3
            else:
                model = "X7b" if i % 10 < 4 else "X9b Max"
                offset = i // 10
                phase = 1
            item = dict(
                title="DEMO · " + model + " · " + str(i + 1),
                phase=phase,
                date=str(date(2026, 12, 4) + timedelta(days=offset)),
                angle=["Hỏi đáp", "Cách dùng", "So sánh có nguồn", "Nhu cầu thực tế", "Bảo quản"][i % 5],
                platform="Cộng đồng",
                status="planned",
                model=model,
            )
            db.put("content", item, project=p["id"])
            entries.append(item)
        if name.endswith("PAD"):
            for i in range(10, 15):
                entries.append(
                    dict(
                        title="DEMO · Theo dõi",
                        date=str(date(2026, 12, 4) + timedelta(days=i)),
                        status="monitor",
                    )
                )
        files.put(
            db,
            "DEMO-" + name + ".xlsx",
            editorial.package(db, p["id"], entries),
            p["id"],
            True,
            "DEMO",
            internal=True,
        )
    return {"projects": 6, "slots": 300}


def snapshot(db):
    data = {k: db.all(k) for k in KINDS if k in SAFE or db.role != "viewer"}
    jobs = {t["id"]: t for t in data["tasks"]}
    for entry in data.get("content", []):
        if entry.get("task") in jobs:
            task = jobs[entry["task"]]
            entry["work_state"] = task["status"]
            if entry.get("version") and entry["version"] != task["version"]:
                entry["status"] = "superseded"
    for a in data["assets"]:
        a.pop("text", None)
    for k in ["materials", "products"]:
        for item in data.get(k, []):
            item.update(shop.balance(db, item["id"]))
            if k == "products":
                item["cost"] = shop.price_data(db, item)
    data["stock_movements"] = (
        [dict(x) for x in db.q("SELECT * FROM stock_movements WHERE space=? ORDER BY seq DESC LIMIT 500")]
        if db.role != "viewer"
        else []
    )
    data["workers"] = [
        dict(x) for x in db.c.execute("SELECT channel,MAX(seen) seen FROM workers GROUP BY channel")
    ]
    data["audit"] = (
        [dict(x) for x in db.q("SELECT * FROM audit_logs WHERE space=? ORDER BY seq DESC LIMIT 300")]
        if db.role == "ceo"
        else []
    )
    from .automation import rules
    from .exchange import status

    data["exchange"] = status(db) if db.role == "ceo" else {}
    data["rules"] = list(rules(db).values()) if db.role == "ceo" else []
    for item in data.get("handoffs", []):
        t = db.get("tasks", item["task"])
        item.update(
            status=t["status"], agent=t["assigned_agent"], progress=t["progress"], files=t["output_files"]
        )
    data["settings"] = db.settings()
    data["role"] = db.role
    data["demo"] = db.s.endswith(".demo")
    data["at"] = now()
    if db.role == "viewer":
        for k in list(data):
            if isinstance(data[k], list) and k not in ("projects", "tasks", "workers", "agents"):
                data[k] = []
        for k in ("projects", "tasks"):
            data[k] = [
                {
                    key: v
                    for key, v in row.items()
                    if key
                    in (
                        "id",
                        "title",
                        "state",
                        "project",
                        "progress",
                        "version",
                        "deadline",
                        "assigned_agent",
                        "status",
                        "template",
                        "start_date",
                    )
                }
                for row in data[k]
            ]
            for row in data[k]:
                row.update(blockers=[], dependencies=[], missing=[], brief="", budget=None)
    if db.role != "ceo":
        for x in data.get("customers", []):
            x["phone"] = "••••" + x.get("phone", "")[-3:]
    return data


def discuss(db, d):
    """Private internal messages. An explicit mention queues a real, reviewable task."""
    db.ceo()
    project = d.get("project", "")
    p = db.get("projects", project) if project else None
    channel = text(d.get("channel") or "chung", 80)
    check(all(m["id"] != channel for m in db.all("meetings")), "Hãy dùng luồng góp ý của cuộc họp")
    body = text(d["body"], 1800)
    parent = d.get("reply")
    if parent:
        prev = db.get("messages", parent)
        check(prev["project"] == project and prev["channel"] == channel, "Sai luồng trao đổi")
    task = d.get("task")
    if task:
        check(project and db.get("tasks", task)["project"] == project, "Sai dự án", 403)
    assets = d.get("files") or []
    check(isinstance(assets, list) and len(assets) <= 5, "Gắn tối đa 5 tệp")
    for k in assets:
        check(project and db.get("assets", k)["project"] == project, "Tệp khác dự án", 403)
    target = d.get("mention")
    if channel.startswith("dm-"):
        check(channel == "dm-" + str(target), "Cần đúng người nhận")
    if target:
        role = flow.agents(db).get(str(target))
        check(role and p and p["state"] == "active", "Chọn dự án đang chạy để giao cho AI")
        check(p["tiny"] or role["department"] != 21, "Cần dự án TinyPop")
        target = role["id"]
    msg = db.put(
        "messages",
        dict(
            title="Trao đổi · CEO",
            body=body,
            by=db.actor,
            agent="CEO",
            channel=channel,
            task=task,
            files=assets,
            reply=parent,
            mention=target,
        ),
        project=project,
    )
    if target:
        n = dict(
            key="message",
            agent=target,
            type="AI Agent",
            deps=[],
            title="Phản hồi · " + body[:80],
            expected="Trả lời ý kiến CEO, nêu căn cứ, rủi ro và bước tiếp theo. " + body,
            message=msg["id"],
            channel=channel,
            priority="high",
        )
        t = flow.add_task(db, p, n, {"message": uid()})
        msg = db.put("messages", dict(msg, answer=t["id"]))
        flow.advance(db, p)
    return msg
