"""Manual integration. Uses a local model and synthetic data only."""

import os, tempfile

temp = tempfile.TemporaryDirectory()
os.environ["SANG_HOME"] = temp.name
from tests.test_agency import make, order, step, node, plan
from agency import core, worker, shop, files

core.migrate()
with core.store("trial.demo") as db:
    make(db, stock=3)
    o = order(db, n=2)
    step(db, o, "pack")
    step(db, o, "ship", "demo")
    step(db, o, "deliver", shipment="demo")
    step(db, o, "payment", "demo-cod", source="cod", amount=50000)
    m = shop.report(db, {"period": "today"})
    p = plan(
        db,
        [
            node("fin", "AI Agent", agent=87)
            | {
                "expected": "Nêu doanh thu, giá vốn, tiền thực thu và điểm cần xác minh. Không suy đoán chi phí chưa nhập."
            }
        ],
        tiny=True,
        title="DEMO · Đối soát TinyPop",
        rounds=1,
    )
    t = db.all("tasks")[0]
    db.put(
        "tasks",
        dict(
            t,
            objective="DEMO TinyPop. Tóm tắt bằng ba câu ngắn theo sổ tài chính tháng này. Không bịa thêm chi phí.",
        ),
    )
    print("Sổ sandbox", m["revenue"], m["cogs"], m["received"], flush=True)
    if os.getenv("QA_XLSX"):
        rows = [
            {"Chỉ tiêu": name, "Giá trị": m[k]}
            for name, k in [
                ("Từ", "start"),
                ("Đến", "end"),
                ("Số đơn", "orders"),
                ("Đã bán", "sold"),
                ("Doanh thu thuần (VND)", "revenue"),
                ("Giá vốn (VND)", "cogs"),
                ("Tiền thực thu (VND)", "received"),
                ("Chi phí đã nhập (VND)", "expenses"),
                ("Lợi nhuận ước tính (VND)", "profit"),
                ("Công thức", "formula"),
                ("Nguồn", "source"),
            ]
        ]
        for row in rows:
            row["Phạm vi"] = "DEMO · dữ liệu giả lập"
        core.Path(os.environ["QA_XLSX"]).write_bytes(files.export("xlsx", "DEMO", rows))
for i in range(2):
    if not worker.work():
        break
    with core.store("trial.demo") as db:
        t = db.all("tasks")[0]
        print("Trạng thái", t["status"], t["blockers"], len(db.all("usage")), "lượt", flush=True)
        if db.all("deliverables"):
            print(db.all("deliverables")[-1]["body"], flush=True)
        if db.all("reviews"):
            print(db.all("reviews")[-1]["checks"], flush=True)
        assert db.all("deliverables")
