"""SANG LAB OS v17 hosted executor. No incoming port, no browser credential, no arbitrary URL or code."""

import contextlib, concurrent.futures, fcntl, getpass, gzip, hashlib, hmac, json, os, secrets, sqlite3, sys, threading, time
import urllib.request, urllib.error, urllib.parse
from pathlib import Path
from types import SimpleNamespace
from . import core, files, ops, server, shop, worker, agent

SITE = "https://workspace.example.invalid"
spaces = ("lab", "lab.demo")


def request_for(space):
    return SimpleNamespace(state=SimpleNamespace(info={"space": space, "login": "owner", "role": "ceo"}))


class Relay:
    def __init__(self, token):
        self.headers = {
            "OAI-Sites-Authorization": "Bearer " + token,
            "X-Sang-Worker": hmac.digest(
                token.encode(), ("SANG LAB OS / v17 / " + SITE).encode(), "sha256"
            ).hex(),
            "Cache-Control": "no-store",
        }
        self.gen = None
        self.stamp = None
        self.sent = set()
        self.retry = None

    def call(self, op, body=None, binary=False, **qs):
        data = body if isinstance(body, bytes) else core.dump(body or {}).encode()
        headers = {
            **self.headers,
            "Content-Type": "application/octet-stream" if isinstance(body, bytes) else "application/json",
        }
        req = urllib.request.Request(
            SITE + "/lab-worker/" + op + "?" + urllib.parse.urlencode(qs), data, headers
        )
        with urllib.request.build_opener(agent.NoRedirect).open(req, timeout=40) as resp:
            return resp.read() if binary else json.load(resp)

    def execute(self, job):
        space = spaces[job["demo"]]
        op, d = job["command"], job["args"]
        key = core.key(job["nonce"])
        if op == ":export":
            query = {
                k: v
                for k, v in d["query"].items()
                if k in ("project", "period", "start", "end", "sku", "category", "channel")
            }
            doc = server.export(request_for(space), d["kind"], d["format"], **query)
            self.call("export-put", doc.body, ref=job["ticket"])
            return {"ok": True}
        if op == ":upload":
            data = self.call("upload-read", binary=True, ref=job["ticket"])
            core.check(core.digest(data) == d["sha"] and len(data) == d["size"], "Tệp không toàn vẹn")
        with core.store(space, "owner") as db:

            def perform():
                if op == ":upload":
                    if d["brand"]:
                        core.check(db.get("brands", d["brand"])["client"] == d["client"], "Sai thương hiệu")
                    if d["client"]:
                        db.get("clients", d["client"])
                    return files.put(
                        db,
                        d["filename"],
                        data,
                        d["project"],
                        d["rights"],
                        d["source"],
                        d["client"],
                        d["brand"],
                    )
                return ops.dispatch(db, op, d)

            if op in ("report", "assistant", "cost", "search", "history"):
                return perform()
            return db.once(key, {"op": op, "by": "owner", "data": d}, perform)

    def stamp_now(self):
        with contextlib.closing(core.connect()) as c:
            return (c.execute("SELECT coalesce(max(seq),0) FROM audit_logs").fetchone()[0], core.day())

    def mirror(self):
        # All changes come from one isolated v17 SQLite workspace. Never mirror local user/session stores.
        if self.retry:
            generation, stamp = self.retry
        else:
            generation = secrets.token_hex(16)
            stamp = self.stamp_now()
            payload = {}
            pending = []
            for ix, space in enumerate(spaces):
                with core.store(space, write=False) as db:
                    state = ops.snapshot(db)
                    for asset in state["assets"]:
                        if (ix, asset["id"]) not in self.sent:
                            pending.append((ix, space, asset))
                    payload["demo" if ix else "live"] = dict(
                        boot=server.boot(request_for(space)),
                        state=state,
                        dayReport=shop.report(db, dict(period="today")),
                    )

            def send_file(item):
                ix, space, a = item
                raw = files.path(space, a["sha"]).read_bytes()
                core.check(core.digest(raw) == a["sha"], "File verification failed")
                self.call("file-put", raw, space=ix, ref=a["sha"], filename=a["name"], fid=a["id"])
                return ix, a["id"]

            with concurrent.futures.ThreadPoolExecutor(3) as pool:
                self.sent.update(pool.map(send_file, pending))
            with (
                contextlib.closing(core.connect()) as c,
                contextlib.closing(sqlite3.connect(":memory:")) as copy,
            ):
                c.backup(copy)
                core.check(
                    not copy.execute("SELECT 1 FROM users LIMIT 1").fetchone(),
                    "Unexpected local credentials",
                )
                database = gzip.compress(copy.serialize(), compresslevel=3)
            with concurrent.futures.ThreadPoolExecutor(2) as pool:
                f = pool.submit(self.call, "database", database, generation=generation)
                self.call("store", core.dump(payload).encode(), generation=generation)
                f.result()
            self.retry = (generation, stamp)
        self.call("publish", generation=generation, prior=self.gen or "")
        self.gen = generation
        self.stamp = stamp
        self.retry = None
        (core.HOME / "generation").write_text(self.gen)

    def handle(self, job):
        try:
            result = self.execute(job)
            code = 200
        except core.Problem as e:
            code = e.status
            result = {"error": e.desc}
        except (
            ValueError,
            KeyError,
            AttributeError,
            TypeError,
            IndexError,
            OverflowError,
            sqlite3.IntegrityError,
        ):
            code = 422
            result = {"error": "Dữ liệu sai định dạng hoặc trùng bản ghi."}
        except Exception as ex:
            print("Command:", type(ex).__name__, flush=True)
            code = 500
            result = {"error": "Không xử lý được yêu cầu."}
        if self.stamp != self.stamp_now():
            self.mirror()
        self.call("complete", dict(ticket=job["ticket"], code=code, result=result), generation=self.gen)

    def prepare(self):
        status = self.call("status")
        core.check(status.get("storage"), "Missing file storage")
        self.gen = status.get("generation")
        local = core.HOME / "agency.sqlite"
        marker = core.HOME / "generation"
        if self.gen and not local.exists():
            packed = self.call("restore", binary=True, generation=self.gen)
            temp = local.with_suffix(".staging")
            temp.write_bytes(gzip.decompress(packed))
            with contextlib.closing(sqlite3.connect(temp)) as c:
                core.check(c.execute("PRAGMA integrity_check").fetchone()[0] == "ok", "Invalid database")
            temp.replace(local)
            marker.write_text(self.gen)
        if self.gen:
            core.check(
                marker.is_file() and marker.read_text() == self.gen,
                "Vui lòng đối soát bản sao trước khi chạy",
            )
        else:
            core.check(not marker.exists(), "Không thấy thế hệ đã lưu trên máy chủ")
        core.migrate()
        for ix, space in enumerate(spaces):
            with core.store(space, write=False) as db:
                for a in db.all("assets"):
                    target = files.path(space, a["sha"])
                    if not target.exists():
                        raw = self.call("file-get", binary=True, space=ix, ref=a["sha"])
                        core.check(core.digest(raw) == a["sha"], "Tệp không toàn vẹn")
                        target.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
                        target.write_bytes(raw)
        print("Legacy snapshot", self.call("backup-office"), flush=True)
        self.mirror()

    def loop(self):
        self.prepare()
        print("SANG LAB OS v17 connected", flush=True)
        for kind in ("agency", "agency", "media"):
            threading.Thread(target=worker.loop, args=(kind,), daemon=True).start()
        time.sleep(1)
        self.stamp = None
        while True:
            try:
                if self.retry or self.stamp != self.stamp_now():
                    self.mirror()
                job = self.call("poll", generation=self.gen)
                if job.get("idle"):
                    time.sleep(2.4)
                else:
                    self.handle(job)
            except Exception as exc:
                print("Relay:", type(exc).__name__, getattr(exc, "code", ""), flush=True)
                if getattr(exc, "code", None) in (403, 401, 409):
                    return
                time.sleep(6)


def main():
    os.umask(0o077)
    if not os.environ.get("SANG_HOME") or not core.HOME.name.endswith("-hosted17"):
        raise SystemExit("Set SANG_HOME to a dedicated empty path ending with -hosted17.")
    core.HOME.mkdir(mode=0o700, parents=True, exist_ok=True)
    lock = (core.HOME / "run.lock").open("a")
    fcntl.flock(lock.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
    token = getpass.getpass("Sites service access: ")
    if not token:
        raise SystemExit("Access missing")
    service = Relay(token)
    try:
        service.loop()
    except Exception as e:
        print("Startup:", type(e).__name__, getattr(e, "code", ""), getattr(e, "desc", ""), flush=True)
        raise SystemExit(1)


if __name__ == "__main__":
    main()
