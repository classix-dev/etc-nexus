"""Stage the lockfile's verified crates and signed Nix tools without building any clients."""
import base64,concurrent.futures,hashlib,json,re,subprocess,tempfile,tomllib
from pathlib import Path

import sys
sys.path.insert(0, str(Path(__file__).resolve().parent))
from runner import directory

ROOT=Path(__file__).resolve().parents[1]
NIX=ROOT/'nix/local'
STORE=directory('NEXUS_NIX_STORE')
DEST=directory('NEXUS_INFRA')/'artifacts/retc-build'
def nix(*args):
    return subprocess.check_output([NIX,*args],cwd=ROOT,text=True).strip()

def collect():
    def show(*args):
        return json.loads(nix('derivation','show','--no-update-lock-file',*args,'.#retc-wasp'))['derivations']
    graph=show('--recursive')
    drv,=show()
    parent=graph[drv]
    lock=tomllib.loads((STORE/(parent['env']['src'][1:])/'Cargo.lock').read_text())
    crates={p['checksum']:(p['name'],p['version']) for p in lock['package'] if 'checksum' in p}
    git={}
    for p in lock['package']:
        if p.get('source','').startswith('git+'):
            m=re.fullmatch(r'git\+https://github.com/([A-Za-z0-9._-]+/([A-Za-z0-9._-]+))\?[^#]+#([0-9a-f]{40})',p['source'])
            repo,name,rev=m.groups()
            git[name+'-'+rev[:7]]=f'https://codeload.github.com/{repo}/tar.gz/{rev}'
    roots=set()
    archives={}
    def inputs(key,level):
        for k,request in graph[key]['inputs']['drvs'].items():
            d=graph[k]
            if level==0 and k.endswith('-cargo-vendor-dir.drv'):
                inputs(k,1)
            elif level==1 and not k.endswith(('-bash-5.3p20.drv','-stdenv-linux-no-cc.drv')):
                inputs(k,2)
            elif level==2 and 'hash' in d['outputs']['out']:
                info=d['outputs']['out']
                if info['method']=='flat':
                    name,ver=crates[base64.b64decode(info['hash'].split('-',1)[1]).hex()]
                    assert re.fullmatch('[a-zA-Z0-9_-]+',name) and re.fullmatch('[a-zA-Z0-9.+_-]+',ver)
                    url=f'https://static.crates.io/crates/{name}/{name}-{ver}.crate'
                else:
                    url=git[d['name']]
                archives[d['env']['out']]=(url,info['hash'],info['method'])
            else:
                roots.update('/nix/store/'+d['outputs'][o]['path'] for o in request['outputs'])
    inputs(drv,0)
    return drv,roots,archives

def fetch(item):
    path,(url,digest,method)=item
    physical=STORE/path[1:]
    if physical.exists():
        if method=='flat':
            with physical.open('rb') as stream:
                actual='sha256-'+base64.b64encode(hashlib.file_digest(stream,'sha256').digest()).decode()
        else:
            actual=nix('hash','path',physical)
        if actual!=digest: raise ValueError(path)
        return
    with tempfile.TemporaryDirectory() as tmp:
        dest=Path(tmp)/'src'
        if method=='flat':
            subprocess.run(['curl','-fsS','--retry','2','--max-time','120','-o',dest,url],check=True)
            if 'sha256-'+base64.b64encode(hashlib.sha256(dest.read_bytes()).digest()).decode()!=digest: raise ValueError(path)
            out=nix('store','add','--name',Path(path).name.split('-',1)[1],'--mode','flat',dest)
        else:
            out=json.loads(nix('store','prefetch-file','--json','--unpack','--name',Path(path).name.split('-',1)[1],
                           '--expected-hash',digest,url))['storePath']
        if out!=path: raise ValueError(out)

if __name__=='__main__':
    drv,roots,archives=collect()
    print(drv,len(roots),len(archives),flush=True)
    DEST.mkdir(exist_ok=True)
    errors=[]
    with concurrent.futures.ThreadPoolExecutor(8) as pool:
        futures={pool.submit(fetch,item):item[0] for item in archives.items()}
        for i,f in enumerate(concurrent.futures.as_completed(futures)):
            if f.exception():
                errors.append(futures[f])
                print(futures[f],str(f.exception()),flush=True)
            if i%100==0: print(i,flush=True)
    for path in sorted(roots):
        if not (STORE/path[1:]).exists():
            try: nix('copy','--from','https://cache.nixos.org',path)
            except subprocess.CalledProcessError: errors.append(path)
    if errors: raise ValueError(errors)
    stage=Path(tempfile.mkdtemp(dir=DEST,prefix='stage.'))
    paths=['/nix/store/'+drv,*sorted(roots),*sorted(archives)]
    (stage/'roots').write_text('\n'.join(paths)+'\n')
    nix('store','verify','--recursive',*paths)
    nix('copy','--to',(stage/'cache').as_uri()+'?compression=zstd',*paths)
    subprocess.run(['tar','--sort=name','--mtime=@0','--owner=0','--group=0','-cf','inputs.tar','cache','roots'],cwd=stage,check=True)
    subprocess.run(['sha256sum',stage/'inputs.tar'],check=True)
