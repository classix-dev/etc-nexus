export const clients = ['betc','core-geth','fukuii','getc','netc','retc']
export const clientOrder=(a:string,b:string)=>clients.indexOf(a)-clients.indexOf(b)
type Route = {page:string,client?:string,build?:string}
export function route(path: string):Route|null {
  if (path === '/') return {page:'overview'}
  if (['/tests','/resources','/benchmarks','/reports','/about'].includes(path)) return {page:path.slice(1)}
  const match = /^\/clients\/([a-z-]+)(?:\/builds\/([a-zA-Z0-9.-]+))?$/.exec(path)
  if (match && clients.includes(match[1])) return {page:'clients',client:match[1],build:match[2]}
  return null
}
export function legacyPath(hash:string) {
  if (!hash.startsWith('#')) return null
  const path='/'+hash.slice(1).replace(/^\//,'')
  if(path==='/clients')return '/#clients'
  if (path==='/overview'||path==='/lab') return '/'
  return route(path) ? path : null
}
export function hasBuild(r:Route, builds:{client:string,id:string}[]) {
  return builds.some(b=>b.client===r.client && b.id===r.build)
}
export const clientPath = (key:string) => '/clients/'+key
export const buildPath = (key:string,id:string) => clientPath(key)+'/builds/'+id
