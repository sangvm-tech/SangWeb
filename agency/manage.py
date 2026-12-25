import argparse, getpass, shutil, os, sqlite3
from .core import *


def main():
    p = argparse.ArgumentParser()
    subs = p.add_subparsers(dest="action", required=True)
    subs.add_parser("init")
    u = subs.add_parser("user")
    u.add_argument("login")
    u.add_argument("--role", choices=["ceo", "viewer", "operator"], default="ceo")
    u.add_argument("--space", default="lab")
    b = subs.add_parser("backup")
    b.add_argument("folder", type=Path)
    r = subs.add_parser("restore")
    r.add_argument("folder", type=Path)
    args = p.parse_args()
    os.umask(0o077)
    if args.action == "restore":
        check(not HOME.exists(), "Chỉ phục hồi vào SANG_HOME mới")
        check((args.folder / "agency.sqlite").is_file(), "Không có dữ liệu")
        shutil.copytree(args.folder, HOME)
        with contextlib.closing(connect()) as c:
            check(c.execute("PRAGMA integrity_check").fetchone()[0] == "ok", "Bản sao không toàn vẹn")
            c.execute("DELETE FROM sessions")
            if c.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='exchanges'").fetchone():
                c.execute("UPDATE exchanges SET enabled=0,lease=NULL,expires=NULL")
            c.execute("UPDATE queue SET lease=NULL,expires=NULL")
    migrate()
    if args.action == "user":
        pw = getpass.getpass("Mật khẩu (ít nhất 12 ký tự): ")
        check(pw == pw.strip() and pw == getpass.getpass("Nhập lại: "), "Mật khẩu khác nhau")
        user(args.login, pw, args.role, args.space)
    if args.action == "backup":
        dest = args.folder.resolve()
        check(HOME not in dest.parents, "Không đặt bản sao trong vùng đang chạy")
        dest.mkdir(mode=0o700, parents=True)
        for name in ("agency.sqlite", "office.sqlite"):
            if not (HOME / name).exists():
                continue
            with (
                contextlib.closing(sqlite3.connect(HOME / name)) as src,
                contextlib.closing(sqlite3.connect(dest / name)) as dst,
            ):
                src.backup(dst)
                if name == "agency.sqlite":
                    dst.execute("DELETE FROM sessions")
                    dst.commit()
        if (HOME / "files").exists():
            shutil.copytree(HOME / "files", dest / "files")
    print("OK")


if __name__ == "__main__":
    main()
