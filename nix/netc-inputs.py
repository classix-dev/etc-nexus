"""Stage signed dependencies and hash-pinned NuGet archives without executing builders."""
import argparse, base64, concurrent.futures, hashlib, json, re, subprocess, tempfile
from pathlib import Path

import sys
sys.path.insert(0, str(Path(__file__).resolve().parent))
from runner import directory

root=Path(__file__).resolve().parents[1]
nix=root/'nix/local'
STORE=directory('NEXUS_NIX_STORE')
def show(target,*args):
    return json.loads(subprocess.check_output([nix,'derivation','show','--no-update-lock-file',*args,'.#'+target],cwd=root))['derivations']


def collect(target):
    graph=show(target,'--recursive')
    drv,=show(target)
    packages={}
    roots=set()
    def visit(inputs):
        for key,request in inputs.items():
            child=graph[key]
            sources=child['inputs']['drvs']
            archives=[n for n in sources if n.endswith('.nupkg.drv')]
            if key.endswith('.tar.gz.drv') and child['env']['out']==graph[drv]['env'].get('pluginArchive'):
                if not (STORE/child['env']['out'][1:]).is_file(): raise ValueError('missing pinned ETC plugin archive')
                roots.add(child['env']['out'])
                continue
            if key.endswith('-dotnet-hook.drv'):
                visit(sources)
            elif archives:
                archive,=archives
                info=graph[archive]
                name,version=(child['env'][k].lower() for k in ('pname','version'))
                assert all(re.fullmatch('[a-z0-9_.+-]+',x) for x in (name,version))
                path=info['env']['out']
                assert path.split('-',1)[1].lower()==f'{name}.{version}.nupkg'
                packages[path]=(name,version,info['outputs']['out']['hash'])
                visit({k:v for k,v in sources.items() if k!=archive})
            else:
                roots.update('/nix/store/'+child['outputs'][k]['path'] for k in request['outputs'])
    visit(graph[drv]['inputs']['drvs'])
    return drv,roots,packages


def fetch(item):
    path,(name,version,digest)=item
    algo=digest.split('-',1)[0]
    if algo not in ('sha256','sha512'): raise ValueError('unknown hash')
    physical=(STORE/path[1:])
    with tempfile.TemporaryDirectory() as tmp:
        dest=Path(tmp)/path.split('-',1)[1]
        if physical.is_file():
            dest=physical
        else:
            url=f'https://api.nuget.org/v3-flatcontainer/{name}/{version}/{name}.{version}.nupkg'
            subprocess.run(['curl','-fsS','--retry','2','--max-time','180','-o',dest,url],check=True)
        with dest.open('rb') as stream:
            actual=base64.b64encode(hashlib.file_digest(stream,algo).digest()).decode()
        if algo+'-'+actual!=digest:
            raise ValueError('unexpected hash '+name)
        if dest!=physical:
            stored=subprocess.check_output([nix,'store','add','--mode','flat','--hash-algo',algo,dest],text=True).strip()
            if stored!=path: raise ValueError('unexpected store path '+stored)


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--target',choices=['netc-wasp','netc-eces'],default='netc-wasp')
    target=parser.parse_args().target
    drv,roots,packages=collect(target)
    print(drv,len(roots),len(packages),flush=True)
    with concurrent.futures.ThreadPoolExecutor(6) as pool:
        futures={pool.submit(fetch,item):item[0] for item in packages.items()}
        errors=[]
        for f in concurrent.futures.as_completed(futures):
            if f.exception(): errors.append((futures[f],str(f.exception())))
    print('NuGet errors',errors,flush=True)
    print('roots',sorted(roots),flush=True)
    for path in sorted(roots):
        if not (STORE/path[1:]).exists():
            subprocess.run([nix,'copy','--from','https://cache.nixos.org',path],check=True)
    if errors: raise SystemExit(1)
    destination=directory('NEXUS_INFRA')/'artifacts'/('netc-build' if target=='netc-wasp' else 'netc-eces-build')
    destination.mkdir(parents=True,exist_ok=True)
    stage=Path(tempfile.mkdtemp(dir=destination,prefix='stage.'))
    paths=['/nix/store/'+drv,*sorted(roots),*sorted(packages)]
    (stage/'roots').write_text('\n'.join(paths)+'\n')
    subprocess.run([nix,'store','verify','--recursive',*paths],check=True)
    subprocess.run([nix,'copy','--to',(stage/'cache').as_uri()+'?compression=zstd',*paths],check=True)
    archive=stage/'inputs.tar'
    subprocess.run(['tar','--sort=name','--mtime=@0','--owner=0','--group=0','-cf',archive,'cache','roots'],cwd=stage,check=True)
    subprocess.run(['sha256sum',archive],check=True)
