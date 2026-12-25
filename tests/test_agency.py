import io, os, tempfile, unittest, sys, subprocess, zipfile, csv, contextlib, shutil, json, concurrent.futures
from datetime import datetime
from pathlib import Path
from unittest.mock import patch
from fastapi.testclient import TestClient
from agency import core, files, flow, shop, agent, worker, ops, server, bridge, legacy
from agency.core import store, Problem, uid, day, TZ, clock


def node(tag="one", kind="Create Document", deps=None, agent=22, **kw):
    return dict(
        key=tag,
        title="Việc " + tag,
        expected="Soạn nội dung tiếng Việt",
        type=kind,
        agent=agent,
        deps=deps or [],
        **kw,
    )


def plan(db, nodes=None, **kw):
    return flow.plan(db, dict(brief="Đặt giá đỡ in 3D", nodes=nodes or [node()], **kw))


def send(db, operation, **kw):
    return ops.dispatch(db, operation, kw)


def record(db, kind, **kw):
    return send(db, "record", kind=kind, **kw)


def make(db, stock=0, plastic=1000):
    send(
        db,
        "material",
        sku="PETG",
        name="Nhựa PETG",
        group="Nhựa in",
        unit_cost=110000,
        stock=plastic,
        minimum=10,
    )
    send(db, "material", sku="BOX", name="Hộp", group="Bao bì", unit_cost=1000, stock=100)
    record(db, "printers", name="i7", maintenance=False)
    send(
        db,
        "product",
        sku="CLICK",
        name="Matcha",
        category="Clicker",
        price=25000,
        bom=[dict(sku="PETG", qty=15), dict(sku="BOX", qty=1)],
        recipe=dict(
            batch=25, good=25, kw="0.2", hours=8, kwh=4000, components=1500, labor=0, wear=0, other=0
        ),
    )
    send(db, "decide", id=db.all("requests")[-1]["id"], decision="approve")
    if stock:
        shop.move(db, "CLICK", stock, "opening")


def order(db, n=1, method="cod", **kw):
    return send(db, "order", lines=[dict(sku="CLICK", qty=n)], method=method, **kw)


def step(db, x, stage, proof="test", **kw):
    return send(db, "step", id=x["id"], step=stage, proof=proof, **kw)


def batch(db, n, stage, **kw):
    return send(db, "batch", id=db.all("production")[n]["id"], step=stage, proof="bằng chứng sandbox", **kw)


class Base(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.path = Path(temp.name)
        for m in [core, files, legacy, server, flow, worker, shop, agent, bridge, ops]:
            orig = m.HOME
            m.HOME = self.path
            self.addCleanup(setattr, m, "HOME", orig)
        self.env = dict(os.environ, SANG_HOME=str(self.path))
        core.migrate()


class Workflow(Base):
    def test_templates_demo(self):
        with store("lab.demo") as db:
            self.assertEqual((len(flow.DEPTS), len(flow.ROLES), len(flow.PLANS)), (21, 91, 32))
            self.assertEqual(len([a for a in flow.ROLES.values() if a["department"] == 21]), 15)
            for name in flow.PLANS:
                flow.validate(db, flow.blueprint(name))
            with self.assertRaises(Problem):
                flow.validate(db, [node(deps=["one"])])
            with self.assertRaises(Problem):
                flow.validate(db, [node(reviewer="22")])
            self.assertEqual(ops.seed(db)["slots"], 300)
            self.assertEqual(len(db.all("projects")), 6)
            self.assertEqual(len(db.all("assets")), 2)
            self.assertEqual(sum(1 for x in db.all("content") if x["model"] == "X7b"), 40)
            self.assertTrue(all(x["state"] == "paused" for x in db.all("projects")))
            self.assertFalse(db.q("SELECT 1 FROM queue WHERE space=?").fetchall())
            ops.settings(db, dict(weekly="09:05"))
        with store() as db:
            self.assertFalse(db.all("projects"))
            with self.assertRaises(Problem):
                ops.seed(db)

    def test_context_fts_brand_ownership(self):
        with store() as db:
            a = record(db, "clients", name="A")["id"]
            b = record(db, "clients", name="B")["id"]
            brand = record(db, "brands", name="Thương hiệu ABC", client=a)["id"]
            f = files.put(db, "brief.txt", "Văn bản bí mật".encode(), rights=True, client=a, brand=brand)
            with self.assertRaises(Problem):
                plan(db, client=b, assets=[f["id"]])
            with self.assertRaises(Problem):
                plan(db, client=b, brand=brand)
            p = flow.plan(db, dict(brief="Video Thương hiệu ABC", assets=[f["id"]]))
            self.assertEqual((p["template"], p["client"]), ("Video Production", a))
            record(
                db,
                "memory",
                title="Nội bộ",
                text="Đỏ rượu",
                scope="project",
                source="CEO",
                project=p["id"],
                verified=True,
            )
            q = plan(db, client=b)
            for x, y in [(p, True), (q, False)]:
                ctx = agent.context(db, db.all("tasks", x["id"])[0])["ctx"]
                self.assertEqual("Đỏ rượu" in ctx["notes"], y)
                self.assertEqual(bool(send(db, "search", query="văn bản", project=x["id"])), y)

    def test_parallel_lease_dag_versions(self):
        with store() as db:
            p = plan(db, [node("a"), node("b", "Create Spreadsheet"), node("c", "Merge", ["a", "b"])])
            ts = db.all("tasks")
            self.assertEqual([t["status"] for t in ts], ["READY", "READY", "WAITING_DEPENDENCY"])
        a = worker.claim("agency", "a")
        b = worker.claim("agency", "b")
        self.assertNotEqual(a[1], b[1])
        self.assertIsNone(worker.claim("agency", "c"))
        with store() as db:
            db.q("UPDATE queue SET expires=0 WHERE space=? AND task=?", a[1])
        a2 = worker.claim("agency", "c")
        self.assertFalse(worker.commit(*a[:3], None))
        self.assertTrue(worker.commit(*a2[:3], agent.execute(a2[-1])))
        self.assertTrue(worker.commit(*b[:3], agent.execute(b[-1])))
        with store() as db:
            self.assertEqual(db.all("tasks")[-1]["status"], "READY")
            send(db, "action", op="pause", id=p["id"])
        self.assertFalse(worker.work())
        with store() as db:
            send(db, "action", op="resume", id=p["id"])
        self.assertTrue(worker.work())
        with store() as db:
            t = db.all("tasks")[-1]
            self.assertEqual(t["status"], "WAITING_CEO")
            send(db, "action", op="approve", id=t["id"])
            self.assertEqual(db.get("projects", p["id"])["state"], "completed")
            self.assertIsNone(zipfile.ZipFile(io.BytesIO(files.archive(db, p["id"]))).testzip())
            changed = send(db, "action", op="brief", roots=[a[1]], id=p["id"], brief="Đổi kích thước")
            self.assertEqual(set(changed), {a[1], t["id"]})
            self.assertEqual(db.get("tasks", b[1])["version"], 1)
            self.assertEqual(db.get("tasks", a[1])["version"], 2)
        worker.work()
        worker.work()
        with store() as db:
            self.assertEqual(db.get("tasks", t["id"])["status"], "WAITING_CEO")
            with self.assertRaises(Problem):
                send(db, "action", id=t["id"], op="approve", version=1)

    def test_mock_llm_revision(self):
        with store() as db:
            plan(db, [node(kind="Generate Content")])

        def replies(first):
            return [(x, {"total_tokens": 5}) for x in [first, "PASS Đạt", "PASS Đạt", "PASS Đạt"]]

        with patch.object(
            agent,
            "ask",
            side_effect=replies("Một bản thảo có liên kết bịa https://invalid.test/")
            + replies("Nội dung đã sửa không có liên kết ngoài."),
        ):
            worker.work()
            worker.work()
        with store() as db:
            t = db.all("tasks")[0]
            self.assertEqual((t["version"], t["status"]), (2, "WAITING_CEO"))
            self.assertTrue(db.all("reviews")[0]["critical"])
            self.assertEqual(len(db.all("deliverables")), 2)
            f = files.path(db.s, t["evidence"][0])
            f.write_text("modified")
            with self.assertRaises(Problem):
                send(db, "action", op="approve", id=t["id"])

    def test_meeting_budget_and_permissions(self):
        with store() as db:
            p = plan(db, [node(cost=300)], budget=100)
        self.assertFalse(worker.work())
        with store() as db:
            self.assertEqual(db.all("tasks")[0]["status"], "BLOCKED")
            m = send(
                db,
                "meeting",
                project=p["id"],
                attendees=[21, 22],
                objective="Ý tưởng",
                type=flow.MEETINGS[0],
            )
            updated = send(db, "contribute", id=m["id"], body="Thêm phiên bản tiết kiệm")
            self.assertEqual(len(updated["tasks"]), 5)
            for i in [21, 55, 61]:
                self.assertEqual(
                    send(
                        db,
                        "task.support",
                        project=p["id"],
                        agent=i,
                        title="Xin hỗ trợ",
                        body="Trình kế hoạch",
                    )["assigned_agent"],
                    i,
                )
        with store(role="operator") as db:
            with self.assertRaises(Problem):
                send(db, "action", op="pause", id=p["id"])

    def test_worker_no_browser(self):
        with store() as db:
            plan(db)
        subprocess.run(
            [sys.executable, "-m", "agency.worker", "agency", "--once"], env=self.env, check=True
        )
        with store() as db:
            self.assertEqual(db.all("tasks")[0]["status"], "WAITING_CEO")

    def test_exports_readback(self):
        for ext in ["csv", "xlsx", "docx", "pdf", "pptx"]:
            b = files.export(ext, "Kết quả", [dict(name="Đơn thử nghiệm", value="=2+3")])
            if ext == "csv":
                self.assertIn("'=2+3", b.decode())
                continue
            path = self.path / ("test." + ext)
            path.write_bytes(b)
            self.assertIn("Đơn thử nghiệm", files.inspect(path, ext)[0])

    def test_media_real(self):
        p = self.path / "test.mp4"
        subprocess.run(
            [
                "ffmpeg",
                "-loglevel",
                "error",
                "-f",
                "lavfi",
                "-i",
                "testsrc2=size=320x240:rate=25",
                "-t",
                "1",
                "-c:v",
                "libx264",
                "-threads",
                "1",
                "-pix_fmt",
                "yuv420p",
                p,
            ],
            check=True,
        )
        with store() as db:
            v = files.put(db, "one.mp4", p.read_bytes(), rights=True)
            scenes = [
                {"file": v["id"], "start": s, "end": s + 0.5, "caption": "Kiểm tra"} for s in [0, 0.5]
            ]
            plan(
                db,
                [
                    node("v", "Process Video", scenes=scenes, ratio="9:16", cta="Bản thử"),
                    node("c", "CAD", dimensions=[10, 20, 5]),
                ],
                assets=[v["id"]],
            )
        worker.work("media")
        worker.work("media")
        with store() as db:
            for t in db.all("tasks"):
                self.assertEqual(t["status"], "WAITING_CEO", t["blockers"])
                self.assertTrue(all(files.verify(db, i) for i in t["output_files"]))
            final = next(a for a in db.all("assets") if a["name"].endswith("final.mp4"))
            self.assertEqual(final["meta"]["height"], 1280)
            if os.getenv("QA_EVIDENCE"):
                shutil.copy(files.path(db.s, final["sha"]), os.getenv("QA_EVIDENCE"))


class Business(Base):
    def test_cost_and_unknowns(self):
        x = shop.cost(shop.EXAMPLE)
        self.assertEqual(x["plastic"], 41250)
        self.assertIsNone(x["unit"])
        self.assertIn("components", x["missing"])
        self.assertEqual(shop.cost(dict(shop.EXAMPLE, kg=180000))["plastic"], 67500)
        with store() as db:
            make(db)
            self.assertEqual(shop.price_data(db, db.get("products", "CLICK"))["unit"], 4406)
            self.assertEqual(
                send(db, "assistant", question="Tôi có đủ nguyên liệu để in 100 clicker không?")["answer"][
                    "Thiếu"
                ]["PETG"],
                500,
            )
            self.assertIsNone(send(db, "report")["profit"])

    def test_competing_orders_cancel(self):
        with store() as db:
            make(db, stock=1)

        def create(i):
            with store() as db:
                return order(db)

        with concurrent.futures.ThreadPoolExecutor(4) as pool:
            orders = list(pool.map(create, range(4)))
        self.assertCountEqual(
            [o["status"] for o in orders], ["pack", "production", "production", "production"]
        )
        with store() as db:
            self.assertEqual(shop.balance(db, "CLICK")["reserved"], 1)
            for o in orders:
                step(db, o, "cancel")
            self.assertEqual(shop.balance(db, "CLICK")["available"], 1)
            self.assertTrue(all(b["state"] == "cancelled" for b in db.all("production")))
            with self.assertRaises(Problem):
                shop.move(db, "CLICK", -2, "wrong")

    def test_production_defects_shipping_and_returns(self):
        with store() as db:
            make(db, stock=1)
            o = order(db, 3, method="vietqr")
            self.assertEqual(shop.balance(db, "CLICK")["reserved"], 0)
            step(db, o, "payment", "p1", amount=25000, source="bank")
            self.assertFalse(db.all("production"))
            with self.assertRaises(Problem):
                step(db, o, "payment", "p1", amount=25000, source="bank")
            step(db, o, "payment", "p2", amount=50000, source="bank")
            self.assertEqual(db.all("production")[0]["needs"]["PETG"], 30)
            with self.assertRaises(Problem):
                batch(db, 0, "start")
            for i, bad in enumerate([1, 0]):
                batch(db, i, "start", file_checked=True)
                batch(db, i, "finish", hours=1, good=1, bad=bad)
                batch(db, i, "qc", accepted=1)
            self.assertEqual(shop.balance(db, "PETG")["stock"], 955)
            self.assertEqual(shop.balance(db, "CLICK")["locked"], 1)
            step(db, o, "pack")
            for i, n in enumerate([1, 2]):
                step(db, o, "ship", "ship" + str(i), items={"CLICK": n})
                step(db, o, "deliver", shipment="ship" + str(i))
            self.assertEqual(shop.balance(db, "CLICK")["stock"], 1)
            with self.assertRaises(Problem):
                step(db, o, "deliver", shipment="ship1")
            step(db, o, "close")
            send(db, "material.price", sku="PETG", price=180000)
            record(
                db, "expenses", name="Giao hàng", category="Vận chuyển", amount=3000, date=day(), proof="EX"
            )
            r = shop.report(db, {"period": "month"})
            self.assertEqual((r["revenue"], r["cogs"], r["profit"]), (75000, 13218, 58782))
            step(db, o, "return", items={"CLICK": 1})
            self.assertEqual(shop.balance(db, "CLICK")["locked"], 2)
            r = step(db, o, "refund", amount=25000)
            with self.assertRaises(Problem):
                step(db, o, "refund_confirm", "rf", approval=r["id"], source="bank")
            send(db, "decide", id=r["id"], decision="approve")
            step(db, o, "refund_confirm", "rf", approval=r["id"], source="bank")
            with self.assertRaises(Problem):
                step(db, o, "refund_confirm", "rf", approval=r["id"], source="bank")
            self.assertEqual(
                send(db, "assistant", question="Hôm nay bán được bao nhiêu tiền?")["answer"]["revenue"],
                50000,
            )
            self.assertEqual(send(db, "report")["received"], 50000)

    def test_shortage_restock_alert_and_schedule(self):
        with store() as db:
            make(db, plastic=5)
            o = order(db)
            self.assertEqual(db.all("production")[0]["state"], "materials")
            t = datetime(2026, 6, 1, 22, tzinfo=TZ)
            worker.tick(db, t)
            worker.tick(db, t)
            self.assertEqual(len(db.all("reports")), 5)
            self.assertEqual(len(db.all("alerts")), 1)
            shop.move(db, "PETG", 20, "nhập")
            self.assertEqual(batch(db, 0, "schedule")["state"], "scheduled")

    def test_revenue_drop(self):
        from datetime import date, timedelta

        with store() as db:
            make(db, stock=4)
            ops.settings(db, dict(min_sample=1))
            for i, n in enumerate([3, 1]):
                o = order(db, n)
                step(db, o, "pack")
                step(db, o, "ship", "way" + str(i))
                x = step(db, o, "deliver", shipment="way" + str(i))
                if not i:
                    db.put(
                        "orders", dict(x, delivered_at=str(date.fromisoformat(day()) - timedelta(days=8)))
                    )
            self.assertIn("drop", [x["rule"] for x in shop.watch(db)])

    def test_signed_sync_duplicate_conflict_rollback(self):
        packet = dict(
            source="tinypop-studio",
            type="shop.snapshot",
            time=clock() * 1000,
            id="test",
            categories=shop.CATEGORIES,
            products=[
                dict(id=1, name="Test", price=10000, description="", images=[], visible=True, category=1)
            ],
            orders=[
                dict(
                    id="S001",
                    customer="Sandbox",
                    phone="0000000000",
                    items=json.dumps([dict(id=1, qty=1, price=10000)]),
                    total=10000,
                    created_at=day(),
                    method="vietqr",
                )
            ],
        )
        with patch.dict(os.environ, AGENCY_BRIDGE_KEY=""):
            with self.assertRaises(Problem):
                bridge.sign_packet(packet)
        with patch.dict(os.environ, AGENCY_BRIDGE_KEY="sandbox-" * 5):
            signed = bridge.sign_packet(packet)
            with store() as db:
                with self.assertRaises(Problem):
                    bridge.incoming(db, dict(signed, signature="x" * 64))
                self.assertEqual(bridge.incoming(db, signed)["orders"], 1)
                self.assertTrue(bridge.incoming(db, signed)["duplicate"])
                self.assertEqual(db.all("orders")[0]["received"], 0)
                self.assertEqual(len(db.all("customers")), 1)
                self.assertEqual(len(db.all("categories")), 3)
                self.assertNotIn("phone", bridge.outgoing(db)["payload"])
            packet.update(id="test2")
            packet["orders"][0].update(total=999, paid_at=day())
            with self.assertRaises(Problem):
                with store() as db:
                    bridge.incoming(db, bridge.sign_packet(packet))
            packet["orders"][0]["total"] = 10000
            with store() as db:
                bridge.incoming(db, bridge.sign_packet(packet))
                self.assertEqual(db.all("orders")[0]["received"], 10000)
                self.assertTrue(db.all("orders")[0]["shop_paid"])
                packet["orders"][0]["paid_at"] = None
                packet["id"] = "stale"
                bridge.incoming(db, bridge.sign_packet(packet))
                self.assertTrue(db.all("orders")[0]["shop_paid"])
                self.assertEqual(db.q("SELECT COUNT(*) FROM receipts WHERE space=?").fetchone()[0], 1)

    @unittest.skipUnless(os.getenv("PACKET_TEST"), "Run TinyPop v9 fixture to enable cross-repo test")
    def test_v9_fixture(self):
        with patch.dict(os.environ, AGENCY_BRIDGE_KEY="test-only-" * 5), store("qa.demo") as db:
            packet = json.loads(Path(os.getenv("PACKET_TEST")).read_text())
            self.assertEqual(bridge.incoming(db, packet)["orders"], 1)
            self.assertTrue(bridge.incoming(db, packet)["duplicate"])
            self.assertEqual(len(db.all("orders")), 1)
            self.assertTrue(db.all("products") and db.all("customers"))
            self.assertEqual(shop.report(db, {"period": "7"})["trends"]["website"]["carts"], 1)
            self.assertEqual(shop.report(db, {"period": "7"})["trends"]["website"]["visits"], 1)


class API(Base):
    def setUp(self):
        super().setUp()
        server.rates.clear()
        self.client = TestClient(server.app)
        self.addCleanup(self.client.close)
        self.headers = {"X-Sang": "1"}
        self.password = uid()

    def post(self, path, d, key=None):
        return self.client.post(path, headers={**self.headers, "Idempotency-Key": key or uid()}, json=d)

    def login(self, role="ceo", space="lab"):
        core.user(role, self.password, role, space)
        self.assertEqual(self.post("/session", dict(login=role, password=self.password)).status_code, 200)

    def test_protection(self):
        self.assertEqual(self.client.get("/v1/state").status_code, 401)
        self.assertEqual(self.client.get("/").url.path, "/login")
        self.assertEqual(self.client.post("/session", json={}).status_code, 403)
        self.login()
        self.assertEqual(self.client.get("/").status_code, 200)
        k = uid()
        d = dict(kind="customers", name="AN", phone="000000000")
        r = self.post("/v1/do/record", d, k)
        self.assertEqual(r.status_code, 200, r.text)
        self.assertEqual(r.json(), self.post("/v1/do/record", d, k).json())
        self.assertEqual(self.post("/v1/do/record", dict(d, name="B"), k).status_code, 409)
        self.assertFalse(self.client.get("/v1/state?demo=1").json()["customers"])
        self.assertEqual(self.post("/v1/do/seed", {}).status_code, 403)
        self.assertEqual(self.post("/logout", {}).status_code, 200)
        self.login("operator")
        self.assertNotIn("000000000", self.client.get("/v1/state").text)
        self.assertEqual(self.post("/v1/do/config", {}).status_code, 403)
        self.login("viewer")
        self.assertEqual(self.post("/v1/do/record", d).status_code, 403)
        self.assertEqual(self.client.get("/v1/export/customers/csv").status_code, 403)

    def test_api_project_and_files(self):
        self.login()
        r = self.client.post(
            "/v1/upload",
            data={"source": "sandbox", "rights": "true"},
            files={"file": ("x.txt", b"Input file")},
            headers={**self.headers, "Idempotency-Key": uid()},
        )
        self.assertEqual(r.status_code, 200, r.text)
        v = r.json()
        p = self.post(
            "/v1/do/plan", dict(brief="Đọc file", nodes=[node(kind="Read Document")], assets=[v["id"]])
        ).json()
        worker.work()
        t = self.client.get("/v1/state").json()["tasks"][0]
        self.assertEqual(t["status"], "WAITING_CEO")
        self.assertEqual(self.post("/v1/do/action", dict(id=t["id"], op="approve")).status_code, 200)
        z = self.client.get("/v1/export/project/zip?project=" + p["id"])
        self.assertIsNone(zipfile.ZipFile(io.BytesIO(z.content)).testzip())
        self.assertEqual(self.client.get("/v1/files/" + v["id"]).content, b"Input file")
        self.login("operator", "other")
        self.assertEqual(self.client.get("/v1/files/" + v["id"]).status_code, 404)

    def test_office_bridge(self):
        self.login()
        try:
            for p in ["config", "state", "jobs", "chat"]:
                r = self.client.get("/api/" + p)
                self.assertEqual(r.status_code, 200, (p, r.text[:240]))
        finally:
            if legacy.proc:
                legacy.proc.stdin.close()
                legacy.proc.wait(5)
                legacy.proc.stdout.close()
                legacy.proc = None

    def test_recovery(self):
        self.login()
        with store() as db:
            f = files.put(db, "a.txt", b"Proof")
            plan(db)
        backup = self.path.parent / (uid() + "-backup")
        restored = self.path.parent / (uid() + "-restored")
        for x in [backup, restored]:
            self.addCleanup(shutil.rmtree, x, True)
        for operation, env in [("backup", self.env), ("restore", dict(self.env, SANG_HOME=str(restored)))]:
            subprocess.run(
                [sys.executable, "-m", "agency.manage", operation, str(backup)],
                env=env,
                check=True,
                capture_output=True,
            )
        with contextlib.closing(core.sqlite3.connect(restored / "agency.sqlite")) as c:
            self.assertEqual(c.execute("select count(*) from sessions").fetchone()[0], 0)
            self.assertEqual(c.execute("select count(*) from queue").fetchone()[0], 1)
        self.assertEqual((restored / "files/lab" / f["sha"]).read_bytes(), b"Proof")


class Extended(Base):
    def test_role_facts_and_schedule(self):
        from agency.business import facts

        with store() as db:
            make(db, stock=4)
            record(db, "customers", name="Giả lập", phone="0000000000")
            p = flow.plan(db, dict(brief="TinyPop tăng trưởng ngân sách 2 triệu hạn 31/12/2030"))
            self.assertEqual((p["budget"], p["deadline"]), (2000000, "2030-12-31"))
            self.assertTrue(all(t["deadline"] for t in db.all("tasks")))
            seen = set()
            for i in range(77, 92):
                f = facts(db, flow.ROLES[str(i)])
                self.assertNotIn("0000000000", str(f))
                seen.add(f["tool"])
            self.assertEqual(len(seen), 15)
            reply = send(db, "assistant", question="Tăng giá clicker thêm 5.000 đồng thì sao?")
            self.assertEqual(reply["answer"]["Giá thử"], 30000)
            self.assertEqual(db.get("products", "CLICK")["price"], 25000)
            dept = send(db, "department", name="Thử", workflow="Tổng hợp", outputs="Báo cáo")
            a = send(
                db,
                "agent",
                base=22,
                name="Nhân viên thử",
                title="Viết bài",
                skill="Biên tập",
                department=dept["id"],
            )
            self.assertEqual(a["department"], 22)

    def test_remote_probes_offline(self):
        from agency.connectors import PROBES

        with (
            patch.dict(os.environ, {}, clear=True),
            patch("urllib.request.build_opener", side_effect=AssertionError("No network")),
        ):
            for name, (key, url) in PROBES.items():
                self.assertIn("Thiếu", ops.connector(name)["status"])
                os.environ[key] = "fake"
                self.assertIn("Cần cấp quyền", ops.connector(name)["status"])

    def test_js_render_vm(self):
        with store("lab.demo") as db:
            ops.seed(db)
            make(db, stock=1)
            order(db, n=2)
            record(db, "clients", name="<script>BAD</script>")
            state = ops.snapshot(db)
            report = shop.report(db, {})
            boot = dict(
                roles=flow.agents(db),
                departments=flow.departments(db),
                types=flow.TYPES,
                templates={k: flow.blueprint(k) for k in flow.PLANS},
                meetings=flow.MEETINGS,
                example=shop.EXAMPLE,
                groups=shop.GROUPS,
                categories=shop.CATEGORIES,
                connectors=ops.CONNECTORS,
            )
            subprocess.run(
                ["node", "tests/ui.mjs"],
                input=core.dump(dict(state=state, report=report, boot=boot)),
                text=True,
                check=True,
            )

    def test_purchase_reconcile(self):
        with store() as db:
            make(db, plastic=5)
            order(db)
            shop.watch(db)
            pur = [x for x in db.all("requests") if x["kind"] == "purchase"]
            self.assertEqual(len(pur), 1)
            k = pur[0]["id"]
            with self.assertRaises(Problem):
                send(db, "receive", id=k, qty=10, proof="inv")
            send(db, "decide", id=k, decision="approve")
            send(db, "receive", id=k, qty=10, proof="inv")
            with self.assertRaises(Problem):
                send(db, "receive", id=k, qty=10, proof="inv")
            self.assertEqual(shop.balance(db, "PETG")["stock"], 15)
            self.assertEqual(db.all("production")[0]["state"], "scheduled")
            self.assertEqual(send(db, "reconcile")["summary"]["errors"], [])

    def test_mock_tiny_meeting(self):
        with store() as db:
            p = plan(db, [node(kind="Wait")], tiny=True)
            x = send(
                db, "meeting", project=p["id"], attendees=[84], objective="Thử mẻ", type=flow.MEETINGS[0]
            )
            send(db, "contribute", id=x["id"], body="Ưu tiên kiểm tra chất lượng")
        answers = []
        for name in [
            "Lập lịch in và chia mẻ theo nhu cầu thực tế.",
            "Phản biện, cần chốt tiêu chuẩn kiểm tra trước khi in.",
            "Biên bản đề xuất giao planner kiểm tra trước thứ Hai.",
        ]:
            answers.extend([(s, {}) for s in (name, "PASS", "PASS", "PASS")])
        with patch.object(agent, "ask", side_effect=answers):
            for _ in range(3):
                self.assertTrue(worker.work())
        with store() as db:
            m = db.all("meetings")[0]
            send(db, "action", op="approve", id=m["tasks"][-1])
            self.assertTrue(db.all("meetings")[0]["minutes"])
            self.assertEqual(len(db.all("messages")), 4)

    def test_worker_retry_and_leases(self):
        with store() as db:
            plan(db)
        a = worker.claim("agency", "a")
        worker.commit(*a[:3], None, TimeoutError())
        with store() as db:
            self.assertEqual(db.all("tasks")[0]["status"], "READY")
            db.q("UPDATE queue SET next=0 WHERE space=?")
        self.assertTrue(worker.work())
        with store() as db:
            self.assertEqual(db.all("tasks")[0]["status"], "WAITING_CEO")

    def test_plan_all_presets(self):
        with store() as db:
            for name in flow.PLANS:
                p = flow.plan(db, {"brief": "DEMO thử mẫu", "template": name})
                self.assertTrue(db.all("tasks", p["id"]))
                send(db, "action", id=p["id"], op="pause")
            with self.assertRaises(Problem):
                plan(db, [node(agent=87)])

    def test_mock_finance_model_and_evidence(self):
        with store() as db:
            make(db, stock=1)
            plan(db, [node(kind="AI Agent", agent=87)], tiny=True)
        with patch.object(
            agent,
            "ask",
            side_effect=[
                ("Kiểm tra biến động giá nguyên vật liệu.", {}),
                ("PASS", {}),
                ("PASS", {}),
                ("PASS", {}),
            ],
        ):
            worker.work()
        with store() as db:
            t = db.all("tasks")[0]
            self.assertEqual(t["status"], "WAITING_CEO", t["blockers"])
            self.assertEqual(len(t["output_files"]), 2)
            self.assertTrue(db.all("assets")[0]["name"].endswith(".xlsx"))

    def test_scoped_preapproval(self):
        with store() as db:
            p = plan(db, [node("a", agent=14), node("b", deps=["a"])], mode="auto")
            a, b = db.all("tasks")
            with self.assertRaises(Problem):
                send(db, "policy", id=p["id"], task=b["id"], until=day(), max_vnd=0)
            send(db, "policy", id=p["id"], task=a["id"], until=day(), max_vnd=0)
        worker.work()
        worker.work()
        with store() as db:
            self.assertEqual(db.all("approvals")[0]["decision"], "preauthorized")
            self.assertEqual(db.all("tasks")[1]["status"], "WAITING_CEO")
