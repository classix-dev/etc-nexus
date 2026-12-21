import {externalPath} from './paths'
import {Database} from 'bun:sqlite'
import {nativeRows} from "./campaign"
import {evidence} from "./builds"
import {archive} from "./archive"
import {rename} from 'node:fs/promises'
import {join} from 'node:path'

// Fixed read operation on a private serial relay. Never pass HTTP input here.
const base=externalPath('NEXUS_INFRA')
const file=externalPath('NEXUS_DATA')
const telemetry=externalPath('NEXUS_TELEMETRY')
const load=async (name:string)=> (await Bun.file(join(base,name)).text()).trim().split('\n').map(x=>JSON.parse(x))
const probes=await load('cli-check.log'), candidates=await load('candidates-check.log')
// A 24-hour rolling window for matching VM measurements to audited run spans.
process.umask(0o077)
const usage=new Database(join(base,'results','benchmark-samples.sqlite'),{create:true})
usage.exec('PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS usage(boot TEXT, start REAL, end REAL, busy REAL, memory REAL, PRIMARY KEY(boot,end)); CREATE INDEX IF NOT EXISTS usage_time ON usage(end)')
const save=usage.prepare('INSERT OR IGNORE INTO usage VALUES(?,?,?,?,?)')
const expire=usage.prepare('DELETE FROM usage WHERE end < ?')
const history:any[]=[]
let before:any
async function poll(){
 const proc=Bun.spawn([telemetry,'telemetry'],{cwd:base,stdout:'pipe',stderr:'ignore'})
 const timer=setTimeout(()=>proc.kill(),8000)
 try {
 const raw=await new Response(proc.stdout).text()
 if(await proc.exited!==0 || raw.length>8192) throw Error('telemetry unavailable')
 const snap=JSON.parse(raw)
 if(!snap.boot || !Number.isFinite(snap.at) || !Array.isArray(snap.tests))throw Error('invalid response')
 snap.tests=archive(snap.tests)
 const fresh=before?.boot===snap.boot && snap.at>before.at && snap.at-before.at<20
 if(!fresh)history.length=0
 const seconds=fresh?snap.at-before.at:0
 const ticks=fresh?snap.cpu[0]-before.cpu[0]:0
 const network=(s:any)=>Object.entries(s.nets).filter(([k])=>k!=='lo').reduce((a,[,v]:any)=>a.map((n,i)=>n+v[i]),[0,0,0,0])
 const net=network(snap)
 const rate=(a:number,b:number)=>seconds?Math.max(0,(a-b)/seconds):null
 const sample={at:snap.at, cpu:ticks>0?Math.min(100,Math.max(0,100*(1-(snap.cpu[1]-before.cpu[1])/ticks))):null,
  ram:100*snap.ram[0]/snap.ram[1],disk:100*snap.disk[0]/snap.disk[1],swap:100*snap.swap[0]/snap.swap[1],
  rx:rate(net[0],fresh?network(before)[0]:0), tx:rate(net[1],fresh?network(before)[1]:0),read:rate(snap.io[0],before?.io[0]),write:rate(snap.io[1],before?.io[1])}
 if(fresh&&sample.cpu!==null&&Number.isFinite(sample.ram)&&sample.ram>=0&&sample.ram<=100){
   save.run(snap.boot,before.at,snap.at,sample.cpu,sample.ram)
   expire.run(snap.at-86400)
 }
 history.push(sample)
 while(history.length>120)history.shift()
 before=snap
 const plan=Bun.file(join(base,"results/wasp-smoke/preparation.json"))
 const {adapters={},jobs=[]}=(await plan.exists())?await plan.json():{}
 const clients=Object.entries(snap.checks).map(([key,times]:any)=>{
   const find=(list:any[])=>list.find(x=>x.image?.startsWith('localhost/nexus-'+key+':')&&x.exit===0)
   const baseline=find(probes),candidate=find(candidates)
   return {key,adapter:adapters?.[key]?.adapter,version:baseline?.image.split(':')[1],commit:candidate?.image.split(':wasp-')[1],
    check:times[0]&&baseline?baseline.arg:null,checked:times[0],candidateChecked:candidate?times[1]:null,
    suites:times[2]?candidates.find(x=>x.image===candidate?.image&&x.tests)?.tests||[]:[]}
 })
 const collected=await evidence(base,clients,adapters,jobs)
 snap.tests=[...nativeRows(collected.builds),...snap.tests]
 await Bun.write(file+'.tmp',JSON.stringify({snap,clients,history,net,received:Date.now(),...collected}))
 await rename(file+'.tmp',file)
 }finally{clearTimeout(timer)}
}
while(true){try{await poll()}catch(e){console.warn(String(e))}await Bun.sleep(3000)}
