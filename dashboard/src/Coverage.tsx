import {ConsensusRows,ScopeNote,OutcomeBar,breakdown} from './Consensus'
import {Benchmarks} from "./Benchmarks"
import type {Build} from "../builds"
import {readiness,stages} from "../readiness"
import {inventories,size,type Campaign,type Counts} from '../campaign'
import React from 'react'
import {Activity,ChevronRight,Layers3,Hexagon,Archive,Network,X} from 'lucide-react'
import {Misses,GenesisSmoke,NetcStorage,CrossMatrix,Failure,networkFailures,hiveCases,SnapControl,FukuiiReview,RetcDiagnostics} from './Failures'
import counts from '../fixture-counts.json'

const format=(n:number)=>n.toLocaleString('en-US')
const sum=(parts:Record<string,number>)=>Object.values(parts).reduce((a,b)=>a+b,0)
const titles={
 'blockchain_tests/SpiralToWaspAt5':'Blockchain · Spiral to Wasp',
 'blockchain_tests/Wasp':'Blockchain · Wasp',
 'state_tests/Spiral':'State · Spiral',
 'state_tests/Wasp':'State · Wasp',
 'transaction_tests/Wasp':'Transactions · Wasp'
}
const native=Object.entries(counts).map(([key,parts])=>({key,parts,label:titles[key],expected:sum(parts)}))
const hive=native.filter(row=>row.key.startsWith('blockchain_tests/'))

// Full-suite results require attribution to a build and runner. Smoke is separate.
function priority(c?:Counts){
 if(c?.failed)return 0
 if(c?.divergence||c?.review)return 1
 if(c?.skipped)return 2
 return 3
}
function byOutcome<T>(rows:readonly T[],lookup:(item:T)=>Counts|undefined){
 return [...rows].sort((a,b)=>priority(lookup(a))-priority(lookup(b)))
}
function resultTone(expected:number,passed:number,failed:number,review:number){
 if(failed>0)return 'failed'
 if(review>0)return 'review'
 return expected>0&&passed===expected?'passed':'pending'
}
function Bar({label,expected,category,row,passed=row?.passed??0,checked=row?size(row):passed,detail=false,note,skipped=row?.skipped??0}:{
 label:string,expected:number,category?:string,row?:Counts,passed?:number,checked?:number,detail?:boolean,note?:string,skipped?:number
}){
 const excluded=skipped+(row?.divergence??0)
 expected-=excluded
 checked-=excluded
 const outcome=resultTone(expected,passed,row?.failed??(checked-passed),row?.review??0)
 const summary=row?describe(row):checked?format(passed)+" passed out of "+format(checked)+" checked":"No results"
 const issues=detail&&row&&[checked!==expected&&row.failed&&format(row.failed)+' failed',row.divergence&&format(row.divergence)+' known differences',
  row.review&&format(row.review)+' for review',row.skipped&&format(row.skipped)+' skipped'].filter(Boolean).join(' · ')
 return <span className="coverageRow" data-outcome={outcome} title={summary}>
  <span>{label}{note&&<small>{note}</small>}{issues&&<small>{issues}</small>}</span>
  {expected===0?<span className="coverageTrack"/>:<span className="coverageTrack" role="progressbar" aria-label={category?category+" · "+label:label}
   aria-valuemin={0} aria-valuemax={expected} aria-valuenow={passed} aria-valuetext={summary} title={summary}
   ><Fill passed={passed} expected={expected}/></span>}
  <span>{expected?format(passed)+' / '+format(expected):row?.divergence?'Known difference':'Skipped'}{checked===expected&&<Misses n={row?.failed??checked-passed}/>}</span>
 </span>
}
function suiteTotals(run?:Campaign){
 const rows=inventories.flatMap(([key,,limit])=>{
  const c=run?.[key]?.counts
  return c?[{...c,limit}]:[]
 })
 return rows.length?rows.reduce((a,r)=>({passed:a.passed+r.passed,failed:a.failed+r.failed,
  review:a.review+r.review,unsupported:a.unsupported+r.unsupported,limit:a.limit+r.limit})):undefined
}
const network=[
 ['Network smoke',2,'Requires Docker network creation and attachment'],
 ['Discovery · devp2p/discv4',16,'Discovery disabled'],
 ['Discovery · devp2p/discv5',null,'Discovery disabled'],
 ['ETH protocol · devp2p/eth',20,'Requires a pinned devp2p tool and Engine API compatibility'],
 ['SNAP protocol · devp2p/snap',null,'Requires a pinned devp2p tool and Engine API compatibility'],
 ['Full and snap sync',2,'Requires Engine API fork choice updates']
] as const

// Count executions, so a blockchain fixture run through both runners counts twice.
// The historical suites are estimates until their current inventories are confirmed.
export function testProgress(run?:Campaign,client?:string){
 const cross=Object.values(run?.cross??{}).flat().filter(v=>v!==null)
 const legacy=suiteTotals(run)
 const core=run?.coreProtocols
 const protocols=client==='retc'?535:client==='netc'?1402:client==='core-geth'?20+31+68+20+69+16+57+14+5:client==='fukuii'?379+64+8+1:client==='getc'||run?.protocols?1+2+10+33+105+39+73+16+61+17+3+5+6+31-(run?.protocols?.devp2p?.skip??0):0
 const loopback=[run?.pairs,run?.longPairs].reduce((n,p)=>n+(p?Number(p.full)+Number(p.snap===true):0),0)
 const groups=[
  {name:'Native Wasp',misses:run?.state==='finished'?run.all.failed:0,expected:sumBySuite(native)-(run?.all.skipped??0)-(run?.all.divergence??0),passed:run?.all.passed??0,color:'var(--accent)'},
  {name:'Hive Wasp',misses:run?.hive?.state==='finished'?run.hive.all.failed:0,expected:sumBySuite(hive)-(run?.hive?.all.skipped??0)-(run?.hive?.all.divergence??0),passed:run?.hive?.all.passed??0,color:'#60cfff'},
  {name:'Consensus & legacy',misses:inventories.every(([key])=>run?.[key]?.state==='finished')?legacy?.failed:0,deferred:true,started:!!legacy,expected:inventories.reduce((n,[,,c])=>n+c,0),passed:legacy?.passed??0,color:'#b69aff'},
  {name:'Networking',misses:0,expected:network.reduce((n,[,c])=>n+(c??0),protocols)+cross.length+(client==='retc'?2:client==='getc'||client==='fukuii'||client==='netc'||client==='core-geth'||run?.pairs||run?.longPairs?4:0),passed:loopback+Number(!!run?.getcRelay)+(run?.getcDelivery?.webtx??0)+(run?.getcDelivery?.txtracker??0)+(run?.getcWire?run.getcWire.legacy+run.getcWire.snap2:0)+(run?.goForkId?.forkid??0)+(run?.getcTx68?.tx68??0)+(run?.goConnections?run.goConnections.dial+run.goConnections.server:0)+(run?.goRecords?run.goRecords.enr+run.goRecords.enode+run.goRecords.netutil:0)+(run?.goPeers?16:0)+cross.filter(Boolean).length+(run?.goUnits?.handler??0)+(run?.goUnits?.fetcher??0)+(run?.retcProtocols?.network??0)+(run?.retcProtocols?.sync??0)+(run?.netcProtocols?.eth??0)+(run?.netcProtocols?.snap??0)+(core?core.eth+core.snap+core.downloader+(core.wire??0):0)+(run?.messages??0)+(run?.fukuiiWire?.forkIds??0)+(run?.fukuiiWire?.receipts??0)+(run?.protocols?.devp2p?.pass??0)+(run?.protocols?.downloader??0)+(run?.protocols?.eth??0)+(run?.protocols?.snap??0),color:'#f1b478'}
 ]
 const active=groups.filter(g=>!g.deferred)
 const expected=groups.reduce((n,g)=>n+g.expected,0)
 const passed=groups.reduce((n,g)=>n+g.passed,0)
 const percent=100*passed/expected
 const label=percent.toLocaleString('en-US',{maximumFractionDigits:2})+'%'
 const summary=label+' · '+format(passed)+' clean passes out of an estimated '+format(expected)+' tests'
 return {passed,expected,percent,label,summary,groups,active}
}
function groupLabel(g:ReturnType<typeof testProgress>['groups'][number]){
 return g.name+(g.deferred?(g.started?"":" · Pending"):"")+" · "+format(g.passed)+' / '+format(g.expected)
}
export function ProgressLegend({build}:{build?:Build}){
 return <span className="progressLegend">{testProgress(build?.campaign,build?.client).groups.map(g=>
  <span key={g.name}><i style={{background:g.color}}/>{groupLabel(g)}<Misses n={g.misses??0}/></span>
 )}</span>
}
export const checkColors=["#313643","#e59665","#edbb69","#cbd684","#8fda97","#65dfa0","#53e690"]
export function TestProgress({build,client}:{build?:Build,client?:string}){
 const {states,count}=readiness(build)
 const detail=states.map((state,i)=>stages[i]+": "+state).join(" · ")
 const progress=testProgress(build?.campaign,build?.client)
 return <span className="testProgress" title={progress.summary}>
  <span className="preChecks" style={{color:checkColors[count]}} data-complete={count===stages.length} role="progressbar" aria-label={(client?client+" ":"")+"build checks"}
   aria-valuenow={count} aria-valuemax={stages.length} aria-valuetext={detail} title={detail}>
   {states.map((state,i)=><i key={stages[i]} className={state} title={stages[i]+": "+state}/>)}
  </span>
  <span className="fixtureProgress" role="progressbar" aria-label={(client?client+' ':'')+'full test inventory passed'}
    aria-valuemin={0} aria-valuemax={progress.expected} aria-valuenow={progress.passed} aria-valuetext={[progress.summary,...progress.groups.map(groupLabel)].join('. ')}>
   {progress.groups.map(g=><span key={g.name} title={groupLabel(g)} style={{flexGrow:g.expected,color:g.color}}>
    <Fill passed={g.passed} expected={g.expected}/>
   </span>)}
  </span>
  <span>{build?.client==='betc'&&build.kind==='Baseline'?'Wasp not supported yet':progress.label+' passed'}</span>
 </span>
}
function describe(c:Counts){
 return format(c.passed)+' passed · '+format(c.failed)+' failed · '+format(c.divergence)+' known divergences · '+format(c.skipped)+' skipped · '+format(c.review)+' for review'
}
function Fill({passed,expected}:{passed:number,expected:number}){
 return <i data-complete={passed===expected} style={{width:100*passed/Math.max(1,expected)+'%'}}/>
}
function Outcomes({counts,build,title,category,hive=false}:{category?:string,counts?:Counts,build:Build,title:string,hive?:boolean}){
 if(!counts)return null
 const labels={divergence:'known differences',skipped:'skipped',review:'for review'}
 return <div className="outcomes">
  <Failure count={counts.failed} label="View failures" title={title} build={build} hive={hive}>
   <p>{format(counts.passed)} passed · {format(counts.failed)} failed</p>
   {!hive&&!category&&<RetcDiagnostics build={build}/>}
   {!hive&&Object.entries(build.campaign?.topics??{}).filter(([topic,row])=>row.failed&&(!category||topic.startsWith(category+'/'))).map(([topic,row])=>
    <p key={topic}>{topic} · {row.failed} failed</p>)}
  </Failure>
  {(Object.keys(labels) as (keyof typeof labels)[]).filter(k=>counts[k]>0).map(k=>
   <span key={k} className={k}>{format(counts[k])} {labels[k]}</span>)}
 </div>
}
const icons=[Layers3,Hexagon,Archive,Network]
function Group({group,index,state,counts,children,build}:{
 build:Build,
 group:ReturnType<typeof testProgress>['groups'][number],index:number,state:string,counts?:Counts,children:React.ReactNode
}){
 const Icon=icons[index]
 const color={'--group':group.color,'--suiteColor':group.color} as React.CSSProperties
 const id=React.useId()
 const failed=index===3?networkFailures(build):[]
 const historical=index===2?breakdown(build).totals:undefined
 const completed=historical?historical.pending===0:counts&&size(counts)-counts.divergence-counts.skipped===group.expected
 const failures=counts?.failed??(index===2?suiteTotals(build.campaign)?.failed??0:failed.length)
 return <><section aria-label={group.name} style={color}
  data-outcome={resultTone(group.expected,group.passed,failures,historical?.review??counts?.review??0)}>
  <h4><Icon size={16} aria-hidden="true"/>{group.name}</h4>
  <div className="groupResult">
   <strong>{format(group.passed)}</strong>
   <span title={format(group.expected)+" expected"}>/ {format(group.expected)}</span>{completed&&<Misses n={failures}/>}
  </div>
  {historical?<><OutcomeBar numbers={historical} label={group.name}/>
   <span className="consensusCardMeta">
    <span>{format(historical.ran)} run</span>
    {historical.review>0&&<span className="needsReview">{format(historical.review)} for review</span>}
    {historical.unsupported>0&&<span>{format(historical.unsupported)} unsupported</span>}
   </span></>:<span className="coverageTrack" role="progressbar" aria-label={group.name+' passed'}
   aria-valuemax={group.expected} aria-valuenow={group.passed}>
   <Fill passed={group.passed} expected={group.expected}/>
  </span>}
  <Outcomes counts={counts} build={build} title={group.name} hive={index===1}/>
  <Failure count={failed.length} label="View failures" build={build} title="Networking">
   {failed.map(n=><p key={n}>{n}</p>)}
  </Failure>
  <button className="suiteToggle" type="button" aria-expanded="false" aria-controls={id} aria-label={group.name+" suite breakdown"} title="Toggle suite breakdown"><ChevronRight size={16}/></button>
 </section>
 <div className="suiteList" style={color} id={id} hidden>
   <div className="suiteHead"><h4><Icon size={16}/>{group.name}<span>{state}</span></h4>
    <button type="button" className="closeSuite"><X size={15}/>Close</button></div>
   {children}
 </div></>
}
function ImportProgress({run}:{run:Campaign}){
 const stats=run.importer
 if(!stats)return null
 const {asOf,recent,accepted,rejected,reasonMismatch,unconfirmed}=stats
 const done=accepted+rejected+reasonMismatch+unconfirmed
 const stamp=new Date(asOf*1000).toISOString()
 return <div className="importProgress">
  <div className="importHeading">
   <strong><Activity size={16} aria-hidden="true"/>Offline block import</strong>
   <time dateTime={stamp}>As of {stamp.slice(0,10)} {stamp.slice(11,19)} UTC</time>
  </div>
  <div className="importLine"><b>{format(done)} / 18,877 checked</b>
   <span>{run.state==='running'?format(recent)+' in the last minute':run.state==='paused'?'Paused during Hive':run.state==='finished'?'Complete':'Stopped'}</span>
  </div>
  <progress aria-label="Offline blockchain fixtures checked" max={18877} value={done}/>
  <div className="importBreakdown">
   <span>{format(accepted)} valid chains confirmed</span>
   <span>{format(rejected)} expected rejections confirmed</span>
   <span>{format(reasonMismatch+unconfirmed)} for review</span>
  </div>
  <details><summary><ChevronRight size={14} aria-hidden="true"/>How these results are counted</summary>
   <p>Each fixture starts with an empty database. A pass requires the exported chain to match the expected blocks byte for byte. Invalid blocks must also be rejected for the expected reason.</p>
   {reasonMismatch>0&&<p>{format(reasonMismatch)} rejected with the expected chain preserved, but the reported reason needs review.</p>}
   {unconfirmed>0&&<p>{format(unconfirmed)} without a verified import and export. These remain open for investigation.</p>}
   <p>The bar tracks completed blockchain checks. State and transaction suites have separate counts below.</p>
  </details>
 </div>
}
export function Coverage({build}:{build:Build}){
 const run=build.campaign
 const {groups,passed,expected}=testProgress(run,build.client)
 const lc=suiteTotals(run)
 const legacyRow=lc?{passed:lc.passed,failed:lc.failed,review:lc.review,skipped:lc.unsupported,divergence:0}:undefined
 const knownHive=hiveCases(build).length
 const order=[priority(run?.all),priority(run?.hive?.all),priority(legacyRow),
  networkFailures(build).length?0:run?.protocols?.devp2p?.skip?2:3]
 return <div className="coverage">
  {run?.importer&&<ImportProgress run={run}/>}
  <Benchmarks build={build}/>
  <h3>Test coverage <small>{format(passed)} passed · {format(expected)} in the estimated inventory</small></h3>
  <div className="coverageGrid">
   {[
   <Group key="0" build={build} group={groups[0]} index={0} state={run?.state??'Not run'} counts={run?.all}>
    <FukuiiReview build={build}/>
    <NetcStorage build={build}/>
    {byOutcome(native,r=>run?.totals[r.key]).map(({key,parts,label,expected})=><details key={key}>
     <summary><ChevronRight size={14} aria-hidden="true"/>
      <Bar label={label} expected={expected} row={run?.totals[key]}/>
     </summary>
     <Outcomes category={key} counts={run?.totals[key]} title={label} build={build}/>
     <div className="coverageTopics">{byOutcome(Object.entries(parts),([topic])=>run?.topics[key+'/'+topic]).map(([topic,n])=>
      <Bar key={topic} detail row={run?.topics[key+'/'+topic]} label={topic.replace('/',' / ')} expected={n}/>)}</div>
    </details>)}
   </Group>,
   <Group key="1" build={build} group={groups[1]} index={1} state={run?.hive?.state??'Not run'} counts={run?.hive?.all}>
    {byOutcome(hive,r=>run?.hive?.totals[r.key]).map(({key,label,expected})=><div key={key}>
     <Bar label={label.replace('Blockchain · ','')} expected={expected} row={run?.hive?.totals[key]}/>
     <Outcomes counts={run?.hive?.totals[key]} title={'Hive · '+label} build={build} hive/>
    </div>)}
    <GenesisSmoke build={build}/>
    <p>Hive runs the blockchain fixtures separately. {build.client==='fukuii'&&run?.hive&&'The simulator queries genesis and final block hashes through a loopback adapter backed by Fukuii’s database. Public RPC and peer networking are separate checks.'}{knownHive>0&&' All '+knownHive+' hash mismatches match known native differences.'}</p>
   </Group>,
   <Group key="2" build={build} group={groups[2]} index={2} state={breakdown(build).state}>
    <ConsensusRows build={build}/>
   </Group>,
   <Group key="3" build={build} group={groups[3]} index={3} state={run?.pairs?'Loopback tested':run?.retcProtocols?'Unit tests complete':run?.netcProtocols||run?.protocols?'In-memory only':'To do · Later'}>
    {build.client==='retc'&&<>
     <p>This RetC revision supports full sync only. SNAP loopback tests are excluded.</p>
     {run?.pairs?.full&&run?.longPairs?.full&&<p>Both peers agreed on the head, state root and total difficulty after WASP activated at block 5. These private chains use the upstream test harness’s sampled seal policy.</p>}
     <Bar label="Network unit tests" expected={29} passed={run?.retcProtocols?.network}/>
     <Bar label="Sync unit tests" expected={506} passed={run?.retcProtocols?.sync}/>
    </>}
    {build.client==='netc'&&<>
     <Bar label="In-memory SNAP" expected={200} checked={run?.netcProtocols?200:0} passed={run?.netcProtocols?.snap}/>
     {run?.netcProtocols&&<p>The explicit response size test expected a decrease after a real-time stall. Its manual clock stayed at zero. The virtual latency test passed. {run.netcProtocols.clockPassed&&'The original assertion also passed when the test advanced its clock by the real delay. This control does not change the original result.'}</p>}
     <Bar label="In-memory ETH" expected={1202} passed={run?.netcProtocols?.eth}/>
    </>}
    {(build.client==='getc'||build.client==='fukuii'||build.client==='core-geth'||build.client==='netc'||build.client==='retc')&&<>
     {([['6 blocks',run?.pairs],['257 blocks',run?.longPairs]] as const).flatMap(([chain,results])=>
      (['full','snap'] as const).filter(mode=>build.client!=='retc'||mode==='full').map(mode=>({chain,mode,result:results?.[mode]})))
      .sort((a,b)=>Number(b.result===false)-Number(a.result===false))
      .map(({chain,mode,result})=><Bar key={chain+mode}
       label={'Loopback · '+chain+' · '+mode}
       expected={1} checked={Number(result!==undefined)} passed={Number(result===true)}/>)}
    </>}
    <CrossMatrix build={build}/>
    {build.client==='core-geth'&&<>
     <Bar label="In-memory ETH" expected={20} passed={run?.coreProtocols?.eth}/>
     <Bar label="In-memory SNAP" expected={31} passed={run?.coreProtocols?.snap}/>
     <Bar label="In-memory downloader" expected={68} passed={run?.coreProtocols?.downloader}/>
     <Bar label="devp2p · ETH, SNAP and protocol helpers" expected={20} passed={run?.coreProtocols?.wire}/>
     <p>Pair checks require an ETH connection and agreement on the expected head. SNAP mode can fall back to full sync.</p>
    </>}
    {build.client==='fukuii'&&<>
     <Bar label="Upstream networking · 32 suites" expected={379} passed={run?.messages}/>
     <Bar label="Fork ID checks" expected={64} passed={run?.fukuiiWire?.forkIds}/>
     <Bar label="Frame receipt encoding and decoding" expected={8} passed={run?.fukuiiWire?.receipts}/>
     <Bar label="Bogotá frame receipt replay" expected={1} note="Pending · requires the separate EIP-8141 fixture corpus"/>
     {run?.messages===379&&run.pairs?.snap&&run.longPairs?.snap&&<p>Both receivers verified the expected head and state. SNAP selected genesis on the six-block chain and block 193 on the 257-block chain.</p>}
     <p>Receipt replay remains pending the separate Bogota fixture corpus.</p>
    </>}
    {build.client==='getc'&&<>
     <Bar label="Getc devp2p · ETH and SNAP" expected={31} skipped={run?.protocols?.devp2p?.skip} checked={run?.protocols?.devp2p?31:0} passed={run?.protocols?.devp2p?.pass}/>
     {run?.protocols?.devp2p&&<p>{run.protocols.devp2p.skip} skipped for PoW or protocol version incompatibility.{run.protocols.devp2p.skip===15&&' The large receipt test exits before sending a request on ETH/68. It requires ETH/70 or later.'}</p>}
     <Bar label="ETH/68 legacy transactions · loopback" expected={3} passed={run?.getcWire?.legacy}/>
     <Bar label="SNAP/2 · loopback" expected={3} passed={run?.getcWire?.snap2}/>
     <Bar label="ETH/68 mixed transaction relay · loopback" expected={1} passed={run?.getcRelay?1:0}/>
     <Bar label="WebTx · browser transaction submission" expected={2} passed={run?.getcDelivery?.webtx}/>
     <Bar label="Transaction delivery tracking" expected={10} passed={run?.getcDelivery?.txtracker}/>
     <Bar label="ETH/68 transaction handlers · adapted" expected={3} passed={run?.getcTx68?.tx68}/>
     <Bar label="In-memory ETH" expected={33} passed={run?.protocols?.eth}/>
     <Bar label="In-memory SNAP" expected={105} passed={run?.protocols?.snap}/>
     <Bar label="In-memory downloader" expected={39} passed={run?.protocols?.downloader}/>
     {run?.pairs&&<p>The six-block chain crosses Wasp at block five. The 257-block chain starts with Wasp active.</p>}
    </>}
    {['getc','core-geth'].includes(build.client)&&<>
     <Bar label="In-memory peer handler" expected={build.client==='getc'?25:21} passed={run?.goUnits?.handler}/>
     <Bar label="Peer messages and handshakes" expected={13} passed={run?.goPeers?.peer}/>
     <Bar label="Message rate and request tracking" expected={3} passed={run?.goPeers?run.goPeers.msgrate+run.goPeers.tracker:undefined}/>
     <Bar label="Peer fork ID compatibility" expected={5} passed={run?.goForkId?.forkid}/>
     <Bar label="Simulated peer selection and dialing" expected={build.client==='getc'?10:7} passed={run?.goConnections?.dial}/>
     <Bar label="Server connections and peer limits" expected={7} passed={run?.goConnections?.server}/>
     <Bar label="Ethereum node records" expected={14} passed={run?.goRecords?.enr}/>
     <Bar label="Node identities and local peer database" expected={build.client==='getc'?34:32} passed={run?.goRecords?.enode}/>
     <Bar label="IP address and network utilities" expected={build.client==='getc'?13:11} passed={run?.goRecords?.netutil}/>
     <Bar label="Block and transaction fetcher" expected={48} passed={run?.goUnits?.fetcher}/>
    </>}
    <p>Hive networking · Historical estimates</p>
    {network.map(([label,n,note])=>n===null?
     <span key={label} className="coverageRow" data-outcome="pending">
      <span>{label}<small>{note}</small></span><span className="coverageTrack" aria-hidden="true"/>
      <span>Count pending</span>
     </span>:<Bar key={label} label={label} expected={n} note={note}/>)}
    <p>Pending counts are excluded from totals. The two sync entries represent modes. The number of client pairs depends on which clients support each mode.</p>
    <SnapControl build={build}/>
   </Group>
   ].sort((a,b)=>order[a.props.index]-order[b.props.index])}
  </div>
  <ScopeNote build={build}/>
  {run?.getcAdmission&&<>
   <h3>Local transaction pool <small>56 supplemental checks · excluded from networking totals</small></h3>
   <Bar label="Admission rules" expected={6} passed={run.getcAdmission.txpool}/>
   <Bar label="Legacy transaction pool" expected={44} passed={run.getcAdmission.legacypool}/>
   <Bar label="Transaction ordering" expected={3} passed={run.getcAdmission.txorder}/>
   <Bar label="Local submission and journal" expected={3} passed={run.getcAdmission.locals}/>
  </>}
 </div>
}
function sumBySuite(rows:typeof native){
 return rows.reduce((n,row)=>n+row.expected,0)
}
