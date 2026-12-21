import tempfile
import unittest
from pathlib import Path

from .campaign import compare, manifest
from .control import Coordinator, MockEvidence, MockLab, PIN


class Tests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.plan = manifest(Path(__file__).resolve().parents[2] /
                            "ethereum-classic-execution-specs")

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path = Path(tmp.name) / "state"
        self.open_lab("first")
        self.assertEqual(self.call("stage", plan=self.plan)["total"], 216)

    def open_lab(self, boot):
        self.lab = MockLab(self.path, boot, "policy")
        self.addCleanup(self.lab.db.close)
        self.call = Coordinator(self.lab).call

    def approve(self):
        self.lab.evidence = MockEvidence(self.lab.boot, self.lab.policy, PIN, True, True)

    def test_protocol(self):
        with self.assertRaises(PermissionError):
            Coordinator(self.lab, "other")
        with self.assertRaises(PermissionError):
            self.lab.exchange("other", b"{}")
        for op, fields in [("exec", {}), ("stage", {"plan": {}}),
                           ("logs", {"path": "/"}), ("start", {"approved": True})]:
            with self.assertRaises(ValueError):
                self.call(op, **fields)
        with self.assertRaises(PermissionError):
            self.call("start")

    def test_reboot(self):
        self.approve()
        self.call("start")
        self.call("step")
        self.lab.db.close()
        self.open_lab("second")
        self.lab.evidence = MockEvidence("first", "policy", PIN, True, True)
        with self.assertRaises(PermissionError):
            self.call("resume")
        self.assertEqual(self.call("status")["completed"], 1)
        self.approve()
        self.call("resume")
        self.lab.policy = "changed"
        with self.assertRaises(PermissionError):
            self.call("step")
        self.assertEqual(self.call("logs")[-1], "paused")
        self.approve()
        self.call("resume")
        for _ in range(215):
            status = self.call("step")
        self.assertEqual(status["state"], "complete")
        report = self.call("collect")
        self.assertFalse(report["missing"] or report["differences"])
        rows = report["results"]
        rows[0][2] = "different"
        self.assertIn(rows[0][0], compare(self.plan, rows)["differences"])
        with self.assertRaises(ValueError):
            compare(self.plan, rows + rows[:1])
