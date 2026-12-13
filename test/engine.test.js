const test=require('node:test'),assert=require('node:assert/strict')
const R=require('../dist/engine'),invoke=require('../cli')
test('omissions change winner',()=>{
 const {scores,verdict,trace}=R.run(R.sample())
 assert.equal(verdict,'B')
 assert.deepEqual([scores.A.claim,scores.A.low,scores.B.low],[.95,.76,.84])
 assert.deepEqual(trace[1].args.task_ids,['T21','T22','T23','T24','T25'])
})
test('missing evidence withholds choice',()=>{
 const {verdict,scores}=R.audit(R.sample('missing'))
 assert.equal(verdict,'INCOMPLETE')
 assert.deepEqual([scores.A.low,scores.A.high],[.76,.96])
})
test('three new passes move A ahead',()=>{
 const data=R.sample()
 data.events.slice(20,23).forEach(r=>{r.status='pass';data.summary.push({...r})})
 assert.equal(R.audit(data).verdict,'A')
 assert.equal(R.audit(data).scores.A.low,.88)
})
test('all timeouts have no reported rate',()=>{
 const x=R.sample()
 x.summary=x.summary.filter(r=>r.agent==='B')
 x.events.filter(r=>r.agent==='A').forEach(r=>r.status='timeout')
 const {scores}=R.audit(x)
 assert.deepEqual([scores.A.claim,scores.A.low],[null,0])
})
test('local ML reproduces a tie with different errors',()=>{
 const a=invoke({source:'live'}).result
 assert.equal(a.verdict,'TIE')
 assert.equal(a.scores.A.pass,23)
 assert.deepEqual(a.rows.filter(r=>r.A.status!==r.B.status).map(r=>r.id),['Q09','Q14'])
})
for(const [name,change] of Object.entries({
 conflict:d=>d.events[0].status='fail',
 unknown:d=>d.events[0].task_id='T26',
 duplicate:d=>d.events[0].task_id='T02',
 badId:d=>d.events[0].event_id='A-T02',
 badAgent:d=>d.events[1].agent='C',
 badStatus:d=>d.events[2].status='ok',
 attempts:d=>d.manifest.attempts=3,
 missingManifest:d=>delete d.manifest,
 duplicateTask:d=>d.manifest.tasks.push('T01'),
 unsafeId:d=>d.manifest.tasks[0]='<input>'
})){
 test('reject '+name,()=>{const d=R.sample();change(d);assert.equal(R.run(d).verdict,'INVALID')})
}
test('exported examples reproduce the same results',()=>{
 assert.deepEqual(invoke({source:'files'}).result,R.run(R.sample()))
})
test('reject a changed input digest',()=>{
 assert.throws(()=>invoke({expected:'changed'}),/changed/)
})
test('real session stays reproducible',()=>{
 for(const {args,response,tool} of require('../dist/agent-session.json').trace){
  assert.deepEqual(invoke({source:'files',name:tool,args,expected:args.digest}),response)
 }
})
test('bad CSV',()=>assert.throws(()=>R.csv('wrong,header')))
test('no winner with even one unlogged event',()=>{
 const a=R.sample();a.events.shift()
 assert.equal(R.run(a).verdict,'INCOMPLETE')
})
test('reproduce recorded Sandcovery and BoxLite results',()=>{
 const replay=require('../dist/replay'),proof=structuredClone(require('../dist/cloud-run.json'))
 assert.equal(replay.checkProof(proof,replay()),true)
 proof.benchmark.predictions[0].A='invalid'
 assert.equal(replay.checkProof(proof,replay()),false)
})
test('reject disagreement in verifier results',()=>{
 const replay=require('../dist/replay'),proof=structuredClone(require('../dist/cloud-run.json'))
 proof.mismatches.B.pop()
 assert.equal(replay.checkProof(proof,replay()),false)
})
