"""Static source inventory and deterministic mock vectors. Never import spec code."""
import ast
import hashlib
import json
import subprocess
import tomllib

SPEC = "3e20d0d846c64b83cacbfd637cb53d1ac2fe8c14"
EELS = "391d8a05d5cb182542ac7e7330c858b6ee03f990"
BASE = "743c24a237b40d2e094702236ad8be7b85209eda"
CLIENTS = ("Fukuii", "Core-Geth", "Retc", "Getc", "Betc", "Netc")


def encode(value):
    return json.dumps(value, sort_keys=True, separators=(",", ":"), allow_nan=False).encode()


def digest(data):
    return hashlib.sha256(data).hexdigest()


def manifest(repo):
    def git(*args):
        return subprocess.check_output(["git", "--no-replace-objects", "-C", str(repo), *args])

    if git("rev-parse", "HEAD").decode().strip() != SPEC:
        raise ValueError("unexpected WASP revision")
    sources = {}
    cases = []
    paths = git("ls-tree", "-r", "--name-only", SPEC, "tests/wasp").decode().splitlines()
    for path in ["eels.toml", "recipes/wasp/spec.toml", *paths]:
        data = git("cat-file", "blob", SPEC + ":" + path)
        sources[path] = digest(data)
        if path == "eels.toml" and tomllib.loads(data.decode())["eels"]["commit"] != EELS:
            raise ValueError("EELS pin mismatch")
        if path.endswith(".py"):
            for node in ast.parse(data).body:
                if isinstance(node, ast.FunctionDef) and node.name.startswith("test_"):
                    cases.append(path + "::" + node.name)
    return dict(format="nexus-mock-v1", nexus_base=BASE, spec=SPEC, eels=EELS,
                sources=sources, candidates=list(CLIENTS), cases=cases,
                boundary=[dict(block=n, fork="Spiral" if n < 5 else "Wasp",
                               base_fee=None if n < 5 else 0) for n in (4, 5, 6)])


def jobs(plan):
    for case in plan["cases"]:
        for client in plan["candidates"]:
            yield case, client


def compare(plan, rows):
    expected = list(jobs(plan))
    values = {}
    for case, client, result in rows:
        key = case, client
        if key not in expected or key in values:
            raise ValueError("unexpected or duplicate result")
        values[key] = result
    differences = {}
    for case in plan["cases"]:
        group = {client: values[case, client] for client in plan["candidates"]
                 if (case, client) in values}
        if len(set(group.values())) > 1:
            differences[case] = group
    return dict(missing=[key for key in expected if key not in values],
                differences=differences)
