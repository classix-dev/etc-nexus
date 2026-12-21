import {test,expect} from 'bun:test'
import React from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {attachOCI,attachSmoke,nixBuild,publicEvidence,type Build} from './builds'
import {clientPath,buildPath,route,hasBuild,clients} from './routes'
import {ClientPage} from './src/Builds'
import {render} from './ssg'
import record from '../nix/getc-reference.json'

const id='20261219T045143Z'
const raw={...record,schema:1,started:1797655903}
const image='a'.repeat(64)
const smoke={client:'getc',revision:record.revision,image,started:'20261219T043320.733805Z',
 jobs:[{client:'getc',state:'passed',exit_code:0,log_sha256:'b'.repeat(64),
 test:'TestETCSpecBlocktests/for_spiraltowaspat5/wasp/activation/base_fee_before_activation.json'}]}
test('reproduction requires two distinct, completely matching attempts',()=>{
 expect(nixBuild(raw,id).status).toBe('Reproduced')
 expect(nixBuild({...raw,attempts:raw.attempts.slice(0,1)},id).status).toBe('Incomplete')
 expect(()=>nixBuild({...raw,attempts:[raw.attempts[0],raw.attempts[0]]},id)).toThrow()
 for(const key of ['getc','fixtures','nar']){
  const changed=structuredClone(raw)
  changed.attempts[1].hashes[key]='0'.repeat(64)
  expect(nixBuild(changed,id).status).toBe('Mismatch')
 }
})
test('same revision can have independent OCI and Nix results',()=>{
 const builds:Build[]=[nixBuild(raw,id)]
 attachSmoke(builds,smoke)
 attachSmoke(builds,{...smoke,started:'20261219T043421Z'})
 attachSmoke(builds,{...smoke,image:'c'.repeat(64)})
 expect(builds.map(b=>b.tests.length)).toEqual([0,2,1])
 const data={clients:[{key:'getc'}],builds,snap:{tests:[]}}
 const page=renderToStaticMarkup(<ClientPage data={data} client="getc" id={undefined}/>)
 expect(page).toContain('base_fee_before_activation')
 const detail=renderToStaticMarkup(<ClientPage data={data} client="getc" id={builds[0].id}/>)
 expect(detail).toContain(raw.attempts[0].hashes.nar)
 expect(detail).not.toContain('base_fee_before_activation')
})
test('deep routes are scoped to a known client and build',()=>{
 const builds=[nixBuild(raw,id)]
 for(const key of clients)expect(route(clientPath(key))?.client).toBe(key)
 expect(hasBuild(route(buildPath('getc',builds[0].id))!,builds)).toBe(true)
 expect(hasBuild(route(buildPath('netc',builds[0].id))!,builds)).toBe(false)
 expect(route('/clients/missing')).toBeNull()
 expect(route('/clients/getc/builds/a/b')).toBeNull()
})
test('static report includes hashes and the correct smoke but no internal paths',()=>{
 const builds:Build[]=[nixBuild(raw,id)]
 attachSmoke(builds,smoke)
 const html=render({builds,snap:{at:1797656000,groups:[],tests:[]},clients:[]})
 expect(html).toContain('Reproduced')
 expect(html).toContain(raw.attempts[0].hashes.fixtures)
 expect(html).toContain('base_fee_before_activation')
 expect(html).not.toMatch(/\/nix\/store|\/mock|<script|worker.invalid|\/api\//)
 builds[1].tests[0].name='/mock/private.json'
 expect(()=>publicEvidence(builds)).toThrow()
})
test('Nix smoke must match the build and all three hashes, even inside the original OCI',()=>{
 const builds:Build[]=[nixBuild(raw,id)]
 attachSmoke(builds,smoke)
 const h=raw.attempts[0].hashes
 const run={...smoke,buildId:builds[0].id,binary_sha256:h.fixtures,client_sha256:h.getc,output_sha256:h.nar}
 for(const key of ['buildId','binary_sha256','client_sha256','output_sha256']){
   expect(()=>attachSmoke(builds,{...run,[key]:'wrong'})).toThrow()
 }
 attachSmoke(builds,run)
 expect(publicEvidence(builds).map(b=>b.tests.length)).toEqual([1,1])
})
import {latest,readiness} from './readiness'
test('latest-build checklist never borrows CLI or packaging from a different artifact',()=>{
 const b=nixBuild(raw,id)
 const oci:Build={client:'getc',id:'oci-'+image,kind:'Wasp OCI',revision:raw.revision,
   image,checked:true,observed:raw.started-1,status:'CLI passed',tests:[]}
 const rows=[b,oci]
 const h=raw.attempts[0].hashes
 attachSmoke(rows,{...smoke,buildId:b.id,binary_sha256:h.fixtures,client_sha256:h.getc,output_sha256:h.nar})
 expect(readiness(latest(rows,'getc')).states).toEqual(['confirmed','confirmed','pending','pending','confirmed','confirmed'])
 expect(readiness(latest(rows,'netc')).count).toBe(0)
 expect(readiness(oci).count).toBe(2)
 b.tests.push({...b.tests[0],run:'20261220T010000Z',state:'test_failed'})
 expect(readiness(b).states.at(-1)).toBe('failed')
})

test('standalone OCI and CLI require the reproduced build and exact image',()=>{
 const b=nixBuild(raw,id), hashes=raw.attempts[0].hashes
 const probe={image,arg:'--version',exit:0,at:raw.started+1,output:'getc version 1.17.11-etc'}
 const o={schema:1,client:'getc',buildId:b.id,revision:b.revision,hashes,image,manifest:image,archive:image,layer:image,probe}
 for(const bad of [{revision:'0'.repeat(40)},{hashes:{...hashes,nar:image}},{image:'0'.repeat(64)},{archive:'private'}])
  expect(()=>attachOCI([b],{...o,...bad},id)).toThrow()
 expect(b.oci).toBeUndefined()
 attachOCI([b],{...o,probe:{...probe,exit:1}},id)
 expect(readiness(b).states.slice(2,4)).toEqual(['confirmed','failed'])
 attachOCI([b],o,id)
 attachSmoke([b],{...smoke,buildId:b.id,binary_sha256:hashes.fixtures,output_sha256:hashes.nar,client_sha256:hashes.getc})
 expect(readiness(publicEvidence([b])[0]).count).toBe(6)
 const standalone={...smoke,runtime:"standalone",manifest:o.manifest,buildId:b.id,binary_sha256:hashes.fixtures,output_sha256:hashes.nar,client_sha256:hashes.getc}
 expect(()=>attachSmoke([b],{...standalone,image:"0".repeat(64)})).toThrow()
 attachSmoke([b],standalone)
 expect(publicEvidence([b])[0].tests.map(t=>!!t.standalone)).toEqual([false,true])
})

test('client history keeps pending cases on their build and separates reruns',()=>{
 const builds:Build[]=[]
 attachSmoke(builds,smoke)
 const b=builds[0]
 b.observed=raw.started
 b.planned=[smoke.jobs[0].test,smoke.jobs[0].test.replace('base_fee_before_activation','pending')]
 const data={clients:[{key:'getc'}],builds,snap:{tests:[]}}
 const page=()=>renderToStaticMarkup(<ClientPage data={data} client="getc" id={undefined}/>)
 expect(page()).toContain(smoke.jobs[0].test.replace('base_fee_before_activation','pending'))
 expect(readiness(b).states[5]).toBe('review')
 const next={...smoke,started:'20261220T010000Z',jobs:[
  {...smoke.jobs[0],state:'started'},{...smoke.jobs[0],test:smoke.jobs[0].test.replace('base_fee_before_activation','pending'),state:'not_run'}]}
 attachSmoke(builds,next)
 expect(readiness(b).states[5]).toBe('running')
 expect(page()).toContain('Not run')
 expect(page()).toContain('Earlier run')
 expect(page()).not.toContain('Planned smoke tests')
 expect(publicEvidence(builds)[0].tests.at(-1)?.state).toBe('not_run')
})

test('every build shows empty full-suite inventory separately from smoke',()=>{
 const builds=[nixBuild(raw,id)]
 attachSmoke(builds,smoke)
 const data={clients:[{key:'getc'}],builds,snap:{tests:[]}}
 for(const selected of [undefined,builds[0].id]){
  const html=renderToStaticMarkup(<ClientPage data={data} client="getc" id={selected}/>)
  expect(html.split('36,948 expected').length-1).toBe(selected?1:2)
  expect(html.split('18,877 expected').length-1).toBe(selected?1:2)
  expect(html).toContain('wasp / activation')
  expect(html.split('>Blockchain · Spiral to Wasp<').length-1).toBe(selected?1:2)
  expect(html.split('>To do · Later<').length-1).toBe(selected?1:2)
  for(const label of ['devp2p/discv4','devp2p/discv5','devp2p/snap','devp2p/eth','Full and snap sync','Network smoke'])expect(html).toContain(label)
  expect(html.split('>Count pending<').length-1).toBe(selected?2:4)
  expect(html).not.toContain('aria-valuemax="null"')
  for(const n of [74,18803,2,17974,95])expect(html).toContain('aria-valuemax="'+n+'" aria-valuenow="0"')
 }
})

import {testProgress,TestProgress} from './src/Coverage'
import type {Campaign} from './campaign'
test('full inventory counts clean passes independently of smoke and build checks',()=>{
 const run={all:{passed:36886,divergence:62,skipped:0,review:0,failed:0}} as Campaign
 const progress=testProgress(run,"getc")
 expect(progress.expected).toBe(36948-62+18877+207068+2+16+20+2+33+105+4+39+31+25+48+13+1+2+14+34+13+10+7+3+5+6+2+10+1)
 expect(progress.label).toBe('14.01%')
 expect(testProgress().percent).toBe(0)
 const html=renderToStaticMarkup(<TestProgress build={{...nixBuild(raw,id),campaign:run}} client="Getc"/>)
 expect(html).toContain('aria-valuenow="36886"')
 expect(html).toContain('aria-valuemax="263277"')
 expect(html).toContain('14.01% passed')
 expect(html).toContain("Consensus &amp; legacy · Pending · 0 / 207,068")
 expect(html).toContain('aria-valuemax="6"')
 expect(html.match(/<i class=/g)).toHaveLength(6)
})
test('Hive and in-memory protocol passes contribute once to Getc progress',()=>{
 const run={all:{passed:36886},protocols:{eth:33,snap:105},hive:{all:{passed:74,failed:3}}} as Campaign
 expect(testProgress(run,'getc').passed).toBe(36886+138+74)
 expect(testProgress({...run,pairs:{full:true,snap:false}},"getc").passed).toBe(36886+138+74+1)
 expect(testProgress(run,'getc').expected).toBe(testProgress(undefined,'getc').expected)
})

test('readiness cells use the confirmed count independently of test progress',()=>{
 const baseline:Build={kind:'Baseline',id:'baseline-1.0',client:'getc',revision:'1.0',status:'CLI passed',checked:true,tests:[]}
 for(const [build,color] of [[baseline,'#edbb69'],[{...baseline,suites:['TestETCSpecState']},'#cbd684']] as const){
  const html=renderToStaticMarkup(<TestProgress build={build}/>)
  expect(html).toContain('class="preChecks" style="color:'+color+'"')
  expect(html).toContain('0% passed')
 }
})

test('deferred groups stay visible and do not inflate active progress',()=>{
 const run={all:{passed:100},protocols:{eth:33,snap:105},hive:{all:{passed:74}}} as Campaign
 const {groups,expected,passed}=testProgress(run,'getc')
 expect(groups.map(g=>[g.passed,g.expected])).toEqual([[100,36948],[74,18877],[0,207068],[138,446]])
 expect(expected).toBe(263339)
 expect(passed).toBe(312)
})

test('coverage cards use matching group colors and distinguish complete fills',()=>{
 const counts={passed:74,failed:0,divergence:0,review:0,skipped:0}
 const run:Campaign={state:'running',updated:1,all:counts,totals:{'blockchain_tests/SpiralToWaspAt5':counts},topics:{}}
 const b={...nixBuild(raw,id),campaign:run}
 const html=renderToStaticMarkup(<ClientPage data={{clients:[{key:'getc'}],builds:[b],snap:{tests:[]}}} client="getc" id={b.id}/>)
 for(const group of testProgress(run,'getc').groups){
   expect(html).toContain('--group:'+group.color)
 }
 expect(html).toContain('data-complete="true" style="width:100%"')
 expect(html).toContain('data-complete="false" style="width:0%"')
 expect(html.match(/class="suiteList"/g)).toHaveLength(4)
})

import {GetcStorage,SnapControl,hiveCases,networkFailures} from './src/Failures'
import evidence from './src/hive-failures.json'
test('only show reviewed Hive comparisons on the matching campaign and artifact',()=>{
 const hive={state:'finished',all:{failed:32},totals:{'blockchain_tests/Wasp':{failed:32}}}
 const b={client:'getc',kind:'Wasp Nix',id:evidence.buildId,revision:evidence.revision,
  oci:{image:evidence.image,manifest:evidence.manifest},
  campaign:{updated:evidence.updated,hive,pairs:{full:true,snap:false},longPairs:{full:true,snap:true}}} as Build
 expect(renderToStaticMarkup(<GetcStorage build={b}/>)).not.toContain('matched all 62 fixtures')
 expect(renderToStaticMarkup(<GetcStorage build={{...b,campaign:{...b.campaign!,getcFrame:true}}}/>)).toContain('matched all 62 fixtures')
 const cases=hiveCases(b)
 expect(evidence.failures.filter(r=>r.reason==='invalid merkle root')).toHaveLength(21)
 expect(evidence.failures.filter(r=>r.reason==='invalid gas used')).toHaveLength(11)
 expect(new Set(cases.map(c=>c.name)).size).toBe(32)
 for(const c of cases){
  expect(c.expected).toMatch(/^0x[a-f0-9]{64}$/)
  expect(c.actual).toMatch(/^0x[a-f0-9]{64}$/)
  expect(c.expected).not.toBe(c.actual)
 }
 expect(hiveCases({...b,id:'other'})).toHaveLength(0)
 expect(hiveCases({...b,oci:undefined})).toHaveLength(0)
 expect(hiveCases({...b,campaign:{...b.campaign!,updated:0}})).toHaveLength(0)
 expect(networkFailures(b)).toEqual(['6 blocks · SNAP'])
 expect(renderToStaticMarkup(<SnapControl build={b}/>)).not.toContain('When should Getc disable')
 expect(renderToStaticMarkup(<SnapControl build={{...b,campaign:{...b.campaign!,getcPivot:true}}}/>)).toContain('All eight runs')
 expect(renderToStaticMarkup(<SnapControl build={b}/>)).not.toContain('Which SNAP version ran?')
 expect(renderToStaticMarkup(<SnapControl build={{...b,campaign:{...b.campaign!,getcSnapChoice:true}}}/>)).toContain('selected SNAP/1')
 expect(renderToStaticMarkup(<SnapControl build={b}/>)).toContain('SNAP at 64 and 65 blocks')
 expect(renderToStaticMarkup(<SnapControl build={{...b,id:'other'}}/>)).toBe('')
})

import {Coverage} from './src/Coverage'
test('completed differences are distinct from unfinished rows and affected groups come first',()=>{
 const clean={passed:74,failed:0,review:0,divergence:0,skipped:0}
 const mixed={...clean,passed:4,divergence:4}
 const run={state:'running',updated:1,all:mixed,totals:{
  'blockchain_tests/SpiralToWaspAt5':clean,'blockchain_tests/Wasp':mixed
 },topics:{'blockchain_tests/Wasp/phoenix/stSStoreTest':mixed},
 hive:{state:'running',all:{...clean,failed:1},totals:{}}} as Campaign
 const renderCoverage=()=>renderToStaticMarkup(<Coverage build={{...nixBuild(raw,id),campaign:run}}/>)
 const html=renderCoverage()
 expect(html).toMatch(/aria-label="Hive Wasp"[^>]+data-outcome="failed"/)
 expect(html).toContain('4 / 4')
 expect(html.indexOf('aria-label="Hive Wasp"')).toBeLessThan(html.indexOf('aria-label="Native Wasp"'))
 expect(html.indexOf('>Blockchain · Wasp<')).toBeLessThan(html.indexOf('>Blockchain · Spiral to Wasp<'))
 expect(html).toMatch(/data-outcome="passed" title="[^"]+"><span>phoenix \/ stSStoreTest<small>4 known differences/)
 expect(html).toMatch(/data-outcome="passed" title="[^"]+"><span>Blockchain · Spiral to Wasp/)
 mixed.divergence=0
 mixed.failed=4
 expect(renderCoverage()).toMatch(/data-outcome="failed" title="[^"]+"><span>phoenix \/ stSStoreTest/)
 mixed.failed=0
 expect(renderCoverage()).toMatch(/data-outcome="pending" title="[^"]+"><span>phoenix \/ stSStoreTest/)
})

import {ClientFailures} from './src/Failures'
test('one matrix button totals failures without counting known differences',()=>{
 const campaign={all:{failed:0,divergence:62},hive:{all:{failed:32}},pairs:{full:true,snap:false}} as Campaign
 const html=renderToStaticMarkup(<ClientFailures build={{...nixBuild(raw,id),campaign}}/>)
 expect(html.match(/class="failureButton"/g)).toHaveLength(1)
 expect(html).toContain('33 failed')
 expect(html).toContain('Hive Wasp · 32 failed')
 expect(html).toContain('6 blocks · SNAP')
})

test('PoW skips reduce the denominator in both the group and the row',()=>{
 const run={state:"running",all:{passed:0,failed:0,review:0,divergence:0,skipped:0},protocols:{eth:33,snap:105,downloader:39,devp2p:{pass:16,skip:15}}} as Campaign
 const progress=testProgress(run,'getc')
 expect(progress.expected).toBe(testProgress(undefined,'getc').expected-15)
 const html=renderToStaticMarkup(<Coverage build={{...nixBuild(raw,id),campaign:{...run,topics:{},totals:{}}}}/>)
 expect(html).toContain('16 / 16')
 expect(html).toContain('15 skipped')
 expect(html).not.toContain('16 / 31')
})

test('Fukuii clean builds compare the JAR, launcher and NAR independently',()=>{
 const scala={...raw,client:'fukuii',attempts:raw.attempts.map(a=>({...a,hashes:{
  fukuii:a.hashes.getc,launcher:a.hashes.fixtures,nar:a.hashes.nar}}))}
 expect(nixBuild(scala,id).status).toBe('Reproduced')
 scala.attempts[1].hashes.fukuii='7'.repeat(64)
 expect(nixBuild(scala,id).status).toBe('Mismatch')
})

import {attachBenchmark} from './benchmarks'
test('benchmark output is numerical and scoped to the exact image',()=>{
 const b={...nixBuild(raw,id),checked:true,oci:{image,manifest:image,archive:image,layer:image}}
 const path='builds/getc/'+id+'/benchmarks.json'
 const native={cases:10,samples:2,elapsedMs:100,medianMs:50,p95Ms:90,asOf:raw.started+100,log:'private'}
 const r={id:b.id,client:b.client,revision:b.revision,image,builds:[42,43],runs:{native}}
 for(const bad of [{image:'b'.repeat(64)},{runs:{hive:{...native,p95Ms:10}}},{builds:['private',43]},{runs:{other:native}}])
  expect(()=>attachBenchmark([b],{...r,...bad},path)).toThrow()
 attachBenchmark([b],r,path)
 expect(publicEvidence([b])[0].benchmark?.runs.native.cases).toBe(10)
 expect(JSON.stringify(publicEvidence([b]))).not.toContain('private')
})

test('count cross-client pairs once per receiver and preserve the original loopback failure',()=>{
 const run={all:{passed:0},pairs:{full:true,snap:false}} as Campaign
 const paired={...run,cross:{'core-geth':[true,false,true,true]}}
 const a=testProgress(run,'getc'),b=testProgress(paired,'getc')
 expect(b.expected-a.expected).toBe(4)
 expect(b.passed-a.passed).toBe(3)
 expect(networkFailures({campaign:paired} as Build)).toHaveLength(2)
})

test('the receiving build counts each sender once and reports their failures separately',()=>{
 const run={all:{passed:0}} as Campaign
 const cross={'core-geth':[true,false,true,true],fukuii:[true,false,true,true]}
 const campaign={...run,cross}
 const a=testProgress(run,'getc'),b=testProgress(campaign,'getc')
 expect(b.expected-a.expected).toBe(8)
 expect(b.passed-a.passed).toBe(6)
 expect(networkFailures({campaign} as Build)).toEqual(['Receiving from Core-Geth · 6 · SNAP','Receiving from Fukuii · 6 · SNAP'])
})

test('unsupported RetC SNAP directions count as neither failures nor attempts',()=>{
 const run={all:{passed:0}} as Campaign
 const paired={...run,cross:{retc:[true,null,true,null]}}
 const a=testProgress(run,'getc'),b=testProgress(paired,'getc')
 expect(b.expected-a.expected).toBe(2)
 expect(b.passed-a.passed).toBe(2)
 expect(networkFailures({campaign:paired} as Build)).toEqual([])
})

test('Go peer tests contribute once to each qualified build',()=>{
 for(const client of ['getc','core-geth']){
  const run={all:{passed:0}} as Campaign
  const before=testProgress(run,client)
  const after=testProgress({...run,goPeers:{peer:13,msgrate:1,tracker:2}},client)
  expect(after.passed-before.passed).toBe(16)
  expect(after.expected).toBe(before.expected)
 }
})

test('Node record suites add only completed checks to the networking count',()=>{
 for(const client of ['getc','core-geth']){
  const run={all:{passed:0}} as Campaign
  const goRecords={enr:14,enode:client==='getc'?34:32,netutil:client==='getc'?13:11}
  const before=testProgress(run,client)
  const after=testProgress({...run,goRecords},client)
  expect(after.passed-before.passed).toBe(client==='getc'?61:57)
  expect(after.expected).toBe(before.expected)
 }
})

test('Connection tests count once and leave historical networking pending',()=>{
 for(const client of ['getc','core-geth']){
  const run={all:{passed:0}} as Campaign
  const goConnections={dial:client==='getc'?10:7,server:7}
  const before=testProgress(run,client)
  const after=testProgress({...run,goConnections},client)
  expect(after.passed-before.passed).toBe(client==='getc'?17:14)
  expect(after.expected).toBe(before.expected)
  expect(after.groups[3].passed).toBe(goConnections.dial+goConnections.server)
 }
})

test('Adapted ETH/68 checks contribute separately from wire skips',()=>{
 const run={all:{passed:0},protocols:{devp2p:{pass:16,skip:15}}} as Campaign
 const before=testProgress(run,'getc')
 const after=testProgress({...run,getcTx68:{tx68:3}},'getc')
 expect(after.groups[3].passed).toBe(19)
 expect(after.expected).toBe(before.expected)
 expect(after.groups[3].expected).toBe(446-15)
})

import {GenesisSmoke} from './src/Failures'
test('Genesis controls leave the original configuration rejection first',()=>{
 for(const client of ['getc','retc','fukuii','core-geth','netc']){
  const first=client==='getc'?'All forks':client==='retc'?'Empty genesis':null
  const passed=first?5:6
  const build={client,campaign:{genesisSmoke:{passed}}} as Build
  const html=renderToStaticMarkup(<GenesisSmoke build={build}/>)
  expect(html.match(/Hash matched/g)).toHaveLength(passed)
  expect(html.match(/Configuration rejected/g)??[]).toHaveLength(6-passed)
  if(first)expect(html).toContain('<ul><li>'+first+' · Configuration rejected')
 }
})

test('Peer fork IDs count only in networking and retain the planned total',()=>{
 for(const client of ['getc','core-geth']){
  const run={all:{passed:0}} as Campaign
  const before=testProgress(run,client)
  const after=testProgress({...run,goForkId:{forkid:5}},client)
  expect(after.groups[3].passed).toBe(5)
  expect(after.passed-before.passed).toBe(5)
  expect(after.expected).toBe(before.expected)
 }
})

test('Getc wire controls add six independent checks without recounting skips',()=>{
 const run={all:{passed:0},protocols:{devp2p:{pass:16,skip:15}}} as Campaign
 const before=testProgress(run,'getc')
 const after=testProgress({...run,getcWire:{legacy:3,snap2:3}},'getc')
 expect(after.passed-before.passed).toBe(6)
 expect(after.groups[3].expected).toBe(446-15)
 expect(after.expected).toBe(before.expected)
})

test('Getc transaction delivery adds twelve distinct checks',()=>{
 const run={all:{passed:0},getcDelivery:{webtx:2,txtracker:10}} as Campaign
 const group=testProgress(run,'getc').groups[3]
 expect([group.passed,group.expected]).toEqual([12,446])
})

test('Getc local pool checks leave wire totals unchanged',()=>{
 const run={state:"finished",updated:1,all:{passed:0,failed:0,review:0,divergence:0,skipped:0},topics:{},totals:{}} as Campaign
 const extra={...run,getcAdmission:{txpool:6,legacypool:44,txorder:3,locals:3}}
 expect(testProgress(extra,'getc')).toEqual(testProgress(run,'getc'))
 const html=renderToStaticMarkup(<Coverage build={{...nixBuild(raw,id),campaign:extra}}/>)
 expect(html).toContain('56 supplemental checks')
 expect(html).toContain('Local submission and journal')
})

test('Mixed relay counts once and preserves upstream wire skips',()=>{
 const run={all:{passed:0},protocols:{devp2p:{pass:16,skip:15}},getcRelay:true} as Campaign
 const group=testProgress(run,'getc').groups[3]
 expect([group.passed,group.expected]).toEqual([17,446-15])
})

import {legacyProgress} from './campaign'
test('legacy checkpoints exclude unsupported cases and private evidence',()=>{
 const legacy=legacyProgress({state:'running',updated:1,counts:{passed:12,failed:1,unsupported:2},log:'private'})
 expect(JSON.stringify(legacy)).not.toContain('private')
 expect(()=>legacyProgress({...legacy,state:'finished'})).toThrow()
 expect(()=>legacyProgress({...legacy,counts:{passed:-1}})).toThrow()
 const run={state:'finished',updated:1,all:{passed:0,failed:0,review:0,divergence:0,skipped:0},topics:{},totals:{},legacy} as Campaign
 const html=renderToStaticMarkup(<Coverage build={{...nixBuild(raw,id),campaign:run}}/>)
 expect(html).toContain('12 / 111,981')
 expect(html).toContain('1 failed')
})

test('completed suites show only confirmed failures as a negative count',()=>{
 const totals={passed:1136,failed:2,review:1,unsupported:3}
 const run={state:'finished',updated:1,all:{passed:0,failed:0,review:0,divergence:0,skipped:0},topics:{},totals:{},
   upstream:{state:'finished',counts:totals,updated:1}} as Campaign
 const html=()=>renderToStaticMarkup(<Coverage build={{...nixBuild(raw,id),campaign:run}}/>)
 expect(html()).toContain('1,136 / 1,139')
 expect(html()).toContain('title="2 failed">-2</b>')
 expect(html()).not.toContain('>-3</b>')
 totals.passed--
 run.upstream!.state='running'
 expect(html()).not.toContain('>-2</b>')
})

import {utilization} from './benchmarks'
import {latestRuns} from './src/Benchmarks'
test('benchmark route publishes only validated aggregates and selects latest per workload',()=>{
 expect(route('/benchmarks')).toEqual({page:'benchmarks'})
 const sample={cases:25,elapsedMs:8000,samples:2,cpuPct:49.9,peakRamPct:8,sampledMs:6000,boot:'private'}
 expect(JSON.stringify(utilization(sample,25))).not.toContain('private')
 for(const change of [{cpuPct:101},{samples:-1},{peakRamPct:'bad'},{cases:26},{sampledMs:9000}])
   expect(()=>utilization({...sample,...change},25)).toThrow()
 const b=nixBuild(raw,id)
 const rows=latestRuns([2,1].map(asOf=>({...b,benchmark:{builds:[1,2],runs:{hive:{asOf,cases:20,samples:2,elapsedMs:20,medianMs:10,p95Ms:10}}}})))
 expect(rows.map(r=>r.asOf)).toEqual([2])
})

import {BenchmarkPage} from './src/Benchmarks'
test('benchmark plot separates timing and absent resource samples',()=>{
 const build={...nixBuild(raw,id),benchmark:{builds:[1,2],runs:{hive:{asOf:1,cases:20,samples:2,elapsedMs:20,medianMs:10,p95Ms:10}}}}
 const html=renderToStaticMarkup(<BenchmarkPage builds={[build]}/>)
 expect(html).toContain('data-series="getc"')
 expect(html).toContain('data-work="hive"')
 expect(html).not.toContain('data-busy=')
 expect(html).not.toContain("<select")
})

test('client legend and bars keep the same order independent of throughput',()=>{
 const order=['betc','core-geth','fukuii','getc','netc','retc']
 const builds=order.map((client,i)=>({...nixBuild(raw,id),client,benchmark:{builds:[1,2],runs:{hive:{asOf:1,cases:i+1,samples:1,elapsedMs:1000,medianMs:1000,p95Ms:1000}}}})).reverse()
 const html=renderToStaticMarkup(<BenchmarkPage builds={builds}/>)
 for(const key of ['series','client'])expect([...html.matchAll(new RegExp('data-'+key+'="([^"]+)"','g'))].map(m=>m[1])).toEqual(order)
 expect(html).toContain('data-measure="speed"')
})

test('Betc baseline explains why Wasp tests have not run',()=>{
 const build:Build={kind:'Baseline',client:'betc',revision:'26.6.1',id:'baseline-26.6.1',status:'CLI passed',tests:[]}
 expect(renderToStaticMarkup(<TestProgress build={build}/>)).toContain('Wasp not supported yet')
 const data={clients:[{key:'betc'}],builds:[build],snap:{tests:[]}}
 expect(renderToStaticMarkup(<ClientPage data={data} client="betc" id={undefined}/>)).toContain('no Wasp tests have run')
})
