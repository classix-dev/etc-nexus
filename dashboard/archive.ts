import {mkdirSync, readFileSync, renameSync, writeFileSync, existsSync} from "node:fs"
import {join} from "node:path"

export const names = {"core-geth":"Core-Geth", fukuii:"Fukuii",retc:"Retc",getc:"Getc",betc:"Betc",netc:"Netc"}
export function allowed<T>(v:T,values:T[]):T {
  if(!values.includes(v)) throw Error("Unrecognized report field")
  return v
}
export function count(n:number){
  if(!Number.isSafeInteger(n)||n<0) throw Error("Invalid count")
  return n
}
export function run([key,suite,status,p,f,k,at]){
  return [allowed(key,Object.keys(names)),allowed(suite,["activation","blocks","state","transactions"]),
    allowed(status,["Running","Passed","Interrupted","Failed","Review"]),count(p),count(f),count(k),count(at)]
}
export function merge(previous,current){
  const rows=new Map()
  for(const raw of [...previous,...current]){
    const row=run(raw)
    rows.set(JSON.stringify([row[0],row[1],row[6]]),row)
  }
  return [...rows.values()].sort((a,b)=>b[6]-a[6])
}
export function archive(current){
  const dir=join(import.meta.dir,".history")
  const file=join(dir,"runs.json")
  const previous=existsSync(file)?JSON.parse(readFileSync(file,"utf8")):[]
  const completed=merge(previous,current.filter(r=>r[2]!=="Running"))
  if(JSON.stringify(previous)!==JSON.stringify(completed)){
    mkdirSync(dir,{recursive:true,mode:0o700})
    writeFileSync(file+".tmp",JSON.stringify(completed),{mode:0o600})
    renameSync(file+".tmp",file)
  }
  return merge(completed,current)
}
