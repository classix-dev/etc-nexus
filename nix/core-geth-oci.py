"""Package the pinned Core-Geth closure in the approved guest and collect CLI evidence locally."""
import argparse
import json
from pathlib import Path
import shlex
import subprocess
from uuid import UUID

import sys
sys.path.insert(0, str(Path(__file__).resolve().parent))
from runner import Runner

here = Path(__file__).resolve().parent
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--externally-verified-boot', type=UUID, required=True)
boot = str(parser.parse_args().externally_verified_boot)
site = Runner('probe:core-geth')
infra = site.root
lock = site.acquire()
ref = json.loads((here / 'core-geth-reference.json').read_text())
stamp = ref['attempts'][0]['id'][:-2]
folder = infra / 'results/builds/core-geth' / stamp
build = json.loads((folder / 'build.json').read_text())
if any(build.get(k) != v for k, v in ref.items()) or boot != build['boot']:
    raise SystemExit('Boot or build identity mismatch')


def gate():
    site.gate(boot, 480)


gate()
cmd = shlex.join(['python3', '-I', '-', site.host, site.guest_root, boot, json.dumps(ref)])
with (here / 'core-geth-oci-guest.py').open('rb') as script:
    record = json.loads(subprocess.check_output([site.shell, cmd],
                                               stdin=script, timeout=420))
gate()
if record['hashes'] != ref['attempts'][0]['hashes'] or record['boot'] != boot:
    raise SystemExit('Unexpected probe identity')
temporary = folder / 'oci.tmp'
temporary.write_text(json.dumps(record, sort_keys=True, indent=2) + '\n')
temporary.replace(folder / 'oci.json')
print(folder / 'oci.json')
print(record['manifest'], record['probe'])
if record['probe']['exit'] or record['probe']['output'] != 'core-geth version 1.12.24-unstable':
    raise SystemExit('CLI probe did not match pinned Core-Geth')
