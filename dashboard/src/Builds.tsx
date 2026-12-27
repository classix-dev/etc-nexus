import {CampaignFailures,Failure} from "./Failures"
import {Coverage} from "./Coverage"
import {BuildHistory,BuildStatus,BuildChecks,SmokeRuns} from "./BuildHistory"
import {Link} from "./Link"
import {latest,readiness} from "../readiness"
import {Info,ArrowLeft,ArrowUpRight,ChevronRight,ExternalLink,GitBranch,Fingerprint} from "lucide-react"
import React from 'react'
import type {Build} from '../builds'
import {buildPath,clientPath} from '../routes'

const utc=(t:number)=>new Date(t*1000).toISOString().slice(0,19).replace('T',' ')+' UTC'
const names={'core-geth':'Core-Geth',fukuii:'Fukuii',retc:'Retc',getc:'Getc',betc:'Betc',netc:'Netc'}
// Baseline repositories and the forks used by the pinned Wasp inputs.
const sources={
 'core-geth':{repo:'etclabscore/core-geth',wasp:'etclabscore/core-geth',family:'Go · Core-Geth'},
 fukuii:{repo:'chippr-robotics/fukuii',family:'Scala · Fukuii'},
 retc:{repo:'reth-etc/retc',wasp:'reth-etc/retc',family:'Rust · Reth'},
 getc:{repo:'go-ethereum-classic/go-ethereum-classic',family:'Go · Geth'},
 betc:{repo:'besu-etc/besu-etc-plugin',family:'Java · Besu ETC plugin'},
 netc:{repo:'nethermindEtc/nethermind-etc-plugin',wasp:'NethermindEth/nethermind',family:'C# · Nethermind ETC plugin'}
}
export function ClientLabel({id,name=names[id]}){
 return <span className="clientLabel">{name}<small>{sources[id].repo}</small></span>
}

function Digest({label,value}:{label:string,value?:string}){
 if(!value)return null
 return <details className="digest">
   <summary><span>{label}</span><code>{value.slice(0,9)}…{value.slice(-7)}</code><ChevronRight size={14}/></summary>
   <code>{value}</code>
 </details>
}

function Evidence({b}:{b:Build}){
 const nix=b.kind==='Wasp Nix'
 const matched=b.status==='Reproduced'
 return <section className="evidence">
   <h3><Fingerprint size={18}/>Build evidence</h3>
   {nix&&<p>{matched?'Two isolated builds produced identical binaries and output trees.':
    (b.attempts?.length??0)+' of 2 clean builds recorded · '+b.status}</p>}
   {nix&&b.client==='retc'&&b.revision==='00edc104fcc88f2d4ab3f5e0ec5737f51ef330c5'&&<p>The Nix overlay adds WASP fork scheduling to RetC’s ECES fixture runner. The node uses the pinned client’s consensus rules.</p>}
   {nix&&b.client==='netc'&&!b.oci&&<p>{b.revision==='2d17f40b35a54049139dd49d277a1f65b7eaa641'?'These hashes cover the Nethermind base. The Wasp plugin and ECES runner require separate verification.':'These hashes cover Nethermind with the ETC plugin. The ECES runner requires separate verification.'}</p>}
   {b.kind!=='Baseline'&&<Digest label="Source revision" value={b.revision}/>}
   {(nix||b.image)&&<h4>SHA-256 fingerprints</h4>}
   {b.attempts?.map((a,i)=>i===1&&matched?null:
    <div key={i}>{!matched&&<h4>Attempt {i+1}</h4>}
     <Digest label={b.client==='fukuii'?'Fukuii JAR':names[b.client]+' binary'} value={a.fukuii??a.getc??a['core-geth']??a.netc??a.retc}/>
     <Digest label={b.client==='fukuii'?'JVM launcher':b.client==='netc'?'.NET launcher':'Fixture runner'} value={a.launcher??a.fixtures}/>
     <Digest label="Output tree · NAR" value={a.nar}/>
    </div>)}
   {b.eces&&<>
    <h4>ECES runner · {b.eces.status}</h4>
    <p>{b.eces.attempts.length} of 2 clean builds recorded. The runner compiles the ETC plugin against this Nethermind revision.</p>
    <Digest label="ETC plugin revision" value={b.eces.plugin}/>
    <Digest label="Runner inputs" value={b.eces.input}/>
    {b.eces.attempts.map((a,i)=>i===1&&b.eces?.status==='reproduced'?null:<div key={i}>
      <Digest label="ECES assembly" value={a.fixtures}/>
      <Digest label="ECES output tree" value={a.nar}/>
    </div>)}
   </>}
   <Digest label="Input archive" value={b.input}/>
   <Digest label="Flake lock" value={b.lock}/>
   <Digest label="OCI image" value={b.oci?.image??b.image}/>
   <Digest label="OCI manifest" value={b.oci?.manifest}/>
   <Digest label="OCI layer" value={b.oci?.layer}/>
   <Digest label="OCI archive" value={b.oci?.archive}/>
   {b.oci&&<p>Standalone OCI · CLI {b.client==="fukuii"?"--help":"--version"} {b.checked?'passed':'failed'}</p>}
   {!nix&&!b.image&&<p>No artifact digest recorded for this build.</p>}
   {!!b.suites?.length&&<details className="discovered"><summary><ChevronRight size={14}/>Discovered suites · {b.suites.length}</summary>
    {b.suites.map(s=><code key={s}>{s}</code>)}</details>}
 </section>
}

export function BuildRecord({b,live=false}:{b:Build,live?:boolean}){
 const {passed,total}=readiness(b)
 const title=names[b.client]+' · '+b.kind+' · '+b.revision.slice(0,12)
 return <article className="report record" data-client={b.client} data-count={b.tests.length} id={b.client+'-'+b.id}>
  <div className="recordTitle"><h3>{live?<Link to={buildPath(b.client,b.id)}>{title}<ChevronRight size={15}/></Link>:title}</h3><BuildStatus build={b}/></div>
  {b.started&&<small>{utc(b.started)}</small>}
  <CampaignFailures build={b}/>
  <details className="recordDetails">
   <summary><ChevronRight size={15}/>Build evidence{total>0&&<> · {passed} / {total} latest smoke tests passed</>}</summary>
   <div className="recordGrid"><SmokeRuns b={b}/><Evidence b={b}/></div>
  </details>
 </article>
}

export function BuildSummary({builds,live=false}:{builds:Build[],live?:boolean}){
 const records=builds.filter(b=>b.kind==='Wasp Nix'||b.tests.length)
 if(!records.length)return null
 return <section className="panel"><div className="heading"><h2>Build reproducibility &amp; tests</h2></div>
 {records.map(b=><BuildRecord key={b.client+b.id} b={b} live={live}/>)}</section>
}

function BlockPattern(){
 return <svg className="blockPattern" viewBox="0 0 350 166" aria-hidden="true" fill="none" stroke="currentColor">
   {[-1,0,1].map(i=><g key={i} transform={`translate(${175+85*i} ${83-26*i})`} opacity={i===0?1:.55}>
     <path d="M-85 26 -42 1M42 -1 85 -26" strokeDasharray="3 4"/>
     {[18,9,0,-9,-18].map(y=><path key={y} transform={`translate(0 ${y})`}
       d="M0 -22 40 0 0 22 -40 0Z" fill={y===-18?'#285648':'#162d2d'} strokeWidth=".85"/>)}
     <path d="M-19 -18 0 -28 19 -18 0 -8Z" fill="currentColor" fillOpacity=".3"/>
     <circle cx="-40" cy="-18" r="2" fill="currentColor"/>
     <circle cx="40" cy="18" r="2" fill="currentColor"/>
   </g>)}
 </svg>
}

function ClientHeader({client,c,build,detail}){
 const {repo,wasp=repo,family}=sources[client]
 const source=detail&&build.kind!=='Baseline'?wasp:repo
 const time=build?.started??build?.observed
 const revision=detail&&build.kind!=='Baseline'?build.revision:c?.commit
 const adapter=readiness(build).states[5]==='confirmed'?'Verified':c?.adapter??'Unknown'
 return <section className="identity">
  <div className="identityMain">
   <div className="monogram" aria-hidden="true">{names[client][0]}</div>
   <div><div className="eyebrow">{family}</div>
    <h1>{names[client]}{detail&&<> <em>/</em> {build.kind}</>}</h1>
    <a href={'https://github.com/'+source}><GitBranch size={14}/>{source}<ExternalLink size={13}/></a>
   </div>
  </div>
  <BlockPattern/>
  <dl>
   {detail?<><div><dt>Build status</dt><dd><BuildStatus build={build}/></dd></div>
    {time&&<div><dt>{build.started?'Started':'Observed'}</dt><dd>{utc(time)}</dd></div>}</>:
    <><div><dt>Baseline</dt><dd>{c?.version??'Unavailable'}</dd></div>
    <div><dt>Adapter</dt><dd>{adapter}</dd></div></>}
   <div><dt>{detail&&build.kind==='Baseline'?'Version':'Wasp revision'}</dt>
   <dd>{detail&&build.kind==='Baseline'?build.revision:revision?
    <a href={'https://github.com/'+wasp+'/commit/'+revision}><code>{revision.slice(0,12)}</code><ArrowUpRight size={15}/></a>:'No candidate'}</dd></div>
  </dl>
 </section>
}

export function ClientPage({data,client,id}){
 const c=data.clients.find(c=>c.key===client)
 const builds:Build[]=data.builds??[]
 const selected=id?builds.find(b=>b.client===client&&b.id===id):latest(builds,client)
 const legacy=data.snap.tests.filter(t=>t[0]===client)
 if(id&&!selected)return <p>Build not found.</p>
 return <div className="clientPage">
 <ClientHeader client={client} c={c} build={selected} detail={!!id}/>
 {client==='betc'&&(!selected||selected.kind==='Baseline')&&<p className="waspNotice"><Info size={16} aria-hidden="true"/>Betc doesn’t support Wasp yet, so no Wasp tests have run for this build.</p>}
 {id&&selected?<div className="buildView">
   <div className="buildNav"><Link to={clientPath(client)}><ArrowLeft size={15}/>All {names[client]} builds</Link></div>
   <section className="panel buildDetail"><BuildChecks b={selected}/><Coverage build={selected}/></section>
  <div className="recordGrid"><SmokeRuns b={selected}/><Evidence b={selected}/></div>
 </div>:<BuildHistory builds={builds} client={client}/>}
 {!id&&legacy.length>0&&<details className="panel unlinked">
   <summary><ChevronRight size={16}/>Unlinked suite runs <span className="count">{legacy.length}</span></summary>
   {legacy.map(([,suite,status,p,f,k,at],i)=><div key={i} className="report">{suite} · {utc(at)} · {status} · {p} passed · {f?<Failure title={names[client]+" · "+suite} count={f}><p>{utc(at)} · {status}</p><p>{p} passed · {k} skipped</p></Failure>:"0 failed"} · {k} skipped</div>)}
 </details>}
 </div>
}
