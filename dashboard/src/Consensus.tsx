import React from 'react'
import {Info} from 'lucide-react'
import type {Build} from '../builds'
import {inventories} from '../campaign'
import {Misses} from './Failures'

const fmt=(n:number)=>n.toLocaleString('en-US')
type Suite=typeof inventories[number][0]
type Numbers={passed:number,review:number,failed:number,unsupported:number,pending:number,total:number,ran:number}
type Audit={id:string,revision:string,image:string,counts:Record<Suite,readonly [number,number]>,note:string}

// Reviewed pass/review pairs from campaigns/verified. Only these exact completed
// inventories have an audited reason for missing records. An interrupted run,
// an older image or a subsequently changed tally must still show pending work.
const audits:Record<string,Audit>={
 retc:{
  id:'nix-20261219T095630Z',revision:'00edc104fcc88f2d4ab3f5e0ec5737f51ef330c5',
  image:'05a4a774a8d6d930babf2e7f4b18c1269f08ba9e81a80dc1590684e4d51a0d79',
  counts:{'consensus-etc':[3291,340],constantinople:[3216,114],legacy:[75,226],upstream:[0,0]},
  note:'The original Retc runner supports Frontier and Homestead fixtures with no seal check. Upstream uses Cancun and Prague, which require Ethereum rules.'
 },
 fukuii:{
  id:'nix-20261219T080623Z',revision:'88fc5483737d23ad61dca233cb3b272102f6568d',
  image:'701e03964b1df5deec4d01884086cd9a2626d249812f02f3cc2976c04267a0d9',
  counts:{'consensus-etc':[59516,1689],constantinople:[32079,413],legacy:[106030,5953],upstream:[918,224]},
  note:'All 103 Ethash fixtures passed. Constantinople and Consensus ETC share these results. Each excludes 120 entries with no seal policy and three with unclear block expectations.'
 }
}

function scope(b:Build){
 const audit=audits[b.client]
 if(!audit||b.kind!=='Wasp Nix'||audit.id!==b.id||audit.revision!==b.revision||audit.image!==b.oci?.image)return
 if(inventories.every(([key])=>{
   const current=b.campaign?.[key]
   const [passed,review]=audit.counts[key]
   if(!current)return !passed&&!review
   const c=current.counts
   return current.state==='partial'&&passed===c.passed&&review===c.review&&!c.failed&&!c.unsupported
 }))return audit
}

export function breakdown(b:Build){
 const audit=scope(b)
 const rows=inventories.map(([key,label,total])=>{
   const run=b.campaign?.[key]
   const {passed=0,failed=0,review=0,unsupported:skips=0}=run?.counts??{}
   const ran=passed+failed+review
   const unsupported=audit?total-ran:skips
   const pending=total-ran-unsupported
   const state=ran===0&&unsupported===total?'Unsupported':!pending?'Complete':
     run?.state==='running'?'Running':run?.state==='stopped'?'Stopped':ran?'Partial':'Pending'
   return {key,label,total,passed,failed,review,unsupported,ran,pending,state}
 }).sort((a,b)=>Number(!!b.failed)-Number(!!a.failed)||Number(!!b.review)-Number(!!a.review))
 const totals:Numbers={total:0,passed:0,failed:0,review:0,unsupported:0,ran:0,pending:0}
 for(const row of rows)for(const k of Object.keys(totals) as (keyof Numbers)[])totals[k]+=row[k]
 const state=totals.pending===0?(totals.unsupported?'Supported cases complete':'Complete'):
  rows.some(r=>r.state==='Running')?'Running':rows.some(r=>r.state==='Stopped')?'Stopped':totals.ran?'Partial':'Pending'
 return {rows,totals,state,note:audit?.note}
}

function description(n:Numbers){
 return fmt(n.ran)+' of '+fmt(n.total)+' run · '+fmt(n.passed)+' passed · '+fmt(n.failed)+' failed · '+
   fmt(n.review)+' for review · '+fmt(n.unsupported)+' unsupported · '+fmt(n.pending)+' pending'
}
export function OutcomeBar({numbers,label}:{numbers:Numbers,label:string}){
 const text=description(numbers)
 return <span className="outcomeBar" role="progressbar" aria-label={label+' executed'} title={text}
   aria-valuemin={0} aria-valuemax={numbers.total} aria-valuenow={numbers.ran} aria-valuetext={text}>
   {(['passed','failed','review','unsupported','pending'] as const).map(key=>
    numbers[key]>0?<i key={key} className={key} style={{flexGrow:numbers[key]}}/>:null)}
 </span>
}

export function ScopeNote({build}:{build:Build}){
 const {totals:n,note}=breakdown(build)
 if(!note)return null
 return <aside className="scopeNote" aria-label="Consensus coverage">
   <Info size={16} aria-hidden="true"/>
   <div><div className="scopeStats"><strong>Consensus &amp; legacy</strong>
    <span>{fmt(n.ran)} of {fmt(n.total)} run</span>
    <span className="needsReview">{fmt(n.review)} for review</span>
    <span>{fmt(n.unsupported)} unsupported</span>
   </div><p>{note}</p></div>
 </aside>
}

export function ConsensusRows({build}:{build:Build}){
 const {rows,totals}=breakdown(build)
 return <div className="consensusResults">
  <div className="consensusSummary"><strong>{fmt(totals.ran)} of {fmt(totals.total)} run</strong>
   <span><i className="passed"/>Passed</span><span><i className="failed"/>Failed</span>
   <span><i className="review"/>Review</span><span><i className="unsupported"/>Unsupported</span>
   {totals.pending>0&&<span><i className="pending"/>Pending</span>}
  </div>
  {rows.map(r=>{
   const eligible=r.total-r.unsupported
   const title=eligible?fmt(r.passed)+' / '+fmt(eligible)+' supported cases passed':r.state
   return <div className="consensusLine" key={r.key} data-coverage={r.state}>
    <div className="consensusName"><strong>{r.label}</strong>
      <span>{fmt(r.ran)} / {fmt(r.total)} run</span>
    </div>
    <OutcomeBar label={r.label} numbers={r}/>
    <div className="consensusValues" title={title}>
      {r.ran>0&&<span className={r.passed===eligible?'clean':''}>{fmt(r.passed)} passed</span>}
      {r.failed>0&&(r.pending===0?<Misses n={r.failed}/>:<span>{fmt(r.failed)} failed</span>)}
      {r.review>0&&<span className="needsReview">{fmt(r.review)} for review</span>}
      {r.unsupported>0&&<span>{fmt(r.unsupported)} unsupported</span>}
      {r.pending>0&&<span>{r.state==='Running'||r.state==='Stopped'?r.state+' · ':''}{fmt(r.pending)} pending</span>}
    </div>
   </div>
  })}
  <small>Cases under review ran but lack a conclusive result. Consensus ETC overlaps the other collections. Each collection counts separately.</small>
 </div>
}
