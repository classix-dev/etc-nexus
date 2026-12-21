import React from 'react'
import {FileText,X} from 'lucide-react'
import {inventories} from '../campaign'

export function RunLogs({entries,client,build}){
 const runs=entries.filter(({path})=>path.startsWith('logs/'+client+'/'+(build?build+'/':'')))
 if(!runs.length)return null
 return <>
  <button id="openRunLogs" hidden><FileText size={15}/>Test logs</button>
  <dialog id="runLogs" aria-labelledby="logTitle">
   <div className="heading"><h2 id="logTitle">Consensus and legacy logs</h2><button aria-label="Close test logs"><X size={18}/></button></div>
   <div className="logControls">{runs.map(({path,sha256})=><button key={path} data-file={'/'+path} data-digest={sha256}>
    {inventories.find(([k])=>path.endsWith('/'+k+'.json'))![1]}{new Set(runs.map(r=>r.path.split('/')[2])).size>1?' '+path.split('/')[2]:''}
   </button>)}</div>
   <p>Verified case records only. Rig details and unrecognized output are omitted.</p>
   {client==='netc'&&<p>In Constantinople and Consensus ETC, 323 failures per suite passed after reading the older exception fields. These inventories overlap. The original assertions remain in the logs.</p>}
   {client==='retc'&&<p>Coverage is limited to eligible Frontier and Homestead fixtures. Legacy inputs omit detailed receipt vectors. The adapter checks receipt counts alongside native validation and state roots.</p>}
   {client==='fukuii'&&<p>Constantinople and Consensus ETC share 103 Ethash fixtures. Both logs retain the same execution IDs for these checks. Each collection omits 120 entries with no seal policy and three with unclear block expectations.</p>}
   <div className="logControls"><input type="search" aria-label="Search log" placeholder="Fixture ID or message"/>
    <label><input type="checkbox"/> Hide passes</label><a download>JSON</a></div>
   <pre tabIndex={0}/>
   <div className="logControls"><button data-prev="">Previous</button><span role="status"/><button data-next="">Next</button></div>
  </dialog>
 </>
}
