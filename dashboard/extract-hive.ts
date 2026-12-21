// Offline review tool. Print only verified suite identifiers and hash pairs.
import {join,dirname} from 'node:path'
import {strict as assert} from 'node:assert'
import {createHash} from 'node:crypto'

const root=process.argv[2]
const read=(file:string)=>Bun.file(join(root,file)).json()
const identity=await read('identity.json')
const integration=await read('integration-summary.json')
const summary=await read('summary.json')
const {buildId,revision,image,manifest}=identity
for(const k of ['buildId','revision','image','manifest','client_sha256','output_sha256','binary_sha256','index']){
 assert.equal(integration[k],identity[k])
 assert.equal(summary[k],identity[k])
}
assert.equal(identity.client,'getc')
assert.equal(integration.hive.state,'finished')
assert.match(buildId,/^nix-\d{8}T\d{6}Z$/)
assert.match(revision,/^[a-f0-9]{40}$/)
for(const value of [image,manifest])assert.match(value,/^[a-f0-9]{64}$/)
assert(Number.isSafeInteger(summary.updated))
const failures=[]
const seen=new Set()
for(const file of new Bun.Glob('hive/**/result.json').scanSync(root)){
 const shard=await read(file)
 const failed=shard.cases.filter(c=>c.state==='failed')
 if(!failed.length)continue
 assert.equal(failed.length,shard.counts.failed)
 assert.equal(shard.exit,0)
 assert.equal(shard.runner.revision,revision)
 for(const k of ['buildId','image','manifest','client_sha256','output_sha256','binary_sha256'])assert.equal(shard[k],identity[k])
 if(shard.boot!==identity.boot||shard.seal&&shard.seal!==identity.seal){
  assert.match(shard.seal,/^[a-f0-9]{64}$/)
  const probe=await read('recovery/'+shard.seal+'/probe.json')
  assert.equal(probe.exit,0)
  for(const k of ['boot','seal','image','manifest','buildId'])assert.equal(probe[k],shard[k])
 }
 assert.match(shard.log,/^\d+\.log\.gz$/)
 const bytes=await Bun.file(join(root,dirname(file),shard.log)).bytes()
 assert.equal(createHash('sha256').update(bytes).digest('hex'),shard.logSha256)
 const results=new TextDecoder().decode(Bun.gunzipSync(bytes)).split('\n').filter(s=>s.startsWith('RESULT ')).map(s=>JSON.parse(s.slice(7)))
 for(const c of failed){
  assert.equal(c.category,'blockchain_tests/Wasp')
  const [row,...duplicates]=results.filter(r=>r.name===c.selector+'/getc')
  assert(row?.ready&&!row.pass&&!duplicates.length)
  const hashes=/^last block hash mismatch:\n +want (0x[a-f0-9]{64})\n +got (0x[a-f0-9]{64})\n/.exec(row.details)
  assert(hashes&&hashes[1]!==hashes[2])
  const name=c.selector.split('/').at(-1)
  assert.match(name,/^[A-Za-z0-9_]+\.py::test_[a-zA-Z0-9_]+\[fork_Wasp-[a-zA-Z0-9_-]+\]$/)
  assert(!seen.has(name))
  seen.add(name)
  failures.push({name,expected:hashes[1],actual:hashes[2]})
 }
}
assert.equal(failures.length,integration.hive.totals['blockchain_tests/Wasp'].failed)
console.log(JSON.stringify({buildId,revision,image,manifest,updated:summary.updated,failures:failures.sort((a,b)=>a.name.localeCompare(b.name))},null,2))
