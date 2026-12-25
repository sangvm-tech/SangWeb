import contextlib, os, time, threading, traceback
from collections import defaultdict, deque
from fastapi import FastAPI, Request, UploadFile, File, Form
from fastapi.responses import JSONResponse, FileResponse, Response, RedirectResponse
from .core import *
from . import files, ops, shop, flow, bridge, legacy


@contextlib.asynccontextmanager
async def lifespan(app):
    migrate()
    yield


app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None, lifespan=lifespan)
rates = defaultdict(deque)
lock = threading.Lock()


def limit(identity, cap):
    with lock:
        q = rates[identity]
        n = clock()
        while q and q[0] < n - 60:
            q.popleft()
        check(len(q) < cap, "Thử lại sau một phút", 429)
        q.append(n)


@app.middleware("http")
async def secure(req, call_next):
    path = req.url.path
    try:
        check(int(req.headers.get("content-length", "0")) <= 270000000, "Tệp quá lớn", 413)
        if req.method != "GET":
            check(
                req.headers.get("sec-fetch-site", "same-origin") in ("none", "same-origin")
                and (
                    req.headers.get("x-sang") == "1"
                    or path.startswith("/api/")
                    and req.headers.get("x-nep") == "1"
                ),
                "Yêu cầu không hợp lệ",
                403,
            )
        if (
            path == "/login"
            or path == "/session"
            and req.method == "POST"
            or path
            in (
                "/sang-lab-os.svg",
                "/sang-icon.svg",
                "/font4.ttf",
                "/font6.ttf",
                "/favicon.png",
                "/hub.css",
                "/login.js",
            )
        ):
            if path == "/session":
                limit(req.client.host, 15)
        else:
            token = req.cookies.get("sang", "")
            u = auth(token)
            if req.headers.get("x-demo") == "1" or req.query_params.get("demo") == "1":
                u["space"] += ".demo"
            req.state.info = u
            limit(u["login"], 300)
            if req.method != "GET":
                limit(("post", u["login"]), 80)
        res = await call_next(req)
    except Problem as e:
        if e.status == 401 and req.method == "GET" and not path.startswith(("/v1/", "/api/")):
            return RedirectResponse("/login")
        res = JSONResponse({"error": e.desc}, e.status)
    except (
        ValueError,
        KeyError,
        IndexError,
        TypeError,
        OverflowError,
        AttributeError,
        sqlite3.IntegrityError,
    ):
        res = JSONResponse({"error": "Dữ liệu sai định dạng hoặc bản ghi trùng."}, 422)
    except Exception as e:
        print("Request error", type(e).__name__, flush=True)
        res = JSONResponse({"error": "Không xử lý được yêu cầu."}, 500)
    res.headers.update(
        {
            "Cache-Control": "private, no-store",
            "X-Content-Type-Options": "nosniff",
            "Referrer-Policy": "no-referrer",
            "X-Frame-Options": "DENY",
            "Content-Security-Policy": "default-src 'self'; script-src 'self' 'unsafe-inline'; object-src 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'",
        }
    )
    if path not in ("/office", "/index.html"):
        res.headers["Content-Security-Policy"] = res.headers["Content-Security-Policy"].replace(
            "script-src 'self' 'unsafe-inline'", "script-src 'self'"
        )
    return res


def access(req, write=True):
    u = req.state.info
    return store(u["space"], u["login"], u["role"], write)


@app.post("/session")
def login(req: Request, d: dict):
    v = sign(key(d["login"]), text(d["password"], 300))
    res = JSONResponse({"ok": True})
    res.set_cookie(
        "sang",
        v,
        secure=os.getenv("SANG_HTTPS") == "1" or req.url.scheme == "https",
        httponly=True,
        samesite="strict",
        max_age=43200,
    )
    return res


@app.post("/logout")
def logout(req: Request):
    with access(req) as db:
        db.c.execute("DELETE FROM sessions WHERE token=?", (digest(req.cookies["sang"].encode()),))
    res = JSONResponse({"ok": True})
    res.delete_cookie("sang")
    return res


@app.get("/v1/boot")
def boot(req: Request):
    with access(req, False) as db:
        return dict(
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


@app.get("/v1/state")
def state(req: Request):
    with access(req, False) as db:
        return ops.snapshot(db)


@app.post("/v1/do/{op}")
def do(op: str, d: dict, req: Request):
    check(len(dump(d)) < 3500000, "Yêu cầu quá dài")
    with access(req) as db:
        if op in ("report", "assistant", "cost", "search", "history"):
            check(db.role != "viewer" or op in ("cost",), "Cần quyền vận hành", 403)
            return ops.dispatch(db, op, d)
        check(db.role != "viewer", "Chỉ đọc", 403)
        return db.once(
            key(req.headers.get("idempotency-key", "")),
            {"op": op, "by": db.actor, "data": d},
            lambda: ops.dispatch(db, op, d),
        )


@app.post("/v1/upload")
def upload(
    req: Request,
    file: UploadFile = File(...),
    project: str = Form(""),
    rights: bool = Form(False),
    source: str = Form(""),
    client: str = Form(""),
    brand: str = Form(""),
):
    raw = file.file.read(256 * 1024 * 1024 + 1)
    with access(req) as db:
        check(db.role != "viewer", "Chỉ đọc", 403)
        if brand:
            check(db.get("brands", brand)["client"] == client, "Thương hiệu không khớp")
        if client:
            db.get("clients", client)
        return db.once(
            req.headers.get("idempotency-key", ""),
            [file.filename, digest(raw), project, client, brand, source, rights],
            lambda: files.put(db, file.filename, raw, project, rights, source, client, brand),
        )


@app.get("/v1/files/{i}")
def download(i: str, req: Request, inline: bool = False):
    with access(req, False) as db:
        check(db.role != "viewer", "Không có quyền tải tài liệu", 403)
        a = db.get("assets", i)
        safe = inline and a["name"].split(".")[-1].lower() in ("jpg", "png", "jpeg", "webp", "mp4", "webm")
        return FileResponse(
            files.path(db.s, a["sha"]),
            filename=a["name"],
            content_disposition_type="inline" if safe else "attachment",
            media_type=None if safe else "application/octet-stream",
        )


@app.get("/v1/export/{kind}/{fmt}")
def export(
    req: Request,
    kind: str,
    fmt: str,
    project: str = "",
    period: str = "month",
    start: str = "",
    end: str = "",
    sku: str = "",
    category: str = "",
    channel: str = "",
):
    with access(req) as db:
        db.ceo()
        if kind == "project" and fmt == "zip":
            data = files.archive(db, project)
        elif kind == "editorial" and fmt == "xlsx":
            from .editorial import package

            data = package(db, project)
        elif kind == "approved" and fmt == "zip":
            data = files.approved_archive(db, project)
        elif kind == "shop" and fmt == "json":
            data = dump(bridge.outgoing(db)).encode()
        else:
            check(kind in ops.KINDS + ["business"], "Không thể xuất bảng này")
            if kind == "business":
                m = shop.report(
                    db,
                    dict(period=period, start=start, end=end, sku=sku, category=category, channel=channel),
                )
                rows = [{"Chỉ tiêu": k, "Giá trị": v} for k, v in m.items()]
            else:
                rows = db.all(kind, project or None)
            data = files.export(fmt, "SANG LAB OS · " + kind, rows)
        db.log("export", kind, fmt)
        return Response(
            data,
            media_type="application/octet-stream",
            headers={"Content-Disposition": 'attachment; filename="SANG-' + kind + "." + fmt + '"'},
        )


@app.api_route("/api/{endpoint}", methods=["GET", "POST"])
async def old(req: Request, endpoint: str):
    from starlette.concurrency import run_in_threadpool

    check(req.state.info["role"] == "ceo", "Văn phòng v15 dành cho CEO", 403)
    check(endpoint not in ("weather", "places"), "Chưa cho phép gửi vị trí ra ngoài", 403)
    path = req.url.path + ("?" + req.url.query if req.url.query else "")
    status, v = await run_in_threadpool(
        legacy.rpc, path, req.state.info["space"], await req.json() if req.method == "POST" else None
    )
    return JSONResponse(v, status)


@app.get("/")
@app.get("/{name}")
def web(req: Request, name: str = ""):
    name = {
        "": "hub.html",
        "login": "login.html",
        "office": "index.html",
        "hub": "hub.html",
        "signin-with-chatgpt": "login.html",
        "signout-with-chatgpt": "login.html",
    }.get(name, name)
    f = ROOT / "web" / name
    check(
        f.is_file() and f.parent.resolve() == ROOT / "web" and not f.is_symlink(),
        "Không tìm thấy trang",
        404,
    )
    if name == "index.html":
        content = (
            f.read_text()
            .replace("__RELEASE__", "local")
            .replace("</body>", '<script src="/local-link.js"></script></body>')
        )
        return Response(content, media_type="text/html")
    return FileResponse(f)
