"""Local configuration for authorized, externally verified offline jobs.

The site provides its own verification and management executables. No runner
identity, management endpoint, authorization or credential ships in the tree.
"""
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import time
from uuid import UUID

REPO = Path(__file__).resolve().parents[1]


def require(ok, message):
    if not ok:
        raise RuntimeError(message)


def private_path(value):
    path = Path(value)
    require(path.is_absolute(), "Expected an absolute external path")
    path = path.resolve(strict=True)
    require(path != Path("/") and not path.is_relative_to(REPO), "Keep site files outside the checkout")
    return path


def directory(name):
    value = os.environ.get(name)
    require(value, f"Set {name} to a private directory")
    path = private_path(value)
    require(path.is_dir(), "Expected a directory")
    return path


class Runner:
    def __init__(self, scope):
        os.umask(0o077)
        self.root = directory("NEXUS_INFRA")
        self.config = private_path(os.environ.get("NEXUS_RUNNER", ""))
        self.snapshot = self.config.read_bytes()
        config = json.loads(self.snapshot)
        self.scope = scope
        self.boot = str(UUID(config["boot"]))
        self.host = config["guestName"]
        self.guest_root = config["guestRoot"]
        self.seal = config["evidenceSha256"]
        self.expires = config["expires"]
        require(re.fullmatch(r"[a-z0-9][a-z0-9.-]{0,252}", self.host), "Invalid guest name")
        require(re.fullmatch(r"(?:/[a-zA-Z0-9_-]+)+", self.guest_root), "Invalid guest directory")
        require(re.fullmatch("[a-f0-9]{64}", self.seal), "Invalid evidence digest")
        require(type(self.expires) is int, "Expected a UTC expiry in seconds")
        self.record = private_path(config["evidence"])
        self.lock_path = private_path(config["lock"])
        self.verify, self.status, self.shell = (
            private_path(config[key]) for key in ("verify", "status", "shell"))
        for exe in (self.verify, self.status, self.shell):
            require(exe.is_file() and os.access(exe, os.X_OK), "Required site tool is unavailable")

    def acquire(self):
        lock = self.lock_path.open("r+")
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BaseException:
            lock.close()
            raise
        return lock

    def check_inputs(self, boot, budget):
        require(boot == self.boot, "Unverified boot")
        require(self.config.read_bytes() == self.snapshot, "Runner configuration changed")
        require(time.time() + budget < self.expires, "Insufficient authorized time")
        require(not (self.lock_path.parent / "STOP").exists(), "Dispatch stopped")
        record = self.record.read_bytes()
        require(hashlib.sha256(record).hexdigest() == self.seal and boot.encode() in record,
                "External evidence changed or refers to another boot")

    def gate(self, boot, budget):
        self.check_inputs(boot, budget)
        # The independent verifier must validate scope, environmental enforcement,
        # relay continuity and the stop policy. A zero exit on its own never suffices.
        request = dict(scope=self.scope, boot=boot, evidenceSha256=self.seal, guestName=self.host,
                       guestRoot=self.guest_root, expires=self.expires)
        response = json.loads(subprocess.check_output(
            [self.verify], input=json.dumps(request).encode(), timeout=75))
        require(isinstance(response, dict) and response.get("approved") is True
                and response == dict(request, approved=True), "Missing independent approval")
        state = json.loads(subprocess.check_output([self.status, "status"], timeout=75))
        require(state.get("boot") == boot and state.get("net") == ["lo"], "Isolation changed")
        command = ('set -eu; hostname; cat /proc/sys/kernel/random/boot_id; ls /sys/class/net; '
                   'ip -j route; ip -6 -j route; podman ps -q')
        current = subprocess.check_output([self.shell, command], text=True, timeout=90)
        require(current.splitlines() == [self.host, boot, "lo", "[]", "[]"], "Guest changed or busy")
        self.check_inputs(boot, budget)
