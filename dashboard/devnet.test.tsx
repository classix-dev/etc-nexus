import {expect,test} from 'bun:test'
import React from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {mkdtemp,mkdir,rm,writeFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {group,readDevnet,publicDevnet} from './devnet'
import {DevnetPanel} from './src/Devnet'
import type {Build} from './builds'

const builds=group.map((client,i)=>({client,id:'nix-20261219T08000'+i+'Z',kind:'Wasp Nix',status:'Reproduced',revision:'b'.repeat(40),
    checked:true,tests:[],oci:{image:'c'.repeat(64),layer:'d'.repeat(64),manifest:'e'.repeat(64),archive:'f'.repeat(64)}} as Build))
const genesis='0x12cc331b39571efd31c02c73e2eda6a5fb691aedbb68120ef8b1629b93024cd9'
const request={schema:1,network:'local-devnet',runtime:'podman-loopback',scope:'one-transfer',
   chainId:133761,genesis,engine:false,cpus:28,timeout:660,started:1797845826,
   clients:Object.fromEntries(builds.map(b=>[b.client,{buildId:b.id,image:b.oci!.image,manifest:b.oci!.manifest,revision:b.revision}])),
   boot:'PRIVATE',argv:'/mock/PRIVATE'}
const json=async(dir:string,file:string,data:unknown)=>{
 const body=JSON.stringify(data)
 await writeFile(join(dir,file+'.json'),body)
 return createHash('sha256').update(body).digest('hex')
}
async function fixture(run:(root:string,base:string)=>Promise<void>){
 const root=await mkdtemp(join(tmpdir(),'devnet-test-'))
 try{
  const base=join(root,'campaigns/devnet/local-devnet')
  await mkdir(base,{recursive:true})
  await run(root,base)
 }finally{await rm(root,{recursive:true,force:true})}
}
test('preflight shows distinct builds, no result or private fields',()=>fixture(async(root,base)=>{
 await json(base,'preparation',{...request,checked:request.started,state:'not-run',dispatch:'blocked',reason:'PRIVATE'})
 const v=await readDevnet(root,builds)
 expect(v?.state).toBe('waiting')
 const html=renderToStaticMarkup(<DevnetPanel data={v}/>)
 expect(html).toContain('Not run')
 expect(html).toContain('data-devnet-state="waiting"')
 expect(html).not.toContain('devnetPanel waiting')
 expect(html).not.toContain('5 / 5 agree')
 for(const b of builds)expect(html).toContain('/clients/'+b.client+'/builds/'+b.id)
 const projected=publicDevnet({...v!,secret:'PRIVATE',root:'PRIVATE'} as any,builds)
 expect(JSON.stringify(projected)).not.toContain('PRIVATE')
 expect(()=>publicDevnet({...v!,state:'passed',phase:'verified'},builds)).toThrow()
 await expect(readDevnet(root,builds.slice(1))).rejects.toThrow()
 await json(base,'preparation',{...request,checked:request.started,state:'not-run',dispatch:'unknown'})
 await expect(readDevnet(root,builds)).rejects.toThrow()
}))
test('empty and incomplete runs can never pass or reveal diagnostics',()=>fixture(async(root,base)=>{
 const dir=join(base,'20261221T093706.000000Z')
 await mkdir(dir)
 const hash=await json(dir,'request',request)
 expect((await readDevnet(root,builds,request.started+15))?.state).toBe('running')
 expect((await readDevnet(root,builds,request.started+900))?.state).toBe('incomplete')
 await json(dir,'result',{started:request.started,state:'incomplete',phase:'peering',request:hash,error:'PRIVATE'})
 const v=await readDevnet(root,builds)
 const html=renderToStaticMarkup(<DevnetPanel data={v}/>)
 expect(html).toContain('Incomplete')
 expect(JSON.stringify(v)+html).not.toContain('PRIVATE')
 await json(dir,'result',{started:request.started,state:'passed',phase:'verified',request:hash})
 await expect(readDevnet(root,builds)).rejects.toThrow()
}))
test('devnet agreement requires five matching receipts, roots and the exact archived digests',()=>fixture(async(root,base)=>{
 const dir=join(base,'20261221T093706.000000Z')
 await mkdir(dir)
 const r=await json(dir,'request',request)
 const tx='0x'+'1'.repeat(64),block='0x'+'2'.repeat(64),state='0x'+'3'.repeat(64)
 const args={network:'local-devnet',clients:group,tx_hash:tx,block_number:'0xa'}
 const summary={...args,scenario:'local-transaction-v1',qualification:false,mode:'recorded-devnet',block_hash:block,state_root:state}
 const rpc=(result:unknown)=>({result,id:1,jsonrpc:'2.0'})
 const perClient=(value:(name:string)=>unknown)=>Object.fromEntries(group.map(c=>[c,value(c)]))
 const observations=perClient(()=>({chain:rpc('0x20a81'),genesis:rpc({hash:genesis}),
  block:rpc({hash:block,number:'0xa',stateRoot:state,transactions:[tx]}),
  receipt:rpc({transactionHash:tx,status:'0x1',blockHash:block,blockNumber:'0xa',to:'0x'+'0'.repeat(36)+'f00d'})}))
 const links=perClient(c=>c==='core-geth'?4:1)
 const capture={phase:'captured',identified:group,observed:group,links,final_links:links,
  observations,balances:perClient(()=>'0x1'),funded:true,tx_hash:tx,block_number:'0xa',elapsed_ms:12000,
  usage:{cpu_us:168000000,peak_bytes:2147483648}}
 const record={started:request.started,ended:request.started+12,state:'passed',phase:'verified',request:r,exit:0,
  capture:await json(dir,'capture',capture),trace:await json(dir,'observations',{args,observations}),replay:await json(dir,'replay',summary)}
 await json(dir,'result',record)
 const d=await readDevnet(root,builds)
 expect(d?.state).toBe('passed')
 expect(d?.cpu).toBe(50)
 expect(d?.peakMiB).toBe(2048)
 expect(()=>publicDevnet({...d!,transaction:'0x'+'a'.repeat(64)},builds)).toThrow()
 expect(renderToStaticMarkup(<DevnetPanel data={d}/>)).toContain('5 / 5 agree')
 ;(observations.fukuii as any).block.result.stateRoot=block
 const altered=await json(dir,'capture',capture)
 await expect(readDevnet(root,builds)).rejects.toThrow()
 await json(dir,'result',{...record,capture:altered})
 await expect(readDevnet(root,builds)).rejects.toThrow()
}))
