import type {Build} from './builds'

type Timing={usage?:ReturnType<typeof utilization>,cases:number,samples:number,elapsedMs:number,medianMs:number,p95Ms:number,asOf:number}
export type Benchmark={builds:number[],runs:Record<string,Timing>}

function positive(n:number,max:number){
 if(!Number.isSafeInteger(n)||n<1||n>max)throw Error('Invalid timing')
 return n
}

export function benchmark(raw:any,b:Build):Benchmark{
 if(!b.oci||b.status!=='Reproduced'||b.kind!=='Wasp Nix'||!Array.isArray(raw.builds)||raw.builds.length!==2)
   throw Error('Invalid benchmark build')
 const limits:Record<string,number>=b.client==='netc'?{state:17976,blockchain:18877,transactions:95,hive:18877}:['getc','core-geth','retc'].includes(b.client)?{native:36948,hive:18877}:{importer:18877,batch:18877,state:17976,transactions:95,hive:18877}
 const runs:Record<string,Timing>={}
 for(const key of Object.keys(raw.runs)){
   if(!Object.hasOwn(limits,key))throw Error('Unknown workload')
   const r=raw.runs[key]
   const cases=positive(r.cases,limits[key])
   const samples=positive(r.samples,cases)
   const elapsedMs=positive(r.elapsedMs,86400000)
   const p95Ms=positive(r.p95Ms,elapsedMs)
   const asOf=positive(r.asOf,Math.floor(Date.now()/1000)+60)
   if(asOf<b.started!||(key==='importer'&&cases!==samples))throw Error('Invalid sample')
   const usage=utilization(r.usage,cases)
   if(usage&&(usage.cases!==cases||usage.elapsedMs!==elapsedMs))throw Error('Mismatched resource window')
   runs[key]={cases,samples,elapsedMs,p95Ms,usage,medianMs:positive(r.medianMs,p95Ms),asOf}
 }
 if((runs.importer?.cases??0)+(runs.batch?.cases??0)>18877)throw Error('Overlapping import counts')
 return {builds:raw.builds.map((n:number)=>positive(n,86400)),runs}
}

export function attachBenchmark(rows:Build[],raw:any,path:string){
 const b=rows.find(b=>b.id===raw.id&&b.client===raw.client&&b.revision===raw.revision&&b.oci?.image===raw.image)
 if(!b||path!=='builds/'+b.client+'/'+b.id.slice(4)+'/benchmarks.json')throw Error('Unmatched timing')
 b.benchmark=benchmark(raw,b)
}

export function utilization(raw:any,limit:number){
 if(raw==null)return undefined
 const cases=positive(raw.cases,limit),elapsedMs=positive(raw.elapsedMs,86400000)
 const samples=raw.samples===0?0:positive(raw.samples,86400)
 const percent=(n:number)=>{
   if(!Number.isFinite(n)||n<0||n>100)throw Error('Invalid utilization')
   return n
 }
 const sampledMs=samples?positive(raw.sampledMs,elapsedMs):0
 return {cases,elapsedMs,samples,sampledMs,cpuPct:samples?percent(raw.cpuPct):undefined,
    peakRamPct:samples?percent(raw.peakRamPct):undefined}
}
