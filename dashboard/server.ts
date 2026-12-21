import {externalPath} from './paths'
import {join} from 'node:path'
import {route,hasBuild} from './routes'
const data=externalPath('NEXUS_DATA')
const root=join(import.meta.dir,'public')
const dev=process.argv.includes("--dev")
const assets=dev?new Set<string>():new Set([...new Bun.Glob('*').scanSync(root)])
const policy={"X-Content-Type-Options":"nosniff","Content-Security-Policy":"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'none'","Referrer-Policy":"no-referrer","Cache-Control":"no-store"}
const respond=(file:BodyInit|null,status=200,extra={})=>new Response(file,{status,headers:{...policy,...extra}})
const app=dev?(await import('./dev.html')).default:null
Bun.serve({
 hostname:'127.0.0.1',port:Number(process.env.PORT||3000),
 development:dev?{hmr:true}:false,
 routes:app?{
   '/':app,'/tests':app,'/resources':app,'/benchmarks':app,'/reports':app,'/about':app,'/clients':app,
   '/clients/:key':app,'/clients/:key/builds/:id':app
 }:{},
 async fetch(req){
 if(!['GET','HEAD'].includes(req.method))return respond(null,405,{Allow:'GET, HEAD'})
 const url=new URL(req.url)
 if(url.pathname==='/clients'||url.pathname==='/report/clients')return respond(null,302,{Location:(url.pathname==='/clients'?'/':'/report/')+url.search+'#clients'})
 if(url.pathname==='/report'||url.pathname.startsWith('/report/')){
   const path=url.pathname.slice('/report'.length)||'/'
   const page=route(path)
   if(!page&&!/^\/[a-z0-9.-]+\.(css|js|svg|png|woff2)$/.test(path))return respond(null,404)
   const file=path==='/'?'index.html':path.slice(1)+(page?'.html':'')
   const report=Bun.file(join(import.meta.dir,'site',file))
   if(!await report.exists())return respond(null,404)
   let body:BodyInit=report
   if(page)body=(await report.text()).replace(/(href|src)="\//g,'$1="/report/')
   if(file==='style.css')body=(await report.text()).replaceAll('url(/','url(/report/')
   return respond(req.method==='HEAD'?null:body,200,{'Content-Type':report.type})
 }
 if(req.headers.get('sec-fetch-site')==='cross-site'&&url.pathname==='/api/status')return respond(null,403)
 if(url.pathname==='/api/status'){
   const f=Bun.file(data)
   if(!await f.exists())return respond(null,503)
   return respond(req.method==='HEAD'?null:await f.text(),200,{'Content-Type':'application/json'})
 }
 const view=route(url.pathname)
 const path=view?'index.html':url.pathname.slice(1)
 if(!assets.has(path))return respond(req.method==='HEAD'?null:'404 · Page not found',404)
 let status=200
 if(view?.build){
   try{
     const snapshot=await Bun.file(data).json()
     if(!hasBuild(view,snapshot.builds??[]))status=404
   }catch{status=503}
 }
 const f=Bun.file(join(root,path))
 return respond(req.method==='HEAD'?null:f,status,{'Content-Type':f.type})
}})
