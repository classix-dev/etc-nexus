import {readDevnet} from './devnet'
import {supplement} from './supplement'
import {benchmark,attachBenchmark,type Benchmark} from './benchmarks'
import {inventories,attachCampaign,campaign,type Campaign} from './campaign'
import {join} from 'node:path'
import {clients} from './routes'

export type Result = {name:string,state:string,run:string,standalone?:boolean}
type Hashes = {retc?:string,netc?:string,'core-geth'?:string,getc?:string,fixtures?:string,fukuii?:string,launcher?:string,nar:string}
export type Build = {
  client:string,id:string,kind:'Baseline'|'Wasp OCI'|'Wasp Nix',revision:string,
  status:string, tests:Result[], image?:string, attempts?:Hashes[], input?:string, lock?:string,
  eces?:Eces, campaign?:Campaign, benchmark?:Benchmark,
  oci?:{manifest:string,image:string,layer:string,archive:string},
  observed?:number,planned?:string[],blocked?:string,checked?:boolean, suites?:string[], started?:number
}
const hash = (s:unknown) => typeof s==='string' && /^[a-f0-9]{64}$/.test(s)
const revision = (s:unknown) => typeof s==='string' && /^[a-f0-9]{40}$/.test(s)
const timeId = /^\d{8}T\d{6}(?:\.\d+)?Z$/
export function nixBuild(raw:any, id:string):Build {
  if(typeof id!=='string'||raw.schema!==1 || !['getc','fukuii','core-geth','netc','retc'].includes(raw.client) || !timeId.test(id) || !revision(raw.revision)
      || !hash(raw.inputSha256) || !hash(raw.lockSha256) || !Number.isSafeInteger(raw.started)
      || !Array.isArray(raw.attempts) || raw.attempts.length>2) throw Error('Invalid Nix evidence')
  const attempts = raw.attempts.map(({id:key,hashes:h},i:number)=>{
    if(raw.client==='netc'){
      if(key!==id+'-'+(i+1)||!hash(h.netc)||!hash(h.launcher)||!hash(h.nar))throw Error('Invalid .NET build hashes')
      return {netc:h.netc,launcher:h.launcher,nar:h.nar}
    }
    if(raw.client==='fukuii'){
      if(key!==id+'-'+(i+1)||!hash(h.fukuii)||!hash(h.launcher)||!hash(h.nar))throw Error('Invalid Scala build hashes')
      return {fukuii:h.fukuii,launcher:h.launcher,nar:h.nar}
    }
    if(key!==id+'-'+(i+1) || !hash(h[raw.client])||!hash(h.fixtures)||!hash(h.nar)) throw Error('Invalid build hashes')
    return {[raw.client]:h[raw.client],fixtures:h.fixtures,nar:h.nar}
  })
  let status = 'Incomplete'
  if(raw.status==='failed') status='Failed'
  else if(raw.status==='building' && Date.now()/1000-raw.started < 3100) status='Building'
  else if(attempts.length===2 && ['reproduced','mismatch'].includes(raw.status)){
    const equal=JSON.stringify(attempts[0])===JSON.stringify(attempts[1])
    status=!equal?'Mismatch':raw.status==='reproduced'?'Reproduced':'Review'
  }
  return {client:raw.client,id:'nix-'+id,kind:'Wasp Nix',revision:raw.revision,
    input:raw.inputSha256,lock:raw.lockSha256,status,started:raw.started,attempts,tests:[]}
}

// Earlier pins stay valid for the evidence recorded against them.
const plugins=['b5555aa6bc7168ecbc352a22ee668a0e7b2e3115','8e1d27477d2b45f1701e9486802bf8df1559d57e']
const getcVersion=(revision:string)=>revision==='2619a5e4146129cc7a13e613eb5102b6c23715a2'?'1.17.11-etc':'1.17.12-etc'
const netcVersion=(revision:string)=>revision==='2d17f40b35a54049139dd49d277a1f65b7eaa641'?'2.4.0-preview':'2.3.0'

type Eces={id:string,plugin:string,input:string,attempts:Hashes[],status:string}
export function ecesBuild(raw:any,id:string,b:Build):Eces{
 if(b.client!=='netc'||b.kind!=='Wasp Nix'||raw.client!==b.client||raw.component!=='eces'||raw.schema!==1||
    raw.revision!==b.revision||raw.lockSha256!==b.lock||!timeId.test(id)||!hash(raw.inputSha256)||
    !plugins.includes(raw.pluginRevision)||!Array.isArray(raw.attempts)||raw.attempts.length>2||
    !['building','failed','mismatch','reproduced'].includes(raw.status))throw Error('Invalid ECES identity')
 const attempts=raw.attempts.map(({id:key,hashes:h},i:number)=>{
   if(key!==id+'-'+(i+1)||!hash(h.fixtures)||!hash(h.launcher)||!hash(h.nar))throw Error('Invalid ECES hashes')
   return {fixtures:h.fixtures,launcher:h.launcher,nar:h.nar}
 })
 if(raw.status==='reproduced'&&(attempts.length!==2||JSON.stringify(attempts[0])!==JSON.stringify(attempts[1])))
   throw Error('ECES build mismatch')
 return {id,plugin:raw.pluginRevision,input:raw.inputSha256,attempts,status:raw.status}
}

function digests({manifest,image,layer,archive}:any){
  if(![manifest,image,layer,archive].every(hash))throw Error('Invalid OCI digest')
  return {manifest,image,layer,archive}
}

export function attachOCI(builds:Build[],raw:any,id:string){
  const b=builds.find(b=>b.kind==='Wasp Nix'&&b.client===raw.client&&b.id==='nix-'+id)
  const h=b?.attempts?.[0], p=raw.probe
  if(!b||!h||b.status!=='Reproduced'||raw.schema!==1||raw.client!==b.client||
    raw.buildId!==b.id||raw.revision!==b.revision||(b.client==='fukuii'?
      raw.hashes.fukuii!==h.fukuii||raw.hashes.launcher!==h.launcher:
      raw.hashes[b.client]!==h[b.client]||raw.hashes.fixtures!==h.fixtures)||raw.hashes.nar!==h.nar||
    p.image!==raw.image||p.arg!==(b.client==='fukuii'?'--help':'--version')||!Number.isSafeInteger(p.exit)||
    !Number.isSafeInteger(p.at)||p.at<b.started!)throw Error('Invalid OCI evidence')
  if(b.client==='netc'){
    const e=b.eces, a=e?.attempts[0]
    if(!e||!a||e.status!=='reproduced'||e.plugin!==raw.pluginRevision||e.id!==raw.runnerBuild||
       raw.hashes.launcher!==h.launcher||raw.runnerHashes.fixtures!==a.fixtures||
       raw.runnerHashes.nar!==a.nar||raw.runnerHashes.launcher!==a.launcher)throw Error('Wrong packaged ECES runner')
  }
  b.oci=digests(raw)
  b.checked=p.exit===0&&(b.client==='retc'?p.output.toLowerCase().includes('retc')&&p.output.includes(b.revision):b.client==='netc'?p.output.includes(netcVersion(b.revision))&&p.output.includes(b.revision.slice(0,7)):b.client==='fukuii'?String(p.output+p.stderr).includes('Usage: fukuii'):b.client==='core-geth'?p.output==='core-geth version 1.12.24-unstable':p.output==='getc version '+getcVersion(b.revision))
}

export function attachSmoke(builds:Build[], raw:any) {
  if(!clients.includes(raw.client)||!revision(raw.revision)||!hash(raw.image)||typeof raw.started!=='string'||!timeId.test(raw.started)) throw Error('Invalid smoke identity')
  const tests:Result[]=[]
  for(const j of raw.jobs){
    if(typeof j.test!=='string'||j.client!==raw.client || !/^[A-Za-z0-9_.:/-]+\.json$/.test(j.test)
       || !['passed','skipped','test_failed','review','started','not_run'].includes(j.state)) throw Error('Invalid smoke record')
    const state=j.state==='passed' && (j.exit_code!==0 || !hash(j.log_sha256))?'review':j.state
    tests.push({name:j.test,state,run:raw.started})
  }
  if(raw.buildId!==undefined){
    const target=builds.find(b=>b.client===raw.client && b.id===raw.buildId && b.kind==='Wasp Nix')
    const hashes=target?.attempts?.[0]
    if(!target || target.status!=='Reproduced' || !hashes || target.revision!==raw.revision
      || hashes.nar!==raw.output_sha256 || (raw.client==='fukuii'?
        hashes.fukuii!==raw.client_sha256||hashes.launcher!==raw.binary_sha256||raw.runtime!=='standalone':
        raw.client==='netc'?(!target.eces||target.eces.status!=='reproduced'||raw.runtime!=='standalone'||
          target.eces.id!==raw.runnerBuild||target.eces.plugin!==raw.pluginRevision||
          target.eces.attempts[0].fixtures!==raw.binary_sha256||target.eces.attempts[0].nar!==raw.runnerNar||
          hashes.netc!==raw.client_sha256):
        hashes.fixtures!==raw.binary_sha256||hashes[raw.client]!==raw.client_sha256))throw Error('Unmatched Nix smoke identity')
    if(raw.runtime==='standalone'){
      if(!target.oci||target.oci.image!==raw.image||target.oci.manifest!==raw.manifest)throw Error('Unmatched standalone image')
      for(const t of tests)t.standalone=true
    }
    target.tests.push(...tests)
    return
  }
  let build=builds.find(b=>b.client===raw.client && b.kind==='Wasp OCI' && b.image===raw.image)
  if(!build&&raw.client==="fukuii"){
    build=builds.find(b=>b.client===raw.client&&b.kind==="Wasp OCI"&&!b.image&&raw.revision.startsWith(b.revision))
    if(build){build.id="oci-"+raw.image; build.image=raw.image; delete build.blocked}
  }
  if(!build){
    build={client:raw.client,id:'oci-'+raw.image,kind:'Wasp OCI',revision:raw.revision,
      image:raw.image,status:'Recorded',tests:[]}
    builds.push(build)
  }
  if(!raw.revision.startsWith(build.revision))throw Error('Conflicting image revision')
  build.revision=raw.revision
  build.tests.push(...tests)
}

export async function evidence(base:string, rows:any[], adapters:any,jobs:any[]=[]) {
  const builds:Build[]=[]
  for(const c of rows){
    if(c.version)builds.push({client:c.key,id:'baseline-'+c.version,kind:'Baseline',revision:c.version,
      observed:c.checked,status:c.check?'CLI passed':'Pending',tests:[],checked:!!c.check})
    if(c.commit){
      const a=adapters[c.key]
      const image=hash(a?.image)&&a.tag==='localhost/nexus-'+c.key+':wasp-'+c.commit?a.image:undefined
      builds.push({client:c.key,id:'oci-'+(image||c.commit),kind:'Wasp OCI',revision:c.commit,
        observed:c.candidateChecked,status:c.candidateChecked?'CLI passed':'Pending',tests:[],checked:!!c.candidateChecked,suites:c.suites,image})
    }
  }
  for(const b of builds){
    const adapter=adapters[b.client]
    if(b.kind==='Wasp OCI'&&b.image&&adapter?.adapter==='planned'){
      b.planned=[...new Set<string>(jobs.filter(j=>j.client===b.client&&j.state==='not_run'
        &&Array.isArray(j.argv)&&j.argv.includes(b.image)&&typeof j.test==='string'
        &&/^Test[A-Za-z]+\/[A-Za-z0-9_/]+\.json$/.test(j.test)).map(j=>j.test))]
    }
    if(adapter?.adapter==='blocked'&&typeof adapter.reason==='string'&&
        (b.kind!=='Baseline'||!builds.some(x=>x.client===b.client&&x.kind==='Wasp OCI')))
      b.blocked=adapter.reason
  }
  const root=join(base,'results')
  const warnings:string[]=[]
  for(const pattern of ['builds/retc/*/build.json','builds/retc/*/oci.json','builds/netc/*/build.json','builds/netc-eces/*/build.json','builds/netc/*/oci.json','builds/core-geth/*/build.json','builds/core-geth/*/oci.json','builds/getc/*/build.json','builds/fukuii/*/build.json','builds/getc/*/oci.json','builds/fukuii/*/oci.json','builds/*/*/benchmarks.json','wasp-smoke/runs/*/results.json','campaigns/getc/*/summary.json','campaigns/core-geth/*/summary.json','campaigns/netc/*/summary.json','campaigns/retc/*/summary.json']){
    const files=Array.from(new Bun.Glob(pattern).scanSync(root)).sort().reverse()
    for(const file of files){
      try{
        const raw=await Bun.file(join(root,file)).json()
        if(file.endsWith('/oci.json'))attachOCI(builds,raw,file.split('/')[2])
        else if(file.endsWith('/benchmarks.json'))attachBenchmark(builds,raw,file)
        else if(file.startsWith('builds/netc-eces/')){
          const b=builds.find(b=>b.client==='netc'&&b.kind==='Wasp Nix'&&b.revision===raw.revision&&b.lock===raw.lockSha256&&b.started!<=raw.started)
          if(b&&!b.eces)b.eces=ecesBuild(raw,file.split('/')[2],b)
        }
        else if(file.startsWith('builds/'))builds.push(nixBuild(raw,file.split('/')[2]))
        else if(file.endsWith('/summary.json')){
          if(raw.client!==file.split('/')[1])throw Error('Campaign path mismatch')
          if(raw.client==='getc'){
            const frame=Bun.file(join(root,file.replace('summary.json','diagnostics/frame/1797688223898201930/summary.json')))
            if(await frame.exists()){
              const bytes=await frame.arrayBuffer()
              if(new Bun.CryptoHasher('sha256').update(bytes).digest('hex')!=='725067472040eed78bb0369e981b3cc17b1fcf56d192ec86403d93e37a293c49')
                throw Error('Invalid creation frame evidence')
              const d=JSON.parse(new TextDecoder().decode(bytes))
              if(d.buildId!==raw.buildId||d.revision!==raw.revision||d.image!==raw.image||d.manifest!==raw.manifest||
                d.blocks.matched!==32||d.states.matched!==30)throw Error('Frame diagnostic mismatch')
              raw.getcFrame=true
            }
            const pivot=Bun.file(join(root,file.replace('summary.json','diagnostics/pivot/1797688380266504542/summary.json')))
            if(await pivot.exists()){
              const bytes=await pivot.arrayBuffer()
              if(new Bun.CryptoHasher('sha256').update(bytes).digest('hex')!=='94f3b1fafd778a615c81410aa78c48d5754d39e5b58714e030fde51748051300')
                throw Error('Invalid pivot comparison')
              const d=JSON.parse(new TextDecoder().decode(bytes))
              if(d.buildId!==raw.buildId||d.revision!==raw.revision||d.image!==raw.image||d.manifest!==raw.manifest||
                d.baseline!==4||d.delayed!==8)throw Error('Pivot comparison mismatch')
              raw.getcPivot=true
            }
            const choice=Bun.file(join(root,file.replace('summary.json','diagnostics/snap-choice/1797687804134622144/summary.json')))
            if(await choice.exists()){
              const bytes=await choice.arrayBuffer()
              if(new Bun.CryptoHasher('sha256').update(bytes).digest('hex')!=='ef9c6db2c97d598231e3ac824aacbf32ba314f9c730433a243616c2ab80760fb')
                throw Error('Invalid syncer selection evidence')
              const d=JSON.parse(new TextDecoder().decode(bytes))
              if(d.buildId!==raw.buildId||d.revision!==raw.revision||d.image!==raw.image||d.manifest!==raw.manifest||d.version!==1)
                throw Error('Syncer selection mismatch')
              raw.getcSnapChoice=true
            }
            const stateCheck=Bun.file(join(root,file.replace('summary.json','diagnostics/snap-state/1797687182558137039/summary.json')))
            if(await stateCheck.exists()){
              const bytes=await stateCheck.arrayBuffer()
              if(new Bun.CryptoHasher('sha256').update(bytes).digest('hex')!=='3eec2edc4a12cd02a58fbd82f0373dedc05d88595c342d31659111cd714937fd')
                throw Error('Invalid SNAP state evidence')
              const d=JSON.parse(new TextDecoder().decode(bytes))
              if(d.buildId!==raw.buildId||d.runner.revision!==raw.revision||d.image!==raw.image||d.manifest!==raw.manifest)
                throw Error('SNAP state build mismatch')
              raw.getcSnapState=true
            }
            const control=Bun.file(join(root,file.replace('summary.json','diagnostics/storage-state/1797680100882554763/summary.json')))
            if(await control.exists()){
              const bytes=await control.arrayBuffer()
              if(new Bun.CryptoHasher('sha256').update(bytes).digest('hex')!=='9987b5e129a7f8cac26aa2db8fbd6be2482d5583bfbb2b0f773fcca50dc0ee5a')
                throw Error('Invalid storage controls')
              const d=JSON.parse(new TextDecoder().decode(bytes))
              if(d.buildId!==raw.buildId||d.revision!==raw.revision||d.image!==raw.image||d.manifest!==raw.manifest||
                 d.gasDelta!==17100||d.vectors!==86||d.backends!==4||d.matched.length!==29||d.unmatched.length!==1)
                throw Error('Storage control mismatch')
              raw.getcStorageControls=true
              const comparison=Bun.file(join(root,file.replace('summary.json','diagnostics/storage-state/1797680100882554763/retc-comparison.json')))
              if(await comparison.exists()){
                if(new Bun.CryptoHasher('sha256').update(await comparison.arrayBuffer()).digest('hex')!=='1f33372a8ae3f4d43e5a8fd5efa9b69a24f6d267aaa40d2a6515dfc901a38f5c')
                  throw Error('Invalid Getc and RetC root comparison')
                raw.storageCross=true
                const roots=Bun.file(join(root,file.replace('summary.json','diagnostics/storage-roots/1797684871819675465/comparison.json')))
                if(await roots.exists()){
                  if(new Bun.CryptoHasher('sha256').update(await roots.arrayBuffer()).digest('hex')!=='22456c885aa96394dad43b07d6e9f8ecd2838fd55403008d64229fd44c2eb16e')
                    throw Error('Invalid retained storage evidence')
                  raw.storageRoots=true
                  const observed=Bun.file(join(root,file.replace('summary.json','diagnostics/storage-observe/1797685013427344505/comparison.json')))
                  if(await observed.exists()){
                    if(new Bun.CryptoHasher('sha256').update(await observed.arrayBuffer()).digest('hex')!=='80dee1ff01d25bea8c0f171741fe590a03f6f95718700c9f54fd972e60ff815c')
                      throw Error('Invalid Getc account comparison')
                    raw.storageObserved=true
                    const blocks=Bun.file(join(root,file.replace('summary.json','diagnostics/block-observe/1797685185717993322/comparison.json')))
                    if(await blocks.exists()){
                      if(new Bun.CryptoHasher('sha256').update(await blocks.arrayBuffer()).digest('hex')!=='e36b1d72cbcdab8d972c7d3209663356c25c2584c12ab555e0fb44c7ad981698')
                        throw Error('Invalid Getc block observations')
                      raw.blockObserved=true
                      const overrides=[
                        ['block-clear/1797688018033332278','0af8082048bb8ebd984cdb429242be74aa23d81172d29b8cb06e46420f1cebc3'],
                        ['block-both/1797688094542262079','14b14c1ef463825d0cc130e965aac1cce705526c265fa4930f5abd0f5b157b78']
                      ]
                      let verified=0
                      for(const [attempt,digest] of overrides){
                        const f=Bun.file(join(root,file.replace('summary.json','diagnostics/'+attempt+'/comparison.json')))
                        if(!await f.exists())continue
                        if(new Bun.CryptoHasher('sha256').update(await f.arrayBuffer()).digest('hex')!==digest)throw Error('Invalid storage override')
                        verified++
                      }
                      if(verified===overrides.length)raw.blockClear=true
                    }
                  }
                }
              }
            }
          }
          if(raw.client==='retc'){
            const diagnostic=Bun.file(join(root,file.replace('summary.json','native-diagnostics.json')))
            if(await diagnostic.exists()){
              const d=await diagnostic.json()
              const c=d.breakdown
              if(d.buildId!==raw.buildId||d.revision!==raw.revision||d.image!==raw.image||d.manifest!==raw.manifest||
                 d.controlLog!=='23b461909ffcb357abdf60532773234e373221a07b1d64bcfaf2df10558949fb'||
                 d.feeControlOverflow!==6||c.decode!==59||c.storage!==1||c.priority!==6||c.emptyList!==3||
                 c.chainId!==2||c.uncle!==1)throw Error('RetC diagnostic mismatch')
              raw.retcDiagnostics=true
              const reasons=Bun.file(join(root,file.replace('summary.json','diagnostics/reasons/1797680961150212854/summary.json')))
              if(await reasons.exists()){
                const bytes=await reasons.arrayBuffer()
                if(new Bun.CryptoHasher('sha256').update(bytes).digest('hex')!=='e1a76d6da39d4a3a7e3018703ed2d5b753c6a9b02e1f26794f140ea01c7af47a')
                  throw Error('Invalid RetC reason replay')
                const replay=JSON.parse(new TextDecoder().decode(bytes))
                if(replay.buildId!==raw.buildId||replay.image!==raw.image||replay.revision!==raw.revision||replay.manifest!==raw.manifest||
                   replay.changed.priority!==6||replay.changed.emptyList!==3||replay.unchanged!==83)
                  throw Error('Unmatched RetC reason replay')
                raw.retcReasons=true
              }
              const storage=Bun.file(join(root,file.replace('summary.json','diagnostics/storage/1797680751654991048/summary.json')))
              if(await storage.exists()){
                const bytes=await storage.arrayBuffer()
                if(new Bun.CryptoHasher('sha256').update(bytes).digest('hex')!=='984dd3c14bd3a9db28a12ba15fa23a3e7435a1ecc1793b46f2fec30725667b06')
                  throw Error('Invalid RetC storage comparison')
                const s=JSON.parse(new TextDecoder().decode(bytes))
                if(s.buildId!==raw.buildId||s.image!==raw.image||s.revision!==raw.revision||s.manifest!==raw.manifest||
                   s.coinbase!=='passed'||s.counts['state-failed']!==26||s.counts['block-failed']!==28)
                  throw Error('Unmatched RetC storage comparison')
                raw.retcStorage=true
              }
              const fields=Bun.file(join(root,file.replace('summary.json','field-comparison.json')))
              if(await fields.exists()){
                const bytes=await fields.arrayBuffer()
                if(new Bun.CryptoHasher('sha256').update(bytes).digest('hex')!=='2afb2bbd85700a0ed675cd236371f0231a7d2aab6a2e52f517b98199eb1e95e8')
                  throw Error('Invalid RetC field comparison')
                const f=JSON.parse(new TextDecoder().decode(bytes))
                if(f.buildId!==raw.buildId||f.image!==raw.image||f.revision!==raw.revision||f.manifest!==raw.manifest)
                  throw Error('Unmatched RetC field comparison')
                raw.retcFields=true
                const gas=Bun.file(join(root,file.replace('summary.json','envelope-comparison.json')))
                if(await gas.exists()){
                  const bytes=await gas.arrayBuffer()
                  if(new Bun.CryptoHasher('sha256').update(bytes).digest('hex')!=='68139453035df4a33e2cbc75c618a6faa8d4ee3b103ceded96df5c698403a328')
                    throw Error('Invalid envelope comparison')
                  const e=JSON.parse(new TextDecoder().decode(bytes))
                  if(e.buildId!==raw.buildId||e.image!==raw.image||e.revision!==raw.revision||e.manifest!==raw.manifest)
                    throw Error('Different envelope build')
                  raw.retcEnvelope=true
                  const boundaries=Bun.file(join(root,file.replace('summary.json','gas-boundaries.json')))
                  if(await boundaries.exists()){
                    const bytes=await boundaries.arrayBuffer()
                    if(new Bun.CryptoHasher('sha256').update(bytes).digest('hex')!=='791deb03236423c98dad1e861c26ec6e92ee5a1fa9ff00fae205803b61649524')
                      throw Error('Invalid gas boundary evidence')
                    const evidence=JSON.parse(new TextDecoder().decode(bytes))
                    if(evidence.image!==raw.image||evidence.revision!==raw.revision||evidence.buildId!==raw.buildId||
                       evidence.native!==132||evidence.hive!==66)throw Error('Different gas boundary run')
                    raw.retcGasBoundaries=true
                  }
                }
              }
            }
            const network=Bun.file(join(root,file.replace('summary.json','protocol-summary.json')))
            if(await network.exists()){
              const n=await network.json()
              if(n.image!==raw.image||n.buildId!==raw.buildId||n.revision!==raw.revision||n.boot!==raw.boot||
                 n.protocols.etc_network!=='f685459d78fa0f568956112734176323dd20a506e25d0862881a2ac844d2da26'||
                 n.protocols.etc_sync!=='96b6f8d48bd329b0b0cd6b2671031f446cee686bd6a5118b2054b6ed3f1f3023'||
                 [n.suites.etc_network,n.suites.etc_sync].some(s=>s.failed!==0||s.skipped!==0))
                throw Error('RetC networking evidence mismatch')
              raw.retcProtocols={network:n.suites.etc_network.passed,sync:n.suites.etc_sync.passed}
            }
          }
          const extra=Bun.file(join(root,file.replace('summary.json','integration-summary.json')))
          if(await extra.exists()){
            const integration=await extra.json()
            for(const k of ['buildId','image','manifest','boot','revision','index','client_sha256','binary_sha256','output_sha256'])
              if(integration[k]!==raw[k])throw Error('Integration identity mismatch')
            if(raw.client==='retc'){
              const id=integration.identity
              if(id?.adapter!=='21f9d6da502fbbbb49d9646f51e5c746c411822cd089333f1d088938f010fbe8'||
                 id.controller!=='335f2c6726cf10c58ea6b8a3e72bc00e61ddcf23bbd4105b31115a468ed800ac'||
                 id.sim!=='4fb79d942caaaad5802530f44be2cd9f92e901a25397505fbe849336150e2241'||
                 id.oci?.image!==raw.image||id.oci.manifest!==raw.manifest||id.boot!==raw.boot||id.index!==raw.index)
                throw Error('RetC Hive identity mismatch')
              if((integration.pairs||integration.longPairs)&&integration.pairHarness!=='fa87e482fc99ba53c5a0b3239b81c11da60cef56a30ccefd5f56bc7e8b30b0aa')throw Error('RetC pair identity mismatch')
            }
            if(raw.client==='netc'){
            const id=integration.identity
            if(id?.adapter!=='dd2a1eca328c8ab89439a9aadc4cc68d421bf9476283c4585753caaf59554cb7'||
               id.sim!=='4fb79d942caaaad5802530f44be2cd9f92e901a25397505fbe849336150e2241'||
               id.oci?.image!==raw.image||id.oci.manifest!==raw.manifest||id.oci.runnerBuild!==raw.runnerBuild||
               id.oci.runnerHashes?.nar!==raw.runnerNar||id.boot!==raw.boot||id.index!==raw.index)
              throw Error('NetC Hive identity mismatch')
            if((integration.pairs||integration.longPairs)&&integration.peerAssembly!=='491d3f844a9d3d87a2bb238816eac4fb6bd38ddb8970b5ecf2d3a9d24ca32bb7')
              throw Error('NetC loopback identity mismatch')
            if(integration.netcProtocols){
              if(integration.protocolAssembly!=='3c9a648b1709d1b9c03d41445088fa0053beb0c02e0df3732a6802a778e3690f'||
                 integration.explicitAssembly!=='cc9b93e475dd6416e418c2823a8bd98ce9ca0d09f9a818f125d18499ad4bb6b7')
                throw Error('NetC protocol identity mismatch')
              raw.netcProtocols=integration.netcProtocols
              const replay=Bun.file(join(root,file.replace('summary.json','storage-control/summary.json')))
              if(await replay.exists()){
                const bytes=await replay.arrayBuffer()
                if(new Bun.CryptoHasher('sha256').update(bytes).digest('hex')!=='b2bd53a9be11b5a1a27a4e1894a850e8f46e1129ff74bfa9f846d246b510a493')
                  throw Error('Invalid NetC storage evidence')
                const s=JSON.parse(new TextDecoder().decode(bytes))
                if(s.image!==raw.image||s.manifest!==raw.manifest||s.buildId!==raw.buildId||s.revision!==raw.revision||
                   s.original!=='skipped'||s.alias!=='passed'||s.hive!=='passed'||s.slot!==1||s.observed!==0)
                  throw Error('Unmatched NetC storage evidence')
                raw.netcStorage=true
              }
              const clock=Bun.file(join(root,file.replace('summary.json','clock-comparison.json')))
              if(await clock.exists()){
                const c=await clock.json()
                if(c.image!==raw.image||c.manifest!==raw.manifest||c.buildId!==raw.buildId||
                   c.revision!==raw.revision||c.original!==integration.explicitAssembly||
                   c.control!=='b770e26bf30a7bd5deff74d05e4ed688cc02226ffb34da8eb28694ba1ff2843c'||
                   c.originalResult!=='Failed'||!['Passed','Failed'].includes(c.controlResult))
                  throw Error('Invalid NetC clock comparison')
                raw.netcProtocols.clockPassed=c.controlResult==='Passed'
              }
            }
          }
          raw.protocols=integration.protocols
            raw.coreProtocols=integration.coreProtocols
            raw.pairs=integration.pairs
            raw.longPairs=integration.longPairs
            raw.hive=integration.hive
          }
          attachCampaign(builds,raw)
        }
        else attachSmoke(builds,raw)
      }catch{warnings.push('Invalid build or test record')}
    }
  }
  for(const b of builds){
    const image=b.oci?.image??b.image
    if(b.client!=='fukuii'||!hash(image))continue
    const file=Bun.file(join(root,'campaigns','fukuii',image!,'verified.json'))
    if(!await file.exists())continue
    try{
      const r=await file.json()
      if(r.client!==b.client||r.revision!==b.revision||r.image!==image||
         r.index!=='3747c82622fb8a4ecc525e09218ba66acaaa7a532f263788c1312322ae7045da'||
         r.manifest!==(b.oci?.manifest??'1505403a7cbbc38a54d6250873bd71c596200d748fa883bde7c7a6966ee8c918')||
         (r.hive&&(!b.oci||r.hive.adapter!=='b8a90cc8fbd3ab810c0a54f01263a5d61fda4051fa2e6cc098d2961184568f47'||
          r.hive.simulator!=='4fb79d942caaaad5802530f44be2cd9f92e901a25397505fbe849336150e2241'))||
         r.coreProtocols||r.protocols||(r.messages!==undefined&&image!=='701e03964b1df5deec4d01884086cd9a2626d249812f02f3cc2976c04267a0d9'))throw Error('Invalid importer evidence')
      const blob=Bun.file(join(root,'campaigns','fukuii-vectors',image!,'blob-check/1797686373804546906/1797686374137493960/summary.json'))
      if(await blob.exists()){
        const bytes=await blob.arrayBuffer()
        if(new Bun.CryptoHasher('sha256').update(bytes).digest('hex')!=='21c8ed685362a32020395c444abdc223d48b404bef4cb0bae77e1b1c81a0d719')
          throw Error('Invalid blob body checks')
        const evidence=JSON.parse(new TextDecoder().decode(bytes))
        if(evidence.image!==image||evidence.revision!==b.revision||evidence.manifest!==r.manifest)throw Error('Different blob check build')
        r.fukuiiBlob=true
      }
      const decode=Bun.file(join(root,'campaigns','fukuii-vectors',image!,'decode/1797686599009089386/1797686599332135207/summary.json'))
      if(await decode.exists()){
        const bytes=await decode.arrayBuffer()
        if(new Bun.CryptoHasher('sha256').update(bytes).digest('hex')!=='ff9259839abdc84fbdf0cf252b7606313d7dbee51102a56c046b21bc249f09c5')
          throw Error('Invalid decoder checks')
        const evidence=JSON.parse(new TextDecoder().decode(bytes))
        if(evidence.image!==image||evidence.revision!==b.revision||evidence.manifest!==r.manifest)throw Error('Different decoder build')
        r.fukuiiDecode=true
      }
      const chain=Bun.file(join(root,'campaigns','fukuii-vectors',image!,'chain-controls/1797686078975581885/1797686079316489026/summary.json'))
      if(await chain.exists()){
        const bytes=await chain.arrayBuffer()
        if(new Bun.CryptoHasher('sha256').update(bytes).digest('hex')!=='6192ee3b098fc4276eb5f8cce0a6ac5171f62ab4a1fd050f68f678d880476500')
          throw Error('Invalid chain ID comparison')
        const evidence=JSON.parse(new TextDecoder().decode(bytes))
        if(evidence.image!==image||evidence.revision!==b.revision||evidence.manifest!==r.manifest)throw Error('Different validator build')
        r.fukuiiChain=true
        const replay=Bun.file(join(root,'campaigns','fukuii-vectors',image!,'state-chain/1797686213319578113/1797686213642633813/summary.json'))
        if(await replay.exists()){
          if(new Bun.CryptoHasher('sha256').update(await replay.arrayBuffer()).digest('hex')!=='60a0affd7ed3bcfe3388350c4ecea901d55f1b827db36b347dec1af021379c2d')
            throw Error('Invalid state chain ID replay')
          r.fukuiiStateChain=true
        }
      }
      const headers=Bun.file(join(root,'campaigns','fukuii',image!,'header-review.json'))
      if(await headers.exists()){
        const bytes=await headers.arrayBuffer()
        if(new Bun.CryptoHasher('sha256').update(bytes).digest('hex')!=='b0b44a44c2a3cbc01cbdf95502b5c00e49c962979c1c796230c697db0be01ea3')
          throw Error('Invalid header evidence')
        const evidence=JSON.parse(new TextDecoder().decode(bytes))
        if(evidence.image!==image||evidence.revision!==b.revision)throw Error('Different header build')
        r.fukuiiHeaders=true
      }
      const wire=Bun.file(join(root,'campaigns','fukuii',image!,'wire.json'))
      if(await wire.exists()){
        const w=await wire.json()
        if(w.client!==b.client||w.buildId!==b.id||w.image!==image||w.revision!==b.revision||w.manifest!==b.oci?.manifest||
           w.tests!=='3f54c407b7b598ad6dba78e8b44957fd14b6cdd17afc615a51115172af0eef59'||
           w.reports!=='19ac1ff1a2f18366dbac3fc2c0aed3f39988813968292a6f4c5d41bcc0ba4d82')
          throw Error('Fukuii wire evidence mismatch')
        r.fukuiiWire={forkIds:w.forkIds,receipts:w.receipts}
      }
      b.campaign=campaign(r)
    }catch{warnings.push('Invalid importer record')}
  }
  const packages:Record<string,string>={
    'core-geth/nix-20261219T085346Z':'2c4d044c64d7cefcf85a93d6c9992db90e5f692edec53787ba09bad550b47351',
    'getc/nix-20261219T045143Z':'0451a854fdd0d4e9c96f7960fca68e001e093322a7ff2db4b98a16e1013086be',
  }
  const peers:Record<string,string>={
    'core-geth/nix-20261219T085346Z':'7b61aa07a8299e12181b387249adf47c5760ee9a324a5dead78540f26f56bac8',
    'getc/nix-20261219T045143Z':'627afe3d9444a9b71abe2a9673de6595667617c09407e0da5510111d4671f85e',
  }
  const records:Record<string,string>={
    'core-geth/nix-20261219T085346Z':'0542413b766b606054059414a29b17cb7fa70fe9ee60d33ba6c046abcb0049d6',
    'getc/nix-20261219T045143Z':'d6280062d8f2aabbcbbcbd19dd4cd746b734df437f5d75d6143ef57efbebacdf',
  }
  const connections:Record<string,string>={
    'core-geth/nix-20261219T085346Z':'c993267ff14ec2260ab90180bf021b3703cae62a13031a720784559f6b37fcbf',
    'getc/nix-20261219T045143Z':'0b15a66105b81e4db6dd08b72414b27f7abbcd093d98b9add24aa140a85067e5',
  }
  const forkid:Record<string,string>={
    'getc/nix-20261219T045143Z':'ae8c46a5f8f39ea577bf0030ff618fc9e7db74b8941724ad9834d9b839892384',
    'core-geth/nix-20261219T085346Z':'2d47a6250d1216af0f27377334e388264fb56ac1bf353b9104b5bdafa88c1ea4',
  }
  const extraWire:Record<string,string>={
    'getc/nix-20261219T045143Z':'0212a516f45e3dbf396add85e2e0783c14faa21b025a8b50498a9d6c460d6180',
  }
  const relay:Record<string,string>={
    'getc/nix-20261219T045143Z':'addb80a23593cf7a8c2dcedfba3b0737d76b79c77779cf92a408c1eb1032d275',
  }
  const admission:Record<string,string>={
    'getc/nix-20261219T045143Z':'0e19cd1f4623baa6022316a6d381a1ea454a748de86cfd9f2e533ef0e267ecbc',
  }
  const delivery:Record<string,string>={
    'getc/nix-20261219T045143Z':'1afdd6d32ca3ddfbf4d38f857bd3bb2f5edc68a932b1f7dbf98ac6f0eeb74f61',
  }
  const tx68:Record<string,string>={
    'getc/nix-20261219T045143Z':'b5cc997485e292926293f3a5900bdc86167af05e412eb38362a8266379662948',
  }
  const genesis:Record<string,string>={
    'retc/nix-20261219T095630Z':'a4e6a4fc33816bfcb4609fee2ceed4fc69847fd68d63084e0aa3e2e2950b6305',
    'netc/nix-20261219T091101Z':'c3eac371d00f5ba185837850a38aa29309b2e5456ba7319b0e21f56dd3fe62aa',
    'fukuii/nix-20261219T080623Z':'076f06d42e82cf46bd769f04e5dc4933f0f70924c6036009b174c3c40b835e46',
    'core-geth/nix-20261219T085346Z':'5abfce1d0d39ffdc857090f2f363798f74313e4107c9bcb9f366a4ac32ace254',
    'getc/nix-20261219T045143Z':'65f36a97010c0e53a7c5d095ed686c576cc19253e922fd57a6cea22a44ab6f24',
  }
  for(const [fileName,field,pins] of [['network-units.json','goUnits',packages],['peers-units.json','goPeers',peers],['records-units.json','goRecords',records],['connections-units.json','goConnections',connections],['forkid-units.json','goForkId',forkid],['wire-extra-units.json','getcWire',extraWire],['relay-units.json','getcRelay',relay],['admission-units.json','getcAdmission',admission],['delivery-units.json','getcDelivery',delivery],['tx68-units.json','getcTx68',tx68],['genesis-units.json','genesisSmoke',genesis]] as const)
  for(const b of builds){
    const key=b.client+'/'+b.id
    if(!pins[key]||!b.campaign||!b.oci)continue
    const file=Bun.file(join(root,'campaigns',key,fileName))
    if(!await file.exists())continue
    try{
      const bytes=await file.arrayBuffer()
      if(new Bun.CryptoHasher('sha256').update(bytes).digest('hex')!==pins[key])throw Error('Unverified package summary')
      const r=JSON.parse(new TextDecoder().decode(bytes))
      if(r.client!==b.client||r.buildId!==b.id||r.image!==b.oci.image||r.manifest!==b.oci.manifest||r.revision!==b.revision)
        throw Error('Wrong network build')
      b.campaign=campaign({...b.campaign,client:b.client,[field]:r})
    }catch{warnings.push('Invalid networking package evidence')}
  }
  // Each evidence file adds both directions between one client and its peers.
  const matrices=[
    {client:'getc',peers:['core-geth'],path:'go-cross/16674db17c17fcd3f9913f30359efbba06fee5412e3bbeb9cd346e777d2f5d74/1797677953908384673',
      digest:'4c8cf7557b27c51a584e20a401d156513c1d4e7f7da1bf88c6c8b883b0b5364a'},
    {client:'fukuii',peers:['getc','core-geth'],path:'fukuii-cross/b071ef47c043b132e786fc1de7eac1469fe8239ca973e4188a73c5cc33e54820/1797678258703429512',
      digest:'2c2d306b401e1f8ac8291306fa4df40c86c06ca0746150799d62926b6677afdb'},
    {client:'netc',peers:['getc','core-geth','fukuii'],path:'netc-cross/8c67eb05a9295ea972397df99f2d956ad46956116a300b05af40c7777c140454/1797678741187571787',
      digest:'e6a7e62bfa36db67f068c2852afb8906f45ac71e0054cc545f87cea5c9a804ad'},
    {client:'retc',peers:['getc','core-geth','fukuii','netc'],path:'retc-cross/8ead0392e828cb73d24712e881017766b0cf8451c7689ed5d69ab71fa7075d43/1797679415270522765',
      digest:'c81f6d4b0041475383d7e11d4ce3b31a5110f90b2103c47741f2353b53cc9750'},
  ]
  for(const matrix of matrices){
    const file=Bun.file(join(root,'campaigns',matrix.path,'summary.json'))
    if(!await file.exists())continue
    try{
      const bytes=await file.arrayBuffer()
      if(new Bun.CryptoHasher('sha256').update(bytes).digest('hex')!==matrix.digest)
        throw Error('Unverified peer results')
      const data=JSON.parse(new TextDecoder().decode(bytes))
      if(Object.keys(data.results).length!==matrix.peers.length*(matrix.client==='retc'?4:8))throw Error('Incomplete matrix')
      const updates=[matrix.client,...matrix.peers].map(client=>{
        const ref=data.builds[client]
        const b=builds.find(item=>item.client===client&&item.id===ref.buildId)
        if(!b?.campaign||!b.oci||b.oci.image!==ref.image||b.oci.manifest!==ref.manifest||b.revision!==ref.revision)
          throw Error('Wrong peer build')
        const cross={...b.campaign.cross}
        for(const source of client===matrix.client?matrix.peers:[matrix.client]){
          if(cross[source])throw Error('Duplicate peer group')
          const prefix=matrix.path.startsWith('go-cross/')?source:source+'/'+client
          cross[source]=['6/full','6/snap','257/full','257/snap'].map(key=>{
            if(matrix.client==='retc'&&key.endsWith('/snap'))return null
            const status=data.results[prefix+'/'+key].status
            if(!['passed','timeout','no-peer'].includes(status))throw Error('Missing peer outcome')
            return status==='passed'
          })
        }
        return {b,run:campaign({...b.campaign,client,cross})}
      })
      for(const {b,run} of updates)b.campaign=run
    }catch{warnings.push('Invalid peer results')}
  }
  const controls=[
    ['core-snap-serial/1797686742296047700','151ed5ed8bec338e16ca1d6d4f88b494ab8b1f018409f5950a6eed6cdcf151b0'],
    ['core-snap-controls/1797679557283530258','370f5a89d0bf863932ff90430f10959fb8d1860eff2fc2721bf84198e593e19f'],
    ['core-snap-trace/1797679684625626979','20ccca7b67bf7914f6654cfbe0a548de784ab1410bc4b5d369ca97aa69d1819c'],
  ]
  const peerRoot=matrices.find(m=>m.client==='fukuii')!.path.split('/').slice(0,-1).join('/')
  try{
    let verified=0
    for(const [attempt,digest] of controls){
      const file=Bun.file(join(root,'campaigns',peerRoot,attempt,'summary.json'))
      if(!await file.exists())continue
      const bytes=await file.arrayBuffer()
      if(new Bun.CryptoHasher('sha256').update(bytes).digest('hex')!==digest)throw Error('Unverified replay')
      const data=JSON.parse(new TextDecoder().decode(bytes))
      for(const client of ['core-geth','fukuii']){
        const ref=data.builds[client]
        if(!builds.some(b=>b.client===client&&b.id===ref.buildId&&b.revision===ref.revision&&b.oci?.image===ref.image))
          throw Error('Different replay build')
      }
      verified++
    }
    if(verified===controls.length){
      const b=builds.find(b=>b.client==='core-geth'&&b.campaign?.cross?.fukuii?.[1]===false)
      if(!b)throw Error('Missing original timeout')
      b.campaign=campaign({...b.campaign,client:b.client,coreSnapControls:true})
      const order=Bun.file(join(root,'campaigns','core-geth',b.oci!.image,'head-order/1797686958391532959/summary.json'))
      if(await order.exists()){
        const bytes=await order.arrayBuffer()
        if(new Bun.CryptoHasher('sha256').update(bytes).digest('hex')!=='72fbe14185ec1e06dc60257589b6a140669b0a73db6278d340efe946ab2f5a08')throw Error('Invalid head order evidence')
        const data=JSON.parse(new TextDecoder().decode(bytes))
        if(data.image!==b.oci!.image||data.revision!==b.revision||data.buildId!==b.id)throw Error('Different downloader build')
        b.campaign=campaign({...b.campaign,client:b.client,coreHeadOrder:true})
      }
    }
  }catch{warnings.push('Invalid SNAP replay evidence')}
  try{
    const file=Bun.file(join(root,'campaigns/core-geth/cca9114b876268546b599292163fee2ada33c9d26f3e01ae0dd06d58eca676e7/diagnostics/peer-state/1797681698671570432/summary.json'))
    if(await file.exists()){
      const bytes=await file.arrayBuffer()
      if(new Bun.CryptoHasher('sha256').update(bytes).digest('hex')!=='00cc3aa328b8d9d9ccbc8dd72ffcc249d096ea8874c1691d3362f650f9fef8eb')throw Error('Unverified state evidence')
      const evidence=JSON.parse(new TextDecoder().decode(bytes))
      const packet=Bun.file(join(root,'campaigns/getc/20261219T065100Z/diagnostics/receipt-size/1797685397626525441/summary.json'))
      const measured=await packet.exists()
      const prefix=Bun.file(join(root,'campaigns/getc/20261219T065100Z/diagnostics/peer-prefix/1797685556320265988/summary.json'))
      const compared=await prefix.exists()
      const corePrefix=Bun.file(join(root,'campaigns/core-geth/cca9114b876268546b599292163fee2ada33c9d26f3e01ae0dd06d58eca676e7/diagnostics/peer-prefix/1797685711819227638/summary.json'))
      const coreCompared=await corePrefix.exists()
      if(coreCompared&&new Bun.CryptoHasher('sha256').update(await corePrefix.arrayBuffer()).digest('hex')!=='b4a441dc6358277ba909b61da09b28909f9a0ae891d391908d51e49938335c2d')throw Error('Invalid Core-Geth prefix evidence')
      if(compared&&new Bun.CryptoHasher('sha256').update(await prefix.arrayBuffer()).digest('hex')!=='3270710972b6e3f1b3823f380be689cbb55ecce2825c46ce2e4b9bf83d5c6c08')throw Error('Invalid SNAP prefix evidence')
      if(measured&&new Bun.CryptoHasher('sha256').update(await packet.arrayBuffer()).digest('hex')!=='32c80c70781f9641dd772053443d72d9ee638def15a45c8fa66b8e0fe84d7aec')throw Error('Invalid receipt replay')
      const checked=['getc','core-geth'].map(client=>{
        const ref=evidence.builds[client]
        const b=builds.find(b=>b.client===client&&b.id===ref.buildId&&b.revision===ref.revision&&b.oci?.image===ref.image)
        if(!b?.campaign)throw Error('Different state build')
        return {b,value:campaign({...b.campaign,client,peerState:true,receiptSize:measured?true:undefined,prefixControl:(client==="getc"?compared:coreCompared)?true:undefined})}
      })
      for(const {b,value} of checked)b.campaign=value
    }
  }catch{warnings.push('Invalid peer state evidence')}
  try{
    for(const [client,id,runner] of [
      ['getc','nix-20261219T045143Z','d35a62330ea7fd85e2ca01dea7440670f70aa8a2108fb45278bebd8e807d0ca3'],
      ['retc','nix-20261219T095630Z',''],
      ['netc','nix-20261219T091101Z',''],
      ['core-geth','nix-20261219T085346Z',''],
      ['fukuii','nix-20261219T080623Z','4ae3f6fce08f1875281070d1b537831e4d20b3a098c9e8edfe00f7798bf30de5']
    ] as const)for(const [key,,limit,pin] of inventories){
      const b=builds.find(b=>b.client===client&&b.id===id)
      const file=Bun.file(join(root,'campaigns',client,key,id,'status.json'))
      if(!await file.exists())continue
      let proof:string=runner
      if(client==='retc'){
        const bytes=await Bun.file(join(root,'campaigns',client,key,id,'runner.json')).bytes()
        const m=JSON.parse(new TextDecoder().decode(bytes))
        if(key==='upstream'||m.image!==b?.oci?.image||m.buildId!==id||m.revision!==b?.revision||
           m.adapter!=='906a2eca9be8749d2745b14e5970636c2cfa8b751eae4a09e8ab49e4d1368366'||
           m.derivation!=='/nix/store/7wmhdmb6dlazyy14rribqfvkf9vk4zn4-retc-unstable-00edc10.drv'||!hash(m.sha256))
           throw Error('Wrong RetC legacy runner')
        proof=new Bun.CryptoHasher('sha256').update(bytes).digest('hex')
      }
      if(client==='netc'){
        const bytes=await Bun.file(join(root,'campaigns',client,'legacy',id,'runner.json')).bytes()
        const m=JSON.parse(new TextDecoder().decode(bytes))
        const [a,z]=m.attempts
        if(m.image!==b?.oci?.image||m.source!=='93eafe1d70150b6c01dc54db00bf7d49817b24472e7167ef365d99d0d8e54be6'||
           m.recipe!=='408102e6c8d664bd4ab6e74ff66a9c02cea7df92bf01d6ba5b89ca0e8f8b428f'||
           !hash(a.sha256)||a.sha256!==z.sha256||a.out!==z.out||a.root===z.root||m.attempts.length!==2)
           throw Error('Wrong NetC legacy runner')
        proof=new Bun.CryptoHasher('sha256').update(bytes).digest('hex')
      }
      if(client==='core-geth'){
        const bytes=await Bun.file(join(root,'campaigns',client,'legacy',id,'runner.json')).bytes()
        const meta=JSON.parse(new TextDecoder().decode(bytes))
        if(meta.revision!==b?.revision||meta.adapter!=='b06544cb5421b4293df54a0674dd8b6b74df884b73f6a662e58730d07caab73d'||
           meta.derivation!=='/nix/store/0fp9k8yk8vx7n45zsscd0457n8blyakl-core-geth-wasp-c15da84.drv'||
           meta.output!=='/nix/store/x9fqn938lw5vjcd7l4lc3dmzsnqa4smr-core-geth-wasp-c15da84'||!hash(meta.hashes?.legacy))
          throw Error('Wrong Core-Geth legacy runner')
        proof=new Bun.CryptoHasher('sha256').update(bytes).digest('hex')
      }
      const d=await file.json()
      if(!b?.campaign||!b.oci||d.client!==b.client||d.buildId!==b.id||d.image!==b.oci.image||
        d.manifest!==b.oci.manifest||d.revision!==b.revision||d.total!==limit||
        d.index!==pin||
        d.runner!==proof||(client==='fukuii'&&(d.adapter!=='ba73c3d5fa827fb759b932690e7a2f44fb0219085eeec2faf2a3b41970bdcb09'&&!((key==='legacy'||key==='upstream')&&d.adapter==='50eb9fc61e411b74e3ded8ce228b8cf0ec08a0c891ba0cc6595ee52b94642a66')&&!(key==='legacy'&&d.adapter==='2fcb1bcff0123e7fe0b7280b5466403fb28d95c8060181f6d362fb6d1f8ceafd'))))throw Error('Legacy build mismatch')
      const {state}=d
      const extra=client==='fukuii'?supplement(join(root,'campaigns',client,key,id),key):undefined
      const {updated,counts}=extra??d
      let metrics=d.metrics
      if(client==='getc'&&state==='finished'&&!metrics){
        const timing=Bun.file(join(root,'campaigns',client,key,id,'timing.json'))
        if(await timing.exists()){
          const t=await timing.json()
          if(t.status!==new Bun.CryptoHasher('sha256').update(await file.bytes()).digest('hex')||
             t.metrics.cases!==limit||t.metrics.samples!==0)throw Error('Invalid historical timing')
          metrics=t.metrics
        }
      }
      b.campaign=campaign({...b.campaign,client:b.client,[key]:{state,updated,counts,metrics}})
    }
  }catch{warnings.push('Invalid legacy evidence')}
  const devnet=await readDevnet(root,builds).catch(()=>{warnings.push('Invalid devnet record')})
  return {builds,invalidRecords:warnings.length,...(devnet?{devnet}:{})}
}

// The static report must not interpolate private log fields, host data or free text.
const publicCase=/^Test(?:ETCSpec|ExecutionSpec|Fukuii)Blocktests\/(?:ECES\/)?for_(?:spiraltowaspat5|wasp)\/wasp\/[a-z0-9_]+\/[a-z0-9_]+\.json$/
const reasons=[
 'Candidate CLI only. Package Scala fixture runner and verify transition mapping.',
 'Candidate CLI only. ECES network enum ends at Spiral and archive pin differs.',
 'Baseline only. Need WASP build and verified fixture adapter.',
 'Baseline only. Source pin in wasp.lock has no qualified WASP image or adapter.'
]
export function publicEvidence(rows:Build[]):Build[]{
 return rows.map(b=>{
    if(!clients.includes(b.client)||typeof b.revision!=='string')throw Error('Invalid public build')
    const tests=b.tests.map(t=>{
      if(typeof t.run!=='string'||typeof t.name!=='string'||!timeId.test(t.run)||!publicCase.test(t.name)
        ||!['passed','test_failed','review','skipped','started','not_run'].includes(t.state))throw Error('Invalid public case')
      return {name:t.name,state:t.state,run:t.run,...(t.standalone===true&&b.oci?{standalone:true}:{})}
    })
    if(b.kind==='Wasp Nix'){
      if(!b.id.startsWith('nix-')||!['Building','Failed','Review','Mismatch','Reproduced','Incomplete'].includes(b.status))
        throw Error('Invalid build status')
      const id=b.id.slice(4)
      const checked=nixBuild({schema:1,client:b.client,revision:b.revision,inputSha256:b.input,lockSha256:b.lock,
        started:b.started,status:b.status.toLowerCase(),attempts:b.attempts?.map((hashes,i)=>({id:id+'-'+(i+1),hashes}))},id)
      if(b.eces){
        const e=b.eces
        checked.eces=ecesBuild({schema:1,client:b.client,component:'eces',revision:b.revision,
          lockSha256:b.lock,pluginRevision:e.plugin,inputSha256:e.input,status:e.status,
          attempts:e.attempts.map((hashes,i)=>({id:e.id+'-'+(i+1),hashes}))},e.id,checked)
      }
      if(b.oci&&checked.status==='Reproduced'&&typeof b.checked==='boolean')
        return {...checked,tests,oci:digests(b.oci),checked:b.checked,benchmark:b.benchmark?benchmark(b.benchmark,b):undefined,campaign:b.campaign?campaign({...b.campaign,client:b.client}):undefined}
      return {...checked,tests}
    }
    const baseline=b.kind==='Baseline'
    if((!baseline&&b.kind!=='Wasp OCI')||!['CLI passed','Pending','Recorded'].includes(b.status)
       ||!/^([a-f0-9]{7,40}|\d+(\.\d+){1,3}(-etc(\.\d+)?)?)$/.test(b.revision)
       ||(b.image!==undefined&&!hash(b.image))||(baseline&&b.image)
       ||(tests.length&&(baseline||!revision(b.revision)||!hash(b.image)))
       ||(b.observed!==undefined&&!Number.isSafeInteger(b.observed))
       ||b.suites?.some(s=>typeof s!=='string'||!/^Test(ETCSpec|ExecutionSpec)(State|Transaction|Blocktests)$/.test(s))
       ||b.planned?.some(s=>typeof s!=='string'||!publicCase.test(s)))throw Error('Invalid public build metadata')
    const id=baseline?'baseline-'+b.revision:'oci-'+(b.image||b.revision)
    if(id!==b.id)throw Error('Invalid public build ID')
    return {id,kind:b.kind,client:b.client,revision:b.revision,status:b.status,image:b.image,tests,
      campaign:!baseline&&b.client==='fukuii'&&b.campaign?campaign(b.campaign):undefined,
      observed:b.observed,checked:b.checked===true,suites:b.suites,planned:b.planned,
      blocked:b.blocked?(reasons.includes(b.blocked)?b.blocked:'Smoke adapter blocked.'):undefined}
 })
}
