import subprocess, threading, sys, urllib.error, time
from .core import *

lock = threading.Lock()
proc = None


def rpc(path, owner, body):
    global proc
    with lock:
        if not proc or proc.poll() != None:
            HOME.mkdir(parents=True, exist_ok=True)
            proc = subprocess.Popen(
                ["node", "scripts/local-office.mjs", str(HOME / "office.sqlite")],
                cwd=ROOT,
                stdin=subprocess.PIPE,
                stdout=subprocess.PIPE,
                text=True,
            )
        proc.stdin.write(dump(dict(path=path, owner=owner, body=body)) + "\n")
        proc.stdin.flush()
        return json.loads(proc.stdout.readline())


if __name__ == "__main__":
    sys.path.insert(0, str(ROOT / "ai"))
    import runner

    from urllib.parse import urlsplit
    from .agent import NoRedirect
    import urllib.request

    base = urlsplit(runner.director.BASE)
    check(
        base.scheme == "http" and base.hostname in ("127.0.0.1", "localhost", "::1"),
        "Chỉ sử dụng mô hình nội bộ",
    )
    urllib.request.install_opener(
        urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect())
    )

    def local(path, data):
        status, value = rpc(path, None, data)
        if status >= 400:
            raise urllib.error.HTTPError("local", status, "Queue", {}, None)
        return value

    runner.call = local
    runner.run_loop()
