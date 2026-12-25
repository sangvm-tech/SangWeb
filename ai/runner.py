"""Connect the local model to the private SANG LAB OS assignment queue."""
import getpass
import hmac
import json
import os
import sys
import threading
import time
import urllib.error
import urllib.request

os.environ.setdefault("AI_BASE", "http://127.0.0.1:18461/v1")
os.environ.setdefault("AI_MODEL", "Qwen3-4B")

import director
import jobs



class NeverRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


http = urllib.request.build_opener(NeverRedirect)
base = "https://workspace.example.invalid"
access = None


def service_runner_key(token):
    """Derive a runner-specific proof without sending the Sites token to the Worker."""
    return hmac.digest(token.encode(), ("SANG LAB OS / runner / " + base).encode(), "sha256").hex()


def call(path, data):
    if not access:
        raise RuntimeError("Missing service credentials")
    req = urllib.request.Request(
        base + path, data=json.dumps(data).encode(),
        headers={
            "Content-Type": "application/json",
            "OAI-Sites-Authorization": "Bearer " + access[0],
            "X-Nep-Runner": access[1],
        },
    )
    with http.open(req, timeout=22) as response:
        return json.load(response)


def process(item):
    original=item['job']
    ident={'id':original['id'],'lease':item['lease']}
    task_list=original.get('tasks',[])
    def report(stage,summary='',error=''):
        msg=dict(ident,status=stage,tasks=task_list,report=summary,error=error)
        for wait in (1,4,9,15):
            try:
                call('/runner/result',msg)
                return
            except urllib.error.HTTPError as err:
                if err.code==409: raise InterruptedError
                if err.code<500: raise
            except OSError:pass
            time.sleep(wait)
        raise InterruptedError
    try:
        job=jobs.create(original)
        job['tasks']=task_list
        if not task_list:
            for idx,t in director.plan(job):
                task_list.append(dict(job['team'][idx],task=t,output=""))
        for t in task_list:
            if t.get('output'):continue
            report('running')
            t['output']=director.work(job,t)
        report('reporting')
        report('done',director.report(job))
    except InterruptedError:
        return
    except Exception:
        report('failed',error='Việc bị gián đoạn. Hãy nhấn Tiếp tục hoặc thử lại với yêu cầu ngắn hơn.')


def heartbeat(event,ident):
    while not event.wait(35):
        try:
            if not call('/runner/poll',ident).get('active'):return
        except Exception:pass


def main():
    global access
    if sys.argv[1:] not in ([], ["check"]):
        raise SystemExit("Usage: python ai/runner.py [check]")
    token = getpass.getpass("Sites service token: ")
    key = getpass.getpass("Runner key (Enter for service key): ")
    access = (token, key or service_runner_key(token))
    if not all(access):
        raise SystemExit("Both credentials are required.")
    if sys.argv[1:] == ["check"]:
        if not director.ready():
            raise SystemExit("Model unavailable")
        try:
            result = call("/runner/poll", {"busy": "check", "lease": "check"})
            if "active" not in result:
                raise SystemExit("Unexpected service response")
        except urllib.error.HTTPError as err:
            raise SystemExit(f"Runner unavailable (HTTP {err.code})") from None
        print("Model and private assignment queue connected")
        return

    run_loop()


def run_loop():
    print('Checking model and private assignment connection',flush=True)
    seen=False
    while True:
        try:
            if not director.ready():
                time.sleep(15)
                continue
            data=call('/runner/poll',{})
            if not seen:
                print('Model and private assignment queue connected',flush=True)
                seen=True
            if 'job' in data:
                event=threading.Event()
                threading.Thread(target=heartbeat,args=(event,{'busy':data['job']['id'],'lease':data['lease']}),daemon=True).start()
                try:process(data)
                finally:event.set()
            else:
                time.sleep(30)
        except urllib.error.HTTPError as err:
            if err.code in (401,403):raise SystemExit('Runner authorization failed')
            time.sleep(35)
        except Exception:
            time.sleep(30)


if __name__ == "__main__":
    main()
