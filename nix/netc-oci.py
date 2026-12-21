"""Package the pinned NetC closure in the approved guest and collect CLI evidence locally."""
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
site = Runner('probe:netc')
infra = site.root
lock = site.acquire()
def load(component):
    path=sorted((infra/'results/builds'/component).glob('*/build.json'))[-1]
    record=json.loads(path.read_text())
    pinned=json.loads((here/(component+'-reference.json')).read_text())
    if record!=dict(pinned,boot=boot) or record['status']!='reproduced':
        raise SystemExit('Unverified build or boot for '+component)
    first,second=record['attempts']
    if first['id']!=path.parent.name+'-1' or second['id']!=path.parent.name+'-2' or first['hashes']!=second['hashes']:
        raise SystemExit('Invalid attempts')
    return path.parent,record


folder,ref=load('netc')
_,runner=load('netc-eces')
if runner['revision']!=ref['revision'] or runner['lockSha256']!=ref['lockSha256']:
    raise SystemExit('Inconsistent runner identity')


def gate():
    site.gate(boot, 480)


gate()
cmd = shlex.join(['python3', '-I', '-', site.host, site.guest_root, boot, json.dumps([ref,runner])])
with (here / 'netc-oci-guest.py').open('rb') as script:
    record = json.loads(subprocess.check_output([site.shell, cmd],
                                               stdin=script, timeout=420))
gate()
if record['runnerHashes']!=runner['attempts'][0]['hashes'] or record['hashes'] != ref['attempts'][0]['hashes'] or record['boot'] != boot:
    raise SystemExit('Unexpected probe identity')
temporary = folder / 'oci.tmp'
temporary.write_text(json.dumps(record, sort_keys=True, indent=2) + '\n')
temporary.replace(folder / 'oci.json')
print(folder / 'oci.json')
print(record['manifest'], record['probe'])
if record['probe']['exit'] or '2.4.0-preview' not in record['probe']['output'] or ref['revision'][:7] not in record['probe']['output']:
    raise SystemExit('Unexpected NetC CLI probe')
