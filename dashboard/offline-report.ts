import {externalPath} from './paths'
// Reconstruct a static checkpoint from disk while the lab is unreachable.
// No telemetry, boot assertion, resource readings or active work are inferred.
import {Database} from 'bun:sqlite'
import {statSync} from 'node:fs'
import {join} from 'node:path'
import {evidence} from './builds'
import {nativeRows} from './campaign'
import {merge} from './archive'
const root=externalPath('NEXUS_INFRA')
const read=async(name:string)=>(await Bun.file(join(root,name)).text()).trim().split('\n').map(s=>JSON.parse(s))
const checks=await read('cli-check.log'), candidates=await read('candidates-check.log')
const stamp=(name:string)=>Math.floor(statSync(join(root,name)).mtimeMs/1000)
const {adapters,jobs}=await Bun.file(join(root,'results/wasp-smoke/preparation.json')).json()
const clients=checks.filter(x=>x.exit===0).map(x=>{
 const [key,version]=x.image.slice('localhost/nexus-'.length).split(':')
 const candidate=candidates.find(c=>c.image.startsWith('localhost/nexus-'+key+':wasp-')&&c.exit===0)
 return {key,version,check:x.arg,checked:stamp('cli-check.log'),adapter:adapters[key]?.adapter,
  commit:candidate?.image.split(':wasp-')[1],candidateChecked:candidate?stamp('candidates-check.log'):undefined,
  suites:candidates.find(c=>c.image===candidate?.image&&c.tests)?.tests??[]}
})
const db=new Database(join(root,'artifacts/wasp.sqlite'),{readonly:true})
const groups=db.query('select format,network,count(*) from cases group by 1,2 order by 1,2').values()
db.close()
const result=await evidence(root,clients,adapters,jobs)
const run=result.builds.find(b=>b.campaign)?.campaign
if(result.invalidRecords||clients.length!==6||run?.state!=='finished'||run.hive?.state!=='interrupted')
 throw Error('No verified interrupted campaign')
const archive=Bun.file('.history/runs.json')
const tests=merge(nativeRows(result.builds),await archive.exists()?await archive.json():[])
const received=Date.now()
const data={offline:true,received,snap:{at:received/1000,groups,tests},clients,...result}
const output=process.argv[2]
if(!output)throw Error('Provide a checkpoint destination')
await Bun.write(output,JSON.stringify(data))
console.log('Collected archived records',run.all,run.hive.all)
