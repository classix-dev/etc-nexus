import {test,expect} from "bun:test"
import {merge,run} from "./archive"
import {render} from "./ssg"
const item=["getc","blocks","Failed",3,1,0,1700000001]
const input={
 snap:{at:1700000002,groups:[["state_tests","Wasp",10]],tests:[item],boot:"private",nets:{private:[]}},
 clients:[{key:"getc",version:"1.17.11-etc.2",commit:"2619a5e41461",check:"--version"}]
}
test("keep reruns but deduplicate the same observation",()=>{
 const next=[...item.slice(0,6),1700000002]
 expect(merge([item],[item,next])).toEqual([next,item])
})
test("private metadata and extra log fields do not enter HTML",()=>{
 const copy=structuredClone(input)
 copy.snap.tests[0].push("worker.invalid <script>alert(1)</script>")
 Object.assign(copy.clients[0],{user:"someone@example.com",path:"/mock/dev"})
 const html=render(copy)
 expect(html).toContain("Failed")
 expect(html).not.toContain("Historical reports")
 expect(html).not.toMatch(/worker\.invalid|private|\/mock|@example|<script|\/api\//i)
})
test("reject arbitrary labels, versions and counts",()=>{
 expect(()=>run(["guest",...item.slice(1)])).toThrow()
 expect(()=>run(["getc","blocks","<script>",1,0,0,123])).toThrow()
 expect(()=>run(["getc","blocks","Passed","private",0,0,123])).toThrow()
 expect(()=>render({...input,clients:[{key:"getc",version:"worker.invalid"}]})).toThrow()
})
test("empty runs are distinct from passes",()=>{
 const html=render({...input,snap:{...input.snap,tests:[]}})
 expect(html).toContain("No suite runs recorded")
})

import {paths,publicSnapshot} from './ssg'
import {checkSite} from './verify-site'
import {generate} from './ssg'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {clients} from './routes'

test('static routes omit live data and preserve client checks',()=>{
 const build={id:'baseline-1.2.3',client:'getc',revision:'1.2.3',kind:'Baseline',status:'CLI passed',checked:true,tests:[],blocked:'private',log:'private'}
 const data={...input,builds:[build],history:['private'],net:['private']}
 const snapshot=publicSnapshot(data)
 expect(JSON.stringify(snapshot)).not.toContain('private')
 expect(snapshot.builds[0].checked).toBe(true)
 expect(paths(snapshot)).toContain('/clients/getc/builds/baseline-1.2.3')
 expect(paths(snapshot)).not.toContain('/resources')
 expect(()=>publicSnapshot({...data,builds:[{...build,id:'../private'}]})).toThrow()
 expect(()=>publicSnapshot({...data,builds:[{...build,suites:['private']}]})).toThrow()
})
test('complete static package has no telemetry or private fields',async()=>{
 const tmp=mkdtempSync(join(tmpdir(),'snapshot-'))
 const old=process.env.NEXUS_DATA
 const previousTerms=process.env.NEXUS_PRIVATE_TERMS
 try{
   process.env.NEXUS_PRIVATE_TERMS=join(tmp,'terms.txt')
   await Bun.write(process.env.NEXUS_PRIVATE_TERMS,'worker.invalid\n')
   const now=Date.now()
   const data={...input,received:now,snap:{...input.snap,at:now/1000},clients:clients.map(key=>({key,version:'1.2.3'})),
     builds:[{client:'getc',id:'baseline-1.2.3',revision:'1.2.3',kind:'Baseline',status:'Pending',tests:[]}]}
   process.env.NEXUS_DATA=join(tmp,'sample.json')
   await Bun.write(process.env.NEXUS_DATA,JSON.stringify(data))
   const dir=join(tmp,'site')
   await generate(dir)
   await checkSite(dir)
   const css=await Bun.file(join(dir,'style.css')).text()
   expect(css.split('data:font/woff2;base64,').length-1).toBe(3)
   expect(css).not.toContain('.woff2')
   const html=await Bun.file(join(dir,'index.html')).text()
   expect(html).toContain('Wasp spec tests')
   expect(html).not.toMatch(/private|\/resources|\/api\/|Telemetry unavailable/)
   await Bun.write(join(dir,'index.html'),html+'<!-- Worker.Invalid -->')
   await expect(checkSite(dir)).rejects.toThrow('Unsafe asset')
   await Bun.write(join(dir,'index.html'),html)
   await Bun.write(join(dir,'extra.txt'),'unexpected')
   await expect(checkSite(dir)).rejects.toThrow()
 }finally{
   if(previousTerms===undefined)delete process.env.NEXUS_PRIVATE_TERMS
   else process.env.NEXUS_PRIVATE_TERMS=previousTerms
   if(old===undefined)delete process.env.NEXUS_DATA
   else process.env.NEXUS_DATA=old
   rmSync(tmp,{recursive:true,force:true})
 }
})
