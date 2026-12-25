"""Start independently of the HTTP server. Run multiple processes for parallel branches."""

import argparse, signal, sys, time
from .core import *
from . import agent, flow, shop


def enqueue_limits(db, p, t):
    settings = db.settings()
    expense = db.all("expenses")
    paid = db.all("usage")
    used = sum(x["amount"] for x in expense if x["project"] == p["id"]) + sum(
        x["cost"] for x in paid if x["project"] == p["id"]
    )
    # Reserve planned spend for parallel leases within this write transaction.
    active = [
        db.get("tasks", r["task"])
        for r in db.q("SELECT task FROM queue WHERE space=? AND expires>? AND task<>?", clock(), t["id"])
    ]
    paid = paid + [
        dict(project=a["project"], agent=a["assigned_agent"], cost=a["estimated_cost"], created=now())
        for a in active
    ]
    used += sum(a["estimated_cost"] for a in active if a["project"] == p["id"])
    checks = [
        ("dự án", p["budget"], used),
        (
            "nhân viên",
            settings["agent_limit"],
            sum(x["cost"] for x in paid if x["agent"] == t["assigned_agent"]),
        ),
    ]
    for k, period in [("daily", day()), ("monthly", day()[:7])]:
        checks.append((k, settings[k], sum(x["cost"] for x in paid if x["created"].startswith(period))))
    for name, limit, value in checks:
        if limit and 10 * value >= 7 * limit:
            threshold = 100 if value >= limit else 90 if 10 * value >= 9 * limit else 70
            ident = digest(f"{p['id']}-{name}-{threshold}-{day()}".encode())[:24]
            if not db.get("notifications", ident, False):
                db.put(
                    "notifications",
                    dict(title=f"Ngân sách {name} · {threshold}%", ref=t["id"], seen=False),
                    ident,
                    p["id"],
                )
        if t["estimated_cost"] and value + t["estimated_cost"] > limit:
            return "Cần duyệt hạn mức " + name
    return ""


def claim(channel, worker):
    with store() as base:
        c = base.c
        c.execute("INSERT OR REPLACE INTO workers VALUES(?,?,?)", (worker, channel, clock()))
        candidates = c.execute(
            """SELECT q.* FROM queue q JOIN objects o ON q.space=o.space AND o.kind='tasks' AND q.task=o.id
              WHERE q.channel=? AND q.next<=? AND (q.lease IS NULL OR q.expires<?)
              ORDER BY CASE json_extract(o.body,'$.priority') WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'low' THEN 3 ELSE 2 END,
              coalesce(nullif(json_extract(o.body,'$.deadline'),''),'9999-12-31'),q.created,q.rowid""",
            (channel, clock(), clock()),
        ).fetchall()
        for row in candidates:
            db = Store(c, row["space"], "worker:" + worker)
            t = db.get("tasks", row["task"])
            p = db.get("projects", t["project"])
            if p["state"] != "active":
                continue
            lim = db.settings()
            if (
                db.q("SELECT COUNT(*) FROM queue WHERE space=? AND expires>?", (clock())).fetchone()[0]
                >= lim["parallel"]
            ):
                continue
            reason = enqueue_limits(db, p, t)
            if reason or row["retries"] > t["node"].get("retries", lim["retries"]):
                db.q("DELETE FROM queue WHERE space=? AND task=?", t["id"])
                db.put("tasks", dict(t, status="BLOCKED", blockers=[reason or "Đã hết số lần thử"]))
                db.note(reason or "Quá số lần thử", t["id"], p["id"])
                continue
            lease = uid()
            db.c.execute(
                "UPDATE queue SET lease=?,expires=?,retries=retries+1 WHERE space=? AND task=?",
                (lease, clock() + 2100, db.s, t["id"]),
            )
            t = db.put(
                "tasks", dict(t, status="REVISING" if t["revision_count"] else "IN_PROGRESS", progress=25)
            )
            db.log("tool.start", t["id"], t["node"]["type"])
            return db.s, t["id"], lease, agent.context(db, t)


def commit(space, k, lease, out, error=None):
    with store(space, "worker") as db:
        row = db.q("SELECT retries FROM queue WHERE space=? AND task=? AND lease=?", k, lease).fetchone()
        if not row:
            return False
        t = db.get("tasks", k)
        if error:
            for call in getattr(error, "calls", []):
                db.put("usage", dict(call, task=k), project=t["project"])
            retries = row["retries"]
            if isinstance(error, Problem):
                reason = error.desc[:500]
            else:
                reason = "Lỗi công cụ · " + type(error).__name__
            if retries <= t["node"].get("retries", db.settings()["retries"]) and not isinstance(
                error, (Problem, KeyError, ValueError)
            ):
                db.c.execute(
                    "UPDATE queue SET lease=NULL,expires=NULL,next=? WHERE space=? AND task=?",
                    (clock() + min(90, 2**retries), space, k),
                )
                t.update(status="READY", blockers=[reason])
            else:
                db.q("DELETE FROM queue WHERE space=? AND task=?", k)
                t.update(
                    status="WAITING_INPUT" if isinstance(error, Problem) else "FAILED", blockers=[reason]
                )
                db.note(reason, k, t["project"])
            db.put("tasks", t)
        else:
            db.q("DELETE FROM queue WHERE space=? AND task=?", k)
            agent.save(db, t, out)
        db.log("tool.error" if error else "tool.finish", k, t["node"]["type"])
        return True


def work(channel="agency", worker="local"):
    item = claim(channel, worker)
    if not item:
        return False
    space, k, lease, info = item
    try:
        result = agent.execute(info)
        commit(space, k, lease, result)
    except Exception as exc:
        commit(space, k, lease, None, exc)
    return True


def tick(db, stamp=None):
    dt = stamp or datetime.now(TZ)
    cfg = db.settings()
    schedule = [(h, "yesterday" if i == 0 else "today") for i, h in enumerate(cfg["report_hours"])]
    if dt.weekday() == 0:
        schedule.append((cfg["weekly"], "lastweek"))
    if dt.day == 1:
        schedule.append((cfg["monthly_at"], "lastmonth"))
    shop.watch(db)
    for hour, period in schedule:
        ident = dt.strftime("%Y%m%d") + "-" + hour.replace(":", "") + "-" + period
        if dt.strftime("%H:%M") >= hour and not db.get("reports", ident, False):
            data = shop.report(db, {"period": period})
            x = db.put(
                "reports",
                dict(
                    title="TinyPop · " + hour + " · " + data["start"] + " – " + data["end"],
                    summary=data,
                    agent=77,
                ),
                ident,
            )
            db.note(x["title"], x["id"])


def loop(channel, once=False):
    migrate()
    worker = uid()
    last = 0
    while True:
        if channel == "agency" and clock() - last > 45:
            last = clock()
            with store() as db:
                spaces = [r[0] for r in db.c.execute("SELECT DISTINCT space FROM objects")]
            for space in spaces:
                try:
                    with store(space, "scheduler") as db:
                        tick(db)
                except Exception as e:
                    print("Scheduler:", type(e).__name__, flush=True)
        try:
            active = work(channel, worker)
        except Exception as exc:
            print("Queue:", type(exc).__name__, flush=True)
            active = False
        if once:
            return
        if not active:
            time.sleep(2)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("channel", choices=["agency", "media"])
    parser.add_argument("--once", action="store_true")
    args = parser.parse_args()
    loop(args.channel, args.once)
