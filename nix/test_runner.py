"""Offline boundary tests. The command runner is always mocked."""
import hashlib
import json
import os
from pathlib import Path
import tempfile
import time
import unittest
from unittest.mock import patch
import uuid

from runner import Runner, private_path


class TestRunner(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.cfg = self.root / "runner.json"
        self.record = self.root / "proof"
        self.boot = str(uuid.uuid4())
        self.record.write_text("test record " + self.boot)
        self.digest = hashlib.sha256(self.record.read_bytes()).hexdigest()
        self.config = dict(guestName="worker.invalid", guestRoot="/mock/results", boot=self.boot,
                           evidence=str(self.record), evidenceSha256=self.digest,
                           expires=int(time.time()) + 7200)
        for key in ("verify", "status", "shell", "lock"):
            tool = self.root / key
            tool.touch(mode=0o700)
            self.config[key] = str(tool)
        self.cfg.write_text(json.dumps(self.config))
        self.enterContext(patch.dict(os.environ, NEXUS_INFRA=str(self.root), NEXUS_RUNNER=str(self.cfg)))
        self.call = self.enterContext(patch("runner.subprocess.check_output"))
        self.site = Runner("probe:getc")
        self.request = {k: self.config[k] for k in ("boot", "guestName", "guestRoot", "evidenceSha256", "expires")}
        self.request["scope"] = "probe:getc"
        self.allowed = json.dumps(dict(self.request, approved=True)).encode()
        self.state = json.dumps(dict(boot=self.boot, net=["lo"])).encode()
        self.idle = f"worker.invalid\n{self.boot}\nlo\n[]\n[]\n"

    def test_exact_confirmation_required(self):
        self.call.side_effect = [self.allowed, self.state, self.idle]
        with self.site.acquire():
            with self.assertRaises(BlockingIOError):
                self.site.acquire()
            self.site.gate(self.boot, 480)
        self.assertEqual(json.loads(self.call.call_args_list[0].kwargs["input"]), self.request)
        self.assertEqual(len(self.call.call_args_list), 3)

    def test_bad_approval_stops_before_guest_access(self):
        for patch_fields in (dict(approved=False), dict(approved=1), dict(boot=str(uuid.uuid4())),
                             dict(scope="build:getc"), dict(guestRoot="/other"), dict(evidenceSha256="0"*64)):
            with self.subTest(change=patch_fields):
                self.call.reset_mock()
                self.call.return_value = json.dumps({**self.request, "approved": True, **patch_fields}).encode()
                with self.assertRaises(RuntimeError):
                    self.site.gate(self.boot, 480)
                self.call.assert_called_once()

    def test_preconditions_fail_before_access(self):
        with self.assertRaises(RuntimeError):
            self.site.gate(str(uuid.uuid4()), 480)
        with self.assertRaises(RuntimeError):
            self.site.gate(self.boot, 9000)
        stop = self.root / "STOP"
        stop.touch()
        with self.assertRaises(RuntimeError):
            self.site.gate(self.boot, 480)
        stop.unlink()
        self.record.write_text("different " + self.boot)
        with self.assertRaises(RuntimeError):
            self.site.gate(self.boot, 480)
        self.cfg.write_text("{}")
        with self.assertRaises(RuntimeError):
            self.site.gate(self.boot, 480)
        self.call.assert_not_called()

    def test_external_inputs_only(self):
        for path in (Path(__file__).resolve(), "relative.conf"):
            with self.assertRaises(RuntimeError):
                private_path(path)
        for bad in ("/tmp/../escape", "/", "/tmp/with spaces", "/tmp/$invalid"):
            self.cfg.write_text(json.dumps(dict(self.config, guestRoot=bad)))
            with self.assertRaises(RuntimeError):
                Runner("build:getc")
        self.call.assert_not_called()

    def test_changed_guest_or_network_is_rejected(self):
        for idle in (self.idle + "busy\n", self.idle.replace("lo\n", "lo\nother\n"),
                     self.idle.replace("[]", "[1]"), self.idle.replace(self.boot, str(uuid.uuid4())),
                     self.idle.replace("worker.invalid", "other.invalid")):
            self.call.side_effect = [self.allowed, self.state, idle]
            with self.assertRaises(RuntimeError):
                self.site.gate(self.boot, 480)
        self.call.side_effect = [self.allowed, json.dumps(dict(boot=self.boot, net=["lo", "other"]))]
        with self.assertRaises(RuntimeError):
            self.site.gate(self.boot, 480)
