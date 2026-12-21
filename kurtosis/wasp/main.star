"""Offline Getc to Core-Geth to NetC handoff. No service or network operations."""

_SCENARIO = "mock-wasp-full-handoff-v1"
_DEADLINE_MS = 180000
_FIXTURE = {
    "path": "blockchain_tests/for_spiraltowaspat5/wasp/activation/base_fee_is_zero_at_activation.json",
    "selector": "tests/wasp/test_activation.py::test_base_fee_is_zero_at_activation[fork_SpiralToWaspAt5-blockchain_test]",
    "sha256": "e3dfa7ba38b08a2e545c7b298c0e6d0b7fb5beca0056a006e8d08256a7e88a4f",
    "network": "SpiralToWaspAt5",
    "seal": "NoProof",
    "genesis": {
        "height": 0,
        "head": "0x60dfd45f6218c72e960e77b30c3e6bd5d1aee9f00bded49be9cccf273e9348fa",
        "state_root": "0xf2c6670166ba433ca20ad7c359ccb69510bd1d2a4b979d8e4da913cb283f2cd5",
    },
    "tip": {
        "height": 6,
        "head": "0x73d56a92660ef75f2b92aa38f4df159aa7ef2588f7b204079031f358184c46a1",
        "state_root": "0x0f710e8aae1ece0b8962a194185f251cb0f7450a6a0eaa84d072780c61f9c967",
    },
}

def _node(at, peer = None, imports = 0):
    # Cumulative starts and local imports distinguish a relay from a reseeded node.
    return dict(
        _FIXTURE[at],
        starts = 1,
        imports = imports,
        mode = "full",
        eth_peers = [] if peer == None else [peer],
    )

def _step(phase, action, getc, core_geth, netc = None):
    nodes = {"getc": getc, "core-geth": core_geth}
    if netc != None:
        nodes["netc"] = netc
    return {"phase": phase, "action": action, "nodes": nodes}

def _steps():
    stopped = {"stopped": True, "starts": 1}
    count = _FIXTURE["tip"]["height"]
    return [
        _step("genesis", "Start Getc and Core-Geth without peers",
              getc = _node("genesis"), core_geth = _node("genesis")),
        _step("seeded", "Import the six fixture blocks into Getc alone",
              getc = _node("tip", imports = count), core_geth = _node("genesis")),
        _step("first_sync", "Sync Core-Geth from Getc",
              getc = _node("tip", "core-geth", count), core_geth = _node("tip", "getc")),
        _step("disconnected", "Stop Getc and wait for Core-Geth to lose its peer",
              getc = stopped, core_geth = _node("tip")),
        _step("late_join", "Start NetC at genesis without peers",
              getc = stopped, core_geth = _node("tip"), netc = _node("genesis")),
        _step("handoff", "Sync NetC solely from Core-Geth while Getc stays down",
              getc = stopped, core_geth = _node("tip", "netc"), netc = _node("tip", "core-geth")),
    ]

def _verify(plan, label, matches):
    # Send only constant strings to Kurtosis. Never interpolate trace data into instructions.
    plan.verify("match" if matches else "mismatch", "==", "match", description = label)

def _fields(obj, expected, label):
    if type(obj) != "dict" or sorted(obj.keys()) != sorted(expected):
        fail("unexpected fields in " + label)

def _replay(plan, trace, steps):
    _fields(trace, ["scenario", "fixture_sha256", "checkpoints"], "trace")
    _verify(plan, "scenario", trace["scenario"] == _SCENARIO)
    _verify(plan, "fixture digest", trace["fixture_sha256"] == _FIXTURE["sha256"])
    checkpoints = trace["checkpoints"]
    if type(checkpoints) != "list" or len(checkpoints) != len(steps):
        fail("one observation per checkpoint is required")
    previous = -1
    for i, step in enumerate(steps):
        row = checkpoints[i]
        phase = step["phase"]
        _fields(row, ["phase", "elapsed_ms", "nodes"], phase)
        _verify(plan, phase + " order", row["phase"] == phase)
        elapsed = row["elapsed_ms"]
        if type(elapsed) != "int" or elapsed <= previous or elapsed > _DEADLINE_MS:
            fail("invalid elapsed_ms at " + phase)
        previous = elapsed
        _fields(row["nodes"], step["nodes"].keys(), phase + " participants")
        for name, expected in step["nodes"].items():
            node = row["nodes"][name]
            label = phase + " " + name
            _fields(node, expected.keys(), label)
            for field, value in expected.items():
                actual = node[field]
                _verify(plan, label + " " + field, type(actual) == type(value) and actual == value)

def example_trace():
    """Produce a synthetic input for offline demonstrations."""
    return {
        "scenario": _SCENARIO,
        "fixture_sha256": _FIXTURE["sha256"],
        "checkpoints": [
            {"phase": step["phase"], "nodes": step["nodes"], "elapsed_ms": i * 1000}
            for i, step in enumerate(_steps())
        ],
    }

def run(plan, trace = None):
    """Preview the scenario or check a synthetic trace. Neither qualifies a client."""
    steps = _steps()
    result = {"scenario": _SCENARIO, "qualification": False, "deadline_ms": _DEADLINE_MS}
    if trace == None:
        return dict(result, mode = "preview", fixture = _FIXTURE, steps = steps)
    _replay(plan, trace, steps)
    return dict(
        result,
        mode = "offline-replay",
        checkpoints = len(steps),
        elapsed_ms = trace["checkpoints"][-1]["elapsed_ms"],
    )
