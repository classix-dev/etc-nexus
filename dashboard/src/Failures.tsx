import React from 'react'
import {CircleCheck,CircleMinus,CircleX,ChevronRight,X} from 'lucide-react'
import {clientOrder} from '../routes'
import {inventories} from '../campaign'
import type {Build} from '../builds'
import retcEvidence from './retc-hive-failures.json'
import getcEvidence from './hive-failures.json'

export function Misses({n}:{n:number}){
 if(!(n>0))return null
 const label=n.toLocaleString('en-US')
 return <b className="misses" aria-label={label+' failed'} title={label+' failed'}>-{label}</b>
}

export function hiveCases(b:Build){
 const h=b.campaign?.hive
 const evidence=b.client==='retc'?retcEvidence:getcEvidence
 if(!['getc','retc'].includes(b.client)||b.kind!=='Wasp Nix'||b.id!==evidence.buildId||b.revision!==evidence.revision||
    b.oci?.image!==evidence.image||b.oci.manifest!==evidence.manifest||b.campaign?.updated!==evidence.updated||
    h?.state!=='finished'||h.all.failed!==evidence.failures.length||
    h.totals['blockchain_tests/Wasp']?.failed!==evidence.failures.length)return []
 return evidence.failures
}

export function FukuiiReview({build}:{build:Build}){
 const run=build.campaign
 if(build.client!=='fukuii'||build.id!=='nix-20261219T080623Z'||build.oci?.image!=='701e03964b1df5deec4d01884086cd9a2626d249812f02f3cc2976c04267a0d9'||
    run?.all.review!==27||run.importer?.reasonMismatch!==10||run.totals['transaction_tests/Wasp']?.review!==15||run.totals['state_tests/Wasp']?.review!==2)return null
 return <details><summary><ChevronRight size={14} aria-hidden="true"/>Why 27 cases need review</summary>
  <p>Replaying 95 transactions and seven state fixtures with more detailed logging reproduced their original outcomes. The review confirmed seven transaction rejections and four state rejections. Import logs confirmed 11 blockchain cases. Checking the encoded blocks confirmed two more, one with duplicate ommers and one with a type-4 transaction missing its destination.</p>
  <p>Four more rejections matched the expected fields. Two involved noncanonical data or nonce encoding. Fukuii rejected oversized signature fields during syntax validation in two others. Correcting the affected fields allowed the transactions through.</p>
  <p>Eight EIP-7702 transactions exceeded the allowed width of an authorization signature field. Fukuii identified the field, but the adapter grouped these errors with other formatting problems. A replay distinguished them and left the other 87 results unchanged. All eight controls with in-range fields passed. Controls are excluded from the score.</p>
  <ul>
   <li>15 transactions remain open. Ten decoded after a single correction, but the original error did not identify the cause. Four had envelope length errors and one empty input triggered an indexing exception.</li>
   <li>Two state cases remain open. Both returned signature errors for invalid chain IDs.{run.fukuiiStateChain&&' Across four chain IDs, all six mismatched runs preserved the expected state root and empty logs. Both matching runs executed, used 21,000 gas each and produced the same new state root.'} A separate replay confirmed that a type-4 transaction with an empty destination was rejected before execution. The persisted state root and empty logs matched the fixture.</li>
   <li>Ten blockchain cases preserved the expected chain but returned different errors. Three reported signature errors for a different chain ID. Three reported missing blob gas, while standalone validation rejected the same transactions as unsupported. The remaining four involve block or ommer headers.</li>
   {run.fukuiiDecode&&<li>All 15 transaction cases remain under review. Ten malformed legacy inputs reached the same generic decoder error. Four type-4 envelopes failed length checks before authorization parsing. The empty input triggered an array bounds exception. All 12 repaired controls decoded.</li>}
   {run.fukuiiBlob&&<li>Each of the three original blocks carried one blob reference under a WASP header with no blob gas field. Fukuii rejected all three during body validation, before execution. Removing the transactions caused a transaction root mismatch in each case. Updating the root to match the empty body passed all three body checks.</li>}
   {run.fukuiiChain&&<li>We replayed the three unchanged legacy transactions under four chain IDs, including ETC’s 61. Each was accepted only on its encoded chain and returned the expected sender. All nine mismatches produced signature errors. The standalone validator therefore distinguished the chains, though its error label differs from the expected invalid chain ID.</li>}
   {run.fukuiiHeaders&&<li>Fukuii treated a second block numbered zero as a conflicting genesis. It checks ommer headers before ancestry, so it reported an unknown parent for both the genesis ommer and an ommer whose parent was absent from the imported chain. An ommer numbered 4 pointed to block 2, triggering a block number error. All four preserved the expected head, but their rejection reasons differ from the fixtures.</li>}
  </ul>
 </details>
}

export function NetcStorage({build}:{build:Build}){
 if(build.client!=='netc'||!build.campaign?.netcStorage)return null
 return <p>NetC’s plugin skips the zero-tip block by filename for Nethermind issue #16777. The same bytes passed under a different filename. When a control expected the fee recipient’s storage slot 1 to retain its value, NetC reported zero as the original fixture requires. Hive confirmed the block head. The native score keeps the original skip.</p>
}

export function GetcStorage({build}:{build:Build}){
 if(build.client!=='getc'||hiveCases(build).length!==32)return null
 return <><p>Getc rejected block 1 in all 32 Hive mismatches, leaving the head at genesis. Native and Hive logs agree on the exact values in each rejection. The state root differed in 21 cases and gas usage differed in 11. All 32 are known storage differences in the native runner.</p>
 {build.campaign?.getcFrame&&<p><strong>Creation-time reset matched all 62 fixtures.</strong> A separate, modified Getc test binary cleared old storage when contract creation began and restored it if creation reverted. All 32 block and 30 state cases matched the expected state roots, account contents and gas usage. This isolates the storage behavior in these fixtures. The pinned client and its scores are unchanged.</p>}
 {build.campaign?.storageObserved&&<p><strong>What changed in Getc’s 30 state cases?</strong> Reading committed accounts reproduced every observed root. In 16 cases the initialization code adds one to the value in slot 1 and stores the result in slot 0. Getc retained the old value of 1 and wrote 2 instead of the expected 1. Four cases differed only by retained slots. In the remaining ten, lower gas usage explained the sender and miner balance differences exactly. Six of those ten also retained old slots. Code and nonces matched throughout.</p>}
 {build.campaign?.blockObserved&&<p><strong>Replaying all 32 rejected blocks.</strong> Processing the original block bytes in memory reproduced every reported root or gas discrepancy. In both two-transaction blocks, the second transaction read 2 from slot 2 and wrote 3 to slot 3. The fixture expected 1. One also cleared slot 2 and used 2,000 less gas than expected. The first transaction’s gas matched in both blocks.</p>}
 {build.campaign?.blockClear&&<p><strong>Clearing storage before execution.</strong> We replayed the same block bytes in memory. Clearing one account’s storage matched the fixture root and gas in 29 of 32 cases. Clearing two accounts matched two more. In the last case, gas matched but initialization reverted. The fixture preserved both accounts and their original storage. The override ran before the transaction, so the revert could not restore them. These controls leave all 32 original failures unchanged.</p>}
 {build.campaign?.storageCross&&<p><strong>Comparing Getc with RetC.</strong> Both rejected 28 of the same blocks. Of the 21 where Getc reported a state root mismatch, RetC’s strict replay computed the same incorrect root in four and a different root in 17. Getc stopped at gas validation on the other seven shared failures, so the import logs omit their roots.{build.campaign.blockObserved&&' The separate replay recovered all seven roots and each differed from RetC’s.'} In the separate state suite, both missed 26 expected roots and agreed with each other on only four. The shared failures alone do not establish a common cause.</p>}
 {build.campaign?.storageRoots&&<p><strong>Reconstructing the roots.</strong> All 62 original post-state snapshots reproduced the expected roots. Restoring old storage slots that the fixtures expected to be empty reproduced all 54 mismatches from RetC’s strict replay. The same change reproduced only 8 of 51 available Getc roots, four state cases and four blocks. The other 11 Getc blocks stopped at gas validation. This comparison identifies matching final states without establishing how execution produced them.</p>}
 {build.campaign?.getcStorageControls&&<p>All 30 related state cases reproduced a root mismatch across four storage configurations. Clearing selected pre-existing storage restored the expected root in 29 cases. The remaining Phoenix init collision reverts and must preserve both original slots. Two storage writes explain its 17,100 gas difference. These controls leave the original scores unchanged.</p>}</>
}

export function RetcDiagnostics({build}:{build?:Build}){
 if(!build?.campaign?.retcDiagnostics)return null
 return <>
  <p>RetC rejected 71 inputs, but the runner could not match the rejection reason. The remaining failure came from a storage difference the runner expected and did not observe.</p>
  <ul>
   <li>59 decoding errors did not identify the expected field or rule.</li>
   <li>6 priority fee errors and 3 empty authorization lists matched the expected rejection reasons.{build.campaign.retcReasons&&' A separate runner mapped two EVM errors to their fixture names. All nine cases then passed. The other 83 replayed cases were unchanged, including both chain ID failures. The original score is preserved.'}</li>
   <li>2 chain ID cases reported empty authorization lists. One uncle parent case reported a block number mismatch.</li>
  </ul>
  {build.campaign.retcStorage&&<details>
   <summary><ChevronRight size={14} aria-hidden="true"/>Why the zero-tip block failed the native test</summary>
   <p>The runner expected a storage mismatch when the fee recipient lost a storage slot. The block produced the correct state root, so that expectation failed. A separate run disabled the storage exception and passed the receipt, head, state root and database checks. Hive also confirmed the expected head.</p>
   <p>Across the 62 cases flagged by Getc, RetC reproduced 26 state and 28 blockchain root mismatches without storage corrections. The 28 blockchain cases matched the Hive failures exactly. RetC passed the other eight. These diagnostics leave the original scores unchanged.</p>
  </details>}
  {build.campaign.retcFields&&<details>
   <summary><ChevronRight size={14} aria-hidden="true"/>Where the 59 decoding errors occurred</summary>
   <p>A separate check used RetC’s pinned decoder on 631 original type 4 transactions from the transaction and state suites. It also checked the declared lengths of four malformed envelopes.</p>
   <ul>
    <li>50 failed inside the authorization list. The fixtures expected 42 format errors and eight signature errors. The decoder reported overflow for all eight signature cases.</li>
    <li>Four transaction envelopes were one byte shorter or longer than declared.</li>
    <li>Two cases used the same transaction with an empty destination. The other three were block header tests.</li>
   </ul>
   {build.campaign.retcEnvelope&&<p><strong>Intrinsic gas on two intact controls.</strong> The four malformed envelopes form two pairs. Restoring the original length in each pair gave matching senders and transaction hashes across three clients. Getc and Fukuii reported 46,000 gas. RetC’s transaction-test helper reported 21,000 and omitted the authorization count from its calculation. The difference matches the 25,000 gas charge for one authorization. These controls do not measure block execution or change the campaign score.</p>}
   {build.campaign.retcGasBoundaries&&<p><strong>Block execution used the expected gas threshold.</strong> In ten WASP pairs with one authorization and no calldata or access list, RetC accepted 46,000 gas and rejected 45,999 as too low. Across 33 pairs with up to 4,799 authorizations, all 66 state tests and 66 block tests passed. Hive confirmed all 66 expected chain heads. These cases are already included in the totals.</p>}
   <p>The two chain ID failures also share one transaction. It specifies chain 62 instead of 61 and has an empty authorization list. RetC reported the empty list first.</p>
  </details>}
  <p>Six more cases need review. Their decoded fee metadata exceeded 256 bits. With only that optional metadata removed, all six original blocks produced overflow errors. The control does not change the original scores.</p>
 </>
}

export function SnapControl({build}:{build:Build}){
 if(build.client!=='getc'||build.id!==getcEvidence.buildId||build.revision!==getcEvidence.revision||
    build.oci?.image!==getcEvidence.image||build.oci?.manifest!==getcEvidence.manifest||
    build.campaign?.pairs?.snap!==false||!build.campaign.longPairs?.snap)return null
 return <>
  <div className="snapFind"><strong>Getc · SNAP sync</strong>
   <span>Genesis state unavailable with path storage</span>
   <div><b>6 and 64 blocks</b>Failed</div><div><b>65 and 257 blocks</b>Passed</div>
  </div>
  <details className="netNotes"><summary>Storage and recovery checks</summary>
  {build.campaign.cross&&<p>Getc also failed to read the same genesis state when receiving six blocks from Core-Geth over SNAP. Reversing the direction passed. Both directions passed full sync and the 257-block SNAP check.</p>}
  <p>Getc connected on the six-block chain, then SNAP disabled the path-based trie and failed to read the genesis state. Changing only the follower to hash storage let it reach the expected head, though it logged a sync cancellation. The default run remains failed.</p>
  {build.campaign.getcSnapChoice&&<p><strong>Which SNAP version ran?</strong> The SNAP/2 wire tests check individual messages. For state sync, all four receivers requested SNAP/2 and selected SNAP/1 because the WASP fixtures have no Amsterdam activation. Both storage schemes reached 257 blocks via pivot 193. At six blocks, hash storage reached the expected head and path storage timed out with stale state.</p>}
  <p><strong>Restarting after a six-block SNAP failure.</strong> Fresh full sync passed. After SNAP failed, we stopped the follower cleanly and reopened its database without initializing it again. Both restart tests, one in full mode and one in SNAP mode, logged a disabled trie database at startup and failed to read the same genesis state root.</p>
  <p><strong>SNAP at 64 and 65 blocks.</strong> Full sync reached both heads on the same chain with Wasp active from genesis. At 64 blocks, SNAP hit the same missing genesis state error. At 65, it completed state healing, committed block 1 as its pivot and reached the expected head. The 257-block run committed block 193.</p>
  {build.campaign.getcPivot&&<p><strong>When should Getc disable path storage?</strong> With simulated peers, the original downloader timing left genesis unreadable at 1, 6, 63 and 64 blocks. It worked at 65, 66, 128 and 257 blocks. A modified test binary disabled path storage only after selecting a nonzero pivot. All eight runs then reached the expected head and read its state root. The pinned build remains unchanged.</p>}
  <p><strong>Recovery when the chain grows.</strong> After the failure at 64 blocks, we added block 65 to the source. Both followers recovered using their existing databases, one while running and one after a restart. Each committed pivot 1, matched the expected block hash and state root, and agreed with the source on balances, nonces and code for three accounts.</p>
  <p>Getc keeps the last 64 blocks for full execution. These controls point to a problem reading path-based state when the pivot is genesis. The failure also occurs without a fork transition. Controls are excluded from the score.</p>
  </details>
 </>
}

const senderNames:Record<string,string>={'core-geth':'Core-Geth',getc:'Getc',fukuii:'Fukuii',netc:'NetC',retc:'RetC'}
const columns=['6 · Full','6 · SNAP','257 · Full','257 · SNAP']
export function CrossMatrix({build}:{build:Build}){
 const cross=build.campaign?.cross
 if(!cross)return null
 const rows=Object.entries(cross).sort((a,b)=>clientOrder(a[0],b[0]))
 const checks=rows.flatMap(([,values])=>values).filter(v=>v!==null)
 return <>
  <div className="syncHead"><strong>Cross-client sync</strong><span>{senderNames[build.client]} receiving</span>
    <b>{checks.filter(Boolean).length} / {checks.length}<Misses n={checks.filter(v=>v===false).length}/></b></div>
  <div className="scroll syncGrid"><table aria-label={'Cross-client sync received by '+senderNames[build.client]}>
   <thead><tr><th>Sender</th>{columns.map(label=><th key={label}>{label}</th>)}</tr></thead>
   <tbody>{rows.map(([name,values])=><tr key={name}><th scope="row">{senderNames[name]}</th>
    {values.map((ok,i)=>ok===null?<td key={columns[i]}><CircleMinus size={15} aria-label="Unsupported"/><small>Unsupported</small></td>:<td key={columns[i]} data-sync={ok?"pass":"fail"}>{ok?<CircleCheck size={15} aria-label="Passed"/>:<CircleX size={15} aria-label="Failed"/>}<span>{ok?'Passed':'Failed'}</span></td>)}
   </tr>)}</tbody>
  </table></div>
  <details className="netNotes"><summary>Peer observations and test setup</summary>
  {(build.client==='retc'||cross.retc)&&<p>RetC supports full sync here. Its test harness samples seals and checks the head and header state root. Unsupported SNAP checks are excluded from totals.</p>}
  {build.client==='netc'&&<p>NetC matched each expected head and header state root. Its 257-block SNAP runs used a configured pivot at block 193. Convergence alone does not prove a full state transfer.</p>}
  {build.client==='core-geth'&&cross.netc&&<p>Core-Geth reached both heads from NetC after transient SNAP interruptions. It reported a lost peer on the short chain and a stall on the longer chain.</p>}
  {build.campaign?.getcSnapState&&<p><strong>Getc genesis read check.</strong> On a synthetic six-block chain without peers, Getc reported genesis state available in all six controls. After SNAP started with path storage, reading the root returned “layer stale” and import stopped at genesis. With path storage before SNAP or after explicitly completing SNAP at genesis, and with hash storage at every stage, the root was readable and all six blocks imported.</p>}
  {build.client==='getc'&&cross.netc?.[1]===false&&<p>Getc also lost access to the genesis state when receiving six blocks from NetC in SNAP mode.</p>}
  {['getc','core-geth'].includes(build.client)&&cross.fukuii?.[1]===false&&<p>{build.client==='getc'?'With Fukuii sending, Getc again lost access to the genesis state on six-block SNAP. On 257 blocks it reported a stalled peer and then reached the expected head on retry.':'With Fukuii sending, Core-Geth reported a stalled peer during six-block SNAP and returned to genesis before timeout. '}</p>}
  {build.campaign?.peerState&&<p><strong>500-block state check.</strong> Getc and Core-Geth each synced with a peer running the same client. Full sync matched the pinned devp2p snapshot on all four nodes. Each verified balances, nonces and code for 223 accounts plus 316 storage slots. Both SNAP runs selected block 436 as the pivot, rolled back and timed out. Traces from both clients showed ETH rejecting a 10,661,615-byte message above its 10,485,760-byte limit. {build.campaign.receiptSize&&'A separate replay using Getc’s ETH/68 receipt handler reproduced that exact response size for blocks 2 through 8. Block 8’s receipts alone measured 10,658,754 bytes. '}This diagnostic is excluded from the score.</p>}
  {build.campaign?.prefixControl&&<p><strong>Isolating block 8.</strong> We imported the first seven blocks into a running {build.client==='getc'?'Getc':'Core-Geth'} SNAP follower before connecting it. Its first receipt request covered only block 8. The 10,658,771-byte reply exceeded the ETH/68 limit and the peer disconnected. A second follower started with eight blocks, fetched receipts from block 9, completed state healing at pivot 436 and reached block 500. All 985 state reads matched. The original timeout remains recorded.</p>}
  {build.campaign?.coreSnapControls&&<p>All 15 six-block SNAP replays timed out. In 30 traced attempts, Fukuii advertised the correct total difficulty and Core-Geth imported all six headers. With three Go scheduler slots, Core-Geth rolled back from blocks two to four. With one slot, all 15 rollbacks started at block four.</p>}
  {build.campaign?.coreHeadOrder&&<p>A controlled Core-Geth downloader test reproduced the rollback without a remote peer. After receiving six headers, importing one to five blocks moved the local header back to the last imported block. The difficulty check then reported “peer is stalling” and rolled back to genesis. Checking before any block import or after all six succeeded. This explains how timing can trigger the failure. The original timeout still counts.</p>}
  {build.client==='fukuii'&&<p>Fukuii confirmed it held state at the expected head. SNAP selected genesis for six blocks and block 193 for 257 blocks with each sender.</p>}
  </details>
 </>
}

export function networkFailures(b:Build){
 const run=b.campaign
 const pairs=([['6 blocks',run?.pairs],['257 blocks',run?.longPairs]] as const).flatMap(([length,result])=>
  (['full','snap'] as const).filter(mode=>result?.[mode]===false).map(mode=>length+' · '+mode.toUpperCase()))
 return [...Object.entries(run?.cross??{}).flatMap(([name,values])=>values.flatMap((ok,i)=>ok!==false?[]:['Receiving from '+senderNames[name]+' · '+columns[i]])),...(run?.netcProtocols?.explicitFailed?['SNAP · Explicit response size test failed. The test sleeps in real time while the request sizer reads a manual clock.'+(run.netcProtocols.clockPassed?' Advancing that clock by the delay made the same assertion pass.':'')]:[]),...pairs]
}

export function Failure({title,count,build,label,children,hive=false}:{
 title:string,count:number,build?:Build,label?:string,children?:React.ReactNode,hive?:boolean
}){
 const cases=build&&hive?hiveCases(build):[]
 if(!count)return null
 return <>
  <button type="button" className="failureButton" aria-haspopup="dialog" aria-label={title+' · '+count+' failed · View details'}>
   <CircleX size={14}/>{label??count.toLocaleString('en-US')+' failed'}<ChevronRight size={13}/>
  </button>
  <dialog className="failDialog" aria-label={title+' failure details'}>
   <div className="failTop">
    <div><div className="failCaption"><CircleX size={15}/>{count.toLocaleString('en-US')} failed</div>
     <h2>{title}</h2>
     {build&&<small>{build.client} · {build.kind} · {build.revision.slice(0,12)}</small>}
    </div>
    <button type="button" data-close-dialog="" aria-label="Close failure details"><X size={18}/></button>
   </div>
   <div className="failContent">
    {children}
    {!!cases.length&&<>
     <p>The last block hash differed from the fixture. Select a case to compare both hashes.</p>
     {build?.client==='retc'&&<p>Each mismatch also appeared in the native runner as StorageDroppedOnCreation. Hive reports the observed head without applying the native runner’s storage adjustment.</p>}
     {build&&<GetcStorage build={build}/>}
     {cases.map((row,i)=>{
      const {name,expected,actual}=row
      const [module,selector]=name.split('::')
      const [test,params]=selector.split('[')
      const variant=params.slice(0,-1).replace('fork_Wasp-','').replace(/blockchain_test(_from_state_test)?-?/,'')
      return <details className="failCase" key={name}>
       <summary><small>{String(i+1).padStart(2,'0')}</small>
        <span>{test.replace(/^test_/,'').replaceAll('_',' ')}<small>{variant||module}</small></span><ChevronRight size={15}/></summary>
       <div><small>Test ID</small><code>{name}</code>
        {'reason' in row&&<><small>Block 1 rejection</small><code>{row.reason==='invalid merkle root'?'State root mismatch':'Gas used mismatch'}</code></>}
        <small>Expected block hash</small><code>{expected}</code>
        <small>Observed block hash</small><code className="failed">{actual}</code></div>
      </details>
     })}
    </>}
    {hive&&!cases.length&&<p>Individual hash comparisons are unavailable for this build.</p>}
   </div>
  </dialog>
 </>
}

export function CampaignFailures({build}:{build:Build}){
 const run=build.campaign
 if(!run)return null
 const network=networkFailures(build)
 return <div className="failureLinks">
  {!!run.hive?.all.failed&&<Failure title="Hive Wasp" build={build} count={run.hive.all.failed} label={run.hive.all.failed+' Hive failures'} hive/>}
  {!!run.all.failed&&<Failure title="Native Wasp" build={build} count={run.all.failed} label={run.all.failed+' native failures'}>
   <RetcDiagnostics build={build}/>
   {Object.entries(run.totals).filter(([,r])=>r.failed).map(([suite,r])=><p key={suite}>{suite} · {r.failed} failed</p>)}
  </Failure>}
  {!!network.length&&<Failure title="Networking" build={build} count={network.length} label={network.length+' network failed'}>
   {network.map(n=><p key={n}>{n}</p>)}
  </Failure>}
 </div>
}

export function ClientFailures({build}:{build?:Build}){
 const run=build?.campaign
 const network=build?networkFailures(build):[]
 const hive=run?.hive?.all.failed??0
 const native=run?.all.failed??0
 const newest=build?.tests.reduce((s,t)=>s>t.run?s:t.run,'')
 const smoke=build?.tests.filter(t=>t.run===newest&&t.state==='test_failed')??[]
 const suites=inventories.flatMap(([key,label])=>{
  const failed=run?.[key]?.counts.failed
  return failed?[{label,failed}]:[]
 })
 const count=hive+native+network.length+smoke.length+suites.reduce((n,s)=>n+s.failed,0)
 if(!count)return <span className="muted" aria-label="No failures recorded">0</span>
 return <Failure title="Build failures" build={build} count={count} label={"-"+count} hive={hive>0}>
  {suites.map(s=><p key={s.label}>{s.label}<Misses n={s.failed}/></p>)}
  {smoke.map(t=><p key={t.name}>Smoke · {t.name}</p>)}
  {network.map(n=><p key={n}>{n}</p>)}
  <RetcDiagnostics build={build}/>
  {!!native&&Object.entries(run!.totals).filter(([,r])=>r.failed).map(([suite,r])=>
   <p key={suite}>Native · {suite} · {r.failed} failed</p>)}
  {!!hive&&<p>Hive Wasp · {hive} failed</p>}
 </Failure>
}

export function GenesisSmoke({build}:{build:Build}){
 const smoke=build.campaign?.genesisSmoke
 if(!smoke)return null
 const method=build.client==='retc'?'RetC reported the block hash written by its initialization command.':
  build.client==='netc'?'NetC checked block zero and the current head in its local block tree.':
  build.client==='fukuii'?'Fukuii read block zero and the current head from a fresh database using its Hive profile.':
  'A private IPC adapter read block zero and the current head.'
 const mismatch=build.client==='getc'?'All forks':build.client==='retc'?'Empty genesis':undefined
 const cases=['Empty genesis','All forks','Populated genesis','Precompile with storage','Empty precompile','Precompile with zero balance']
 return <>
  <p><strong>Hive genesis smoke · {smoke.passed}/6<Misses n={6-smoke.passed}/></strong> · {method} These initialization checks are separate from WASP totals.</p>
  {build.client==='getc'&&<p>Getc rejected the all-forks configuration before startup. The Hive mapper sets Cancun activation without a blob schedule. Adding only Getc’s default Cancun schedule in a separate control produced the expected hash.</p>}
  {build.client==='retc'&&<p>RetC declined the empty genesis before opening storage. Hive’s Reth mapper defaults to Ethereum mainnet chain ID 1. Changing only the ID to a private chain in a separate control produced the expected hash.</p>}
  <details><summary><ChevronRight size={14} aria-hidden="true"/>Genesis cases</summary>
   <ul>{cases.sort((a,b)=>Number(b===mismatch)-Number(a===mismatch)).map(name=>
    <li key={name}>{name} · {name===mismatch?'Configuration rejected':'Hash matched'}</li>)}</ul>
  </details>
 </>
}
