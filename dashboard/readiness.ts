import type {Build} from './builds'

export const stages = ['Nix', 'Rebuild', 'OCI', 'CLI', 'Runner', 'Smoke'] as const
export const descriptions = [
  'Nix build completed', 'Two clean builds matched', 'Packaged as an OCI image',
  'CLI probe passed', 'Native fixture runner confirmed', 'Latest smoke run passed'
]
export type State = 'confirmed'|'pending'|'failed'|'running'|'review'
export function orderedBuilds(builds:Build[], client:string) {
  const at=(b:Build)=>b.started??b.observed??0
  return builds.filter(b=>b.client===client).sort((a,b)=>at(b)-at(a)
    ||Number(b.kind!=='Baseline')-Number(a.kind!=='Baseline')||b.id.localeCompare(a.id))
}

export function latest(builds:Build[], client:string) {
  return orderedBuilds(builds,client)[0]
}

export function readiness(b?:Build) {
  const yes=(ok:unknown):State=>ok?'confirmed':'pending'
  const nix=b?.kind==='Wasp Nix'
  const tests=b?.tests??[]
  const newest=tests.reduce((t,r)=>r.run>t?r.run:t,'')
  const rows=tests.filter(t=>t.run===newest)
  const passed=rows.filter(t=>t.state==='passed').length
  const smoke:State = !rows.length||rows.every(t=>t.state==='not_run')?'pending':rows.some(t=>t.state==='test_failed')?'failed':
    rows.some(t=>t.state==='started')?'running':rows.some(t=>t.state!=='passed')?'review':
    b?.planned?.some(name=>!rows.some(t=>t.name===name))?'review':'confirmed'
  const states:State[]=[
    nix && !b.attempts?.length && b.status==='Failed'?'failed':
      nix && !b.attempts?.length && b.status==='Building'?'running':yes(nix&&b.attempts?.length),
    !nix?'pending':b.status==='Building'?'running':b.status==='Mismatch'?'failed':
      b.status==='Reproduced'?'confirmed':b.attempts?.length?'review':'pending',
    yes(nix?b.oci:b?.image||b?.checked),
    nix&&b.oci&&b.checked===false?'failed':yes(b?.checked&&(!nix||b.oci)),
    yes(b?.suites?.length||tests.some(t=>['passed','test_failed','skipped'].includes(t.state))),smoke
  ]
  const count=states.filter(s=>s==='confirmed').length
  return {states,count,passed,total:rows.length}
}
