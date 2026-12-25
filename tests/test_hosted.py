import os, sys, json, base64, subprocess, tempfile, unittest, io, zipfile, urllib.parse
from tests.test_agency import Base
from agency import core, hosted, worker
from pathlib import Path
from unittest.mock import patch


@unittest.skipUnless(Path("dist/server/index.js").exists(), "Run npm run build first")
class Hosted(Base):
    def test_worker_python_roundtrip(self):
        proc = subprocess.Popen(
            ["node", "tests/hosted_mock.mjs"], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True
        )
        self.addCleanup(proc.wait, 5)
        self.addCleanup(proc.stdout.close)
        self.addCleanup(proc.stdin.close)

        def ipc(path="", data=None, status=200, **kw):
            msg = dict(path=path, **kw)
            if data != None:
                msg["body"] = base64.b64encode(
                    data if isinstance(data, bytes) else core.dump(data).encode()
                ).decode()
            proc.stdin.write(json.dumps(msg) + "\n")
            proc.stdin.flush()
            result = json.loads(proc.stdout.readline())
            if not result:
                return
            b = base64.b64decode(result["body"])
            self.assertEqual(status, result["status"], b[:150])
            return b

        def service(op, body=None, binary=False, **qs):
            b = ipc(
                "/lab-worker/" + op + "?" + urllib.parse.urlencode(qs),
                body if body != None else {},
                service="test",
            )
            return b if binary else json.loads(b)

        relay = hosted.Relay("fixture")
        relay.call = service
        ipc("/lab-worker/poll", {}, service="bad", status=403)
        ipc("/v1/state", owner="other", status=403)
        relay.prepare()
        self.assertIn(b"hub.js", ipc("/"))
        self.assertIn(b"office.js", ipc("/office"))
        self.assertIn(b"staffLogin", ipc("/", owner="other"))

        def state():
            return json.loads(ipc("/v1/state"))

        self.assertEqual(state()["older"]["rev"], 7)
        self.assertEqual(len(json.loads(ipc("/v1/boot"))["roles"]), 91)

        def step():
            job = service("poll", generation=relay.gen)
            self.assertIn("ticket", job)
            relay.handle(job)
            return ipc(wait=True)

        ipc(
            "/v1/do/plan",
            dict(
                brief="QA",
                nodes=[
                    dict(
                        key="write",
                        agent=22,
                        type="Create Document",
                        title="Lập tài liệu",
                        expected="Đầu ra",
                        deps=[],
                    )
                ],
            ),
            start=True,
        )
        project = json.loads(step())["id"]
        self.assertTrue(worker.work())
        relay.mirror()
        t = state()["tasks"][0]
        self.assertEqual(t["status"], "WAITING_CEO")
        self.assertEqual(t["project"], project)
        self.assertFalse(json.loads(ipc("/v1/state", demo=True))["projects"])
        ipc("/v1/do/action", dict(op="approve", id=t["id"]), start=True)
        step()
        ipc("/v1/export/approved/zip?project=" + project, start=True)
        self.assertIsNone(zipfile.ZipFile(io.BytesIO(step())).testzip())
        ipc("/v1/upload", start=True, file=True)
        a = json.loads(step())["id"]
        self.assertEqual(ipc("/v1/files/" + a), b"fixture test file")
        ipc("/v1/files/" + a, demo=True, status=404)
        self.assertEqual(state()["older"]["rev"], 7)
        self.assertEqual(json.loads(ipc("/api/state"))["projects"][0]["name"], "Kiểm thử di sản")
        self.assertEqual(len(json.loads(ipc("/v1/state"))["projects"]), 1)
        self.assertTrue(service("restore", binary=True, generation=relay.gen))
        # Real Worker and D1 contract, no live identities.
        def team(path, person="qa", data=None, code=200, scope="agency", **more):
            sep = "&" if "?" in path else "?"
            return json.loads(ipc("/team-api/" + path + sep + "scope=" + scope, data, status=code, owner=person, **more))
        self.assertIn(b"collaboration.js", ipc("/team"))
        team("state", "none", code=403)
        leader = team("account", data=dict(name="Quản lý",email="Head@example.test",agency=2,tiny=1),code=201)["id"]
        guest = team("account", data=dict(name="Cộng tác viên",email="guest@example.test",agency=1,tiny=0),code=201)["id"]
        other = team("account", data=dict(name="Người mới",email="other@example.test",agency=1,tiny=2),code=201)["id"]
        team("account", data=dict(name="Trùng",email="guest@example.test",agency=1,tiny=1),code=409)
        self.assertIn(b"collaboration.js",ipc("/",owner="head"))
        for user, uid in (("head",leader),("guest",guest),("other",other)):
            self.assertTrue(team("state",user)["pending"])
            team("accept",user,dict(id=uid))
            self.assertFalse(team("state",user).get("pending"))
            ipc("/v1/state",owner=user,status=403)
        team("state","new",code=403,email="guest@example.test")
        team("account","head",dict(id=guest,agency=2,tiny=2),403)
        team("state","guest",code=403,scope="tiny")
        self.assertFalse(team("state","guest")["targets"])
        self.assertNotIn("@example.test",json.dumps(team("state","head")))
        work="1"*32
        params=dict(id=work,title="Giao nội dung",brief="Nội dung riêng",assignee=guest,due="2027-01-02",priority="urgent")
        team("assign","head",params,403,scope="tiny")
        team("assign","other",params,409,scope="tiny")
        team("assign","guest",dict(params,assignee=leader),403)
        team("assign","head",dict(params,project=project),403)
        team("assign",data=dict(params,project=project),code=400,scope="tiny")
        team("assign",data=dict(params,project=project,source=t["id"]),code=201)
        team("assign",data=params,code=409)
        path="detail?id="+work
        self.assertNotIn("project",team(path,"guest")["task"])
        team(path,"head",code=404)
        team(path,code=404,scope="tiny")
        self.assertEqual(team("state","head")["tasks"],[])
        def act(name,who,rev,code=200,**data):
            team("change",who,dict(id=work,verb=name,revision=rev,**data),code)
        act("start","guest",1)
        act("approve","guest",2,403)
        act("submit","guest",2,400)
        act("submit","guest",2,note="Lần một")
        act("approve","qa",2,409)
        act("revise","qa",3,note="Sửa nội dung")
        act("transfer","qa",4,assignee=other)
        team(path,"guest",code=404)
        self.assertEqual(len(team(path,"other")["events"]),1)
        self.assertEqual(len(team(path)["events"]),5)
        act("submit","other",5,note="Lần hai")
        act("approve","qa",6)
        self.assertEqual(team(path)["task"]["status"],"done")
        act("comment","other",7,403,note="Sau duyệt")
        work="2"*32
        team("assign","head",dict(params,id=work),201)
        act("submit","guest",1,note="Xong")
        act("approve","head",2)
        team("assign","other",dict(params,id="3"*32,assignee=leader),201,scope="tiny")
        self.assertEqual(len(team("state","head",scope="tiny")["tasks"]),1)
        acct=next(a for a in team("state")["accounts"] if a["id"]==leader)
        team("account",data=dict(acct,enabled=False))
        team("state","head",code=403)
        team("state","head",code=403,scope="tiny")
        team("account",data=dict(acct,enabled=True),code=409)
        self.assertEqual(state()["older"]["rev"],7)
        # Anonymous visitors and unrelated ChatGPT users can only load the entry screen.
        for route in ("/", "/team", "/staff", "/office", "/hub"):
            self.assertIn(b'id="staffLogin"', ipc(route, anonymous=True))
        for route in ("/api/state", "/api/jobs", "/team-api/state", "/v1/state", "/hub.js", "/office.js", "/index.html"):
            ipc(route, anonymous=True, status=401)
            ipc(route, owner="no-access", status=403)
        ipc("/team-api/account", {}, anonymous=True, status=401)
        ipc("/staff-api/state", status=401)  # CEO session alone cannot impersonate a staff member

        def staff(path, data=None, code=200, jar="member", anon=True, **kw):
            return json.loads(ipc("/staff-api/"+path, data, status=code, jar=jar, anonymous=anon, **kw))

        staff("state", code=401)
        login = dict(username="Nhan.Vien", password="QA only fixture 1103")
        account = dict(**login,name="Nhân viên",agency=1,tiny=0)
        team("account",data=dict(account, password="weak"),code=400)
        team("account",data=dict(account, username=""),code=400)
        team("account",data=account,person="other",code=403)
        created = team("account",data=account,code=201)["id"]
        team("account",data=dict(account,username="nhan.vien"),code=409)
        team("state",person="local:"+created,code=403)
        staff("login",login,403,origin="https://another.test")
        unknown=staff("login",dict(login,username="unknown"),401)
        self.assertEqual(unknown,staff("login",dict(login,password="bad"),401))
        staff("login",dict(login,username="NHAN.VIEN"))
        staff("login",login,jar="second")
        staff("account",account,403,anon=False)
        mine = staff("state",anon=False)
        self.assertFalse(mine["self"]["owner"])
        self.assertEqual(mine["self"]["id"],created)
        self.assertEqual(mine["accounts"],[])
        self.assertEqual(mine["tasks"],[])
        staff("state?scope=tiny",code=403)
        staff("assign",params,403)
        staff("detail?id="+work,code=404)
        ipc("/v1/state",jar="member",anonymous=True,status=401)
        ipc("/team-api/account",account,jar="member",anonymous=True,status=401)
        work="a"*32
        team("assign",data=dict(params,id=work,assignee=created),code=201)
        self.assertEqual([w["id"] for w in staff("state")["tasks"]],[work])
        staff("change",dict(id=work,verb="start",revision=1))
        self.assertEqual(team("detail?id="+work)["task"]["status"],"doing")
        staff("logout",{},clone="revoked")
        staff("state",code=401)
        staff("state",code=401,jar="revoked")
        staff("state",jar="second")

        def get_user(uid):
            info=team("state")
            self.assertNotIn("password",json.dumps(info))
            item = next(a for a in info["accounts"] if a["id"]==uid)
            item["enabled"]=bool(item["enabled"])
            return item
        before = get_user(created)
        self.assertEqual(before["username"],"nhan.vien")
        self.assertTrue(before["joined"])
        login["password"]="QA reset fixture 1104"
        team("account",data=dict(before,**login,tiny=2))
        staff("state",code=401,jar="second")
        staff("login",account,401)
        staff("login",login)
        self.assertEqual(staff("state?scope=tiny")["self"]["tiny"],2)
        self.assertEqual(staff("state")["tasks"][0]["status"],"doing")
        team("account",data=dict(get_user(created),enabled=False,password=""))
        staff("state",code=401)
        self.assertEqual(unknown,staff("login",login,401))
        team("account",data=dict(get_user(created),enabled=True,password=""))
        staff("state",code=401)
        staff("login",login)
        # Switch an existing linked email to password auth. Preserve its tasks and remove email access.
        prev = team("state","other")["tasks"]
        team("account",data=dict(get_user(other),**login),code=409)
        alternate=dict(login,username="dieu.phoi")
        team("account",data=dict(get_user(other),**alternate))
        team("state","other",code=403)
        staff("login",alternate,jar="converted")
        self.assertEqual(staff("state",jar="converted")["tasks"],prev)
        staff("state",jar="converted",expire=True,code=401)
        for _ in range(8):
            staff("login",dict(login,password="wrong"),401)
        staff("login",login,429)
        self.assertEqual(state()["older"]["rev"],7)
        # v22: staff see the 3D map without any customer, meeting or project details.
        def local(path, data=None, status=200, jar="member"):
            return ipc(path, data, status=status, anonymous=True, jar=jar)
        self.assertIn(b'data-visit="1"',local("/office"))
        self.assertIn(b"office.js",ipc("/office",owner="guest"))
        self.assertIn(b"function campusPlan",local("/campus.js"))
        self.assertEqual(len(json.loads(local("/visit/boot"))["engineering"]["people"]),50)
        redacted=json.loads(local("/visit/state"))
        self.assertFalse(redacted["projects"] or redacted["meetings"])
        self.assertNotIn("older",redacted)
        self.assertTrue(all(t["title"]=="Nhiệm vụ nội bộ" for t in redacted["tasks"]))
        local("/v1/state",status=401)
        ipc("/v1/state",jar="member",status=401)
        local("/api/state",status=401)
        local("/eng-api/settings",{},403)
        local("/eng-api/state",status=401,jar="nobody")
        local("/staff-api/account",dict(account,admin=1),403)
        supervisor=dict(name="QA quản trị",username="test.manage",password="qa-fixture-password",admin=1)
        boss=team("account",data=supervisor,code=201)["id"]
        staff("login",supervisor,jar="admin")
        def admin(path,data=None,code=200):
            return local(path,data,code,jar="admin")
        self.assertIn(b"hub.js",admin("/hub"))
        self.assertIn(b"hub.js",admin("/?live=1&source=app"))
        for route in ["/app","/team","/office","/engineering","/hub"]:
            for page in (admin(route),local(route)):
                self.assertIn(b'/manifest.webmanifest',page)
                self.assertIn(b'/mobile.js',page)
        self.assertIn(b"staffLogin",local("/?live=1&source=app"))
        local("/member-api/view?view=orders&tiny=1&live=1",status=403)
        local("/v1/state?live=1",status=401)
        self.assertTrue(json.loads(admin("/v1/state"))["viewer"]["manager"])
        self.assertEqual(json.loads(admin("/api/state"))["rev"],7)
        self.assertTrue(json.loads(admin("/staff-api/state"))["self"]["owner"])
        self.assertFalse(json.loads(admin("/staff-api/state"))["self"]["founder"])
        for victim in ("ceo",boss):
            admin("/staff-api/account",dict(supervisor,id=victim,revision=1,enabled=False,admin=0),403)
        admin("/v1/do/settings",dict(ceo="Other"),403)
        admin("/v1/do/config",dict(ceo="Other"),403)
        admin("/staff-api/account",dict(account,username="new.member"),201)
        self.assertIn("new.member",[x["username"] for x in team("state")["accounts"]])
        # No implicit menu grants. Old role and task access are independent.
        catalog=team("state")["catalog"]
        self.assertEqual([len(catalog[k]) for k in ("agency","tiny")],[5,4])
        self.assertEqual(staff("state")["catalog"],{"agency":[],"tiny":[]})
        self.assertEqual(get_user(created)["menus"],{})
        read="/member-api/view?view="
        local(read+"projects",status=403)
        local("/hub?view=projects",status=403)
        local(read+"projects",jar="nobody",status=401)
        access=dict(agency=dict(home=dict(on=True,items=["projects"])),
                    tiny=dict(dashboard=dict(on=True,items=["products"]),
                              production=dict(on=False,items=["printers"])))
        demo_user=dict(account,username="menu.check",tiny=1,menus=access)
        uid=json.loads(admin("/staff-api/account",demo_user,201))["id"]
        staff("login",demo_user,jar="granted")
        def menu(path,status=200):
            return local(path,status=status,jar="granted")
        self.assertEqual(get_user(uid)["menus"],access)
        for invalid in [
            {"agency":{"home":{"on":True,"items":["orders"]}}},
            {"tiny":{"dashboard":{"on":True,"items":["printers"]}}},
            {"agency":{"home":{"on":1,"items":["tasks"]}}},
            {"agency":{"home":{"on":True,"items":["tasks","tasks"]}}},
            {"agency":{"home":{"on":True,"items":[]}}}, {"__proto__":{}},
            {"tiny":{"admin":{}}}, "{}", None, [],
        ]:
            admin("/staff-api/account",dict(get_user(uid),menus=invalid),400)
        self.assertEqual(get_user(uid)["menus"],access)
        self.assertIn(b"member-hub.js",menu("/hub?view=projects"))
        self.assertIn(b"member-hub.js",menu("/hub?view=products&tiny=1"))
        for path in ("/member-hub.js","/member-hub.css","/menu-catalog.js"):
            self.assertTrue(menu(path))
        data=json.loads(menu(read+"projects"))
        self.assertEqual(data["catalog"]["agency"][0]["items"][0]["id"],"projects")
        self.assertEqual(len(data["catalog"]["agency"][0]["items"]),1)
        self.assertEqual(len(data["catalog"]["tiny"]),1)
        self.assertEqual(data["rows"][0][0],"QA")
        self.assertFalse({"settings","older","accounts","tasks","demo","boot"}.intersection(data))
        self.assertTrue(json.loads(menu("/member-api/access?view=projects"))["revision"])
        for path in (read+"projects&tiny=1",read+"products",read+"tasks",read+"printers&tiny=1",
                     "/hub?view=tasks","/hub.html?view=printers&tiny=1","/?view=orders&tiny=1"):
            menu(path,403)
        for suffix in ("projects&tiny=2","projects&tiny=1&tiny=0","projects&view=tasks","projects&demo=1","projects&scope=tiny"):
            menu(read+suffix,400)
        for path in ("/v1/state","/v1/files/"+a,"/api/state","/hub.js"):
            menu(path,401)
        local(read+"projects",data={},status=400,jar="granted")
        staff("account",dict(get_user(uid),admin=1),403,jar="granted")
        self.assertIn(b'data-visit="1"',menu("/office"))
        # Pausing a group retains its subset. An edit takes effect even on an old tab.
        access["agency"]["home"]["on"]=False
        access["tiny"]["production"]["on"]=True
        original=get_user(uid)
        admin("/staff-api/account",dict(original,menus=access))
        admin("/staff-api/account",original,409)
        menu(read+"projects",401)
        staff("login",demo_user,jar="granted")
        menu(read+"projects",403)
        menu(read+"printers&tiny=1")
        self.assertEqual(get_user(uid)["menus"],access)
        # Saving from a pre-feature client retains the grants, scope 0 always wins.
        prior=get_user(uid)
        prior.pop("menus")
        team("account",data=dict(prior,tiny=0))
        self.assertEqual(get_user(uid)["menus"],access)
        staff("login",demo_user,jar="granted")
        menu(read+"printers&tiny=1",403)
        # Existing linked accounts take the same path, including a different subset per workspace.
        access["agency"]["home"]["on"]=True
        team("account",data=dict(get_user(guest),menus=access))
        self.assertEqual(json.loads(ipc(read+"projects",owner="guest"))["scope"],"agency")
        ipc(read+"products&tiny=1",owner="guest",status=403)
        # Exercise every listed leaf with a real D1 session, including both versions of shared names.
        all_grants={k:{g["id"]:dict(on=True,items=[i["id"] for i in g["items"]]) for g in cats}
                    for k,cats in catalog.items()}
        team("account",data=dict(get_user(uid),menus=all_grants,tiny=1))
        staff("login",demo_user,jar="granted")
        for scope,groups in all_grants.items():
            flag="1" if scope=="tiny" else "0"
            for group in groups.values():
                for leaf in group["items"]:
                    record=json.loads(menu(read+leaf+"&tiny="+flag))
                    self.assertEqual((record["scope"],record["view"]),(scope,leaf))
                    self.assertTrue(record["keys"])
                    self.assertTrue(all(len(row)==len(record["keys"]) for row in record["rows"]))
        self.assertFalse(json.loads(menu(read+"projects&tiny=1"))["rows"])
        self.assertEqual(len(json.loads(menu(read+"projects"))["rows"]),1)
        self.assertIn(b"engineering.js",admin("/engineering"))
        body=dict(brief="Chuyển nút Đăng nhập nhân viên sang bên phải.",link=project)
        ticket=json.loads(admin("/eng-api/create",body,201))["id"]
        admin("/eng-api/create",body,409)
        def get_eng():
            return json.loads(admin("/eng-api/detail?id="+ticket))
        self.assertEqual(get_eng()["tasks"][0]["project"],project)
        local("/eng-api/detail?id="+ticket,status=404)
        tasklist=state()["tasks"]
        self.assertEqual(sum(t.get("eng")==ticket for t in tasklist),1)
        def step_eng(stage, **kwargs):
            return service("engineering-step",dict(id=ticket,lease=lease,state=stage,**kwargs))
        base="a"*40
        leased=service("engineering-poll",dict(base=base,model="QA"))
        self.assertEqual(leased["task"]["id"],ticket)
        lease=leased["lease"]
        self.assertTrue(service("engineering-poll",dict(base=base))["idle"])
        for stage in ["planning","reading","coding","testing","review"]:
            step_eng(stage)
        artifact=dict(css="#staffLogin .primary { justify-self: end; }",diff="css diff",file="web/team.css",commit="b"*40,base=base,
                      checks=[dict(name="validation",ok=True)],build=True,review=dict(by=5,ok=True))
        def invalid_artifact(**kw):
            ipc("/lab-worker/engineering-step",dict(id=ticket,lease=lease,state="waiting",artifact=dict(artifact,**kw)),service="test",status=409)
        invalid_artifact(review=dict(by=18,ok=True))
        invalid_artifact(checks=[dict(ok=False)])
        step_eng("waiting",artifact=artifact)
        self.assertEqual(get_eng()["state"],"waiting")
        self.assertNotIn(b"justify-self: end;",admin("/eng-api/preview?id="+ticket))
        self.assertIn(b"justify-self: end;",admin("/eng-api/preview?id="+ticket+"&after=1"))
        local("/eng-api/preview?id="+ticket,status=404)
        # Two changes to the same file cannot be approved independently.
        second=json.loads(admin("/eng-api/create",dict(body,brief="Căn trái nút Đăng nhập"),201))["id"]
        otherjob=service("engineering-poll",dict(base=base))
        for stage in ("planning","reading","coding","testing","review","waiting"):
            service("engineering-step",dict(id=second,lease=otherjob["lease"],state=stage,artifact=artifact))
        self.assertEqual(json.loads(admin("/eng-api/detail?id="+second))["state"],"conflict")
        rev=get_eng()["revision"]
        admin("/eng-api/decide",dict(id=ticket,revision=rev,op="approve"))
        admin("/eng-api/decide",dict(id=ticket,revision=rev,op="decline"),409)
        self.assertEqual(get_eng()["state"],"approved")
        self.assertEqual(get_eng()["approval"]["by"],boss)
        feedback=json.loads(local("/eng-api/create",dict(brief="Lỗi TinyPop không đồng bộ đơn hàng"),201))
        self.assertEqual(feedback["state"],"inbox")
        local("/eng-api/decide",dict(feedback,op="start"),403)
        admin("/eng-api/decide",dict(feedback,op="start"))
        tiny=service("engineering-poll",dict(base=base))
        self.assertEqual(tiny["task"]["project"],"tinypop")
        service("engineering-step",dict(id=feedback["id"],lease=tiny["lease"],state="planning",cost=1000))
        self.assertEqual(json.loads(local("/eng-api/detail?id="+feedback["id"]))["state"],"blocked")
        team("account",data=dict(get_user(boss),enabled=False))
        admin("/v1/state",code=401)
        admin("/staff-api/state",code=401)
        self.assertEqual(state()["older"]["rev"],7)
