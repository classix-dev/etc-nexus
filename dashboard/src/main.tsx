import "./chart"
import "./interactions"
import {createRootRoute,createRoute,createRouter,Link,Outlet,RouterProvider,useRouterState} from "@tanstack/react-router"
import {route,legacyPath} from "../routes"
import React,{useEffect,useState} from 'react'
import {createRoot} from 'react-dom/client'
import {QueryClient,QueryClientProvider,useQuery} from '@tanstack/react-query'
import {Navigation} from "./Link"
import {About,Breadcrumbs,DashboardPage,Layout,NotFound} from "./Dashboard"
function LivePage(){
 const view=route(useRouterState({select:s=>s.location.pathname}))
 const [now,tick]=useState(Date.now())
 useEffect(()=>{const i=setInterval(()=>tick(Date.now()),1000);return()=>clearInterval(i)},[])
 const {data:d,isError}=useQuery({queryKey:['lab'],queryFn:async()=>{const r=await fetch('/api/status',{cache:'no-store'});if(!r.ok)throw Error();return r.json()},retry:1,refetchInterval:3000})
 if(!view)return <NotFound/>
 if(d?.offline&&view.page==="resources")return <><Breadcrumbs page="resources"/><p>Lab telemetry unavailable. Test records are available from disk.</p></>
 if(d?.offline)return <DashboardPage view={view} d={d} snapshot stale/>
 const stale=isError||!d||now-d.received>14000
 return <DashboardPage view={view} d={d} stale={stale}/>
}
function App(){
 const page=useRouterState({select:s=>route(s.location.pathname)?.page})
 return <Navigation.Provider value={Link}><Layout page={page}><Outlet/></Layout></Navigation.Provider>
}
const legacy=location.pathname==='/clients'?'/#clients':legacyPath(location.hash)
if(legacy)history.replaceState(history.state,'',legacy.split('#')[0]+location.search+(legacy.includes('#')?'#clients':''))
const root=createRootRoute({component:App,notFoundComponent:NotFound})
const liveRoutes=['/','/clients/$key','/clients/$key/builds/$id','/tests','/resources','/benchmarks','/reports'].map(path=>
 createRoute({getParentRoute:()=>root,path,component:LivePage}))
const router=createRouter({routeTree:root.addChildren([...liveRoutes,
 createRoute({getParentRoute:()=>root,path:'/about',component:()=> <><Breadcrumbs page="about"/><About/></>})
]),scrollRestoration:true})
function followLegacyHash(){
 const to=legacyPath(location.hash)
 if(to&&to!==location.pathname+location.hash)void router.navigate({to:to.split('#')[0],hash:to.includes('#')?'clients':'',replace:true})
}
window.addEventListener('hashchange',followLegacyHash)
const client=new QueryClient()
const app=createRoot(document.getElementById('root')!)
app.render(<QueryClientProvider client={client}><RouterProvider router={router}/></QueryClientProvider>)
if(import.meta.hot)import.meta.hot.dispose(()=>{
 window.removeEventListener('hashchange',followLegacyHash)
 app.unmount()
 client.clear()
})
