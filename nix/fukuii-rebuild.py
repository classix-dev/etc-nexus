"""Compare two clean builds of the reviewed Fukuii derivation. No client launch."""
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
    if args.seal_sha256 != site.seal:
        raise RuntimeError('Evidence digest mismatch')


def stage(archive, digest):
    # Never overwrite a previous cache. Check the archive again inside the VM.
    dest = site.guest_root + '/builds/fukuii/' + digest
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
        sp.run([site.shell, command], stdin=stream, timeout=1800, check=True)


def main(boot):
    gate(boot)
    staging = args.archive.parent
    recipe, = json.loads(sp.check_output([NIX, 'derivation', 'show', '--no-update-lock-file',
                                          '.#fukuii-wasp'], cwd=ROOT))['derivations'].items()
    drv, env = '/nix/store/' + recipe[0], recipe[1]['env']
    if drv!=args.derivation or sha(ROOT/'flake.lock')!='b2208b813fc8b02c129cc6ff7aa43faaaa2b7fad15162a9b929e1735e73859cf':
        raise RuntimeError('Unreviewed derivation or lock')
    lock = json.loads((ROOT / 'flake.lock').read_text())['nodes']['fukuii-wasp']['locked']
    digest = sha(staging / 'inputs.tar')
    if digest != args.input_sha256:
        raise ValueError('Unreviewed input archive')
    stage(staging / 'inputs.tar', digest)
    stamp = time.strftime('%Y%m%dT%H%M%SZ', time.gmtime())
    dest = site.root / 'results/builds/fukuii' / stamp
    dest.mkdir(parents=True)
    print(dest, flush=True)
    data = dict(schema=1, client='fukuii', revision=lock['rev'], boot=boot, started=int(time.time()),
                inputSha256=digest, sourceNar=lock['narHash'], libraries=env['libraries'],compiler=env['compiler'],seal=args.seal_sha256,
                lockSha256=sha(ROOT/'flake.lock'), derivation=drv, output=env['out'],
                toolchain=env['jdk'], status='building', attempts=[])

    def save():
        temp = dest / 'build.tmp'
        temp.write_text(json.dumps(data, indent=2, sort_keys=True) + '\n')
        temp.replace(dest / 'build.json')

    save()
    try:
        for i in (1, 2):
            gate(boot)
            key = stamp + '-' + str(i)
            command = shlex.join(['bash', '-s', '--', site.host, site.guest_root, boot, digest, key, drv, env['out']])
            with (dest / f'{i}.log').open('xb') as log, (ROOT/'nix/fukuii-guest.sh').open('rb') as script:
                raw = sp.check_output([site.shell, command], stdin=script, stderr=log, timeout=1500)
            gate(boot)
            match = re.fullmatch(rb'([a-f0-9]{64})  lib/fukuii.jar\n([a-f0-9]{64})  bin/fukuii\n([a-f0-9]{64})\n', raw)
            if not match:
                raise ValueError('Unexpected hash output')
            hashes = dict(zip(['fukuii','launcher','nar'], (h.decode() for h in match.groups())))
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

    if data['status']!='reproduced':
        raise SystemExit('Fukuii output mismatch. Review both builds and the input manifest.')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--verified-boot',required=True,type=UUID)
    parser.add_argument('--seal-sha256',required=True)
    parser.add_argument('--archive',type=Path,required=True)
    parser.add_argument('--input-sha256',required=True)
    parser.add_argument('--derivation',required=True)
    args = parser.parse_args()
    site = Runner("build:fukuii")
    with site.acquire():
        main(str(args.verified_boot))
