"""Event-driven, tenant- and project-scoped agency work."""

from .core import *
from . import shop
from collections import Counter

ORG = json.loads((ROOT / "agency/roles.json").read_text())
ROLES = ORG["agents"]
DEPTS = ORG["departments"]
PLANS = {
    "Product Launch Campaign": [5, 7, [10, 12], 14, 17, [23, 27, 24], 37, 64],
    "Social Media Always-on": [5, 16, 21, [38, 39, 40, 41], 37],
    "Content Marketing": [5, 14, 21, [22, 23], 68],
    "Community Management": [5, 44, 42, 45],
    "Community Seeding": [5, 44, 43, 23, 45],
    "Livestream Product Launch": [5, 17, 53, [24, 54], 52],
    "Event Marketing": [5, 52, [24, 53], 54],
    "KOL/KOC Campaign": [5, 47, 46, 48, 71],
    "Branding": [5, 11, 15, 17, 18],
    "Creative Design": [5, 17, 18, 27],
    "Video Production": [5, 31, 24, 32, 33, 34],
    "Short-form Video": [24, 32, 34],
    "Website Development": [55, 30, [56, 57], 59],
    "E-commerce": [5, 14, 55, [30, 56, 57], 59, 64],
    "3D Product Development": [60, 61, 62, 72, 63],
    "Packaging Design": [18, 63, 27],
    "Market Research": [10, [11, 12, 13], 14],
    "Competitor Analysis": [12, 10, 14],
    "Campaign Reporting": [64, 66, 65],
    "Full-service Marketing Agency": [1, 5, 7, [10, 11, 12], 14, 17, [23, 27, 24], 37, 64, 2],
    "TinyPop • Ra mắt sản phẩm": [
        77,
        80,
        [10, 12],
        60,
        61,
        62,
        87,
        86,
        "Approval",
        84,
        "Wait",
        67,
        60,
        [63, 27, 23],
        89,
        79,
        31,
        34,
        37,
        71,
        67,
        "Approval",
        "API Action",
        "Schedule",
        91,
    ],
    "TinyPop • Tăng trưởng": [77, [14, 88], 37, 49],
    "TinyPop • Cải tiến website": [79, 55, 30, [56, 57], 59],
    "TinyPop • Chất lượng": [77, 60, 62, 67],
    "TinyPop • Tài chính": [77, 87, 71, 64],
    "TinyPop • Phản hồi tiêu cực": [85, 42, 67],
    "TinyPop • Bao bì": [77, 17, 63, 27],
    "TinyPop • Video": [77, 24, 32, 34],
    "TinyPop • Ý tưởng sản phẩm": [77, 10, 60, 72],
    "TinyPop • Hình ảnh": [77, 27, 29],
    "TinyPop • Đối thủ": [77, 12, 14],
    "TinyPop • Lịch nội dung": [77, 21, 23, 37],
}
TYPES = "Start|Receive Brief|Read Document|AI Agent|Research|Generate Content|Generate Image|Process Video|Create Spreadsheet|Create Document|Create Presentation|Condition|Parallel|Merge|Wait|Review|Approval|Revision|Notification|API Action|Schedule|Export|End|CAD".split(
    "|"
)
MEETINGS = [
    "Project Kickoff",
    "Brainstorming",
    "Creative Review",
    "Daily Standup",
    "Weekly Review",
    "Problem Solving",
    "Post Campaign Review",
]


def pick(s):
    s = norm(s)
    tests = [
        ("clicker|ra mat san pham|mau in|matcha", "Ra mắt sản phẩm"),
        ("website|checkout|gio hang", "Cải tiến website"),
        ("bao bi|tem tron", "Bao bì"),
        ("video|quay|dung phim", "Video"),
        ("in loi|chat luong", "Chất lượng"),
        ("doanh so|tang truong", "Tăng trưởng"),
        ("doi thu", "Đối thủ"),
        ("tai chinh|loi nhuan", "Tài chính"),
        ("khieu nai", "Phản hồi tiêu cực"),
        ("y tuong", "Ý tưởng sản phẩm"),
        ("hinh anh", "Hình ảnh"),
        ("content|lich dang", "Lịch nội dung"),
    ]
    if "tinypop" in s:
        return next(
            ("TinyPop • " + name for pattern, name in tests if re.search(pattern, s)),
            "TinyPop • Tăng trưởng",
        )
    for pattern, name in [
        ("seeding", "Community Seeding"),
        ("livestream", "Livestream Product Launch"),
        ("bao bi", "Packaging Design"),
        ("su kien", "Event Marketing"),
        ("video|quay dung", "Video Production"),
        ("3d|in thu", "3D Product Development"),
        ("thiet ke|poster", "Creative Design"),
        ("website|phan mem", "Website Development"),
        ("thi truong", "Market Research"),
        ("doi thu", "Competitor Analysis"),
        ("kol|koc", "KOL/KOC Campaign"),
        ("mang xa hoi", "Social Media Always-on"),
        ("ra mat", "Product Launch Campaign"),
        ("bao cao", "Campaign Reporting"),
    ]:
        if re.search(pattern, s):
            return name
    return "Content Marketing"


def blueprint(name):
    result = []
    prev = []
    for step in PLANS[name]:
        ids = []
        for raw in step if isinstance(step, list) else [step]:
            agent = raw if isinstance(raw, int) else 7
            role = ROLES[str(agent)]
            typ = (
                {
                    27: "Generate Image",
                    34: "Process Video",
                    61: "CAD",
                    65: "Create Spreadsheet",
                    10: "Research",
                    23: "Generate Content",
                }.get(agent, "AI Agent")
                if isinstance(raw, int)
                else raw
            )
            title = (
                role["title"]
                if isinstance(raw, int)
                else {
                    "Wait": "Chờ xác nhận bản in thật",
                    "Approval": "Duyệt mẫu, giá và ngân sách",
                    "API Action": "Chờ cấp quyền xuất bản",
                    "Schedule": "Theo dõi các mốc 7, 14, 30 ngày",
                }.get(raw, raw)
            )
            tag = "n" + str(len(result) + 1)
            result.append(
                dict(
                    key=tag,
                    agent=agent,
                    type=typ,
                    title=title,
                    deps=prev.copy(),
                    expected=role["skill"][:180] if isinstance(raw, int) else title,
                )
            )
            ids.append(tag)
        prev = ids
    return result


def departments(db):
    return DEPTS + [{**x, "id": int(x["id"])} for x in db.all("departments")]


def agents(db):
    return {**ROLES, **{x["id"]: x for x in db.all("agents")}}


def validate(db, nodes):
    check(isinstance(nodes, list) and 0 < len(nodes) <= 100, "Workflow cần 1–100 bước")
    listing = agents(db)
    ids = set()
    for n in nodes:
        check(
            not any(k in n for k in ("message", "channel", "chair_wait", "slot")),
            "Không thể giả lập cuộc trao đổi",
        )
        tag = key(n["key"])
        check(tag not in ids, "Trùng mã bước")
        ids.add(tag)
        check(
            n.get("type") in TYPES and str(n.get("agent")) in listing,
            "Loại bước hoặc nhân viên không tồn tại",
        )
        n["agent"] = listing[str(n["agent"])]["id"]
        if "reviewer" in n and str(n["reviewer"]) in listing:
            n["reviewer"] = listing[str(n["reviewer"])]["id"]
        check(
            not n.get("execute") and not n.get("external"), "Hành động ngoài hệ thống cần quyền riêng", 403
        )
        check(
            n.get("reviewer", 67) != n["agent"] or str(n["agent"]) == "67" and "reviewer" not in n,
            "Không thể tự duyệt",
        )
        if "reviewer" in n:
            check(
                str(n["reviewer"]) in listing and str(n["reviewer"]) != str(n["agent"]), "Sai người duyệt"
            )
        text(n.get("title"), 200)
        text(n.get("expected"), 500)
        check(isinstance(n.get("deps"), list), "Thiếu danh sách phụ thuộc")
        if n["type"] == "Condition":
            text(n.get("contains"), 120)
        if n["type"] == "Schedule":
            datetime.fromisoformat(n.get("until") or now())
        num(n.get("cost", 0))
        if "retries" in n:
            n["retries"] = num(n["retries"], 0, 6)
    check(all(set(n["deps"]) <= ids for n in nodes), "Thiếu dependency")
    done = set()
    while done != ids:
        new = {n["key"] for n in nodes if set(n["deps"]) <= done} - done
        check(new, "Phát hiện vòng lặp")
        done |= new
    return nodes


def reviewer(agent):
    return 68 if str(agent) == "67" else 67


def add_task(db, p, n, mapping, final=False):
    role = agents(db)[str(n["agent"])]
    check(p["tiny"] or role["department"] != 21, "Cần dự án nội bộ TinyPop", 403)
    k = mapping[n["key"]]
    deadline = n.get("deadline") or p["deadline"]
    if deadline:
        date.fromisoformat(deadline)
    qc = n.get("reviewer", reviewer(n["agent"]))
    deps = [mapping[i] for i in n["deps"]]
    gate = (
        p["mode"] == "manual"
        or final
        or n["type"] in ("Approval", "API Action")
        or n["agent"] in (14, 17, 71, 86, 87)
        or (p["mode"] == "semi" and n["type"] in ("Review", "Revision"))
    )
    t = dict(
        id=k,
        task_id=k,
        project_id=p["id"],
        client_id=p["client"],
        title=n["title"],
        description=n["expected"],
        objective=p["brief"],
        department=role["department"],
        assigned_agent=role["id"],
        collaborators=n.get("collaborators", []),
        reviewer=qc,
        approver="CEO" if gate else "PM",
        priority=n.get("priority", "normal"),
        input_assets=p["assets"],
        input_requirements=n.get("requires", []),
        dependencies=deps,
        instructions=[role["skill"], n.get("instruction", "")],
        expected_outputs=[n["expected"]],
        acceptance_criteria=["Đúng yêu cầu", "Có tệp mở được", "Thông tin có căn cứ", "Độc lập kiểm duyệt"],
        tools_allowed=role["tools"],
        start_date=day(),
        deadline=deadline,
        estimated_cost=num(n.get("cost", 0)),
        actual_cost=0,
        progress=0,
        status="PLANNED",
        quality_score=None,
        revision_count=0,
        max_revisions=p["rounds"],
        output_files=[],
        evidence=[],
        feedback=[],
        blockers=[],
        next_tasks=[],
        version=1,
        node=n,
        final=final,
    )
    return db.put("tasks", t, project=p["id"])


def plan(db, d):
    brief = text(d["brief"], 8000)
    brand = d.get("brand", "")
    client = d.get("client", "")
    if (
        not client
        and not brand
        and not d.get("tiny")
        and "tinypop" not in norm(brief)
        and not d.get("template", "").startswith("TinyPop")
    ):
        found = [c for c in db.all("clients") if len(c["name"]) >= 3 and norm(c["name"]) in norm(brief)]
        if len(found) == 1:
            client = found[0]["id"]
    if (
        not brand
        and not d.get("tiny")
        and "tinypop" not in norm(brief)
        and not d.get("template", "").startswith("TinyPop")
    ):
        matches = [
            x
            for x in db.all("brands")
            if norm(x["name"]) in norm(brief) and (not client or client == x["client"])
        ]
        if len(matches) == 1:
            brand = matches[0]["id"]
    if brand:
        b = db.get("brands", brand)
        check(not client or b["client"] == client, "Thương hiệu khác khách hàng", 403)
        client = b["client"]
    if client:
        db.get("clients", client)
    template = d.get("template") or pick(("TinyPop " if d.get("tiny") else "") + brief)
    tiny = template.startswith("TinyPop") or d.get("tiny") is True
    if tiny:
        check(not client and not brand, "TinyPop có phạm vi nội bộ riêng", 403)
    nodes = d.get("nodes") or (
        blueprint(template) if template in PLANS else db.get("workflows", template)["nodes"]
    )
    validate(db, nodes)
    check(
        tiny or not any(agents(db)[str(n["agent"])]["department"] == 21 for n in nodes),
        "Chỉ giao vai trò TinyPop trong dự án nội bộ",
        403,
    )
    settings = db.settings()
    deadline = d.get("deadline") or ""
    if not deadline:
        m = re.search(r"\b(\d{1,2})/(\d{1,2})/(20\d\d)\b", brief)
        if m:
            deadline = date(int(m[3]), int(m[2]), int(m[1])).isoformat()
    if deadline:
        date.fromisoformat(deadline)
    assets = d.get("assets", [])
    for a in assets:
        x = db.get("assets", a)
        check(
            not x["project"] and x.get("client", "") == client and x.get("brand", "") == brand,
            "Tệp không thuộc khách hàng này",
            403,
        )
    mode = d.get("mode") or settings["mode"]
    check(mode in ("semi", "manual", "auto"), "Chế độ không hợp lệ")
    budget = num(d.get("budget", 0))
    if "budget" not in d:
        hint = re.search(r"ngan sach\s*[:=]?\s*([0-9.]+)\s*(trieu|nghin|vnd|d|₫)\b", norm(brief))
        if hint:
            budget = num(hint[1].replace(".", "")) * {"trieu": 1000000, "nghin": 1000}.get(hint[2], 1)
    levels = {}
    while len(levels) < len(nodes):
        for n in nodes:
            if set(n["deps"]) <= levels.keys():
                levels[n["key"]] = 1 + max((levels[k] for k in n["deps"]), default=0)
    if deadline and deadline >= day():
        span = (date.fromisoformat(deadline) - date.fromisoformat(day())).days
        nodes = [
            dict(
                n,
                deadline=n.get("deadline")
                or str(
                    date.fromisoformat(day())
                    + timedelta(days=span * levels[n["key"]] // max(levels.values()))
                ),
            )
            for n in nodes
        ]
    missing = [
        label
        for label, v in [
            ("Khách hàng", client or tiny),
            ("Thương hiệu", brand or tiny),
            ("Hạn bàn giao", deadline),
            ("Ngân sách", budget),
        ]
        if not v
    ]
    p = db.put(
        "projects",
        dict(
            title=text(d.get("title") or brief[:75]),
            brief=brief,
            client=client,
            brand=brand,
            tiny=tiny,
            template=template,
            mode=mode,
            deadline=deadline,
            budget=budget,
            missing=missing,
            assets=assets,
            rounds=num(d.get("rounds", settings["rounds"]), 0, 8),
            state="active",
            manager=77 if tiny else 7,
        ),
    )
    for a in assets:
        db.put("assets", db.get("assets", a), project=p["id"])
    mapping = {n["key"]: uid() for n in nodes}
    for n in nodes:
        final = not any(n["key"] in other["deps"] for other in nodes)
        t = add_task(db, p, n, mapping, final)
        t["next_tasks"] = [mapping[o["key"]] for o in nodes if n["key"] in o["deps"]]
        db.put("tasks", t)
    db.put(
        "runs",
        dict(
            manager=p["manager"],
            stages=levels,
            departments=sorted({agents(db)[str(n["agent"])]["department"] for n in nodes}),
            estimated_vnd=sum(num(n.get("cost", 0)) for n in nodes)
            if all("cost" in n for n in nodes)
            else None,
            template=template,
            nodes=nodes,
            ids=mapping,
            scope=brief,
            missing=missing,
        ),
        project=p["id"],
    )
    db.note("Đã phân công " + str(len(nodes)) + " việc · " + p["title"], p["id"], p["id"])
    advance(db, p)
    return p


def invalidate(db, p, roots, why, brief=None):
    tasks = db.all("tasks", p["id"])
    affected = set(roots)
    check(affected and affected <= {t["id"] for t in tasks}, "Task không thuộc dự án")
    for _ in tasks:
        affected.update(t["id"] for t in tasks if set(t["dependencies"]) & affected)
    for t in tasks:
        if t["id"] not in affected:
            continue
        db.q("DELETE FROM queue WHERE space=? AND task=?", t["id"])
        if t["node"].get("slot"):
            post = db.get("content", t["node"]["slot"])
            db.put("content", dict(post, status="queued", version=t["version"] + 1, body="", discussion=[]))
        if brief:
            t.pop("confirmation", None)
        t["feedback"].append(why)
        t.update(
            status="PLANNED",
            progress=0,
            version=t["version"] + 1,
            output_files=[],
            evidence=[],
            blockers=[],
            quality_score=None,
            revision_count=0,
        )
        if brief:
            t["objective"] = brief
        db.put("tasks", t)
    if p["state"] == "completed":
        p = db.put("projects", dict(p, state="active"))
    advance(db, p)
    return sorted(affected)


def advance(db, p):
    if p["state"] != "active":
        return
    tasks = db.all("tasks", p["id"])
    complete = {t["id"] for t in tasks if t["status"] == "COMPLETED"}
    if len(complete) == len(tasks) and tasks:
        db.put("projects", dict(p, state="completed"))
        db.note("Đủ bàn giao · " + p["title"], p["id"], p["id"])
        rolls = []
        for dep in sorted({t["department"] for t in tasks}):
            group = [t for t in tasks if t["department"] == dep]
            dept = next(d for d in departments(db) if d["id"] == dep)
            summary = [
                dict(
                    title=t["title"],
                    files=t["output_files"],
                    score=t["quality_score"],
                    agent=t["assigned_agent"],
                    version=t["version"],
                    actual_vnd=t["actual_cost"],
                    approved_by=t["approver"],
                )
                for t in group
            ]
            r = db.put(
                "reports",
                dict(
                    title="Tổng hợp · " + dept["name"],
                    summary=summary,
                    department=dep,
                    source="Tổng hợp tự động từ các việc đã duyệt",
                ),
                project=p["id"],
            )
            rolls.append(
                dict(
                    department=dept["name"],
                    report=r["id"],
                    finished=len(group),
                    files=sum(len(t["output_files"]) for t in group),
                )
            )
        manager = db.put(
            "reports",
            dict(
                title="Dự án · " + p["title"],
                agent=p["manager"],
                summary=rolls,
                source="Tổng hợp tự động theo phòng",
            ),
            project=p["id"],
        )
        summary = dict(
            brief=p["brief"],
            manager=p["manager"],
            project_summary=manager["id"],
            completed=len(tasks),
            files=sum(r["files"] for r in rolls),
            revisions=sum(t["version"] - 1 for t in tasks),
            cost=sum(x["cost"] for x in db.all("usage", p["id"])),
            expenses=sum(x["amount"] for x in db.all("expenses", p["id"])),
            budget=p["budget"],
            departments=rolls,
        )
        db.put(
            "reports",
            dict(
                title="Tổng kết · " + p["title"],
                summary=summary,
                agent=2,
                source="Tổng hợp tự động cho CEO, cần duyệt thực tế trước khi sử dụng",
            ),
            project=p["id"],
        )
        return
    for t in tasks:
        if t["status"] not in ("PLANNED", "WAITING_DEPENDENCY", "REVISION_REQUIRED"):
            continue
        old = t["status"]
        n = t["node"]
        if set(t["dependencies"]) - complete:
            t["status"] = "WAITING_DEPENDENCY"
        elif n.get("chair_wait") and not t.get("confirmation"):
            t.update(status="WAITING_INPUT", blockers=["Chờ CEO cho phép chốt sau khi góp ý"])
        elif n["type"] == "API Action":
            t.update(status="BLOCKED", blockers=["Chưa cấp quyền hành động bên ngoài. Không gửi dữ liệu."])
        elif n["type"] == "Wait" and not t.get("confirmation"):
            t.update(status="WAITING_INPUT", blockers=["Cần bằng chứng xác nhận thực tế"])
        elif n["type"] == "Process Video" and not any(
            a.get("kind") == "video" and a.get("rights") for a in db.all("assets", p["id"])
        ):
            t.update(status="WAITING_INPUT", blockers=["Thiếu footage có quyền sử dụng"])
        elif n["type"] == "CAD" and not n.get("dimensions"):
            t.update(status="WAITING_INPUT", blockers=["Cần ba kích thước khối mẫu theo mm"])
        else:
            t.update(status="READY", blockers=[])
            channel = "media" if n["type"] in ("Process Video", "CAD") else "agency"
            due = clock()
            if n.get("until"):
                stamp = datetime.fromisoformat(n["until"])
                due = int((stamp if stamp.tzinfo else stamp.replace(tzinfo=TZ)).timestamp())
            db.q(
                "INSERT OR IGNORE INTO queue(space,task,channel,next,created) VALUES(?,?,?,?,?)",
                t["id"],
                channel,
                due,
                clock(),
            )
        if old != t["status"]:
            db.put("tasks", t)


def finish(db, t):
    from .files import verify

    check(
        t["quality_score"] >= 90 and t["output_files"] and all(verify(db, x) for x in t["output_files"]),
        "Bằng chứng không còn hợp lệ",
        409,
    )
    check(not t.get("blockers"), "Còn vấn đề chưa xử lý")
    t.update(status="COMPLETED", progress=100)
    t = db.put("tasks", t)
    if t["node"]["type"] == "Generate Content":
        for e in db.all("content", t["project"]):
            if e.get("task") == t["id"] and e.get("version") == t["version"]:
                db.put("content", dict(e, status="approved" if t["approver"] == "CEO" else "reviewed"))
    meetings = [m for m in db.all("meetings", t["project"]) if t["id"] in m["tasks"]]
    result = next(x for x in reversed(db.all("deliverables", t["project"])) if x["task"] == t["id"])
    message = dict(
        title="Bàn giao · " + t["title"],
        agent=t["assigned_agent"],
        task=t["id"],
        files=t["output_files"],
        body=result["body"][:3500],
        channel=meetings[0]["id"] if meetings else t["node"].get("channel", "chung"),
        reply=t["node"].get("message"),
    )
    db.put("messages", message, project=t["project"])
    if meetings and t["id"] == meetings[0]["tasks"][-1]:
        m = meetings[0]
        db.put("meetings", dict(m, minutes=result["id"], closed=now()))
        db.put(
            "reports",
            dict(
                title="Biên bản · " + m["title"],
                summary=result["body"],
                agent=m["chair"],
                meeting=m["id"],
                files=t["output_files"],
            ),
            project=t["project"],
        )
    advance(db, db.get("projects", t["project"]))


def action(db, d):
    db.ceo()
    op = d["op"]
    if op in ("pause", "resume", "cancel", "brief"):
        p = db.get("projects", d["id"])
        if op == "brief":
            check(p["state"] != "cancelled", "Dự án đã hủy")
            p = db.put("projects", dict(p, brief=text(d["brief"], 8000)))
            return invalidate(db, p, d["roots"], "CEO thay đổi brief", p["brief"])
        check(
            (op, p["state"])
            in [("pause", "active"), ("resume", "paused"), ("cancel", "active"), ("cancel", "paused")],
            "Không thể chuyển trạng thái",
        )
        p = db.put(
            "projects", dict(p, state={"pause": "paused", "resume": "active", "cancel": "cancelled"}[op])
        )
        for t in db.all("tasks", p["id"]):
            if t["status"] == "COMPLETED":
                continue
            if op == "cancel" or t["status"] in ("IN_PROGRESS", "REVISING", "READY", "IN_REVIEW"):
                db.q("DELETE FROM queue WHERE space=? AND task=?", t["id"])
                db.put("tasks", dict(t, status="CANCELLED" if op == "cancel" else "PLANNED"))
        advance(db, p)
        return p
    if op == "bulk":
        for k in d["ids"]:
            action(db, dict(op="approve", id=k, version=d["versions"][k]))
        return {"count": len(d["ids"])}
    t = db.get("tasks", d["id"])
    p = db.get("projects", t["project"])
    check(
        p["state"] != "cancelled" and (p["state"] == "active" or op in ("revise", "reassign")),
        "Dự án đang tạm dừng hoặc đã hủy",
    )
    why = text(d.get("reason", ""), 1800, True)
    if op == "approve":
        check(
            t["status"] == "WAITING_CEO" and ("version" not in d or d["version"] == t["version"]),
            "Cần tải lại và duyệt phiên bản mới nhất",
            409,
        )
        db.put(
            "approvals",
            dict(task=t["id"], version=t["version"], by=db.actor, reason=why, decision=op),
            project=p["id"],
        )
        finish(db, t)
    elif op == "reject":
        check(t["status"] == "WAITING_CEO", "Chỉ từ chối khi đang chờ duyệt")
        db.put("tasks", dict(t, status="BLOCKED", blockers=[text(why, 1800)]))
    elif op in ("revise", "reassign", "retry", "input"):
        if op == "reassign":
            a = agents(db)[str(d["agent"])]
            check(p["tiny"] or a["department"] != 21, "Cần dự án nội bộ TinyPop", 403)
            t["instructions"][0] = a["skill"]
            t["node"]["agent"] = a["id"]
            t.update(
                assigned_agent=a["id"],
                department=a["department"],
                tools_allowed=a["tools"],
                reviewer=reviewer(a["id"]),
            )
        if op == "input":
            if t["node"]["type"] == "Process Video":
                for k in ("scenes", "logo", "ratio", "cta"):
                    if k in d:
                        t["node"][k] = d[k]
            t["confirmation"] = text(why, 1800)
            if "dimensions" in d:
                t["node"]["dimensions"] = d["dimensions"]
        db.put("tasks", t)
        return invalidate(db, p, [t["id"]], why or "Chạy lại")
    elif op == "feedback":
        t["feedback"].append(text(why, 1800))
        db.put("tasks", t)
    else:
        raise Problem("Thao tác không hợp lệ")
    db.log("task." + op, t["id"], why)
    return db.get("tasks", t["id"])
