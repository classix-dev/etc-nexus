"""Run or resume a simulated campaign in a local checkpoint database."""
import argparse
from pathlib import Path
from uuid import uuid4

from .campaign import manifest, encode
from .control import Coordinator, MockEvidence, MockLab, PIN

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("database")
parser.add_argument("--limit", type=int, default=216)
args = parser.parse_args()
if args.limit < 0:
    parser.error("negative limit")
plan = manifest(Path(__file__).resolve().parents[2] / "ethereum-classic-execution-specs")
lab = MockLab(args.database, uuid4().hex, "simulation")
try:
    dev = Coordinator(lab)
    status = dev.call("stage", plan=plan)
    if status["state"] != "complete" and args.limit:
        lab.evidence = MockEvidence(lab.boot, lab.policy, PIN, True, True)
        status = dev.call("start" if status["state"] == "ready" else "resume")
        for _ in range(args.limit):
            status = dev.call("step")
            if status["state"] == "complete":
                break
        else:
            status = dev.call("pause")
    print(encode(dict(plan=plan, status=status, report=dev.call("collect"))).decode())
finally:
    lab.db.close()
