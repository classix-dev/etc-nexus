"""Compare two clean builds of the reviewed NetC derivation. No client launch."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import shlex
import subprocess as sp
import time
from uuid import UUID

import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
from runner import Runner

ROOT = Path(__file__).resolve().parents[1]
NIX = ROOT / 'nix/local'


def sha(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def gate(boot):
    site.gate(boot, 1600)


def stage(archive, digest):
    # Never overwrite a previous cache. Check the archive again inside the VM.
    dest = site.guest_root + '/builds/netc/' + digest
    command = f"""set -eu
umask 077
mkdir -p {dest}
cd {dest}
if test -e inputs.tar; then
  cat >/dev/null
else
  cat > incoming.tar
  echo '{digest}  incoming.tar' | sha256sum -c -
  mv incoming.tar inputs.tar
fi
echo '{digest}  inputs.tar' | sha256sum -c -
if ! test -f roots; then tar -xf inputs.tar; fi"""
    with archive.open('rb') as stream:
        sp.run([site.shell, command], stdin=stream, timeout=300, check=True)


def main(boot, eces=False):
    gate(boot)
    staging = site.root / ('artifacts/netc-eces-build' if eces else 'artifacts/netc-build')
    recipe, = json.loads(sp.check_output([NIX, 'derivation', 'show', '--no-update-lock-file',
                                          '.#netc-eces' if eces else '.#netc-wasp'], cwd=ROOT))['derivations'].items()
    drv, env = '/nix/store/' + recipe[0], recipe[1]['env']
    reference = dict(derivation='/nix/store/vs5b1kdjbpbcpav2d0hpxjmgng5x8vp8-nethermind-2.4.0-preview.drv',
                     inputSha256='be41d2600e1b35a833b323b6123c7dd3658a2cd2d551a15169aa683db6e75718')
    if eces:
        reference=dict(derivation='/nix/store/5p6g44v8l2lb00qg706fqcb58lia9sa6-netc-eces-2.4.0-preview.drv',
                       inputSha256='9ba12cbeab2a763f6e9ad9900fbf29f05f8fe5f9bf8e66b7307bf3a3a3afb0eb')
    # Reviewed etc-nix main after PR #8. The historical build retains its original lock.
    reviewed_lock = 'b2208b813fc8b02c129cc6ff7aa43faaaa2b7fad15162a9b929e1735e73859cf'
    if drv != reference['derivation'] or sha(ROOT/'flake.lock') != reviewed_lock:
        raise ValueError('Review new derivation before running')
    lock = json.loads((ROOT / 'flake.lock').read_text())['nodes']['netc-wasp']['locked']
    staging, = [path.parent for path in staging.glob('stage.*/inputs.tar')
                if sha(path)==reference['inputSha256']][:1]
    digest = sha(staging / 'inputs.tar')
    if digest != reference['inputSha256']:
        raise ValueError('Unreviewed input archive')
    stage(staging / 'inputs.tar', digest)
    stamp = time.strftime('%Y%m%dT%H%M%SZ', time.gmtime())
    dest = site.root / ('results/builds/netc-eces' if eces else 'results/builds/netc') / stamp
    dest.mkdir(parents=True)
    print(dest, flush=True)
    data = dict(schema=1, client='netc', revision=lock['rev'], boot=boot, started=int(time.time()),
                inputSha256=digest, sourceNar=lock['narHash'], nugetLock=sha(site.root/'reference/nethermind-wasp/nix/nuget-deps.json'),
                lockSha256=sha(ROOT/'flake.lock'), derivation=drv, output=env['out'],
                toolchain=env['nativeBuildInputs'].split()[-1], status='building', attempts=[])

    if eces:
        data.update(component='eces',pluginRevision='b5555aa6bc7168ecbc352a22ee668a0e7b2e3115',
                    testLock=sha(ROOT/'nix/netc-test-deps.json'))
    executable='Nethermind.EthereumClassic.Eces.Test' if eces else 'nethermind'

    def save():
        temp = dest / 'build.tmp'
        temp.write_text(json.dumps(data, indent=2, sort_keys=True) + '\n')
        temp.replace(dest / 'build.json')

    save()
    try:
        for i in (1, 2):
            gate(boot)
            key = stamp + '-' + str(i)
            command = shlex.join(['bash', '-s', '--', site.host, site.guest_root, boot, digest, key, drv, env['out'],executable])
            with (dest / f'{i}.log').open('xb') as log, (ROOT/'nix/netc-guest.sh').open('rb') as script:
                raw = sp.check_output([site.shell, command], stdin=script, stderr=log, timeout=1500)
            gate(boot)
            name=re.escape(executable.encode())
            match = re.fullmatch(rb'([a-f0-9]{64})  bin/'+name+rb'\n([a-f0-9]{64})  '+name+rb'\.dll\n([a-f0-9]{64})\n', raw)
            if not match:
                raise ValueError('Unexpected hash output')
            hashes = dict(zip(['launcher','fixtures' if eces else 'netc','nar'], (h.decode() for h in match.groups())))
            data['attempts'].append(dict(id=key, completed=int(time.time()), hashes=hashes))
            print(key, hashes, flush=True)
            save()
        a, b = data['attempts']
        data['status'] = 'reproduced' if a['hashes'] == b['hashes'] else 'mismatch'
    except BaseException:
        data['status'] = 'failed'
        raise
    finally:
        data['finished'] = int(time.time())
        save()

    if data['status'] != 'reproduced':
        raise SystemExit('NetC output mismatch. Review both builds.')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--externally-verified-boot', required=True, type=UUID)
    parser.add_argument('--eces',action='store_true')
    args = parser.parse_args()
    site = Runner("build:" + ('netc-eces' if args.eces else 'netc'))
    with site.acquire():
        main(str(args.externally_verified_boot), args.eces)
