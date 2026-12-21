import React from 'react'
import {Timer,ChevronRight} from 'lucide-react'
import type {Build} from '../builds'
import {buildPath,clients,clientOrder} from '../routes'
import {Link} from './Link'

const labels={blockchain:['Blockchain WASP','suite'],native:['Native WASP','batches'],hive:['Hive WASP','shards'],importer:['Individual imports','imports'],batch:['Batched imports','batches'],state:['State WASP','batches'],transactions:['Transactions WASP','batch']}
const seconds=(ms:number)=>(ms/1000).toFixed(ms<10000?3:1)+' s'
const elapsed=(ms:number)=>ms<60000?seconds(ms):Math.floor(ms/60000)+'m '+Math.floor(ms/1000%60).toString().padStart(2,"0")+'s'
export function Benchmarks({build}:{build:Build}){
 const data=build.benchmark
 if(!data)return null
 const runs=Object.entries(data.runs)
 return <section className="bench">
  <div className="benchTitle"><Timer size={16} aria-hidden="true"/>Runner benchmarks
   <Link to={buildPath(build.client,build.id)}>{build.revision.slice(0,8)}</Link>
  </div>
  <div className="benchRuns">{runs.map(([key,r])=>
   <div className="benchRun" key={key}>
    <b>{labels[key][0]}</b>
    <div><strong>{(r.cases*1000/r.elapsedMs).toLocaleString('en-US',{maximumFractionDigits:2})}</strong> cases/s</div>
    <span>{r.cases.toLocaleString('en-US')} cases in {elapsed(r.elapsedMs)}</span>
   </div>)}
  </div>
  <div className="benchBuild">Clean builds <b>{data.builds[0]} s</b> and <b>{data.builds[1]} s</b></div>
  <details><summary><ChevronRight size={14}/>Sample timings and method</summary>
   {runs.map(([key,r])=><div key={key} className="benchSample">
    <b>{labels[key][0]}</b>
    <span>{r.samples.toLocaleString('en-US')} {build.client==='netc'&&key==='state'?'suite':labels[key][1]}</span>
    <span>Median {seconds(r.medianMs)}</span><span>P95 {seconds(r.p95Ms)}</span>
    <time dateTime={new Date(r.asOf*1000).toISOString()}>Last sample {new Date(r.asOf*1000).toISOString().slice(0,19).replace('T',' ')} UTC</time>
   </div>)}
   <small>Throughput includes all outcomes, runner overhead and pauses. Concurrent time counts once. Gaps between boots are excluded. P95 is the time within which 95% of samples finished. Compare matching fixtures, batch sizes and parallelism.</small>
  </details>
 </section>
}

import {inventories} from '../campaign'
import {names} from '../archive'

type Row={build:Build,key:string,cases:number,elapsedMs:number,asOf:number,state?:string,cpuPct?:number,peakRamPct?:number,samples:number,sampledMs?:number,medianMs?:number,p95Ms?:number}
const rate=(r:Row)=>1000*r.cases/r.elapsedMs
const fmt=(n:number)=>n.toLocaleString('en-US',{maximumFractionDigits:2})
const stamp=(n:number)=>new Date(n*1000).toISOString().slice(0,16).replace('T',' ')
export function latestRuns(builds:Build[]){
 const rows=new Map<string,Row>()
 function put(row:Row){
  const id=row.build.client+'/'+row.key
  if(!rows.has(id)||rows.get(id)!.asOf<row.asOf)rows.set(id,row)
 }
 for(const build of builds){
  for(const [key,r] of Object.entries(build.benchmark?.runs??{}))put({build,key,...r,...r.usage,state:r.usage?'measured':undefined})
  for(const [key] of inventories){
   const r=build.campaign?.[key]
   if(r?.metrics)put({build,key,...r.metrics,asOf:r.updated,state:r.state})
  }
 }
 return [...rows.values()]
}
export const palette={retc:'#ff636b',netc:'#f4ba51',fukuii:'#ed62ea',getc:'#52dc89','core-geth':'#4ad8ed',betc:'#578aff'}
const clientName=(c:string)=>names[c]
const workloadName=(key:string)=>inventories.find(([k])=>k===key)?.[1]??labels[key][0]
const measures=[
 ['speed','Cases/s','Higher is better'],['elapsed','Elapsed','Lower is better'],['cases','Cases','Sample size'],['busy','Avg CPU','Utilization'],['memory','Peak RAM','Memory use'],['median','Median','Lower is better'],['p95','P95','Lower is better']
]
export function BenchmarkPage({builds}:{builds:Build[]}){
 const rows=latestRuns(builds)
 const keys=['hive','native',...inventories.map(([key])=>key),'state','transactions','blockchain','batch','importer'].filter(k=>rows.some(r=>r.key===k))
 const ordered=keys.flatMap(key=>rows.filter(r=>r.key===key).sort((a,b)=>clientOrder(a.build.client,b.build.client)))
 return <div className="speedPage">
  <h1 className="page">Benchmarks</h1>
  {!rows.length?<p>No measured runs yet.</p>:<section className="panel chartPanel">
   <div className="chartFilters">
    <div role="group" aria-label="Clients"><b>Clients</b>{clients.map(c=>{
     const available=rows.some(r=>r.build.client===c)
     return <button type="button" data-series={c} aria-pressed={available} key={c} title={c==='betc'&&!available?'Betc doesn’t support Wasp yet':clientName(c)} disabled={!available} style={{'--series':palette[c]} as React.CSSProperties}><i/>{clientName(c)}</button>
    })}<button type="button" data-reset="">Reset</button></div>
    <div role="group" aria-label="Measurements"><b>Metrics</b>{measures.map(([k,label,guide])=><button key={k} type="button" data-measure={k} data-guide={guide} aria-label={label+' ('+guide+')'} aria-pressed="true">{label}</button>)}</div>
    <div role="group" aria-label="Workloads"><b>Workloads</b>{keys.map(k=><button key={k} type="button" data-work={k} aria-pressed="true">{workloadName(k)}</button>)}</div>
   </div>
   <p className="chartNote">Compare equal case counts within a workload. Blank cells have no samples.</p>
   <div className="plotShell"><div className="plotNames" aria-hidden="true"/><div className="plotScroll" tabIndex={0} aria-label="Scroll to compare measurements"><div className="workPlot" role="img" aria-label="Latest benchmarks by workload and client. Exact values follow in Run details."/></div></div>
   <div className="plotSelection" role="status" hidden/>
   <details className="chartMethod"><summary><ChevronRight size={15}/>Run details</summary>
    <div className="scroll"><table><thead><tr>{['Workload','Client','Build','Cases','Elapsed','Cases/s','Avg CPU','Peak RAM','Median','P95','Measured UTC'].map(label=><th key={label}>{label}</th>)}</tr></thead>
    <tbody>{ordered.map(r=><tr key={r.key+r.build.client} data-client={r.build.client} data-key={r.key}
       data-speed={rate(r)} data-busy={r.cpuPct} data-memory={r.peakRamPct} data-elapsed={r.elapsedMs/1000}
       data-cases={r.cases} data-median={r.medianMs==null?undefined:r.medianMs/1000} data-p95={r.p95Ms==null?undefined:r.p95Ms/1000}
       data-state={r.state} data-coverage={r.sampledMs?Math.round(100*r.sampledMs/r.elapsedMs):undefined}>
     <td>{workloadName(r.key)}</td><td>{clientName(r.build.client)}</td>
     <td><Link to={buildPath(r.build.client,r.build.id)}>{r.build.revision.slice(0,8)}</Link></td>
     <td>{fmt(r.cases)}</td><td>{elapsed(r.elapsedMs)}</td><td>{fmt(rate(r))}</td>
     <td>{r.cpuPct==null?'':fmt(r.cpuPct)+'%'}</td><td>{r.peakRamPct==null?'':fmt(r.peakRamPct)+'%'}</td>
     <td>{r.medianMs==null?'':seconds(r.medianMs)}</td><td>{r.p95Ms==null?'':seconds(r.p95Ms)}</td><td>{stamp(r.asOf)}</td>
    </tr>)}</tbody></table></div>
   </details>
   <details className="chartMethod"><summary><ChevronRight size={15}/>How to compare runs</summary>
    <p>Bars start at zero and scale to the largest visible value within each workload and metric. CPU and RAM use 0–100%. CPU is time-weighted across the VM. RAM is the highest sampled share of VM memory. Earlier runs lack resource samples.</p>
    <p>Rates include all recorded outcomes and runner overhead. Partial runs include only the measured subset. Median and P95 describe elapsed time per sample. Compare runs with matching batches and parallelism.</p>
   </details>
  </section>}
 </div>
}
