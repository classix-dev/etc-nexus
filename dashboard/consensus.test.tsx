import {expect,test} from 'bun:test'
import React from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {breakdown,ConsensusRows,ScopeNote} from './src/Consensus'
import type {Build} from './builds'
import {inventories,legacyProgress} from './campaign'

function build(client:'retc'|'fukuii'):Build{
 const classic=client==='retc'
 const counts=classic?[[3291,340],[3216,114],[75,226]]:[[59516,1689],[32079,413],[106030,5953],[918,224]]
 const campaign=Object.fromEntries(counts.map(([passed,review],i)=>{
  const [key,,total]=inventories[i]
  return [key,legacyProgress({state:'partial',updated:1,counts:{passed,review}},total)]
 }))
 return {kind:'Wasp Nix',client,id:classic?'nix-20261219T095630Z':'nix-20261219T080623Z',
  revision:classic?'00edc104fcc88f2d4ab3f5e0ec5737f51ef330c5':'88fc5483737d23ad61dca233cb3b272102f6568d',
  oci:{image:classic?'05a4a774a8d6d930babf2e7f4b18c1269f08ba9e81a80dc1590684e4d51a0d79':'701e03964b1df5deec4d01884086cd9a2626d249812f02f3cc2976c04267a0d9'},
  campaign} as Build
}

test('historical scope distinguishes executed reviews and unsupported inputs from a queue',()=>{
 const retc=build('retc'),fukuii=build('fukuii')
 expect(breakdown(retc).totals).toEqual({total:207068,ran:7262,passed:6582,review:680,failed:0,unsupported:199806,pending:0})
 expect(breakdown(fukuii).totals).toEqual({total:207068,ran:206822,passed:198543,review:8279,failed:0,unsupported:246,pending:0})
 expect(breakdown(retc).rows.find(r=>r.key==='upstream')?.state).toBe('Unsupported')
 for(const b of [retc,fukuii]){
   const html=renderToStaticMarkup(<><ScopeNote build={b}/><ConsensusRows build={b}/></>)
   expect(html).toContain('for review')
   expect(html).not.toContain('class="misses"')
   expect(html).not.toContain('data-coverage="Pending"')
   for(const row of breakdown(b).rows)expect(row.ran+row.pending+row.unsupported).toBe(row.total)
 }
})

test('an older build or drift in the proof cannot inherit the scope note',()=>{
 const b=build('retc')
 for(const change of [{id:'old'},{revision:'changed'},{oci:undefined},{campaign:undefined}]){
   expect(breakdown({...b,...change}).note).toBeUndefined()
   expect(breakdown({...b,...change}).totals.pending).toBeGreaterThan(0)
 }
 b.campaign!.legacy!.counts.review--
 expect(breakdown(b).note).toBeUndefined()
 expect(breakdown(b).rows.find(r=>r.key==='upstream')?.state).toBe('Pending')
})

test('the full inventory stays visible and an unsupported entry is never a failure',()=>{
 const b=build('fukuii')
 b.campaign!.upstream=legacyProgress({state:'finished',updated:2,counts:{passed:566,failed:5,unsupported:571}},1142)
 const row=breakdown(b).rows[0]
 expect([row.key,row.total,row.ran,row.unsupported,row.failed]).toEqual(['upstream',1142,571,571,5])
 const html=renderToStaticMarkup(<ConsensusRows build={b}/>)
 expect(html).toContain('571 / 1,142 run')
 expect(html).toContain('571 unsupported')
 expect(html).toContain('title="5 failed">-5</b>')
 expect(html).not.toContain('>-576</b>')
})

test('Fukuii explains shared seals only when both reconciled totals match',()=>{
 const b=build('fukuii')
 expect(breakdown(b).note).toContain('103 Ethash fixtures passed')
 for(const key of ['constantinople','consensus-etc'] as const){
   expect(breakdown(b).rows.find(r=>r.key===key)?.unsupported).toBe(123)
 }
 b.campaign!.constantinople!.counts.passed-=103
 expect(breakdown(b).note).toBeUndefined()
 expect(breakdown(b).totals.pending).toBeGreaterThan(0)
})
