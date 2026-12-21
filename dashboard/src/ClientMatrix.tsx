import {ScopeNote} from './Consensus'
import {ClientFailures} from "./Failures"
import {ProgressLegend,TestProgress,testProgress} from "./Coverage"
import React,{useState} from 'react'
import {Link} from './Link'
import {ArrowRight,Check,ChevronRight,ChevronsDown,ChevronsUp,Minus,Clock,TriangleAlert,X} from 'lucide-react'
import {descriptions,latest,readiness,stages,type State} from '../readiness'
import {buildPath,clientPath} from '../routes'

const icons={confirmed:Check,pending:Minus,failed:X,review:TriangleAlert,running:Clock}
function Mark({state,i}:{state:State,i:number}){
 const Icon=icons[state]
 const label=descriptions[i]+' · '+state
 return <span role="img" title={label} aria-label={label} className={'stageMark '+state}><Icon size={14} aria-hidden="true"/></span>
}

export function ClientMatrix({d,full=false,Client,names,snapshot=false}){
 const [expanded,setExpanded]=useState<string[]>([])
 React.useEffect(()=>{if(location.hash==="#clients")document.getElementById("clients")?.scrollIntoView()},[])
 const all=d.clients.length>0&&d.clients.every(c=>expanded.includes(c.key))
 const toggle=(key:string)=>setExpanded(prev=>prev.includes(key)?prev.filter(k=>k!==key):[...prev,key])
 return <section id="clients" className={'panel clients matrix'+(full?' fullMatrix':'')}>
  <div className="heading"><h2>Clients <span className="count">{d.clients.length}</span></h2>
   <button type="button" className="expandAll" aria-expanded={all} onClick={()=>setExpanded(all?[]:d.clients.map(c=>c.key))}>
    {all?<ChevronsUp size={15}/>:<ChevronsDown size={15}/>}<span>{all?'Collapse all':'Expand all'}</span></button>
  </div>
  <div className="scroll"><table><thead><tr><th>Client</th><th>Latest build</th>
   {stages.map((s,i)=><th className="stageCell" title={descriptions[i]} key={s}>{s}</th>)}
   <th className="clientFailures">Failures</th><th aria-label="Client details"/></tr></thead>
   <tbody>{d.clients.map(c=>{
    const key=c.key, b=latest(d.builds??[],key), open=expanded.includes(key)
    const {states,count,passed,total}=readiness(b)
    const label=b?.kind==='Wasp Nix'?'Nix':b?.kind==='Wasp OCI'?'Wasp OCI':'Baseline'
    return <React.Fragment key={key}>
     <tr className="clientRow" onClick={e=>{if(!(e.target as Element).closest('a,button,dialog'))toggle(key)}}>
      <td><button type="button" onClick={()=>toggle(key)} aria-expanded={open} aria-controls={open||snapshot?'check-'+key:undefined}>
       <ChevronRight size={14} style={{transform:open?'rotate(90deg)':undefined}}/><Client id={key}/></button>
       <TestProgress build={b} client={names[key]}/>
      </td>
      <td>{b?<Link className="buildName" to={buildPath(key,b.id)}>{label}<code>{b.kind==='Baseline'?b.revision:b.revision.slice(0,8)}</code></Link>:'—'}</td>
      {states.map((s,i)=><td key={i} className="stageCell" data-stage={stages[i]}><Mark state={s} i={i}/></td>)}
      <td className="clientFailures"><ClientFailures build={b}/></td>
      <td className="clientAction"><Link to={clientPath(key)} aria-label={names[key]+' details'} title={'View '+names[key]}>
       <ArrowRight size={17} aria-hidden="true"/></Link></td>
     </tr>
     {(open||snapshot)&&<tr hidden={!open} className="expandedClient"><td colSpan={4+stages.length}><div className="checkBody" id={'check-'+key}>
      <button type="button" className="collapseClient" onClick={()=>toggle(key)}><X size={14}/>Close</button>
      <strong>{count} of {stages.length} checks confirmed · {testProgress(b?.campaign,key).summary}</strong>
      <ProgressLegend build={b}/>
      {b&&<ScopeNote build={b}/>}
      {b&&<small>{b.kind} · {b.revision} · {b.status}</small>}
      <ul>{states.map((s,i)=><li key={i}><Mark state={s} i={i}/>{descriptions[i]}{i===5&&total>0?' ('+passed+'/'+total+')':''}</li>)}</ul>
     </div></td></tr>}
    </React.Fragment>
   })}</tbody>
  </table></div>
 </section>
}
