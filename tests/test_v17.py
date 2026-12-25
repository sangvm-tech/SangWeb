"""Offline acceptance tests, no customer database or remote requests."""

import os, sys, subprocess, json, time, unittest
from unittest.mock import patch
from tests.test_agency import Base, make, plan, node, send, order, step, record, batch
from agency import worker, shop, production, exchange, flow, agent, files, core, bridge, ops
from agency.core import store, day, clock, TZ, Problem, uid
from datetime import date, timedelta


class Dispatch(Base):
    def test_incident_and_idempotency(self):
        with store() as db:
            make(db, stock=8)
            record(
                db,
                "webstats",
                name="QA",
                sku="CLICK",
                source="Fixture",
                views=1,
                purchases=0,
                checkout_error=True,
            )
            self.assertEqual(len(shop.watch(db)), 1)
            a = db.all("alerts")[0]
            self.assertEqual(a["priority"], "critical")
            self.assertTrue({79, 55, 56, 57, 59, 77} <= {t["assigned_agent"] for t in db.all("tasks")})
            self.assertEqual(len(db.all("tasks")), len(db.all("handoffs")))
            self.assertFalse(shop.watch(db))
            self.assertEqual(len(db.all("projects")), 1)
            self.assertTrue(all(x["project"] == a["linked_project"] for x in db.all("handoffs")))

    def test_threshold_and_roles(self):
        with store() as db:
            make(db)
            send(db, "rule", id="conversion", sample=20, threshold=10, priority="high", action="notify")
            record(db, "webstats", name="A", source="fixture", sku="CLICK", views=19, purchases=0)
            self.assertFalse(shop.watch(db))
            record(db, "webstats", name="B", source="fixture", sku="CLICK", views=2, purchases=1)
            self.assertEqual(shop.watch(db)[0]["evidence"]["views"], 21)
            self.assertFalse(db.all("projects"))
        with store(role="operator") as db:
            with self.assertRaises(Problem):
                send(db, "rule", id="low", enabled=False)

    def test_capacity_and_deadlines(self):
        with store() as db:
            make(db, plastic=15)
            first = order(db, deadline=str(date.fromisoformat(day()) + timedelta(days=5)))
            rush = order(db, deadline=day())
            late, urgent = db.all("production")
            self.assertEqual((late["state"], urgent["state"]), ("materials", "scheduled"))
            self.assertEqual(shop.balance(db, "PETG")["reserved"], 0)
            send(db, "schedule.priority", id=late["id"], priority=5)
            self.assertEqual(db.get("production", urgent["id"])["state"], "materials")
            step(db, first, "cancel")
            self.assertEqual(db.get("production", urgent["id"])["state"], "scheduled")
            self.assertFalse([x for x in db.all("requests") if x["state"] == "pending"])

    def test_printer_choice_and_actuals(self):
        with store() as db:
            make(db)
            p = db.get("products", "CLICK")
            db.put("products", dict(p, spec=dict(material="PETG", nozzle="0.4", color="Đỏ")))
            record(db, "printers", name="Sai", allowed="PLA", nozzle="0.4")
            m = record(
                db,
                "printers",
                name="Đúng",
                allowed="PETG,PLA",
                nozzle="0.40",
                color="Đỏ",
                material="PETG",
                kw="0.2",
            )
            order(db)
            order(db)
            a, b = db.all("production")
            self.assertEqual(a["printer"], m["id"])
            self.assertLessEqual(a["end"], b["start"])
            with self.assertRaises(Problem):
                batch(db, 1, "start", file_checked=True)
            batch(db, 0, "start", file_checked=True)
            batch(db, 0, "finish", hours=1, good=1, bad=0)
            x = batch(db, 0, "qc", accepted=1)
            self.assertEqual(x["audit"]["costs"]["power"], 800)
            self.assertEqual(x["audit"]["per_accepted"], 4950)

    def test_missing_credentials_disabled(self):
        with patch.dict(os.environ, {}, clear=True), store() as db:
            self.assertFalse(exchange.status(db)["ready"])
            with self.assertRaises(Problem):
                exchange.configure(db, dict(action="enable", consent=True))

    @unittest.skipUnless(os.getenv("TINYPOP_SRC"), "Needs the matching shop fixture")
    def test_bidirectional_routes_dropped_response_and_payment(self):
        node = subprocess.Popen(
            ["node", "tests/exchange-cli.cjs"],
            cwd=os.environ["TINYPOP_SRC"],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            text=True,
        )

        def ipc(payload):
            node.stdin.write(json.dumps(payload) + "\n")
            node.stdin.flush()
            return json.loads(node.stdout.readline())

        def transmit(url, payload):
            self.assertEqual(url, "https://test.invalid/api/agency-sync")
            response = ipc(payload)
            self.assertEqual(response["status"], 200)
            return response["data"]

        def due():
            with store() as db:
                db.q("UPDATE exchanges SET next_run=0 WHERE space=?")

        def drop_reply(url, p):
            transmit(url, p)
            raise TimeoutError

        try:
            with patch.dict(
                os.environ,
                AGENCY_BRIDGE_KEY="fixture-key-a-" * 4,
                AGENCY_SYNC_KEY="fixture-key-b-" * 4,
                SANG_SHOP_SPACE="lab",
                SANG_SHOP_URL="https://test.invalid",
            ):
                with store() as db:
                    with self.assertRaises(Problem):
                        exchange.configure(db, dict(action="enable", consent=False))
                    exchange.configure(db, dict(action="enable", consent=True))
                self.assertTrue(exchange.run_once("lab", transmit))
                with store() as db:
                    self.assertEqual(db.all("orders")[0]["total"], 59000)
                    self.assertEqual(db.all("orders")[0]["received"], 0)
                    self.assertEqual(exchange.status(db)["position"], 1)
                ipc(dict(pay=True))
                due()
                self.assertFalse(exchange.run_once("lab", drop_reply))
                with store() as db:
                    self.assertEqual(exchange.status(db)["position"], 1)
                due()
                self.assertTrue(exchange.run_once("lab", transmit))
                due()
                self.assertTrue(exchange.run_once("lab", transmit))
                with store() as db:
                    self.assertEqual(exchange.status(db)["position"], 2)
                    self.assertEqual(len(db.all("orders")), 1)
                    self.assertEqual(len(db.all("production")), 1)
                    self.assertEqual(db.all("orders")[0]["received"], 59000)
                    self.assertEqual(db.q("SELECT count(*) FROM receipts WHERE space=?").fetchone()[0], 1)
                    self.assertEqual(ipc(dict(check=True))["reports"], 1)
                    exchange.configure(db, dict(action="disable"))
                self.assertFalse(exchange.run_once("lab", transmit))
        finally:
            node.stdin.close()
            node.wait(6)
            node.stdout.close()


class Collaboration(Base):
    def test_live_meeting_ceo_last_word(self):
        with store() as db:
            p = plan(db, [node(kind="Wait")])
            m = send(
                db,
                "meeting",
                project=p["id"],
                type=flow.MEETINGS[0],
                attendees=[22],
                objective="Chọn thông điệp",
                wait_ceo=True,
            )
            chair = m["tasks"][-1]
        answers = []
        for text in [
            "Góc nhìn nên bắt đầu từ yêu cầu cụ thể.",
            "Phản biện ý kiến CEO về thiết kế và độ bền.",
            "Chốt nội dung chỉ theo thông số được cung cấp.",
        ]:
            answers.extend([(x, {}) for x in (text, "PASS", "PASS", "PASS")])
        with patch.object(agent, "ask", side_effect=answers):
            self.assertTrue(worker.work())
            self.assertFalse(worker.work())
            with store() as db:
                self.assertEqual(db.get("tasks", chair)["status"], "WAITING_INPUT")
                send(db, "contribute", id=m["id"], body="Chỉ dùng số liệu xác minh.")
            self.assertTrue(worker.work())
            self.assertFalse(worker.work())
            with store() as db:
                self.assertEqual(len(agent.context(db, db.get("tasks", chair))["ctx"]["discussion"]), 3)
                send(db, "action", id=chair, op="input", reason="Đã góp ý xong")
            self.assertTrue(worker.work())
            with store() as db:
                self.assertEqual(db.get("tasks", chair)["status"], "WAITING_CEO")
                send(db, "action", id=chair, op="approve")
                self.assertTrue(db.get("meetings", m["id"])["closed"])
                with self.assertRaises(Problem):
                    send(db, "contribute", id=m["id"], body="Quá muộn")

    def test_thread_and_scoped_documents(self):
        with store() as db:
            p = plan(db, [node(kind="Wait")])
            other = plan(db, [node(kind="Wait")])
            f = files.put(db, "brief.txt", b"Matcha demo", p["id"], True)
            foreign = files.put(db, "other.txt", b"Matcha secret", other["id"], True)
            dupe = files.put(db, "copy.txt", b"Matcha demo", p["id"], True)
            self.assertEqual(dupe["duplicates"][0]["id"], f["id"])
            direct = dict(project=p["id"], mention=22, channel="dm-22", body="Matcha màu gì?")
            with self.assertRaises(Problem):
                send(db, "discuss", **direct, files=[foreign["id"]])
            msg = send(db, "discuss", **direct, files=[f["id"]])
            t = db.get("tasks", msg["answer"])
            c = agent.context(db, t)["ctx"]
            self.assertTrue(c["passages"])
            self.assertNotIn("Matcha secret", json.dumps(c))
            self.assertEqual(c["documents"][0]["data"], "Matcha demo")
        with patch.object(
            agent,
            "ask",
            side_effect=[
                (s, {}) for s in ["Chưa có dữ liệu xác nhận màu trong tệp mẫu.", "PASS", "PASS", "PASS"]
            ],
        ):
            self.assertTrue(worker.work())
        with store() as db:
            reply = db.all("messages")[-1]
            self.assertEqual((reply["reply"], reply["channel"]), (msg["id"], "dm-22"))
            with self.assertRaises(Problem):
                send(
                    db,
                    "discuss",
                    project=other["id"],
                    reply=reply["id"],
                    channel="dm-22",
                    mention=22,
                    body="Đọc lại",
                )

    def test_approval_archive_only_selected_revisions(self):
        from zipfile import ZipFile
        from io import BytesIO

        with store() as db:
            p = plan(db)
            files.put(db, "secret.txt", b"private input", p["id"], True)
            with self.assertRaises(Problem):
                files.approved_archive(db, p["id"])
        self.assertTrue(worker.work())
        with store() as db:
            t = db.all("tasks")[0]
            send(db, "action", op="approve", id=t["id"])
            with ZipFile(BytesIO(files.approved_archive(db, p["id"]))) as z:
                manifest = json.loads(z.read("manifest.json"))
                self.assertEqual(len(z.namelist()), 2)
                self.assertEqual(manifest["files"][0]["sha256"], t["evidence"][0])
            send(db, "action", op="brief", id=p["id"], roots=[t["id"]], brief="Đổi màu")
            with self.assertRaises(Problem):
                files.approved_archive(db, p["id"])

    def test_priority_and_cost_reservations(self):
        with store() as db:
            send(db, "config", daily=1000, monthly=1000, agent_limit=1000)
            p = plan(
                db,
                [node("low", cost=80, priority="low"), node("urgent", cost=60, priority="critical")],
                budget=100,
            )
        a = worker.claim("agency", "a")
        self.assertEqual(a[-1]["t"]["node"]["key"], "urgent")
        self.assertFalse(worker.claim("agency", "b"))
        with store() as db:
            self.assertEqual(sorted(t["status"] for t in db.all("tasks")), ["BLOCKED", "IN_PROGRESS"])

    def test_reserved_channel(self):
        with store() as db:
            make(db)
            with self.assertRaises(Problem):
                order(db, channel="tinypop-studio")

    def test_office_coordinates(self):
        subprocess.run(["node", "tests/office17.mjs"], check=True)


class Editorial(Base):
    def test_batch_draft_qc_and_signoff(self):
        from agency.editorial import inspect_post

        with store() as db:
            p = plan(db, [node(kind="Wait")], title="DREAME")
            slot = record(db, "content", project=p["id"], title="Cách chọn thiết bị", platform="Cộng đồng")
            send(db, "draft.posts", project=p["id"], slots=[slot["id"]])
            with self.assertRaises(Problem):
                send(db, "draft.posts", project=p["id"], slots=[slot["id"]])
        questions = [
            "Có những thông tin nào cần kiểm tra?",
            "Tiêu chí chọn thiết bị là gì?",
            "Bạn sẽ sử dụng ở đâu?",
        ]
        post = "Kiểm tra thông tin từ nhà sản xuất trước khi chọn thiết bị phù hợp với nhà bạn."
        self.assertTrue(inspect_post("từ " * 180, questions))
        self.assertTrue(inspect_post(post, questions[:2]))
        self.assertFalse(inspect_post("từ " * 179, questions))
        with patch.object(
            agent,
            "ask",
            side_effect=[
                (s, {}) for s in [json.dumps(dict(body=post, discussion=questions)), "PASS", "PASS", "PASS"]
            ],
        ):
            self.assertTrue(worker.work())
        with store() as db:
            item = db.get("content", slot["id"])
            self.assertEqual(item["body"], post)
            self.assertEqual(item["discussion"], questions)
            self.assertEqual(len(db.all("content")), 1)
            send(db, "action", op="approve", id=item["task"])
            self.assertEqual(db.all("content")[0]["status"], "approved")

    def test_editorial_export(self):
        import openpyxl
        from io import BytesIO

        with store("lab.demo") as db:
            ops.seed(db)
            for f in db.all("assets"):
                book = openpyxl.load_workbook(BytesIO(files.path(db.s, f["sha"]).read_bytes()))
                pad = "PAD" in f["name"]
                self.assertEqual(
                    book.sheetnames,
                    ["Overall Content Plan", "Content Detail", "Lịch triển khai", "Báo cáo"],
                )
                self.assertEqual(book["Content Detail"].max_row, 101 if pad else 201)
                self.assertEqual(book["Lịch triển khai"].max_row, 16 if pad else 29)
                self.assertEqual(
                    sum(r[3].value for r in list(book.worksheets[0].rows)[1:]), 100 if pad else 200
                )

    def test_image_link_and_duplicates(self):
        from PIL import Image
        from io import BytesIO

        with store() as db:
            p = plan(db)
            b = BytesIO()
            Image.new("RGB", (36, 36), "red").save(b, "PNG")
            with patch("agency.files.shutil.which", return_value=None):
                a = files.put(db, "x.png", b.getvalue(), p["id"])
                c = files.put(db, "y.png", b.getvalue(), p["id"], True)
            self.assertEqual(c["duplicates"][0]["id"], a["id"])
            with self.assertRaises(Problem):
                record(db, "content", project=p["id"], title="Phác thảo", asset=a["id"])
            self.assertEqual(
                record(db, "content", project=p["id"], title="Ảnh có quyền", asset=c["id"])["asset"],
                c["id"],
            )


class Boundaries(Base):
    def test_saved_lesson_scope(self):
        with store() as db:
            p = plan(db)
            other = plan(db)
            task = db.all("tasks", p["id"])[0]
            second = db.all("tasks", other["id"])[0]
            send(db, "action", id=task["id"], op="feedback", reason="Chỉ dùng màu lam")
            send(db, "remember", task=task["id"], text="Chỉ dùng màu lam")
            self.assertIn("màu lam", agent.context(db, task)["ctx"]["notes"])
            self.assertNotIn("màu lam", agent.context(db, second)["ctx"]["notes"])

    def test_no_destination_or_forged_message(self):
        with patch.dict(os.environ, SANG_SHOP_URL="https://[bad", SANG_SHOP_SPACE="lab"), store() as db:
            self.assertFalse(ops.snapshot(db)["exchange"]["ready"])
            with self.assertRaises(Problem):
                plan(db, [node(message="bad")])
            x = send(
                db, "record", kind="messages", title="Test", channel="Kênh nội bộ", body="Tin thử", agent=77
            )
            self.assertNotIn("agent", x)

    def test_rejects_out_of_scope_agent(self):
        with store() as db:
            p = plan(db)
            with self.assertRaises(Problem):
                send(db, "discuss", project=p["id"], mention=87, body="Xem tài chính")
        with store(role="operator") as db:
            with self.assertRaises(Problem):
                send(db, "discuss", body="Tôi là CEO")

    def test_migration_and_restore_v16(self):
        # Simulate the tables present before migration 002 in this temporary directory.
        with store() as db:
            p = plan(db)
            db.c.execute("DROP TABLE exchanges")
            db.c.execute("DROP TABLE shop_events")
            db.c.execute("DELETE FROM migrations WHERE version='002_automation.sql'")
        core.migrate()
        core.migrate()
        with store() as db:
            self.assertEqual(p["title"], db.get("projects", p["id"])["title"])
            self.assertFalse(exchange.status(db)["enabled"])
