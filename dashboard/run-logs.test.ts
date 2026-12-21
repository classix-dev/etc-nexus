import {expect,test} from 'bun:test'
import {safeLine,verifyLogs} from './run-logs'
import {mkdtempSync,mkdirSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
const id='a'.repeat(64)
test('case output is allowlisted, unknown messages never pass through',()=>{
 for(const message of ['user@domain.test','/mock/private','192.0.2.3','<img>','token=abc','block #1 insertion into chain failed: invalid gas used (remote: 45 local: 23)\nrig']){
  expect(safeLine(id,'failed',message)).toEndWith('"[redacted]"]')
 }
 expect(()=>safeLine('rig','failed','')).toThrow()
 expect(()=>safeLine(id,'bad','')).toThrow()
 expect(safeLine(id,'failed','block #1 insertion into chain failed: invalid gas used (remote: 45 local: 23)')).toContain('remote: 45')
})
test('public verifier rejects paths and arbitrary output even with matching digest',async()=>{
 const dir=mkdtempSync(tmpdir()+'/run-log-')
 try{
  const path='logs/getc/nix-20261219T045143Z/legacy.json'
  mkdirSync(dir+'/logs/getc/nix-20261219T045143Z',{recursive:true})
  const text=JSON.stringify([['failed','NEXUS '+JSON.stringify([id,'failed','private'])]])
  const sha256=new Bun.CryptoHasher('sha256').update(text).digest('hex')
  await Bun.write(dir+'/'+path,text)
  for(const file of [path,'logs/../secrets']){
   await Bun.write(dir+'/logs/index.json',JSON.stringify([{path:file,cases:1,sha256}]))
   expect(()=>verifyLogs(dir)).toThrow()
  }
 }finally{rmSync(dir,{recursive:true,force:true})}
})

test('fork-choice exports admit only bounded markers on their audited build and suites',async()=>{
 const dir=mkdtempSync(tmpdir()+'/branch-log-')
 try{
  const prefix='logs/fukuii/nix-20261219T080623Z'
  mkdirSync(dir+'/'+prefix,{recursive:true})
  const marker=['NEXUS_END',id,id,id,7,3,1,id].join(' ')
  for(const [suite,line,state,ok] of [
    ['constantinople',marker,'passed',true],['consensus-etc',marker,'passed',true],
    ['legacy',marker,'passed',false],['constantinople',marker+' private','passed',false],
    ['constantinople',marker,'review',false],['constantinople',marker.replace(' 7 ',' 75555 '),'passed',false]
  ] as const){
   const path=prefix+'/'+suite+'.json'
   const text=JSON.stringify([[state,line]])
   const sha256=new Bun.CryptoHasher('sha256').update(text).digest('hex')
   await Bun.write(dir+'/'+path,text)
   await Bun.write(dir+'/logs/index.json',JSON.stringify([{path,cases:1,sha256}]))
   if(ok)expect(verifyLogs(dir)).toContain(path)
   else expect(()=>verifyLogs(dir)).toThrow()
  }
 }finally{rmSync(dir,{recursive:true,force:true})}
})
