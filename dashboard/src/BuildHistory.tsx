import {Misses,Failure} from "./Failures"
import {Coverage} from "./Coverage"
import {ArrowRight,ChevronUp,ChevronRight,CircleCheck,Clock,Minus,TriangleAlert,CircleX,Box,FlaskConical,Layers3} from "lucide-react"
import React from 'react'
import type {Build,Result} from '../builds'
import {orderedBuilds,readiness,stages,descriptions} from '../readiness'
import {buildPath} from '../routes'
import {Link} from './Link'

const labels={passed:'Passed',test_failed:'Failed',started:'Running',not_run:'Not run',review:'Review',skipped:'Skipped',planned:'Planned'}
const date=(id:string)=>id.replace(/^(....)(..)(..)T(..)(..)(..).*Z$/,'$1-$2-$3 · $4:$5:$6 UTC')
const marks={confirmed:CircleCheck,failed:CircleX,review:TriangleAlert,pending:Minus,running:Clock}

export function BuildChecks({b}:{b:Build}){
 const {states,count}=readiness(b)
 return <div className="checkRail">
   <strong>{count}<small> / {stages.length} checks</small></strong>
   {states.map((state,i)=>{
     const Icon=marks[state]
     return <span key={stages[i]} data-state={state} title={descriptions[i]+' · '+state}>
       <Icon size={16} aria-label={state}/>{stages[i]}
     </span>
   })}
 </div>
}

function Cases({rows,b}:{rows:Result[],b:Build}){
 return <ul className="caseList">{rows.map((r,i)=><li key={i}>
  <code title={r.name}>{r.name.split('/').pop()}</code>
  {r.state==="test_failed"?<Failure count={1} title="Native smoke test" build={b} label="Failed"><p>{date(r.run)}</p><code>{r.name}</code></Failure>:<span data-state={r.state}>{labels[r.state]}</span>}
 </li>)}</ul>
}

export function SmokeRuns({b}:{b:Build}){
 const runs=new Map<string,Result[]>()
 for(const t of b.tests){
  if(!runs.has(t.run))runs.set(t.run,[])
  runs.get(t.run)!.push(t)
 }
 const [last,...older]=[...runs.keys()].sort().reverse()
 const rows=runs.get(last)??[]
 const planned=(b.planned??[]).filter(name=>!rows.some(t=>t.name===name))
 const runLabel=(run:string)=>date(run)+(runs.get(run)?.[0].standalone?' · Standalone OCI':'')
 const {passed,total,states}=readiness(b)
 return <section className="smokeRuns">
  <h3><FlaskConical size={17}/>Smoke tests {last&&<span data-state={states[5]}>{passed} / {total} passed<SmokeFailures b={b}/></span>}</h3>
  {b.blocked&&<p className="warn">{b.blocked}</p>}
  {last&&<><small>Latest run · {runLabel(last)}</small><Cases b={b} rows={rows}/></>}
  {planned.length>0&&<><h4>Planned smoke tests</h4>
    <Cases b={b} rows={planned.map(name=>({name,state:'planned',run:''}))}/></>}
  {!last&&!planned.length&&!b.blocked&&<p>No smoke results recorded for this build.</p>}
  {older.map(run=><details className="olderRun" key={run}><summary><ChevronRight size={14}/>Earlier run · {runLabel(run)} · {runs.get(run)!.length} cases</summary>
    <Cases b={b} rows={runs.get(run)!}/></details>)}
 </section>
}

function SmokeFailures({b}:{b:Build}){
 const latest=b.tests.reduce((t,r)=>r.run>t?r.run:t,'')
 const rows=b.tests.filter(r=>r.run===latest)
 return rows.some(r=>['started','planned','not_run'].includes(r.state))?null:<Misses n={rows.filter(r=>r.state==='test_failed').length}/>
}

function BuildCard({b,current}:{b:Build,current:boolean}){
 const {total,passed,states}=readiness(b)
 const time=b.started??b.observed
 const Icon=b.kind==='Baseline'?Box:Layers3
 return <details className="panel buildCard" open={current}>
  <summary>
   <span className="artifactIcon"><Icon size={20}/></span>
   <span className="buildIdentity">
    <strong>{b.kind} <code>{b.kind==='Baseline'?b.revision:b.revision.slice(0,12)}</code></strong>
    <small>{current?'Latest':'Previous'}{time?' · '+(b.started?'':'Observed ')+new Date(time*1000).toISOString().slice(0,current?16:10).replace('T',' ')+(current?' UTC':''):''}</small>
   </span>
   <BuildStatus build={b}/><ChevronRight className="buildChevron" size={18} aria-hidden="true"/>
  </summary>
  <div className="buildBody">
   <BuildChecks b={b}/>
   <Coverage build={b}/>
   <div className="buildActions">
   <details className="quickSmoke"><summary><ChevronRight size={15}/>Smoke tests <span data-state={states[5]}>{total?passed+" / "+total:b.blocked?"Blocked":b.planned?.length?"Planned":"Not run"}<SmokeFailures b={b}/></span></summary><SmokeRuns b={b}/></details>
   <button type="button" className="collapseBuild" aria-label="Collapse build" title="Collapse build"><ChevronUp size={15}/>Collapse</button>
   <Link className="detailAction" to={buildPath(b.client,b.id)}>View build <ArrowRight size={15}/></Link></div>
  </div>
 </details>
}

export function BuildStatus({build}:{build:Build}){
 const state=build.status==='Reproduced'||build.status==='CLI passed'?'confirmed':
  ['Failed','Mismatch'].includes(build.status)?'failed':build.status==='Building'?'running':'review'
 const Icon=marks[state]
 return <span data-state={state}><Icon size={14}/>{build.status}</span>
}

export function BuildHistory({builds,client}:{builds:Build[],client:string}){
 const rows=orderedBuilds(builds,client)
 return <div className="buildHistory">
  <h2>Builds <span className="count">{rows.length}</span></h2>
  {!rows.length&&<p>No builds recorded.</p>}
  {rows.map((b,i)=><BuildCard b={b} current={i===0} key={b.id}/>)}
 </div>
}
