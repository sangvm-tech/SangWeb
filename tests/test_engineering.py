import json, unittest
from unittest.mock import patch
from agency import engineering as eng


class Engineering(unittest.TestCase):
    def setUp(self):
        self.task = dict(id="a"*32,base=eng.head(),brief="Chuyển nút Đăng nhập nhân viên sang bên phải.",
                         project="sang",dev=18,kind="feature")
        self.events=[]
    def step(self,state,**kw):
        self.events.append((state,kw))
    def test_roster(self):
        roster=json.loads((eng.ROOT/"agency/engineering.json").read_text())
        self.assertEqual(len(roster["rooms"]),16)
        self.assertEqual({x["room"] for x in roster["people"]},set(range(16)))
        self.assertEqual(len(roster["teams"]),10)
        self.assertEqual(len(eng.ROLES),50)
        self.assertEqual({x["id"] for x in roster["people"] if type(x["id"]) is int},{55,56,57,58,59})
    def test_policy(self):
        for forbidden in ("Tự nâng quyền","Đổi mật khẩu","Đổi ngân sách","Xóa dữ liệu"):
            with patch.object(eng,"ask",side_effect=AssertionError):
                eng.work(dict(self.task,brief=forbidden),{"level":3},self.step)
            self.assertEqual(self.events[-1][0],"blocked")
        with patch.object(eng,"ask",return_value=("QA",3)):
            eng.work(self.task,{"level":1},self.step)
            self.assertEqual(self.events[-1][0],"advisory")
            eng.work(dict(self.task,files=1),{"level":3},self.step)
            self.assertEqual(self.events[-1][0],"blocked")
            eng.work(dict(self.task,base="b"*40),{"level":3},self.step)
            self.assertEqual(self.events[-1][0],"blocked")
    def test_allowlist(self):
        props,why=eng.design(self.task)
        self.assertFalse(why)
        self.assertEqual(props,{"justify-self":"end"})
        for invalid in ("body { display: none; }","#staffLogin .primary { justify-self:start; }",
                        "#staffLogin .primary { justify-self:end;display:none; }"):
            with self.assertRaises(ValueError):
                eng.css_patch(invalid,props)
        with self.assertRaises(ValueError):
            eng.source(eng.ROOT,self.task["base"],".env")
    def test_cannot_bypass_review(self):
        before=(eng.ROOT/'web/team.css').read_bytes()
        with patch.object(eng,"ask",side_effect=[("Brief",1),("#staffLogin .primary { justify-self:end; }",1),("FAIL",1)]):
            eng.work(self.task,{"level":3},self.step)
        self.assertEqual(self.events[-1][0],"failed")
        self.assertFalse(self.events[-1][1]["artifact"]["review"]["ok"])
        self.assertEqual((eng.ROOT/'web/team.css').read_bytes(),before)
