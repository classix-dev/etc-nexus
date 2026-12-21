import {containsPrivateText,privateTerms} from './privacy'
import {readdirSync,lstatSync} from 'node:fs'
import {join} from 'node:path'
import {verifyLogs} from './run-logs'
import {route,clients} from './routes'

const origin='https://nexus.classix.dev'
export async function checkSite(dir:string){
 const blocked=privateTerms()
 const files=readdirSync(dir,{recursive:true}) as string[]
 const assets=[...verifyLogs(dir),'_headers','og.png','mark.svg','style.css','snapshot.js','chart.js','sitemap.xml','robots.txt','llms.txt','.well-known/ai-catalog.json']
 const sitemap=await Bun.file(join(dir,'sitemap.xml')).text()
 const paths=Array.from(sitemap.matchAll(/<loc>https:\/\/nexus\.classix\.dev([^<]+)<\/loc>/g),m=>m[1])
 for(const path of ['/','/tests','/benchmarks','/reports','/about',...clients.map(c=>'/clients/'+c)]){
   if(!paths.includes(path))throw Error('Missing page '+path)
 }
 for(const path of paths){
   if(!route(path)||path==='/resources')throw Error('Unexpected route')
   assets.push(path==='/'?'index.html':path.slice(1)+'.html')
 }
 for(const file of files){
   const info=lstatSync(join(dir,file))
   if(info.isDirectory())continue
   if(!info.isFile()||!assets.includes(file)||!info.size)throw Error('Unexpected asset '+file)
   if(file==='og.png'){
     const png=Buffer.from(await Bun.file(join(dir,file)).arrayBuffer())
     if(png.readUInt32BE(0)!==0x89504e47||png.readUInt32BE(16)!==1200||png.readUInt32BE(20)!==630)throw Error('Invalid social image')
     continue
   }
   const text=await Bun.file(join(dir,file)).text()
   if(containsPrivateText(text,blocked)||/<(iframe|object|form|embed)\b/i.test(text))throw Error('Unsafe asset '+file)
   if(!file.endsWith('.html'))continue
   const url=file==='index.html'?'/':'/'+file.slice(0,-5)
   if(!text.includes('property="og:image" content="'+origin+'/og.png"'))throw Error('Missing social preview')
   if(!text.includes('rel="canonical" href="'+origin+url+'"')||!text.includes('Snapshot · ')||
     !text.includes('<h1')||/"(nets|cpu|uptime|boot|history|received|log|argv|user|ram|disk|load|checks)":/.test(text))throw Error('Invalid snapshot '+url)
   for(const [,tag] of text.matchAll(/<script([^>]*)>/gi)){
     if(![' type="application/ld+json"',' defer="" src="/snapshot.js"',' defer="" src="/chart.js"'].includes(tag))throw Error('Unexpected script '+tag)
   }
   for(const [,href] of text.matchAll(/(?:href|src)="(\/[^"]*)"/g)){
     if(!paths.includes(href.split('#')[0])&&!assets.includes(href.slice(1)))throw Error('Broken link '+href)
   }
 }
 if(!assets.every(f=>files.includes(f)))throw Error('Incomplete static package')
 console.log('Validated '+assets.length+' files including '+paths.length+' pages')
}
if(import.meta.main)await checkSite(process.argv[2]||'site')
