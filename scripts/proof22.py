"""End-to-end proof with real local inference, SQLite, Worker and no production writes."""
import base64,html,json,secrets,subprocess,sys,os
from pathlib import Path
from agency.engineering import work, head
from agency.core import ROOT
output=Path(os.getenv("PROOF_DIR",str(ROOT/".var"/"proof22")))
output.mkdir(exist_ok=True,parents=True)
with subprocess.Popen(["node","tests/hosted_mock.mjs"],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True) as proc:
    def call(path,data=None,raw=False):
        msg=dict(path=path)
        if path.startswith("/lab-worker/"):msg["service"]="test"
        if data is not None:msg["body"]=base64.b64encode(json.dumps(data).encode()).decode()
        proc.stdin.write(json.dumps(msg)+"\n")
        proc.stdin.flush()
        response=json.loads(proc.stdout.readline())
        result=base64.b64decode(response["body"])
        assert response["status"] in (200,201),(path,response["status"],result[:100])
        return result.decode() if raw else json.loads(result)
    try:
        issued=call("/eng-api/create",dict(brief="Chuyển nút Đăng nhập nhân viên sang bên phải."))
        claim=call("/lab-worker/engineering-poll",dict(base=head(),model="Qwen3-4B"))
        task=claim["task"]
        assert task["id"]==issued["id"]
        def record(action,**fields):
            print(action,fields.get('reason',''),flush=True)
            return call("/lab-worker/engineering-step",dict(id=task["id"],lease=claim["lease"],state=action,**fields))
        work(task,claim["config"],record)
        key=issued["id"]
        r=call("/eng-api/detail?id="+key)
        assert r["state"]=="waiting",r.get("reason")
        previews=[call("/eng-api/preview?id="+key+"&after="+str(i),raw=True) for i in range(2)]
        assert r["artifact"]["css"] in previews[1] and r["artifact"]["css"] not in previews[0]
        assert all("<script" not in s and "<form inert" in s for s in previews)
        result=r["artifact"]
        (output/"proof.patch").write_text(result["diff"])
        (output/"proof.json").write_text(json.dumps(dict(task=task,analysis=r["analysis"],artifact=result,events=r["events"]),ensure_ascii=False,indent=2))
        page="""<!doctype html><html lang=vi><meta charset=utf-8><meta name=viewport content='width=device-width,initial-scale=1'>
        <title>So sánh bản sửa · SANG LAB OS</title><style>*{box-sizing:border-box}body{font:16px system-ui;color:#1d2041;margin:0;background:#f2f4fd;padding:3vw}main{max-width:1200px;margin:auto}section{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(420px,100%),1fr));gap:18px}iframe{border:none;border-radius:18px;width:100%;height:730px;box-shadow:0 4px 18px #25397212}small{color:#5842d6;font-weight:bold;letter-spacing:.07em}h1{margin:.45em 0;font-size:clamp(23px,4vw,34px)}pre{padding:16px;color:white;background:#222441;white-space:pre-wrap;border-radius:13px;overflow-wrap:anywhere}</style>
        <main><small>SANG LAB OS · KIỂM THỬ CÁCH LY</small><h1>Chuyển nút đăng nhập sang bên phải</h1><p>Hai biểu mẫu đã tắt chức năng nhập và gửi dữ liệu. Bản đề xuất chưa được phát hành.</p><section>"""
        for i,p in enumerate(previews):
            page+="<div><h2>"+("Đề xuất" if i else "Hiện tại")+'</h2><iframe sandbox srcdoc="'+html.escape(p,quote=True)+'"></iframe></div>'
        page+="</section><h2>Kiểm thử và đánh giá</h2>"+"".join("<p>✓ "+html.escape(c["name"])+"</p>" for c in result["checks"])
        page+="<p>"+html.escape(result["review"]["text"])+"</p><pre>"+html.escape(result["diff"])+"</pre></main></html>"
        (output/"SANG-LAB-Preview.html").write_text(page)
        print("Verified diff, review, actual Worker preview, checks:",len(result["checks"]), "tokens:",result["tokens"])
    finally:
        proc.stdin.close()
        proc.wait(timeout=5)
