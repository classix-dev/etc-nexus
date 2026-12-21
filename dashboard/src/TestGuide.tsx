import React from 'react'
import {Boxes,FileCheck2,History,Layers3,Network,Terminal} from 'lucide-react'

const topics=[
 [Terminal,'CLI and smoke checks','A CLI probe asks the executable for help or its version. A native smoke run checks a small selection of fixtures. A build can pass all six readiness checks while its full test bars remain empty.'],
 [Boxes,'Blockchain and activation','Blockchain tests feed the client a sequence of blocks and check which blocks it accepts and where the chain ends. Spiral to Wasp cases switch rules at block 5. Wasp cases use the new rules throughout.'],
 [Layers3,'State tests','Given starting balances, storage and a transaction, does execution leave the expected account balances, contract code and storage? The fork label tells you which rules apply.'],
 [FileCheck2,'Transaction tests','Can the client decode a signed transaction and decide whether it is valid under the selected rules? These cases isolate transaction validation from block execution.'],
 [History,'Consensus ETC and legacy','Consensus ETC checks earlier rules from Frontier through Berlin. The Constantinople, Cancun and upstream consensus collections also include Ethereum cases. Each needs a compatibility review before a failure can be attributed to an ETC client.'],
 [Network,'P2P and networking','Local tests check peer connections, messages and synchronization over loopback or in memory. Getc’s WebTx tests simulate browser submissions to a mock transaction pool. Delivery tests check which peer gets credit when transactions arrive, enter blocks or leave the chain during a reorganization. Hive network smoke checks Docker network attachment. Discovery v4 and v5 find peers. ETH exchanges chain data and SNAP transfers state. Full and snap sync test whether a follower catches up to a source. The Hive simulator requires Docker networks for smoke and discovery, and an Engine API for protocol and sync tests. Its devp2p tool is unpinned, so some case counts are still unknown.']
] as const

export function TestGuide(){
 return <section className="testGuide" aria-labelledby="test-types">
  <h2 id="test-types">What the tests check</h2>
  <div className="panel">
   <div className="testIntro">
    <h3>One fixture, two ways to run it</h3>
    <p>Ethereum Execution Layer Specifications (EELS) provide test inputs and expected results. The native runner calls the client’s own test code. Hive starts a containerized client and checks how it imports blocks.</p>
    <p>The Hive blockchain cases are part of the EELS inventory. A case can have a result in each runner, so adding the two totals would count it twice.</p>
   </div>
   <dl>{topics.map(([Icon,title,description])=><div key={title}>
    <dt><Icon size={17} aria-hidden="true"/>{title}</dt><dd>{description}</dd>
   </div>)}</dl>
   <p className="testKey">In consensus and legacy, the bar covers the entire collection. Passed, failed and review cases have run. Review means the evidence is inconclusive. Striped sections mark inputs the runner cannot check. Empty sections are pending. Historical Hive counts are estimates.</p>
  </div>
 </section>
}
