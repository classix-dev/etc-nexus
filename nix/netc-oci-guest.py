"""Guest-only packager and bounded probe. The coordinator supplies the reviewed reference."""
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tarfile
import tempfile
import time


def check(ok, message):
    if not ok:
        raise RuntimeError(message)


def run(*args, cwd=None):
    return subprocess.check_output(args, cwd=cwd, text=True, timeout=120).strip()


def gate():
    check(os.uname().nodename == guest_name and
          Path('/proc/sys/kernel/random/boot_id').read_text().strip() == boot and
          os.listdir('/sys/class/net') == ['lo'] and
          len(Path('/proc/net/route').read_text().splitlines()) == 1 and
          all(r.split()[-1] == 'lo' for r in Path('/proc/net/ipv6_route').read_text().splitlines())
          and not run('podman', 'ps', '-q'), 'Lab changed or busy')


def encode(value):
    return json.dumps(value, sort_keys=True, separators=(',', ':')).encode()


def sha(path):
    with path.open('rb') as src:
        return hashlib.file_digest(src, 'sha256').hexdigest()


def descriptor(kind, file):
    return dict(mediaType='application/vnd.oci.image.' + kind,
                digest='sha256:' + sha(file), size=file.stat().st_size)


def blob(kind, data):
    buf = encode(data)
    file = blobs / hashlib.sha256(buf).hexdigest()
    file.write_bytes(buf)
    return descriptor(kind, file)


def archive(dest, source, paths):
    subprocess.run(['tar', '--format=gnu', '--mtime=@0', '--sort=name', '--hard-dereference',
                    '--numeric-owner', '--owner=0', '--group=0', '-cf', dest, '--', *paths],
                   check=True, cwd=source, timeout=120)


def layer_for(index, dest):
    paths=[]
    seen=set()
    for component,key,exe in [(ref,'netc','nethermind'),(runner,'fixtures',test)]:
        attempt=component['attempts'][index]
        store=base/'builds/netc'/component['inputSha256']/attempt['id']
        out=component['output']
        nix=['nix','--offline','--extra-experimental-features','nix-command','--store',store]
        closure=sorted(run('nix-store','--store',store,'-qR',out).splitlines())
        check(out in closure and 1<len(closure)<=64 and all(
            re.fullmatch('/nix/store/[a-z0-9]{32}-[a-zA-Z0-9.+_-]+',p) for p in closure),'bad closure')
        run(*nix,'store','verify',*[p for p in closure if p!=out])
        check(run(*nix,'hash','path','--base16',store/out[1:])==attempt['hashes']['nar'],'NAR mismatch')
        paths.extend(['-C',str(store),*[p[1:] for p in closure if p not in seen]])
        seen.update(closure)
    subprocess.run(['tar','--format=gnu','--mtime=@0','--sort=name','--hard-dereference',
                    '--numeric-owner','--owner=0','--group=0','-cf',dest,*paths],check=True,timeout=150)
    return descriptor('layer.v1.tar',dest)


guest_name, guest_root, boot, raw = sys.argv[1:]
ref,runner = json.loads(raw)
test='Nethermind.EthereumClassic.Eces.Test'
check(runner['status']=='reproduced' and runner['attempts'][0]['hashes']==runner['attempts'][1]['hashes']
      and runner['revision']==ref['revision'] and runner['boot']==ref['boot']==boot,'unverified runner')
gate()
os.umask(0o077)
base = Path(guest_root)
out = ref['output']
first, second = ref['attempts']
hashes = first['hashes']
check(hashes == second['hashes'] and ref['status'] == 'reproduced', 'Not reproduced')
binary = out + '/bin/nethermind'
folder = base / 'artifacts/netc-nix'
folder.mkdir(exist_ok=True)
with tempfile.TemporaryDirectory(dir=folder) as temp:
    tmp = Path(temp)
    layout = tmp / 'oci'
    blobs = layout / 'blobs/sha256'
    blobs.mkdir(parents=True)
    layer = layer_for(0, tmp / 'first')
    check(layer == layer_for(1, tmp / 'second'), 'Runtime layers differ')
    with tarfile.open(tmp / 'first') as tar:
        for record,key,name in [(ref,'netc','nethermind'),(runner,'fixtures',test)]:
            prefix=record['output'][1:]+'/'
            dll,=[m for m in tar if m.isfile() and m.name.startswith(prefix) and m.name.endswith('/'+name+'.dll')]
            for member,field in [(dll,key),(prefix+'bin/'+name,'launcher')]:
                with tar.extractfile(member) as f:
                    check(hashlib.file_digest(f,'sha256').hexdigest()==record['attempts'][0]['hashes'][field],field)
    (tmp / 'first').rename(blobs / layer['digest'][7:])
    config = blob('config.v1+json', dict(os='linux', architecture='amd64',
        rootfs=dict(type='layers', diff_ids=[layer['digest']]),
        config=dict(User='65532:65532', WorkingDir='/', Entrypoint=[binary, '--version'],
                    Env=['HOME=/tmp','DOTNET_CLI_TELEMETRY_OPTOUT=1','DOTNET_NOLOGO=1','DOTNET_EnableDiagnostics=0'],
                    Labels={'nexus.plugin.revision':runner['pluginRevision'],
                            'nexus.runner.nar':runner['attempts'][0]['hashes']['nar'],
                            'org.opencontainers.image.revision': ref['revision'],
                            'nexus.nar.sha256': hashes['nar']})))
    manifest = blob('manifest.v1+json', dict(schemaVersion=2,
        mediaType='application/vnd.oci.image.manifest.v1+json', config=config, layers=[layer]))
    tag = 'localhost/nexus-netc:nix-' + manifest['digest'][7:23]
    manifest['annotations'] = {'org.opencontainers.image.ref.name': tag}
    (layout / 'index.json').write_bytes(encode(dict(schemaVersion=2, manifests=[manifest])))
    (layout / 'oci-layout').write_bytes(encode(dict(imageLayoutVersion='1.0.0')))
    archive(tmp / 'image.tar', layout, ['oci-layout', 'index.json', 'blobs'])
    digest = sha(tmp / 'image.tar')
    target = folder / (digest + '.oci')
    if target.exists():
        check(sha(target) == digest, 'Archive changed')
    else:
        (tmp / 'image.tar').rename(target)
    gate()
    run('podman', 'load', '-i', target)
    image = config['digest'][7:]
    info, = json.loads(run('podman', 'image', 'inspect', image))
    check(info['Id'] == image and info['Digest'] == manifest['digest']
          and info['Config']['User'] == '65532:65532'
          and info['RootFS']['Layers'] == [layer['digest']], 'Imported image mismatch')
    gate()
    result = subprocess.run(['podman', 'run', '--rm', '--pull=never', '--network=none',
        '--read-only', '--cap-drop=all', '--security-opt=no-new-privileges',
        '--tmpfs=/tmp:rw,nosuid,nodev,noexec,size=256m,mode=1777','--pids-limit=256', '--memory=2g', '--timeout=30', '--entrypoint=' + binary,
        image, '--version'], capture_output=True, text=True, timeout=45)
    gate()
    print(json.dumps(dict(schema=1, client='netc', buildId='nix-' + first['id'][:-2],
        runnerBuild=runner['attempts'][0]['id'][:-2],runnerHashes=runner['attempts'][0]['hashes'],
        pluginRevision=runner['pluginRevision'],boot=boot, revision=ref['revision'], hashes=hashes, manifest=manifest['digest'][7:],
        image=image, layer=layer['digest'][7:], archive=digest, tag=tag,
        probe=dict(image=image, arg='--version', exit=result.returncode,
                   output=result.stdout.strip(), stderr=result.stderr.strip(), at=int(time.time())))))
