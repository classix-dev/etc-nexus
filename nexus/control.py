"""One campaign per database. Only the in-process simulation can exchange frames."""
import json
import sqlite3
from dataclasses import dataclass

from .campaign import compare, digest, encode, jobs

PIN = "7fbcb7e65b7a9909f759515c38a1c16525ac5b560c11c121825e870f65a0b052"
OPS = {"stage", "start", "pause", "resume", "status", "logs", "collect", "step"}


@dataclass(frozen=True)
class MockEvidence:
    boot: str
    policy: str
    approved_campaign: str
    sealed: bool
    healthy: bool


class MockLab:
    def __init__(self, path, boot, policy):
        self.boot, self.policy = boot, policy
        self.evidence = None
        self.db = sqlite3.connect(path)
        self.db.executescript("""
            CREATE TABLE IF NOT EXISTS campaign(plan BLOB, state TEXT);
            CREATE TABLE IF NOT EXISTS results(
                test TEXT, client TEXT, value TEXT, PRIMARY KEY(test, client));
            CREATE TABLE IF NOT EXISTS events(message TEXT);
        """)
        with self.db:
            if self.state == "running":
                self.transition("paused")

    @property
    def state(self):
        row = self.db.execute("SELECT state FROM campaign").fetchone()
        return row[0] if row else "empty"

    def transition(self, state):
        self.db.execute("UPDATE campaign SET state=?", (state,))
        self.db.execute("INSERT INTO events VALUES (?)", (state,))

    def check(self):
        if not self.boot or not self.policy or self.evidence != MockEvidence(
                self.boot, self.policy, PIN, True, True):
            self.evidence = None
            if self.state == "running":
                with self.db:
                    self.transition("paused")
            raise PermissionError("fresh mock seal and campaign approval required")

    def exchange(self, peer, frame):
        if peer != "mock-dev" or len(frame) > 65536:
            raise PermissionError()
        request = json.loads(frame)
        if not isinstance(request, dict) or encode(request) != frame:
            raise ValueError("noncanonical frame")
        op = request.get("op")
        fields = {"op", "id", "plan"} if op == "stage" else {"op", "id"}
        if op not in OPS or set(request) != fields or request["id"] != PIN:
            raise ValueError("invalid operation or campaign")
        if self.state == "running" or op in ("start", "resume"):
            self.check()
        with self.db:
            return encode(self.dispatch(op, request.get("plan")))

    def dispatch(self, op, plan):
        state = self.state
        if op == "stage":
            if digest(encode(plan)) != PIN:
                raise ValueError("unreviewed plan")
            if state == "empty":
                self.db.execute("INSERT INTO campaign VALUES (?, 'ready')", (encode(plan),))
                self.transition("ready")
        if self.state == "empty":
            raise ValueError("stage first")
        data, = self.db.execute("SELECT plan FROM campaign").fetchone()
        if digest(data) != PIN:
            raise ValueError("checkpoint plan mismatch")
        plan = json.loads(data)
        required = {"start": "ready", "resume": "paused", "step": "running",
                    "pause": "running"}
        if op in required and state != required[op]:
            raise ValueError("invalid transition")
        if op in ("start", "resume", "pause"):
            self.transition("paused" if op == "pause" else "running")
        if op == "logs":
            return [r[0] for r in self.db.execute("SELECT message FROM events ORDER BY rowid")]
        rows = self.db.execute("SELECT * FROM results ORDER BY rowid").fetchall()
        queue = list(jobs(plan))
        if [row[:2] for row in rows] != queue[:len(rows)]:
            raise ValueError("invalid checkpoint order")
        if op == "collect":
            return dict(id=PIN, simulated=True, results=rows, **compare(plan, rows))
        count = len(rows)
        if op == "step":
            case, client = queue[count]
            # Synthetic agreement only. No client adapters or executable inputs.
            value = digest(encode([PIN, case, plan["boundary"]]))
            self.db.execute("INSERT INTO results VALUES (?, ?, ?)", (case, client, value))
            count += 1
            if count == len(queue):
                self.transition("complete")
        return dict(state=self.state, completed=count, total=len(queue))


class Coordinator:
    def __init__(self, lab, identity="mock-lab"):
        if type(lab) is not MockLab or identity != "mock-lab":
            raise PermissionError("unknown mock endpoint")
        self.lab = lab

    def call(self, op, **fields):
        frame = encode(dict(op=op, id=PIN, **fields))
        return json.loads(self.lab.exchange("mock-dev", frame))
