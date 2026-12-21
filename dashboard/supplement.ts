import {join} from 'node:path'
import {readFileSync,existsSync} from 'node:fs'

// Offline reconciliation checks every ordered request, trace, ID and code.
// Import only reviewed totals. Keep the per-case diagnostics private.
const pins:Record<string,string>={
  "consensus-etc": "96fdfa7df2cbb79c189e121085f8a4222f11125f00d8a70ceac7da2b8c007625",
  "constantinople": "ecc6f664a1e4f6aba38308d954c30ec43c495208f7c55b178c3adf749d01d385",
  "legacy": "2d98a9bb31ff0de3f23ac7b397ba697291b80020528e7a4f29046d91e7a7c636",
  "upstream": "e18e29fb62ff43b03551dd972d13b22ba24ca5def58d2fdc7897a4d00a2ed016"
}
const verified:Record<string,string>={
  "consensus-etc": "a8d999d558fdf06d4b8f217891a69d36bbb42be49cc7e8f478d17cd63f4c1637",
  "constantinople": "7bd73e3aadc2e35835793ce8293a4680e4b8dfb63b999a4b843fe2c1e69ee260",
  "legacy": "0537d91c5bb432db5c9d1641c159a460320673c9c158670cc4cd8051c2d55d90",
  "upstream": "94fef4fe786c264a243063565ace29f0dca8d5945549af325191475ef41e1fd9"
}
const digest=(raw:Uint8Array)=>new Bun.CryptoHasher('sha256').update(raw).digest('hex')
// One physical execution can cover two inventory entries. Preserve the
// primary marker in both logs and use the alias for duplicate detection.
function ethashSupplement(dir:string,key:string){
 if(!['consensus-etc','constantinople'].includes(key))return
 const id='nix-20261219T080623Z'
 const raw=readFileSync(join(dir,'../../historical-branches',id,'ethash-audit.json'))
 if(digest(raw)!=='8efe1990ab926e587b55439fc8f56a87f251148017089650187eb2d1cc688fdf')
   throw Error('Unreviewed Fukuii proof results')
 const report=JSON.parse(raw.toString())
 if(report.buildId!==id||report.client!=='fukuii'||report.proofs[key]!==verified[key]||
    report.passed!==103||report.records.length!==103)throw Error('Wrong Ethash evidence')
 const logs=new Map<string,string>()
 for(const [primary,alias,line] of report.records){
   const local=key==='consensus-etc'?alias:primary
   if(!/^[a-f0-9]{64}$/.test(local)||logs.has(local)||!line.startsWith('NEXUS_END '+primary+' '))
     throw Error('Invalid Ethash case identity')
   logs.set(local,line)
 }
 return {updated:report.updated,logs}
}

export function supplement(dir:string,key:string){
 const proof=join(dir,'supplement/audit.json')
 if(!existsSync(proof))return
 const raw=readFileSync(proof)
 if(digest(raw)!==pins[key])throw Error('Unreviewed supplemental proof')
 const audit=JSON.parse(raw.toString())
 const status=readFileSync(join(dir,'supplement/status.json'))
 if(digest(status)!==audit.supplement||digest(readFileSync(join(dir,'status.json')))!==audit.baseline)
   throw Error('Supplemental evidence changed')
 const record=readFileSync(join(dir,'../../../verified/fukuii',key+'.json'))
 if(digest(record)!==verified[key])throw Error('Unreviewed sequence results')
 const result=JSON.parse(record.toString())
 if(result.status!==audit.baseline||result.suite!==key)throw Error('Wrong base run')
 let {updated}=JSON.parse(status.toString())
 const batches={...audit.batches}
 const extra=Object.keys(result.evidence)
 for(const name of extra){
   const bytes=readFileSync(join(dir,name,'status.json'))
   if(digest(bytes)!==result.evidence[name].status)throw Error('Sequence checkpoint changed')
   const last=JSON.parse(bytes.toString())
   updated=Math.max(updated,last.updated)
   Object.assign(batches,result.evidence[name].batches)
 }
 const {passed,review}=result.counts
 const ethash=ethashSupplement(dir,key)
 if(ethash)updated=Math.max(updated,ethash.updated)
 return {updated,counts:{passed:passed+(ethash?.logs.size??0),review},ethash:ethash?.logs,confirmed:new Set<string>(audit.confirmed),batches,extra}
}
