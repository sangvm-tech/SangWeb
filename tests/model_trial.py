"""Manual integration test with local Qwen, no paid or external API."""

import os, tempfile

sandbox = tempfile.TemporaryDirectory()
os.environ["SANG_HOME"] = sandbox.name
from agency import flow, worker
from agency.core import migrate, store

migrate()
with store("test-demo") as db:
    p = flow.plan(
        db,
        {
            "brief": "Viết 2 câu giới thiệu giá đỡ điện thoại in 3D đặt bàn. Không mô tả thông số. Kết thúc bằng câu hỏi chọn màu.",
            "nodes": [
                dict(
                    key="copy",
                    title="Caption",
                    type="Generate Content",
                    expected="Caption tiếng Việt có câu hỏi chọn màu",
                    agent=22,
                    deps=[],
                )
            ],
        },
    )
print("Reserved test job", flush=True)
assert worker.work()
with store("test-demo") as db:
    t = db.all("tasks")[0]
    print(t["status"], t["blockers"], t.get("quality_score"), flush=True)
    print([(x["body"][:400], x["version"]) for x in db.all("deliverables")])
    print([x["checks"] for x in db.all("reviews")])
    assert db.all("deliverables") and len(db.all("usage")) == 4
