import {join} from 'node:path'
import {externalPath} from './paths'
// Run from dashboard with bun inventory.ts after staging the reviewed WASP index.
import {Database} from 'bun:sqlite'
const db=new Database(join(externalPath('NEXUS_INFRA'),'artifacts/wasp.sqlite'),{readonly:true})
const groups=new Map<string,Map<string,number>>()
for(const row of db.query(`select format,network,path,count(*) n from cases
 join files on files.id=cases.file group by format,network,path order by format,network,path`).all() as
 {format:string,network:string,path:string,n:number}[]){
 const [format,,source,topic]=row.path.split('/')
 if(format!==row.format||![source,topic].every(s=>s&&/^[a-zA-Z0-9_]+$/.test(s)))throw Error('Unexpected case path')
 const key=format+'/'+row.network
 const group=groups.get(key)??new Map<string,number>()
 const label=source+'/'+topic
 group.set(label,(group.get(label)??0)+row.n)
 groups.set(key,group)
}
const count=db.query('select count(*) n from cases').get() as {n:number}
db.close()
const index=Object.fromEntries([...groups].map(([key,group])=>[key,Object.fromEntries(group)]))
if(Object.values(index).flatMap(Object.values).reduce((a,b)=>a+b,0)!==count.n)throw Error('Incomplete index')
await Bun.write('fixture-counts.json',JSON.stringify(index,null,2)+'\n')
