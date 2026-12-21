import type {Build} from './builds'
import {readdir,readFile,lstat} from 'node:fs/promises'
import {join} from 'node:path'
import {createHash} from 'node:crypto'

// Only these aggregate fields cross the live / static boundary. Never serialize
// a request, guest label, error, path, log or raw RPC field to the dashboard.
export const group=['core-geth','fukuii','getc','netc','retc'] as const
type Client=typeof group[number]
const phases=['preparation','dispatch','startup','genesis','peering','funding','transfer','sync','verification','verified'] as const
const states=['waiting','ready','running','incomplete','passed'] as const
type Phase=typeof phases[number]
type State=typeof states[number]
export type Devnet={
 state:State,phase:Phase,at:number,builds:Record<Client,string>,
 elapsedMs?:number,cpu?:number,peakMiB?:number,height?:number,hash?:string,root?:string,transaction?:string
}
const validHash=(s:any)=>typeof s==='string'&&/^0x[0-9a-f]{64}$/.test(s)
// The example in kurtosis/configs/local-devnet.json is never a live receipt.
const exampleTransaction='0x'+'a'.repeat(64)
function check(ok:unknown):asserts ok {if(!ok) throw Error('Invalid local devnet evidence')}
function number(n:any,max=Number.MAX_SAFE_INTEGER){
 check(Number.isSafeInteger(n)&&n>=0&&n<=max)
 return n as number
}
function sameClients(values:unknown){
 return Array.isArray(values)&&values.length===group.length&&group.every((k,i)=>k===values[i])
}

export function publicDevnet(d:Devnet|undefined,builds:Build[]):Devnet|undefined {
 if(d===undefined) return
 check(states.includes(d.state)&&phases.includes(d.phase)&&d.at>0)
 check((d.state==='passed')===(d.phase==='verified'))
 check((d.state==='waiting'||d.state==='ready')===(d.phase==='preparation'))
 const ids={} as Record<Client,string>
 for(const name of group){
   const id=d.builds[name]
   check(typeof id==='string'&&/^nix-\d{8}T\d{6}Z$/.test(id))
   check(builds.some(b=>b.client===name&&b.id===id&&b.kind==='Wasp Nix'&&b.status==='Reproduced'&&b.checked&&b.oci))
   ids[name]=id
 }
 const clean:Devnet={state:d.state,phase:d.phase,at:number(d.at,4102444800),builds:ids}
 if(d.state==='passed'){
    check(validHash(d.hash)&&validHash(d.root)&&validHash(d.transaction)&&
          d.transaction!==exampleTransaction&&Number(d.height)>1&&Number(d.elapsedMs)>0)
    Object.assign(clean,{hash:d.hash,root:d.root,transaction:d.transaction,height:number(d.height),
      elapsedMs:number(d.elapsedMs,660000),cpu:number(d.cpu,100),peakMiB:number(d.peakMiB,49152)})
 }
 return clean
}

async function json(dir:string,name:string,digest?:string){
 const path=join(dir,name)
 const info=await lstat(path)
 check(info.isFile()&&info.size>0&&info.size<1<<20)
 const raw=await readFile(path)
 if(digest!==undefined)check(createHash('sha256').update(raw).digest('hex')===digest)
 return JSON.parse(raw.toString())
}
const genesis='0x12cc331b39571efd31c02c73e2eda6a5fb691aedbb68120ef8b1629b93024cd9'
export async function readDevnet(results:string,builds:Build[],now=Date.now()/1000):Promise<Devnet|undefined>{
 const base=join(results,'campaigns/devnet/local-devnet')
 let latest:string|undefined
 try {
   latest=(await readdir(base,{withFileTypes:true})).filter(e=>e.isDirectory()&&/^\d{8}T\d{6}\.\d{6}Z$/.test(e.name)).map(e=>e.name).sort().at(-1)
 }catch(err:any){if(err.code==='ENOENT')return;throw err}
 const dir=latest?join(base,latest):base
 const req=await json(dir,latest?'request.json':'preparation.json')
 check(req.schema===1&&req.network==='local-devnet'&&req.chainId===133761&&req.genesis===genesis&&
       req.scope==='one-transfer'&&req.runtime==='podman-loopback'&&req.engine===false&&req.cpus===28&&req.timeout===660)
 check(sameClients(Object.keys(req.clients).sort()))
 const ids={} as Record<Client,string>
 for(const key of group){
    const r=req.clients[key]
    check(builds.some(b=>b.client===key&&b.id===r.buildId&&b.revision===r.revision&&
      b.oci?.image===r.image&&b.oci?.manifest===r.manifest))
    ids[key]=r.buildId
 }
 const baseView={builds:ids,at:Math.floor(latest?req.started:req.checked)}
 const view=(data:Omit<Devnet,'builds'|'at'>)=>publicDevnet({...baseView,...data},builds)
 if(!latest){
   check(req.state==='not-run'&&['blocked','requires-reviewed-seal'].includes(req.dispatch))
   return view({phase:'preparation',state:req.dispatch==='blocked'?'waiting':'ready'})
 }
 let result
 try {result=await json(dir,'result.json')}
 catch(err:any){
   if(err.code!=='ENOENT')throw err
   return view({state:now>=req.started&&now-req.started<req.timeout+30?'running':'incomplete',phase:'dispatch'})
 }
 check(typeof result.request==='string'&&req.started===result.started)
 await json(dir,'request.json',result.request)
 if(result.state==='incomplete')return view({state:'incomplete',phase:result.phase})
 check(result.state==='passed'&&result.phase==='verified'&&result.exit===0&&result.ended>=result.started)
 for(const key of ['capture','trace','replay'])check(typeof result[key]==='string')
 const capture=await json(dir,'capture.json',result.capture)
 const trace=await json(dir,'observations.json',result.trace)
 const r=await json(dir,'replay.json',result.replay)
 check(r.mode==='recorded-devnet'&&r.network==='local-devnet'&&r.qualification===false&&
      r.scenario==='local-transaction-v1'&&sameClients(r.clients)&&sameClients(trace.args.clients))
 check(capture.phase==='captured'&&!capture.error&&capture.funded===true&&sameClients(capture.identified)&&
       sameClients(capture.observed)&&trace.args.tx_hash===r.tx_hash&&r.tx_hash===capture.tx_hash&&
       trace.args.block_number===r.block_number&&r.block_number===capture.block_number&&
       /^0x[1-9a-f][0-9a-f]*$/.test(r.block_number)&&trace.args.network===r.network)
 for(const key of group){
   const peers=key==='core-geth'?4:1
   check(capture.links[key]===peers&&capture.final_links[key]===peers&&capture.balances[key]==='0x1')
   for(const obs of [trace.observations[key],capture.observations[key]]){
     const rc=obs.receipt.result, b=obs.block.result
     check([obs.receipt,obs.block,obs.genesis,obs.chain].every(x=>x.id===1&&x.jsonrpc==='2.0'&&!x.error))
     check(obs.genesis.result.hash===genesis&&obs.chain.result==='0x20a81'&&rc.status==='0x1'&&
        rc.transactionHash===r.tx_hash&&rc.blockHash===r.block_hash&&rc.blockNumber===r.block_number&&
        rc.to.toLowerCase()==='0x'+'0'.repeat(36)+'f00d'&&b.hash===r.block_hash&&b.number===r.block_number&&
        b.stateRoot===r.state_root&&Array.isArray(b.transactions)&&b.transactions.filter((tx:string)=>tx===r.tx_hash).length===1)
   }
 }
 const elapsedMs=number(capture.elapsed_ms)
 return view({state:'passed',phase:'verified',height:parseInt(r.block_number,16),
    hash:r.block_hash,root:r.state_root,transaction:r.tx_hash,elapsedMs,
    cpu:Math.round(number(capture.usage.cpu_us)/(elapsedMs*1000*req.cpus)*100),
    peakMiB:Math.round(number(capture.usage.peak_bytes)/1048576)})
}
