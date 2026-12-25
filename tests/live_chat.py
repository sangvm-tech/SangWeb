"""Runs only against the locally configured model with a disposable project."""

import os, tempfile

sandbox = tempfile.TemporaryDirectory()
os.environ["SANG_HOME"] = sandbox.name
from tests.test_agency import node, plan, send
from agency import core, worker, files

core.migrate()
with core.store("thread.demo") as db:
    p = plan(db, [node(kind="Wait")], mode="semi")
    doc = files.put(
        db,
        "brief.txt",
        "Sản phẩm DEMO là giá đỡ điện thoại PETG màu lam. Chưa thử độ bền.".encode(),
        p["id"],
        True,
    )
    msg = send(
        db,
        "discuss",
        project=p["id"],
        channel="dm-22",
        mention=22,
        body=os.getenv(
            "QA_CHAT_PROMPT",
            "Dựa vào brief.txt, đề xuất hai câu giới thiệu giá đỡ màu lam. Không tự thêm công dụng hay giá bán.",
        ),
        files=[doc["id"]],
    )
assert worker.work()
with core.store("thread.demo") as db:
    task = db.get("tasks", msg["answer"])
    print(task["status"], task["blockers"], len(db.all("usage")), "lượt xử lý")
    print([c["checks"] for c in db.all("reviews")])
    for d in db.all("deliverables"):
        print(d["body"])
        assert all(files.verify(db, k) for k in d["files"])
    assert db.all("deliverables")
    if task["status"] == "COMPLETED":
        assert any(m.get("reply") == msg["id"] and m.get("channel") == "dm-22" for m in db.all("messages"))
