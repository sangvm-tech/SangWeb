"""Offline checks for direct assignments, delegation, and resuming work."""
import unittest
from unittest.mock import patch
from urllib.error import HTTPError

import runner
from jobs import create


class AssignmentTests(unittest.TestCase):
    def setUp(self):
        self.job = {"id": "test", "person": "0", "brief": "Chuẩn bị mẫu in 3D",
                    "departments": [1], "tasks": []}

    def test_roles_and_delegation(self):
        data = create(self.job)
        self.assertEqual(len(data["team"]), 36)
        data["person"] = "3"
        self.assertEqual(runner.director.plan(data), [("3", self.job["brief"])])
        with self.assertRaises(ValueError):
            create(dict(self.job, departments=[99]))

    def test_workflow(self):
        item = {"job": self.job, "lease": "test-lease"}
        with patch.object(runner, "call") as send, \
                patch.object(runner.director, "plan", return_value=[("3", "Vẽ mẫu")]), \
                patch.object(runner.director, "work", return_value="Mẫu thử") as work, \
                patch.object(runner.director, "report", return_value="Đã tổng hợp"):
            runner.process(item)
            self.assertEqual([c.args[1]["status"] for c in send.call_args_list],
                             ["running", "reporting", "done"])
            self.assertEqual(send.call_args.args[1]["report"], "Đã tổng hợp")
            self.assertEqual(send.call_args.args[1]["tasks"][0]["output"], "Mẫu thử")
            runner.process(item)
            work.assert_called_once()

    def test_owner_contribution(self):
        job = create(self.job)
        owner = dict(name="Chủ dự án", kind="owner", output="Dùng vật liệu nhẹ", task="Góp ý")
        debate = dict(job["team"]["3"], kind="feedback", output="", ref=0, task="Phân tích độ bền")
        job["tasks"] = [owner,debate]
        with patch.object(runner.director, "ask", return_value="Thử khả năng chịu tải") as ask:
            with self.assertRaises(ValueError):
                runner.director.report(job)
            ask.assert_not_called()
            debate["output"] = runner.director.work(job,debate)
            self.assertIn(owner["output"], ask.call_args.args[1])
            runner.director.report(job)
            self.assertIn("kết luận cuộc họp", ask.call_args.args[0])
            self.assertIn(owner["output"], ask.call_args.args[1])
            self.assertIn(debate["output"], ask.call_args.args[1])

    def test_lost_lease(self):
        expired = HTTPError("https://example.invalid", 409, "Lease expired", {}, None)
        with patch.object(runner, "call", side_effect=expired), \
                patch.object(runner.director, "plan", return_value=[("3", "Vẽ mẫu")]), \
                patch.object(runner.director, "work") as work:
            runner.process({"job": self.job, "lease": "expired"})
            work.assert_not_called()


if __name__ == "__main__":
    unittest.main()
