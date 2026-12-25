"""Disposable QA database, never reuse live configuration or keys."""

import argparse, os, tempfile, secrets
import uvicorn

parser = argparse.ArgumentParser()
parser.add_argument("--host", default="127.0.0.1")
parser.add_argument("--port", type=int, default=4173)
args, _ = parser.parse_known_args()
with tempfile.TemporaryDirectory() as folder:
    os.environ["SANG_HOME"] = folder
    os.environ.pop("AGENCY_BRIDGE_KEY", None)
    from agency.core import migrate, user

    migrate()
    token = secrets.token_urlsafe(16)
    user("qa", token)
    print("QA only · qa /", token, flush=True)
    uvicorn.run("agency.server:app", host=args.host, port=args.port)
