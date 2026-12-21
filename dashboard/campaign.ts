import {utilization} from './benchmarks'
import counts from './fixture-counts.json'
import type {Build} from './builds'

const outcomes=['passed','failed','skipped','review','divergence'] as const
type Outcome=typeof outcomes[number]
export type Counts=Record<Outcome,number>
export type ImportStats={asOf:number,recent:number,accepted:number,rejected:number,reasonMismatch:number,unconfirmed:number}
export const inventories=[
 ['consensus-etc','Consensus ETC',61328,'88c76361ad93f84c5d11f838c4d158a05a656621e25d931b8d8246e9fa323046'],
 ['constantinople','Legacy Constantinople',32615,'afc518c6f4b81e3edcdeb2cc6bdc34f222a6ab98ff47f92ef1d849d322d99c47'],
 ['legacy','Legacy Cancun',111983,'e9dbf1a5edeeaa533d68c81e40ea6b59da467ed4a8182950b0aa3ee17515ee21'],
 ['upstream','Upstream consensus',1142,'9fa658f42b6a16b1b78423d2b6f4877cfdcc7bb66d15e9dd44b04004a1a43862']
] as const
export function legacyProgress(raw:any,limit=111983){
 const {state,updated,counts}=raw
 if(!['running','partial','stopped','finished'].includes(state)||!Number.isSafeInteger(updated)||updated<1||updated>4102444800||
    !counts||Object.keys(counts).some(k=>!['passed','failed','unsupported','review'].includes(k)))throw Error('Invalid legacy status')
 const {passed=0,failed=0,unsupported=0,review=0}=counts
 const total=passed+failed+unsupported+review
 if(![passed,failed,unsupported,review].every(n=>Number.isSafeInteger(n)&&n>=0)||total>limit||
   (state==='finished'&&total!==limit))throw Error('Invalid legacy counts')
 return {state:String(state),updated:Number(updated),metrics:utilization(raw.metrics,total),counts:{passed,failed,unsupported,review}}
}
export type Campaign=Partial<Record<typeof inventories[number][0],ReturnType<typeof legacyProgress>>> & {retcGasBoundaries?:true,retcEnvelope?:true,fukuiiStateChain?:true,fukuiiDecode?:true,fukuiiBlob?:true,fukuiiChain?:true,fukuiiHeaders?:true,prefixControl?:true,receiptSize?:true,peerState?:true,netcStorage?:true,getcFrame?:true,blockClear?:true,blockObserved?:true,storageObserved?:true,storageRoots?:true,storageCross?:true,getcPivot?:true,getcSnapChoice?:true,getcSnapState?:true,getcStorageControls?:true,coreHeadOrder?:true,coreSnapControls?:true,cross?:Record<string,(boolean|null)[]>,genesisSmoke?:{passed:number},getcWire?:{legacy:number,snap2:number},getcRelay?:true,getcAdmission?:{txpool:number,legacypool:number,txorder:number,locals:number},getcDelivery?:{webtx:number,txtracker:number},getcTx68?:{tx68:number},goForkId?:{forkid:number},goConnections?:{dial:number,server:number},goRecords?:{enr:number,enode:number,netutil:number},goPeers?:{peer:number,msgrate:number,tracker:number},goUnits?:{handler:number,fetcher:number},retcReasons?:true,retcStorage?:true,retcFields?:true,retcDiagnostics?:true,fukuiiWire?:{forkIds:number,receipts:number},retcProtocols?:{network:number,sync:number},netcProtocols?:{eth:number,snap:number,explicitFailed:number,clockPassed?:boolean},coreProtocols?:{eth:number,snap:number,downloader:number,wire?:number},messages?:number,importer?:ImportStats,longPairs?:{full:boolean,snap?:boolean},pairs?:{full:boolean,snap?:boolean},protocols?:{eth:number,snap:number,downloader?:number,devp2p?:{pass:number,skip:number}},hive?:{state:string,totals:Record<string,Counts>,all:Counts},state:'running'|'finished'|'interrupted'|'paused',updated:number,
 topics:Record<string,Counts>,totals:Record<string,Counts>,all:Counts}

function empty():Counts{return {passed:0,failed:0,skipped:0,review:0,divergence:0}}
export const size=(c:Counts)=>outcomes.reduce((n,k)=>n+c[k],0)
export function campaign(raw:any):Campaign{
 if(!['running','finished','interrupted','paused'].includes(raw.state)||(raw.state==='paused'&&(!raw.importer||raw.hive?.state!=='running'))||!Number.isSafeInteger(raw.updated))
  throw Error('Invalid campaign')
 const result:Campaign={state:raw.state,updated:raw.updated,topics:{},totals:{},all:empty()}
 for(const [key,,limit] of inventories)if(raw[key]!==undefined){
  if(!['getc','fukuii','core-geth','netc','retc'].includes(raw.client))throw Error('Wrong legacy client')
  result[key]=legacyProgress(raw[key],limit)
 }
 for(const [category,parts] of Object.entries(counts)){
  const total=result.totals[category]=empty()
  for(const [part,limit] of Object.entries(parts)){
   const key=category+'/'+part
   const source=raw.topics[key]
   if(!source)continue
   const row=result.topics[key]=empty()
   for(const k of outcomes){
    const n=source[k]??0
    if(!Number.isSafeInteger(n)||n<0)throw Error('Invalid outcome')
    row[k]=n
    total[k]+=n
    result.all[k]+=n
   }
   if(size(row)>limit)throw Error('Too many results')
  }
  if(outcomes.some(k=>total[k]!== (raw.totals[category]?.[k]??0)))throw Error('Inconsistent totals')
 }
 if(Object.keys(result.topics).length!==Object.keys(raw.topics).length||
   (raw.state==='finished'&&size(result.all)!==36948))throw Error('Unexpected inventory')
 if(raw.getcPivot!==undefined){
  if(raw.client!=='getc'||raw.getcPivot!==true)throw Error('Invalid Getc pivot controls')
  result.getcPivot=true
 }
 if(raw.getcSnapChoice!==undefined){
  if(raw.client!=='getc'||raw.getcSnapChoice!==true)throw Error('Invalid Getc syncer controls')
  result.getcSnapChoice=true
 }
 if(raw.getcSnapState!==undefined){
  if(raw.client!=='getc'||raw.getcSnapState!==true)throw Error('Invalid SNAP state controls')
  result.getcSnapState=true
 }
 if(raw.getcStorageControls!==undefined){
  if(raw.client!=='getc'||raw.getcStorageControls!==true||result.state!=='finished'||result.all.divergence!==62)
   throw Error('Invalid Getc storage evidence')
  result.getcStorageControls=true
 }
 if(raw.storageCross!==undefined){
  if(!result.getcStorageControls||raw.storageCross!==true)throw Error('Missing storage controls')
  result.storageCross=true
 }
 if(raw.storageRoots!==undefined){
  if(!result.storageCross||raw.storageRoots!==true)throw Error('Missing storage comparison')
  result.storageRoots=true
 }
 if(raw.storageObserved!==undefined){
  if(!result.storageRoots||raw.storageObserved!==true)throw Error('Missing root reconstruction')
  result.storageObserved=true
 }
 if(raw.blockObserved!==undefined){
  if(!result.storageObserved||raw.blockObserved!==true)throw Error('Missing state observations')
  result.blockObserved=true
 }
 if(raw.blockClear!==undefined){
  if(!result.blockObserved||raw.blockClear!==true)throw Error('Missing block observations')
  result.blockClear=true
 }
 if(raw.getcFrame!==undefined){
  if(raw.client!=='getc'||!result.blockClear||raw.getcFrame!==true)throw Error('Missing storage comparisons')
  result.getcFrame=true
 }


 if(raw.retcDiagnostics!==undefined){
  if(raw.client!=='retc'||raw.retcDiagnostics!==true||result.state!=='finished'||result.all.failed!==72||result.all.review!==6)
   throw Error('Invalid RetC diagnostic scope')
  result.retcDiagnostics=true
 }
 if(raw.retcReasons!==undefined){
  if(!result.retcDiagnostics||raw.retcReasons!==true)throw Error('Invalid RetC reason evidence')
  result.retcReasons=true
 }
 if(raw.retcStorage!==undefined){
  if(!result.retcDiagnostics||raw.retcStorage!==true)throw Error('Invalid RetC storage evidence')
  result.retcStorage=true
 }
 if(raw.retcFields!==undefined){
  if(!result.retcDiagnostics||raw.retcFields!==true)throw Error('Invalid RetC field evidence')
  result.retcFields=true
 }
 if(raw.retcEnvelope!==undefined){
  if(!result.retcFields||raw.retcEnvelope!==true)throw Error('Invalid envelope controls')
  result.retcEnvelope=true
 }
 if(raw.retcGasBoundaries!==undefined){
  if(!result.retcEnvelope||raw.retcGasBoundaries!==true)throw Error('Invalid gas boundary controls')
  result.retcGasBoundaries=true
 }
 if(raw.retcProtocols!==undefined){
  const {network,sync}=raw.retcProtocols
  if(raw.client!=='retc'||network!==29||sync!==506||raw.messages||raw.protocols||raw.importer||raw.coreProtocols||raw.netcProtocols)
   throw Error('Invalid RetC networking inventory')
  result.retcProtocols={network,sync}
 }
 if(raw.netcProtocols!==undefined){
  const {eth,snap,explicitFailed}=raw.netcProtocols
  if(eth!==1202||snap!==199||explicitFailed!==1||raw.protocols||raw.coreProtocols||raw.importer||raw.messages)
   throw Error('Invalid NetC protocol inventory')
  result.netcProtocols={eth,snap,explicitFailed}
  const clock=raw.netcProtocols.clockPassed
  if(clock!==undefined){
   if(typeof clock!=='boolean')throw Error('Invalid clock result')
   result.netcProtocols.clockPassed=clock
  }
 }
 if(raw.netcStorage!==undefined){
  if(raw.client!=='netc'||raw.netcStorage!==true||!result.netcProtocols||result.state!=='finished'||result.all.skipped!==1)
   throw Error('Invalid NetC storage control')
  result.netcStorage=true
 }
 if(raw.goUnits!==undefined){
  const {handler,fetcher}=raw.goUnits
  if(!['getc','core-geth'].includes(raw.client)||handler!==(raw.client==='getc'?25:21)||fetcher!==48)
   throw Error('Invalid Go package inventory')
  result.goUnits={handler,fetcher}
 }
 if(raw.goPeers!==undefined){
  const {peer,msgrate,tracker}=raw.goPeers
  if(!result.goUnits||peer!==13||msgrate!==1||tracker!==2)throw Error('Invalid peer package inventory')
  result.goPeers={peer,msgrate,tracker}
 }
 if(raw.goRecords!==undefined){
  const {enr,enode,netutil}=raw.goRecords
  if(!result.goPeers||enr!==14||enode!==(raw.client==='getc'?34:32)||netutil!==(raw.client==='getc'?13:11))
    throw Error('Invalid node record inventory')
  result.goRecords={enr,enode,netutil}
 }
 if(raw.goForkId!==undefined){
  if(!["getc","core-geth"].includes(raw.client)||raw.goForkId?.forkid!==5)throw Error("Invalid fork ID inventory")
  result.goForkId={forkid:5}
 }
 if(raw.goConnections!==undefined){
  const {dial,server}=raw.goConnections
  if(!result.goPeers||dial!==(raw.client==='getc'?10:7)||server!==7)throw Error('Invalid connection inventory')
  result.goConnections={dial,server}
 }
 if(raw.getcWire!==undefined){
  if(raw.client!=='getc'||!result.goUnits||raw.getcWire?.legacy!==3||raw.getcWire?.snap2!==3)throw Error('Invalid Getc wire inventory')
  result.getcWire={legacy:3,snap2:3}
 }
 if(raw.getcRelay!==undefined){
  if(raw.client!=='getc'||(raw.getcRelay!==true&&raw.getcRelay?.relay!==1))throw Error('Invalid relay evidence')
  result.getcRelay=true
 }
 if(raw.getcAdmission!==undefined){
  const {txpool,legacypool,txorder,locals}=raw.getcAdmission??{}
  if(raw.client!=='getc'||txpool!==6||legacypool!==44||txorder!==3||locals!==3)throw Error('Invalid pool inventory')
  result.getcAdmission={txpool,legacypool,txorder,locals}
 }
 if(raw.getcDelivery!==undefined){
  if(raw.client!=='getc'||raw.getcDelivery?.webtx!==2||raw.getcDelivery?.txtracker!==10)throw Error('Invalid transaction delivery inventory')
  result.getcDelivery={webtx:2,txtracker:10}
 }
 if(raw.getcTx68!==undefined){
  if(raw.client!=='getc'||!result.goUnits||raw.getcTx68?.tx68!==3)throw Error('Invalid ETH/68 handler inventory')
  result.getcTx68={tx68:3}
 }
 if(raw.genesisSmoke!==undefined){
  const qualified=result.goUnits||result.retcProtocols||(raw.client==='netc'&&result.netcProtocols)||(raw.client==='fukuii'&&raw.messages===379&&raw.importer)
  if(!qualified||raw.genesisSmoke?.passed!==(['getc','retc'].includes(raw.client)?5:6))throw Error('Invalid genesis smoke')
  result.genesisSmoke={passed:raw.genesisSmoke.passed}
 }
 if(raw.cross!==undefined){
  const names=['getc','core-geth','fukuii','netc','retc']
  if(!(result.goUnits||raw.client==='retc'&&result.retcProtocols||raw.client==='netc'&&result.netcProtocols||raw.client==='fukuii'&&raw.messages===379)||!raw.cross||typeof raw.cross!=='object'||
     !names.includes(raw.client)||Object.keys(raw.cross).length===0)throw Error('Invalid peer observations')
  result.cross={}
  for(const [source,rows] of Object.entries(raw.cross)){
   if(!names.includes(source)||source===raw.client||!Array.isArray(rows)||rows.length!==4||
      rows.some((v,i)=>(source==='retc'||raw.client==='retc')&&i%2===1?v!==null:typeof v!=='boolean'))throw Error('Invalid peer direction')
   result.cross[source]=[...rows]
  }
 }
 if(raw.peerState!==undefined){
  if(raw.peerState!==true||!['getc','core-geth'].includes(raw.client)||!raw.longPairs?.snap)throw Error('Invalid state comparison')
  result.peerState=true
 }
 if(raw.receiptSize!==undefined){
  if(!result.peerState||raw.receiptSize!==true)throw Error('Missing state trace')
  result.receiptSize=true
 }
 if(raw.prefixControl!==undefined){
  if(!result.receiptSize||raw.prefixControl!==true)throw Error('Missing receipt measurement')
  result.prefixControl=true
 }
 if(raw.coreSnapControls!==undefined){
  if(raw.coreSnapControls!==true||raw.client!=="core-geth"||result.cross?.fukuii?.[1]!==false)throw Error("Invalid Core-Geth SNAP controls")
  result.coreSnapControls=true
 }
 if(raw.coreHeadOrder!==undefined){
  if(raw.coreHeadOrder!==true||!result.coreSnapControls)throw Error('Missing replay evidence')
  result.coreHeadOrder=true
 }
 if(raw.coreProtocols!==undefined){
  const {eth,snap,downloader,wire}=raw.coreProtocols
  if(raw.protocols||raw.messages||raw.importer||eth!==20||snap!==31||downloader!==68||
     (wire!==undefined&&wire!==20))throw Error('Invalid Core-Geth networking inventory')
  result.coreProtocols={eth,snap,downloader,wire}
 }
 if(raw.fukuiiWire!==undefined){
  const {forkIds,receipts}=raw.fukuiiWire
  if(raw.messages!==379||forkIds!==64||receipts!==8)throw Error('Invalid supplemental wire counts')
  result.fukuiiWire={forkIds,receipts}
 }
 if(raw.messages!==undefined){
  if(raw.messages!==379||!raw.importer||raw.protocols)throw Error('Invalid Fukuii protocol inventory')
  result.messages=raw.messages
 }
 if(raw.protocols){
  if(raw.protocols.eth!==33||raw.protocols.snap!==105)throw Error("Invalid protocol counts")
  result.protocols={eth:33,snap:105}
  if(raw.protocols.devp2p!==undefined){
   const {pass,skip}=raw.protocols.devp2p
   if(!Number.isSafeInteger(pass)||!Number.isSafeInteger(skip)||pass<0||skip<0||pass+skip!==31)throw Error("Invalid wire counts")
   result.protocols.devp2p={pass,skip}
  }
  if(raw.protocols.downloader!==undefined){
   if(raw.protocols.downloader!==39)throw Error("Invalid downloader count")
   result.protocols.downloader=39
  }
 }
 for(const key of ['pairs','longPairs'] as const)if(raw[key]!==undefined){
  const {full,snap}=raw[key]
  if((!result.protocols&&!result.messages&&!result.coreProtocols&&!result.netcProtocols&&!result.retcProtocols)||typeof full!=='boolean'||(result.retcProtocols?snap!==undefined:typeof snap!=='boolean'))throw Error('Invalid loopback results')
  result[key]={full,snap}
 }
 if(raw.hive){
  const {state,totals}=raw.hive
  if(!["running","finished","interrupted"].includes(state))throw Error("Invalid Hive state")
  const h=result.hive={state,totals:{} as Record<string,Counts>,all:empty()}
  for(const [cat,limit] of [["blockchain_tests/SpiralToWaspAt5",74],["blockchain_tests/Wasp",18803]] as const){
   const row=h.totals[cat]=empty()
   for(const k of outcomes){
    const n=totals[cat]?.[k]??0
    if(!Number.isSafeInteger(n)||n<0)throw Error("Invalid Hive outcome")
    row[k]=n;h.all[k]+=n
   }
   if(size(row)>limit)throw Error("Hive inventory exceeded")
  }
  if(state==="finished"&&size(h.all)!==18877)throw Error("Incomplete Hive results")
 }
 if(raw.importer!==undefined){
  const {asOf,recent,accepted,rejected,reasonMismatch,unconfirmed}=raw.importer
  const stats={asOf,recent,accepted,rejected,reasonMismatch,unconfirmed}
  const blocks=Object.entries(result.totals).filter(([k])=>k.startsWith('blockchain_tests/')).map(([,v])=>v)
  const imported=(key:Outcome)=>blocks.reduce((n,v)=>n+v[key],0)
  const done=blocks.reduce((n,v)=>n+size(v),0)
  if(Object.values(stats).some(n=>!Number.isSafeInteger(n)||n<0)||asOf<result.updated||asOf>4102444800||
     recent>done||accepted+rejected!==imported("passed")||
     reasonMismatch+unconfirmed!==imported('review')||done>18877||
     Object.keys(result.topics).some(k=>!k.startsWith('blockchain_tests/')&&!k.startsWith('transaction_tests/Wasp/')&&!k.startsWith('state_tests/')))throw Error('Invalid import summary')
  result.importer=stats
 }
 if(raw.fukuiiDecode!==undefined){
  if(raw.client!=='fukuii'||raw.fukuiiDecode!==true)throw Error('Invalid decoder evidence')
  result.fukuiiDecode=true
 }
 if(raw.fukuiiBlob!==undefined){
  if(raw.client!=='fukuii'||!result.importer||raw.fukuiiBlob!==true)throw Error('Missing blob importer evidence')
  result.fukuiiBlob=true
 }
 if(raw.fukuiiChain!==undefined){
  if(raw.client!=='fukuii'||!result.importer||raw.fukuiiChain!==true)throw Error('Missing validator evidence')
  result.fukuiiChain=true
 }
 if(raw.fukuiiStateChain!==undefined){
  if(!result.fukuiiChain||raw.fukuiiStateChain!==true)throw Error('Missing chain ID validation')
  result.fukuiiStateChain=true
 }
 if(raw.fukuiiHeaders!==undefined){
  if(raw.client!=='fukuii'||!result.importer||result.importer.reasonMismatch<4||raw.fukuiiHeaders!==true)
   throw Error('Missing Fukuii importer evidence')
  result.fukuiiHeaders=true
 }
 return result
}

export function attachCampaign(builds:Build[],raw:any){
 const b=builds.find(b=>b.id===raw.buildId&&b.client===raw.client&&b.kind==='Wasp Nix')
 const hashes=b?.attempts?.[0]
 if((raw.netcProtocols&&raw.client!=='netc')||(raw.coreProtocols&&raw.client!=='core-geth')||raw.messages!==undefined||raw.schema!==1||!['getc','core-geth','netc','retc'].includes(raw.client)||(raw.client!=='getc'&&(raw.protocols||raw.importer))||raw.runtime!=='standalone'||!b?.oci||!hashes||
    b.status!=='Reproduced'||b.revision!==raw.revision||b.oci.manifest!==raw.manifest||
    b.oci.image!==raw.image||hashes[raw.client]!==raw.client_sha256||hashes.nar!==raw.output_sha256||
    (raw.client==='retc'&&!b.checked)||(raw.client==='netc'?(!b.checked||!b.eces||b.eces.status!=='reproduced'||b.eces.id!==raw.runnerBuild||
     b.eces.plugin!==raw.pluginRevision||b.eces.attempts[0].fixtures!==raw.binary_sha256||
     b.eces.attempts[0].nar!==raw.runnerNar):hashes.fixtures!==raw.binary_sha256)||
    raw.index!=='3747c82622fb8a4ecc525e09218ba66acaaa7a532f263788c1312322ae7045da')
  throw Error('Unmatched campaign')
 const current=campaign(raw)
 if(!b.campaign||b.campaign.updated<current.updated)b.campaign=current
}

export function nativeRows(builds:Build[]){
 const rows:any[]=[]
 for(const b of builds){
  const run=b.campaign
  if(!run)continue
  for(const [suite,keys] of Object.entries({
   activation:['blockchain_tests/SpiralToWaspAt5'],blocks:['blockchain_tests/Wasp'],
   state:['state_tests/Spiral','state_tests/Wasp'],transactions:['transaction_tests/Wasp']
  })){
   const total=empty()
   for(const key of keys)for(const k of outcomes)total[k]+=run.totals[key]?.[k]??0
   if(!size(total))continue
   const status=total.failed?'Failed':total.divergence||total.review||total.skipped?'Review':
     run.state==='finished'?'Passed':run.state==='running'?'Running':run.state==='paused'?'Paused':'Interrupted'
   rows.push([b.client,suite,status,total.passed,total.failed,total.skipped,run.updated])
  }
 }
 return rows
}
