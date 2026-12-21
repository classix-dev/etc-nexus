import {expect,test} from 'bun:test'
import {campaign,nativeRows,size} from './campaign'
import type {Build} from './builds'
const group='blockchain_tests/SpiralToWaspAt5'
const data={state:'running',updated:100,topics:{[group+'/wasp/activation']:{passed:18,divergence:1}},
 totals:{[group]:{passed:18,divergence:1}},protocols:{eth:33,snap:105},
 hive:{state:'running',totals:{[group]:{passed:18,failed:1}}}}
test('split protocol, native and Hive counts with no raw details',()=>{
 const run=campaign({...data,boot:'private',log:'sensitive'})
 expect(size(run.all)).toBe(19)
 expect(run.hive?.all.failed).toBe(1)
 expect(run.all.failed).toBe(0)
 expect(nativeRows([{client:'getc',campaign:run} as Build])).toEqual([['getc','activation','Review',18,0,0,100]])
 expect(JSON.stringify(run)).not.toMatch(/private|sensitive/)
 expect(campaign(run)).toEqual(run)
})
test('reject inflated, incomplete or mismatched summaries',()=>{
 for(const bad of [{state:'finished'},{topics:{}},{totals:{}},{protocols:{eth:34,snap:105}},
  {hive:{state:'finished',totals:{}}},{hive:{state:'running',totals:{[group]:{passed:75}}}}])
  expect(()=>campaign({...data,...bad})).toThrow()
})
test('loopback modes require both outcomes and expose no runner metadata',()=>{
 const pairs={full:true,snap:false}
 expect(campaign({...data,pairs:{...pairs,log:'private'}}).pairs).toEqual(pairs)
 for(const bad of [{full:true},{...pairs,full:1},null])
  expect(()=>campaign({...data,pairs:bad})).toThrow()
})
test('wire skips do not count as passes',()=>{
 const parse=(pass:number,skip:number)=>campaign({...data,protocols:{...data.protocols,devp2p:{pass,skip}}})
 expect(parse(17,14).protocols?.devp2p).toEqual({pass:17,skip:14})
 for(const [p,s] of [[20,14],[31,-1],[0,30],[30.5,0.5]])expect(()=>parse(p,s)).toThrow()
})
test('importer reconciles negative cases and strips free text',()=>{
 const raw={...data,protocols:undefined,hive:undefined}
 const importer={accepted:14,rejected:4,recent:5,reasonMismatch:0,unconfirmed:0,asOf:105}
 expect(campaign({...raw,importer:{...importer,log:'private'}}).importer).toEqual(importer)
 for(const bad of [{recent:20},{asOf:99},{rejected:5},{reasonMismatch:1},{unconfirmed:-1}])
  expect(()=>campaign({...raw,importer:{...importer,...bad}})).toThrow()
})
test('transaction cases do not inflate blockchain throughput',()=>{
 const key='transaction_tests/Wasp'
 const tx={passed:5,review:2}
 const importer={accepted:14,rejected:4,recent:5,reasonMismatch:0,unconfirmed:0,asOf:105}
 const raw={...data,importer,topics:{...data.topics,[key+'/etc_upstream/frontier']:tx},totals:{...data.totals,[key]:tx}}
 expect(campaign(raw).all.passed).toBe(23)
 expect(()=>campaign({...raw,importer:{...importer,accepted:19}})).toThrow()
})
test('state checks are counted separately from offline imports',()=>{
 const key='state_tests/Spiral'
 const importer={accepted:14,rejected:4,recent:5,reasonMismatch:0,unconfirmed:0,asOf:105}
 const parse=(passed:number)=>campaign({...data,importer,topics:{...data.topics,[key+'/etc_upstream/prague']:{passed}},totals:{...data.totals,[key]:{passed}}})
 expect(parse(2).all.passed).toBe(20)
 expect(()=>parse(3)).toThrow()
})
test('Fukuii native can pause while Hive is active',()=>{
 const importer={accepted:14,rejected:4,recent:0,reasonMismatch:0,unconfirmed:0,asOf:105}
 const raw={...data,state:'paused',importer}
 expect(campaign(raw).state).toBe('paused')
 expect(()=>campaign({...raw,hive:undefined})).toThrow()
})
test('Fukuii protocol results stay separate from Getc',()=>{
 const importer={asOf:101,recent:0,accepted:18,rejected:0,reasonMismatch:0,unconfirmed:0}
 const raw={...data,topics:{[group+'/wasp/activation']:{passed:18}},totals:{[group]:{passed:18}},
   importer,protocols:undefined,messages:379,pairs:{full:true,snap:true}}
 expect(campaign(campaign(raw)).messages).toBe(379)
 for(const bad of [{messages:378},{protocols:data.protocols},{importer:undefined},{pairs:{full:1,snap:true}}])
  expect(()=>campaign({...raw,...bad})).toThrow()
})
test('Core-Geth counts cannot use Getc inventory',()=>{
 const raw={...data,protocols:undefined,coreProtocols:{eth:20,snap:31,downloader:68,wire:20},pairs:{snap:false,full:true}}
 expect(campaign(campaign(raw)).coreProtocols).toEqual(raw.coreProtocols)
 expect(()=>campaign({...raw,protocols:data.protocols})).toThrow()
 expect(()=>campaign({...raw,coreProtocols:{...raw.coreProtocols,wire:19}})).toThrow()
})
