import React from 'react'
import {Blocks,ChevronDown,ChevronRight,CircleCheck,CircleDashed,Clock3,Network,TriangleAlert} from 'lucide-react'
import type {Devnet} from '../devnet'
import {buildPath} from '../routes'
import {Link} from './Link'
import {palette} from './Benchmarks'

const names={'core-geth':'Core-Geth',fukuii:'Fukuii',getc:'Getc',netc:'NetC',retc:'RetC'}
const stages={preparation:'Preparation',dispatch:'Container',startup:'Startup',genesis:'Genesis',peering:'Peer connections',funding:'Block reward',transfer:'Transfer',sync:'Sync',verification:'Verification',verified:'Verified'}
const status={waiting:'Not run',ready:'Ready',running:'Running',incomplete:'Incomplete',passed:'5 / 5 agree'}
export function DevnetPanel({data}:{data?:Devnet}){
 if(!data)return null
 const {state,phase,builds}=data, passed=state==='passed'
 const Icon=passed?CircleCheck:state==='incomplete'?TriangleAlert:state==='running'?Clock3:CircleDashed
 const description={
  waiting:'Five builds ready. Waiting for isolation verification.',
  ready:'Five builds ready for a private transfer test.',
  running:'Checking one transfer across five clients.',
  incomplete:'Run stopped during '+stages[phase].toLowerCase()+'. No verified result.',
  passed:'All five clients confirmed the transfer, block hash and state root.'
 }
 return <section className="panel devnetPanel" data-devnet-state={state} aria-labelledby="devnet-title">
  <div className="devnetTop">
   <div className="devnetName">
    <span className="devnetIcon"><Network size={19} aria-hidden/></span>
    <div><h2 id="devnet-title">Local devnet</h2><p>{description[state]}</p></div>
   </div>
   <span className="devnetStatus"><Icon size={15} aria-hidden/>{status[state]}</span>
  </div>
  <div className="devnetNodes">
   {(Object.keys(names) as Array<keyof typeof names>).map(key=>
    <Link to={buildPath(key,builds[key])} key={key} aria-label={names[key]+' build '+builds[key]}>
      <span style={{backgroundColor:palette[key]}}/>{names[key]}<ChevronRight size={13} aria-hidden/>
    </Link>)}
  </div>
  <details>
   <summary><Blocks size={15} aria-hidden/>Spiral · Chain 133761{passed?' · Block '+data.height:''}<ChevronDown size={15} aria-hidden/></summary>
   <div className="devnetDetail">
    <p>Core-Geth produces a block to fund one transfer. Four peers must sync over loopback. Nexus replays their recorded RPC replies through the Kurtosis test plan. This scenario is separate from WASP fixture counts.</p>
    {passed&&<><div className="devnetMetrics">
      <span>Elapsed <b>{(data.elapsedMs!/1000).toFixed(1)} s</b></span>
      <span>CPU share of 28 cores <b>{data.cpu}%</b></span>
      <span>Peak memory <b>{data.peakMiB!.toLocaleString('en-US')} MiB</b></span>
    </div>
    <dl>{[['Transaction',data.transaction],['Block',data.hash],['State root',data.root]].map(([label,value])=>
      <div key={label}><dt>{label}</dt><dd><code>{value}</code></dd></div>)}</dl></>}
    <time dateTime={new Date(data.at*1000).toISOString()}>{phase==='preparation'?'Checked':'Started'} {new Date(data.at*1000).toISOString().slice(0,19).replace('T',' ')} UTC</time>
   </div>
  </details>
 </section>
}
