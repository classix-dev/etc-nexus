"""Package the pinned RetC closure in the approved guest and collect CLI evidence locally."""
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
site = Runner('probe:retc')
infra = site.root
lock = site.acquire()
ref = json.loads((here / 'retc-reference.json').read_text())
stamp = ref['attempts'][0]['id'][:-2]
folder = infra / 'results/builds/retc' / stamp
build = json.loads((folder / 'build.json').read_text())
if (build != dict(ref,boot=boot) or ref['revision']!='00edc104fcc88f2d4ab3f5e0ec5737f51ef330c5'
    or ref['client']!='retc' or ref['status']!='reproduced' or len(ref['attempts'])!=2
    or [a['id'] for a in ref['attempts']]!=[stamp+'-1',stamp+'-2']
    or folder!=sorted(folder.parent.glob('*/build.json'))[-1].parent):
    raise SystemExit('Boot or build identity mismatch')


def gate():
    site.gate(boot, 480)


gate()
cmd = shlex.join(['python3', '-I', '-', site.host, site.guest_root, boot, json.dumps(ref)])
with (here / 'retc-oci-guest.py').open('rb') as script:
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
if record['probe']['exit'] or ref['revision'] not in record['probe']['output'] or 'retc' not in record['probe']['output'].lower():
    raise SystemExit('CLI probe did not match pinned RetC')
