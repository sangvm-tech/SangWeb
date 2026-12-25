"""Single-host supervisor. Initial setup asks for a private password on the terminal."""

import argparse, contextlib, os, signal, subprocess, sys, time
from pathlib import Path

os.chdir(Path(__file__).resolve().parent)
os.umask(0o077)
from agency.core import connect, migrate


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=8787)
    parser.add_argument("--workers", type=int, default=2, choices=range(1, 13))
    parser.add_argument("--no-office", action="store_true")
    args = parser.parse_args()
    migrate()
    with contextlib.closing(connect()) as c:
        first = not c.execute("SELECT 1 FROM users WHERE role='ceo'").fetchone()
    if first:
        print("Tạo tài khoản CEO sang cho máy này.", flush=True)
        subprocess.run([sys.executable, "-m", "agency.manage", "user", "sang"], check=True)
    commands = [["agency.worker", "agency"] for _ in range(args.workers)]
    commands.append(["agency.worker", "media"])
    if os.getenv("SANG_SHOP_SPACE"):
        commands.append(["agency.exchange"])
    if not args.no_office:
        commands.append(["agency.legacy"])
    commands.append(
        [
            "uvicorn",
            "agency.server:app",
            "--host",
            "127.0.0.1",
            "--port",
            str(args.port),
            "--no-proxy-headers",
            "--no-access-log",
        ]
    )
    procs = []

    def stop(*args):
        raise KeyboardInterrupt

    signal.signal(signal.SIGTERM, stop)
    try:
        for cmd in commands:
            procs.append(subprocess.Popen([sys.executable, "-m", *cmd]))
        print("SANG LAB OS · http://127.0.0.1:" + str(args.port) + " · Ctrl+C để dừng", flush=True)
        while True:
            if any(p.poll() is not None for p in procs):
                raise SystemExit("Một tiến trình đã dừng. Kiểm tra nhật ký trên máy chủ.")
            time.sleep(1)
    except KeyboardInterrupt:
        pass
    finally:
        for p in procs:
            if p.poll() is None:
                p.terminate()
        for p in procs:
            try:
                p.wait(8)
            except subprocess.TimeoutExpired:
                p.kill()
                p.wait()


if __name__ == "__main__":
    main()
