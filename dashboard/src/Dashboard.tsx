import {DevnetPanel} from './Devnet'
import {inventories} from '../campaign'
import {ConsensusRows,ScopeNote} from './Consensus'
import {Misses,GenesisSmoke,NetcStorage,CrossMatrix,SnapControl,FukuiiReview,RetcDiagnostics,GetcStorage} from './Failures'
import {Benchmarks,BenchmarkPage,palette as hue} from "./Benchmarks"
import {CampaignFailures,Failure} from "./Failures"
import {Link} from "./Link"
import {TestGuide} from "./TestGuide"
import Classix from "./Classix"

import {BuildSummary,ClientPage,ClientLabel} from "./Builds"
import type {Build} from "../builds"
import {clientOrder,route,clientPath,buildPath,hasBuild} from "../routes"
import Etc from "./Etc"
import Junction,{Wordmark} from "./Junction"
import React,{useState} from 'react'


import {ClientMatrix} from './ClientMatrix'
import {Gauge,Activity,ExternalLink,FileText,ArrowDown,ArrowUp,Box,ChevronRight,CircleDashed,Cpu,Database,HardDrive,Layers3,LayoutGrid,LockKeyhole,MemoryStick,Network,Server,ShieldCheck,Info,TriangleAlert} from 'lucide-react'
import Wasp from './Wasp'

const names={'core-geth':'Core-Geth',fukuii:'Fukuii',retc:'Retc',getc:'Getc',betc:'Betc',netc:'Netc'}
const pages={overview:LayoutGrid,tests:Layers3,resources:Activity,benchmarks:Gauge,reports:FileText,about:Info}
const format=(n:number)=>n.toLocaleString('en-US')
const bytes=(n:number)=>{if(n==null)return '—';let u=0;while(n>=1024&&u<4){n/=1024;u++}return Number(n.toFixed(u>0?2:0))+' '+['B','KiB','MiB','GiB','TiB'][u]}
const percent=(n:number)=>n==null?'—':n>0&&n<0.1?'<0.1%':Number(n.toFixed(1))+'%'
const clock=(ts:number)=>new Date(ts*1000).toISOString().slice(11,19)+' UTC'
const uptime=(s:number)=>[Math.floor(s/3600)+'h',Math.floor(s/60)%60+'m'].join(' ')
const total=(rows:any[])=>rows.reduce((n,r)=>n+r[2],0)
function Client({id}){
  return <span className="client"><span className="logo" style={{'--tint':hue[id]} as any}>{names[id][0]}</span><ClientLabel id={id}/></span>
}
function Graph({points,color,unit='%',big=false}){
 const id=React.useId()
 const vs=points.filter(n=>Number.isFinite(n)), max=Math.max(unit==='%'?1:128,...vs)*1.18
 if(vs.length<2)return <div className="waiting">Sampling…</div>
 const line=vs.map((v,i)=>(i*200/(vs.length-1)).toFixed(1)+','+(48-v/max*45).toFixed(1)).join(' ')
 return <svg className={big?'graph big':'graph'} viewBox="0 0 200 52" preserveAspectRatio="none" aria-label="Recent samples" role="img">
 <defs><linearGradient id={id} x1="0" x2="0" y1="0" y2="1"><stop stopColor={color} stopOpacity=".25"/><stop offset="1" stopColor={color} stopOpacity="0"/></linearGradient></defs>
 <path d="M0 7H200M0 27H200M0 48H200" fill="none" stroke="#ffffff13" strokeDasharray="3 4"/>
 <polygon points={'0,52 '+line+' 200,52'} fill={'url(#'+id+')'}/><polyline points={line} stroke={color} fill="none" strokeWidth="1.75" vectorEffect="non-scaling-stroke"/>
 </svg>
}
function Resources({d,full=false}){
 const [period,setPeriod]=useState(60)
 const s=d.snap, last=d.history.at(-1), rows=d.history.filter(r=>r.at>=last.at-period)
 const stats=[
 ['cpu','CPU',Cpu,'var(--accent)',s.cpu[2]+' vCPUs',percent(last.cpu)],
 ['ram','Memory',MemoryStick,'#5dceff',bytes(s.ram[0])+' / '+bytes(s.ram[1]),percent(last.ram)],
 ['disk','Storage',HardDrive,'#50d7ae',bytes(s.disk[0])+' / '+bytes(s.disk[1]),percent(last.disk)],
 ['swap','Swap',Database,'#f1b478',bytes(s.swap[0])+' / '+bytes(s.swap[1]),percent(last.swap)],
 ['read','Disk read',ArrowDown,'#80ccfa','Per second',bytes(last.read)+'/s'],
 ['write','Disk write',ArrowUp,'#b69aff','Per second',bytes(last.write)+'/s']]
 return <section className={'panel resources '+(full?'full':'')}>
 <div className="heading"><h2>Lab resources</h2><select aria-label="Resource time window" value={period} onChange={e=>setPeriod(+e.target.value)}><option value={60}>Last 1 min</option><option value={180}>Last 3 min</option><option value={300}>Last 5 min</option></select></div>
 <div className="meters">{stats.slice(0,full?6:3).map(([key,label,Icon,color,note,value]:any)=><div className="meter" key={key}>
 <div><h3><Icon size={16} color={color}/>{label}</h3><small>{note}</small></div><b>{value}</b>
 <Graph points={rows.map(r=>r[key])} color={color} big={full}/></div>)}</div>
 <div className="net"><div className="heading"><h3><Network size={16}/> Network I/O</h3><span className={Object.keys(s.nets).some(k=>k!=='lo')?'warn':'green'}>{Object.keys(s.nets).some(k=>k!=='lo')?'Interface detected':'Loopback only'}</span></div>
 <div className="flows">{['rx','tx'].map((key,i)=><div key={key}><small>{i?<ArrowUp size={14}/>:<ArrowDown size={14}/>}{i?'Sent':'Received'}</small><b>{bytes(last[key])}/s</b>{full&&<><small>{bytes(d.net[i])} total · {format(d.net[i+2])} packets</small><Graph points={rows.map(r=>r[key])} color={i?'#b39bff':'#59dcb2'} unit="B/s" big/></>}</div>)}</div>
 {full&&<p className="note">Excludes loopback. VM load averages {s.load.map(n=>n.toFixed(2)).join(' / ')} · Uptime {uptime(s.uptime)} · {rows.length} samples</p>}</div>
 </section>
}
function SpecLink(){
 return <a href="https://github.com/classix-dev/ethereum-classic-execution-specs/pull/1" style={{color:'var(--accent)'}}>Wasp specification PR<ExternalLink size={13} aria-hidden="true"/></a>
}
function Clients({d,full=false,snapshot=false}){
 return <ClientMatrix snapshot={snapshot} d={d} full={full} Client={Client} names={names}/>
}
function Tests({d,full=false}){
 const s=d.snap
 const [client,set]=useState('all')
 const builds:Build[]=(d.builds??[]).filter(b=>client==='all'||client===b.client)
 const smoke=builds.reduce((n,b)=>n+b.tests.length,0)
 const rows=s.tests.filter(r=>client==='all'||client===r[0]).sort((a,b)=>b[6]-a[6])
 return <><DevnetPanel data={d.devnet}/><section className="panel activity"><div className="heading"><h2>{full?'Test activity':'Recent activity'}</h2>{full?<select aria-label="Filter test activity" value={client} onChange={e=>set(e.target.value)}><option value="all">All clients</option>{d.clients.map(c=><option key={c.key} value={c.key}>{names[c.key]}</option>)}</select>:<Link to="/tests">All tests <ChevronRight size={14}/></Link>}</div>
 <div className="note"><span>Suite runs · <span data-runs="">{format(rows.length)}</span></span><span>Native smoke rows · <span data-smoke="">{d.builds?format(smoke):'Unavailable'}</span></span></div>
 {!rows.length?<div className="empty"><CircleDashed size={25}/><div><strong>No suite runs recorded{client==='all'?'':' for this client'}</strong><p>Native smoke results are listed separately by build.</p></div></div>:
 <div className="scroll"><table><thead><tr>{['Client','Suite','State','Passed','Failed','Skipped','Last update'].map(t=><th key={t}>{t}</th>)}</tr></thead><tbody>{(full?rows:rows.slice(0,5)).map(([k,type,result,p,f,skip,at])=><tr data-client={k} key={k+type+at}><td><Link to={clientPath(k)}><Client id={k}/></Link></td><td>{type}</td><td data-result={result}>{result}</td><td>{format(p)}</td><td>{f?<Failure title={names[k]+" · "+type} count={f} label={format(f)}><p>{new Date(at*1000).toISOString().slice(0,10)} · {clock(at)}</p><p>{p} passed · {skip} skipped</p></Failure>:0}</td><td>{skip}</td><td>{new Date(at*1000).toISOString().slice(0,10)} {clock(at)}</td></tr>)}</tbody></table></div>}</section>
 {full&&<BuildSummary builds={builds} live/>}
 {full&&<section className="panel fixtures"><div className="heading"><h2>Fixture inventory</h2><code>tests-wasp@v0.1.0</code></div>{s.groups.map(([type,net,n])=><div className="fixture" key={type+net}><span>{type.replace('_',' ')}</span><code>{net}</code><div><i style={{width:n/total(s.groups)*100+'%'}}/></div><b>{format(n)}</b></div>)}<div className="note"><SpecLink/>Pinned Classix execution specs · 3e20d0d8 · Fixture entries are inputs, not completed tests.</div></section>}</>
}
function StateReport({d}){
 const builds:Build[]=d?.builds??[]
 const nix=builds.find(b=>b.client==='getc'&&b.kind==='Wasp Nix')
 const smoke=builds.flatMap(b=>b.tests)
 return <><h1 className="page">Reports</h1>
 <DevnetPanel data={d?.devnet}/>
 <article className="panel stateReport">
 <div className="eyebrow">Report 01 · Client testing</div>
 <h2>Wasp client testing and build reproducibility</h2>
 <p>ETCNexus is checking how Ethereum Classic clients implement the proposed Wasp rules. The work starts with pinned client revisions and a shared set of fixtures. A successful build or CLI check alone cannot establish consensus compatibility.</p>
 <h3>Current evidence</h3>
 {builds.filter(b=>b.kind==='Wasp Nix'&&b.campaign).map(b=>{
  const run=b.campaign!,h=run.hive
  return <section className="reportClient" key={b.client+b.id}>
   <h3><Link to={buildPath(b.client,b.id)}>{names[b.client]} <code>{b.revision.slice(0,8)}</code><ChevronRight size={14}/></Link></h3>
   <p>Native WASP · {run.state} · {format(run.all.passed)} passed {run.state==="finished"?<Misses n={run.all.failed}/>:format(run.all.failed)+" failed"}{run.all.review>0&&' · '+format(run.all.review)+' for review'}{run.all.divergence>0&&' · '+format(run.all.divergence)+' known differences'}{run.all.skipped>0&&' · '+format(run.all.skipped)+' skipped'}</p>
   {h&&<p>Hive WASP · {h.state} · {format(h.all.passed)} passed {h.state==="finished"?<Misses n={h.all.failed}/>:format(h.all.failed)+" hash mismatches"}{h.all.review>0&&' · '+format(h.all.review)+' for review'}</p>}
   <CampaignFailures build={b}/>
   <details className="reportEvidence"><summary><ChevronRight size={15}/>Test details</summary>
   {b.client==='netc'&&run.state==='finished'&&<p>NetC uses the ETC plugin’s ECES runner for state and blockchain fixtures. A separately reproduced adapter tests 95 transactions with the same plugin’s WASP validator.</p>}
   {b.client==='netc'&&h&&<p>Hive sends genesis data and ordered blocks to the ETC plugin. A loopback adapter returns the node’s genesis and final head hashes to the simulator. Public RPC remains untested.</p>}
   {b.client==='core-geth'&&h&&<p>Hive checks genesis and final block hashes through Core-Geth’s loopback RPC. The adapter uses Core-Geth’s ECES fork schedules and skips proof of work only for fixtures that request it.</p>}
   {b.client==='fukuii'&&h&&<p>Hive checks hashes through a local database adapter. Public RPC compatibility remains unverified.</p>}
   <RetcDiagnostics build={b}/>
   <FukuiiReview build={b}/>
   <GetcStorage build={b}/>
   <NetcStorage build={b}/>
   <GenesisSmoke build={b}/>
   {inventories.some(([key])=>run[key])&&<div className="coverage"><h4>Consensus and legacy · native {names[b.client]}</h4><ScopeNote build={b}/><ConsensusRows build={b}/>
   {b.client==='netc'?<small>Netc uses the Ethereum fork tests from its packaged Nethermind library. ETC plugin fork mappings are separate.</small>:
    ['getc','core-geth'].includes(b.client)&&<small>The runner checks a fresh chain per case in batches of up to 512. Historical Hive runs started a client per case.</small>}</div>}
   <CrossMatrix build={b}/>
   <details className="netNotes"><summary>Protocol and peer checks</summary>
   {run.netcProtocols&&run.pairs?.full&&run.pairs.snap&&run.longPairs?.full&&run.longPairs.snap&&<p>Both NetC peers matched the expected head and state root on six and 257 blocks in full and SNAP modes. The configured SNAP pivots were genesis and block 193. These checks allow fallback to full sync.</p>}
   {run.netcProtocols&&<p>NetC passed 1,202 ETH and 199 SNAP protocol tests. One explicit SNAP test failed. It delayed the response in real time without advancing the manual clock used to measure latency. The separate virtual latency test passed. {run.netcProtocols.clockPassed&&'A diagnostic rerun kept the delay and assertion, advanced the manual clock by the same interval and passed. It is excluded from the pass count.'}</p>}
   {run.fukuiiWire&&<p>Fukuii also passed 64 fork ID checks and eight frame receipt tests. The separate Bogotá receipt replay needs the EIP-8141 fixture corpus.</p>}
   {run.messages===379&&<p>All 379 networking tests passed across 32 suites. {run.pairs?.full&&run.pairs.snap&&run.longPairs?.full&&run.longPairs.snap&&'Both loopback chains reached their expected heads in full and SNAP modes.'}</p>}
   {b.campaign?.goPeers&&<p>All 16 supplemental peer tests passed, covering messages, handshakes, rate limits and request tracking. These checks used local pipes and loopback with discovery disabled.</p>}
   {b.campaign?.getcWire&&<p>Getc passed three adapted ETH/68 loopback checks with legacy transactions, including retrieval of 2,000 transactions. Three SNAP/2 checks passed for negotiation, block access lists and rejection of the obsolete trie request. The test reader initially stopped at the SNAP/1 message limit. After correcting the reader for SNAP/2, all ten access list scenarios passed with the same client. The original skips remain excluded.</p>}
   {run.getcRelay&&<p>In a separate ETH/68 loopback check, Getc relayed the valid transaction in a batch of three. The observing peer saw no transaction or hash announcement for the other two during the two-second window. One had too little gas and the other exceeded the sender’s balance after fees. The upstream dynamic-fee test remains skipped.</p>}
   {run.getcAdmission&&<p>Getc passed 56 local transaction pool checks. They covered admission, replacement, ordering and resubmission. Under ETC Mystique rules, the pool accepted a legacy transaction and rejected the dynamic-fee format used by the skipped wire test. These local checks leave wire coverage unchanged.</p>}
   {run.getcDelivery&&<p>Getc passed both WebTx submission tests using an in-memory message pipe and a mock transaction pool. All ten transaction delivery tests passed, including first-peer credit, finalization and chain reorganizations.</p>}
   {b.campaign?.getcTx68&&<p>Three adapted Getc ETH/68 checks passed with in-memory proof-of-work peers. They tested receiving a transaction, announcing 100 pending transactions and propagating 1,024 transactions to ten peers. These checks used legacy transactions. The original wire suite skips remain unchanged.</p>}
   {b.campaign?.goForkId&&<p>All five fork ID tests passed. They check how peers encode and validate fork schedules.{b.client==="getc"?" Getc also checked Classic and Mordor against reference values.":""}</p>}
   {b.campaign?.goConnections&&<p>All {b.campaign.goConnections.dial} simulated dialing tests and seven local server tests passed. They covered peer selection, connection limits, disconnects and inbound throttling with discovery disabled.</p>}
   {b.campaign?.goRecords&&<p>All {b.campaign.goRecords.enr+b.campaign.goRecords.enode+b.campaign.goRecords.netutil} node record and network utility tests passed. They cover record encoding, node identities, the local peer database and IP handling. The UDP test used loopback. Historical Hive discovery remains pending.</p>}
   {run.retcProtocols&&<p>RetC passed {run.retcProtocols.network} networking and {run.retcProtocols.sync} sync unit tests. {run.pairs?.full&&run.longPairs?.full&&'Both full-sync peers agreed on the head, state root and total difficulty for 6 and 257 blocks. The harness uses sampled seal checks. '}This revision has no SNAP sync.</p>}
   </details>
   <SnapControl build={b}/>
   <Benchmarks build={b}/>
   </details>
  </section>
 })}
 <h3>Reading the results</h3>
 {nix?.campaign?.protocols&&<p>Getc passed all {nix.campaign.protocols.eth} ETH and {nix.campaign.protocols.snap} SNAP protocol tests using in-memory peers. Synchronization was tested on loopback. Live discovery remains untested.</p>}
 {nix?.campaign&&<p>Getc preserves existing storage when a contract is created at an address holding only storage. The ETC fixtures expect it to be cleared. The runner recognizes this difference, so the dashboard separates those cases from clean passes. Hive and peer tests have separate results.</p>}
 {d?<><small>Snapshot · {new Date(d.snap.at*1000).toISOString().slice(0,19).replace('T',' ')} UTC</small>
 <p>Of {d.clients.length} tracked clients, {d.clients.filter(c=>c.commit).length} have Wasp candidate revisions. The fixture inventory contains {format(total(d.snap.groups))} inputs. The suite archive contains {format(d.snap.tests.length)} runs.</p>
 {d.builds&&<p>Build records contain {format(smoke.length)} native smoke rows. Of those, {format(smoke.filter(t=>t.state==='passed').length)} are marked passed. Each result applies to the specific build and fixture tested.</p>}
 {nix&&<p>Getc Nix reproducibility · <Link to={buildPath('getc',nix.id)}>{nix.status}</Link>. This check compares binaries and the complete output tree from two separate Nix stores.</p>}
 </>:<p>Current counts are unavailable until the dashboard receives a snapshot.</p>}
 <div className="reportLinks"><Link to="/#clients">Client builds</Link><Link to="/tests">Test activity</Link><SpecLink/></div>
 <h3>How the repository got here</h3>
 <p>In December, the project shifted from Git submodules to pinned Nix inputs for offline builds. The dashboard now connects native smoke results to specific client images so a result can be traced back to the build that produced it.</p>
 <a href="https://github.com/IstoraMandiri/etc-nexus/commits/743c24a237b40d2e094702236ad8be7b85209eda/">Original repository history <ExternalLink size={14}/></a>
 </article></>
}
export function About(){
 return <div className="about">
 <section className="hero">
   <div className="aboutLogo"><Junction size={220}/></div>
   <div className="heroText">
     <div className="eyebrow"><Etc/> Ethereum Classic <em>/</em> About</div>
     <h1>About ETCNexus</h1>
     <p>When two clients process the same block, do they agree on the result? ETCNexus tracks how Ethereum Classic clients handle the proposed Wasp rules, one build and test case at a time.</p>
     <SpecLink/>
   </div>
 </section>
 <h2>How to read a result</h2>
 <section className="aboutSteps">
   <article>
     <div><Box size={21}/><code>01</code></div>
     <h3>Identify the build</h3>
     <p>Expand a client to see its revisions and recorded tests. A CLI check confirms the executable responds. A reproduced Nix build means two independent builds produced matching outputs.</p>
     <Link to="/#clients">Explore clients <ChevronRight size={15}/></Link>
   </article>
   <article>
     <div><Layers3 size={21}/><code>02</code></div>
     <h3>Inspect the test</h3>
     <p>A fixture describes an input and its expected outcome. A native smoke test checks one case against a specific build. The fixture inventory includes cases that may never have run.</p>
     <Link to="/tests">See test activity <ChevronRight size={15}/></Link>
   </article>
   <article>
     <div><FileText size={21}/><code>03</code></div>
     <h3>Check the scope</h3>
     <p>A passing case covers only the rules it exercises. Check the build revision, the number of fixtures exercised and any skipped cases before comparing clients.</p>
     <Link to="/reports">Read the reports <ChevronRight size={15}/></Link>
   </article>
 </section>
 <TestGuide/>
 <section className="aboutContext panel">
   <div><div className="eyebrow">Upgrade proposal</div><h2>Where Wasp fits</h2></div>
   <div><p>The draft PQAI pathway proposes two upgrades for Ethereum Classic. The first would update the Ethereum Virtual Machine and introduce the EIP-1559 fee format with a zero base fee. The second would introduce a transaction format that supports post-quantum signatures.</p>
   <a href="https://pqai.classix.dev/">Read the PQAI proposal <ExternalLink size={14}/></a></div>
 </section>
 <p className="aboutNote"><LockKeyhole size={15}/>This dashboard reads recorded lab data. Browsing a client or build never starts a test.</p>
 </div>
}
export function NotFound(){
 return <><Breadcrumbs page="Page not found"/><h1 className="page">404 · Page not found</h1></>
}
function Overview({d,stale,snapshot}){
 const s=d.snap
 const active=s.tests.some(t=>t[2]==='Running'), closed=snapshot||Object.keys(s.nets).every(x=>x==='lo')
 return <><section className="hero"><Wasp/><div className="heroText"><div className="eyebrow"><Etc/> Ethereum Classic <em>/</em> Test lab</div><h1>Wasp spec tests <span className={'state '+(active?'running':'')}><i/>{stale?'Unknown':active?'Running':'Idle'}</span></h1>
 <div className="facts">{[[format(total(s.groups)),'Fixtures'],[d.clients.length,'Clients'],[d.clients.filter(c=>c.commit).length,'Wasp builds'],[s.tests.length,'Suite runs']].map(([v,k])=><div key={k}><strong>{v}</strong><small>{k}</small></div>)}</div>
 <div style={{marginTop:14,fontSize:12}}><SpecLink/></div></div>
 {(stale||!closed)&&<div className="seal warn"><ShieldCheck size={15}/>{stale?"Last snapshot":"Check interfaces"}</div>}</section>
 {snapshot?<div className="grid snapshotGrid"><Clients d={d} full snapshot={snapshot}/></div>:<div className="grid"><Clients d={d}/><Resources d={d}/></div>}<Tests d={d}/></>
}
export function Breadcrumbs({page,client,build,children}:{page:string,client?:string,build?:string,children?:React.ReactNode}){
 const title=page.charAt(0).toUpperCase()+page.slice(1)
 return <div className="breadcrumb"><span role="navigation" aria-label="Breadcrumb">
  <Server size={15} aria-hidden="true"/><Link to="/">ETCNexus</Link><em>/</em>Wasp
  <em>/</em>{client?<Link to="/#clients">Clients</Link>:title}
  {client&&<><em>/</em>{build?<Link to={clientPath(client)}>{names[client]}</Link>:names[client]}</>}
  {build&&<><em>/</em>Build</>}
 </span>{children}</div>
}

export function DashboardPage({view,d,stale=false,snapshot=false}){
 if(d)d={...d,clients:[...d.clients].sort((a,b)=>clientOrder(a.key,b.key)),
  builds:d.builds?.slice().sort((a,b)=>clientOrder(a.client,b.client))}
 const s=d?.snap
 const {page,client,build}=view
 if(build&&d&&!hasBuild(view,d.builds??[]))return <NotFound/>
 return <><Breadcrumbs page={page} client={client} build={build}>{snapshot?<SnapshotTime at={s.at}/>:<span className="updated"><i className={stale?'off':''}/>{stale?'Telemetry unavailable':'Live'}{d&&<small>Updated {clock(s.at)}</small>}</span>}</Breadcrumbs>
 {stale&&<div className="alert"><TriangleAlert size={15}/>{d?'Connection interrupted. Showing the last available snapshot.':'Waiting for the lab telemetry feed…'}</div>}
 {d?.invalidRecords>0&&<div className="alert"><TriangleAlert size={15}/>Unreadable build or test records · {d.invalidRecords}</div>}
 {page==='benchmarks'&&d?<BenchmarkPage builds={d.builds??[]}/>:page==='reports'?<StateReport d={d}/>:d&&<>{client?<ClientPage data={d} client={client} id={build}/>:page==='overview'?<Overview snapshot={snapshot} d={d} stale={stale}/>:<><h1 className="page">{page}</h1>
 {page==='resources'?<Resources d={d} full/>:<Tests d={d} full/>}</>}</>}
 {d&&!snapshot&&<div className="telemetryFooter">ETCNexus <em>/</em> {s.cpu[2]} vCPUs <em>/</em> {uptime(s.uptime)} uptime <span>Read-only telemetry · 3s refresh</span></div>}</>
}
export function Layout({page,children,snapshot=false}){
 return <><header><div className="wrap bar"><Link to="/" className="brand"><Junction/><Wordmark/></Link>
 <nav>{Object.entries(pages).filter(([key])=>!snapshot||key!=="resources").map(([key,Icon])=><Link className={(page==='clients'?'overview':page)===key?'chosen':''} to={key==='overview'?'/':'/'+key} key={key}><Icon size={16}/>{key}</Link>)}</nav>
 <span className="readonly"><LockKeyhole size={14}/>Read only</span></div></header>
 <main className="wrap">{children}</main>
 <footer className="wrap credit"><a href="https://classix.dev/">by <Classix/></a></footer></>
}

function SnapshotTime({at}){
 return <time className="snapshotTime" dateTime={new Date(at*1000).toISOString()}>
  {'Snapshot · '+new Date(at*1000).toISOString().slice(0,19).replace('T',' ')+' UTC'}
 </time>
}
export function Snapshot({path,data}){
 const view=route(path)
 if(!view||view.page==='resources')throw Error('Invalid public route')
 return <Layout page={view.page} snapshot>{view.page==='about'?
  <><Breadcrumbs page="about"><SnapshotTime at={data.snap.at}/></Breadcrumbs><About/></>:
  <DashboardPage view={view} d={data} snapshot/>}</Layout>
}
