import {externalPath} from './paths'
import {readFileSync,readdirSync,existsSync} from 'node:fs'
import {join} from 'node:path'
import {supplement} from './supplement'
import {inventories} from './campaign'
import type {Build} from './builds'

const digest=(bytes:Uint8Array|string)=>new Bun.CryptoHasher('sha256').update(bytes).digest('hex')
const hex=/^[a-f0-9]{64}$/
const status=/^(passed|failed|review|unsupported)$/
const diagnostic=/^(?:block #\d{1,6} insertion into chain failed: invalid gas used \(remote: \d{1,20} local: \d{1,20}\)|block \(index \d{1,6}\) insertion should have failed due to: BlockException\.IMPORT_IMPOSSIBLE_PARIS_WRONG_POW|last block hash validation mismatch: want: [a-f0-9]{64}, have: [a-f0-9]{64})$/
const marker=/^NEXUS_END ([a-f0-9]{64}) (?:[01] (?:-1|0|1) )?[01] (?:[a-f0-9]{64}|missing)$/
const branchMarker=/^NEXUS_END [a-f0-9]{64} [a-f0-9]{64} [a-f0-9]{64} [1-9]\d{0,3} \d{1,4} [01] [a-f0-9]{64}$/
function check(ok:unknown):asserts ok{if(!ok)throw Error('Invalid public run log')}
export function safeLine(id:string,outcome:string,detail:string){
 check(typeof id==='string'&&hex.test(id)&&typeof outcome==='string'&&status.test(outcome)&&typeof detail==='string')
 return 'NEXUS '+JSON.stringify([id,outcome,detail===''||diagnostic.test(detail)?detail:'[redacted]'])
}
function filename(client:string,id:string,key:string){
 check(/^(getc|fukuii|core-geth|netc|retc)$/.test(client)&&/^nix-\d{8}T\d{6}Z$/.test(id)&&inventories.some(([k])=>k===key))
 return 'logs/'+client+'/'+id+'/'+key+'.json'
}
function directories(dir:string,pattern:RegExp){
 return existsSync(dir)?readdirSync(dir,{withFileTypes:true}).filter(d=>d.isDirectory()&&pattern.test(d.name)).map(d=>join(dir,d.name)).sort():[]
}
function extract(b:Build,key:string,pin:string,limit:number){
 const dir=join(externalPath('NEXUS_INFRA'),'results/campaigns',b.client,key,b.id)
 const f=b.client==='fukuii'
 const extra=f?supplement(dir,key):undefined
 const batches=f?['single-block-v1','single-block-v2',...(extra?['supplement',...extra.extra]:[])].flatMap(v=>directories(join(dir,v),hex)):
   directories(dir,b.client==='retc'?hex:/^\d{4}(?:-\d+)?$/)
 const seen=new Set<string>(),lines:string[][]=[]
 for(const batch of batches){
   const result=join(batch,'result.json')
   if(!existsSync(result))continue
   const rawResult=readFileSync(result)
   if(f&&!batch.includes('/single-block-v'))check(extra?.batches[batch.split('/').pop()!]===digest(rawResult))
   const data=JSON.parse(rawResult.toString())
   const req=readFileSync(join(batch,'request.json'))
   const meta=JSON.parse(req.toString())
   const raw=readFileSync(join(batch,'stdout'))
   check(meta.index===pin&&(meta.build?.buildId??meta.buildId)===b.id&&digest(raw)===data.log)
   if(data.request)check(digest(req)===data.request)
   else check(data.exit===0&&data.build?.image===b.oci?.image&&data.index===pin)
   const trace=raw.toString().split('\n').filter(s=>s.startsWith(f?'NEXUS_END ':'NEXUS '))
   check(trace.length===data.rows.length)
   for(const [i,row] of data.rows.entries()){
     const [id,state,detail]=row
     check(!seen.has(id)&&seen.size<limit)
     seen.add(id)
     if(f){
       check((meta.records?.[i].key??meta.ids?.[i])===id&&marker.exec(trace[i])?.[1]===id&&hex.test(id)&&['passed','review'].includes(state))
       lines.push([extra?.confirmed.has(id)?'passed':state,trace[i]])
     }else{
       check(JSON.stringify(JSON.parse(trace[i].slice(6)))===JSON.stringify(row))
       lines.push([state,safeLine(id,state,detail)])
     }
   }
 }
 if(extra?.ethash){
   const markers=new Set(lines.map(([,line])=>line.split(' ')[1]))
   for(const [id,line] of extra.ethash){
     const primary=line.split(' ')[1]
     check(!seen.has(id)&&!markers.has(primary)&&seen.size<limit&&(marker.test(line)||branchMarker.test(line)))
     seen.add(id)
     markers.add(primary)
     lines.push(['passed',line])
   }
 }
 return lines
}
export async function exportLogs(dir:string,builds:Build[]){
 const index=[]
 for(const b of builds)for(const [key,,limit,pin] of inventories){
   const run=b.campaign?.[key]
   if(!run||b.kind!=='Wasp Nix'||!b.oci)continue
   const path=filename(b.client,b.id,key)
   const rows=extract(b,key,pin,limit)
   if(!rows.length)continue
   if(run.state==='finished'||run.state==='partial'){
     for(const [state,count] of Object.entries(run.counts))check(rows.filter(r=>r[0]===state).length===count)
   }
   const text=JSON.stringify(rows)
   await Bun.write(join(dir,path),text)
   index.push({path,cases:rows.length,sha256:digest(text)})
 }
 await Bun.write(join(dir,'logs/index.json'),JSON.stringify(index))
 return index
}
export function verifyLogs(dir:string){
 const raw=readFileSync(join(dir,'logs/index.json'),'utf8')
 const files=['logs/index.json']
 const entries=JSON.parse(raw).map(({path,cases,sha256})=>{
   const [,client,id,key]=path.split('/')
   check(path===filename(client,id,key.replace(/\.json$/,''))&&!files.includes(path))
   const text=readFileSync(join(dir,path),'utf8')
   check(digest(text)===sha256)
   const rows=JSON.parse(text)
   check(rows.length===cases&&cases>0)
   for(const row of rows){
     const [state,line]=row
     check(row.length===2&&typeof state==='string'&&status.test(state)&&typeof line==='string')
     if(client==='fukuii')check(marker.test(line)||
       (id==='nix-20261219T080623Z'&&['constantinople.json','consensus-etc.json'].includes(key)&&
        state==='passed'&&branchMarker.test(line)))
     else{
       const [fixture,outcome,detail]=JSON.parse(line.slice(6))
       check(state===outcome&&safeLine(fixture,state,detail)===line)
     }
   }
   check(JSON.stringify(rows)===text)
   files.push(path)
   return {path,cases,sha256}
 })
 check(JSON.stringify(entries)===raw)
 return files
}
