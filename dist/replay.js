// Two local classifiers trained on the same disjoint support examples.
function replay(dataOnly=false){
 const train={
 Billing:'refund a payment | card charged twice | wrong invoice total | cancel my subscription | incorrect tax on bill | duplicate payment receipt | change card details',
 Access:'login problem | reset my password | email verification code | lost phone account access | authentication failed | cannot sign in | locked account',
 Shipping:'track a package | missing delivery | wrong shipping address | late parcel | order shipping delay | courier lost box | damaged delivery'
 }
 const tests={
 Billing:['charged twice for delivery','wrong tax on invoice','payment failed','duplicate subscription','refund after shipping delay','wrong card','cancel order and refund','change my payment details','receipt for my order'],
 Access:['cannot login','reset authentication','lost verification code','account locked after payment','change email','access problem','forgot my password','sign in failed'],
 Shipping:['track my order','box damaged','courier delay','parcel missing','shipping address incorrect','delivery to wrong address','late package','lost order']
 }
 if(dataOnly)return {train,tests}
 const tokens=s=>s.toLowerCase().match(/[a-z]+/g).filter(t=>!['a','my','on','in'].includes(t))
 const labels=Object.keys(train),examples=labels.flatMap(label=>train[label].split(' | ').map(s=>({label,words:tokens(s)})))
 const dict=new Set(examples.flatMap(x=>x.words))
 const groups=labels.map(label=>examples.filter(x=>x.label===label).flatMap(x=>x.words))
 const max=(items,f)=>items.reduce((x,y)=>f(y)>f(x)?y:x)
 const predict=s=>{
   const t=tokens(s).filter(w=>dict.has(w))
   const near=max(examples,x=>x.words.filter(w=>t.includes(w)).length/Math.sqrt(x.words.length)).label
   const bayes=max(labels,l=>{const g=groups[labels.indexOf(l)];return t.reduce((total,w)=>total+Math.log((1+g.filter(x=>x===w).length)/(g.length+dict.size)),0)})
   return [near,bayes]
 }
 const manifest={dataset:'routing-v1',grader:'exact-category-v1',tasks:[],seconds:30,attempts:1}
 const summary=[],events=[],predictions=[]
 for(const [gold,texts] of Object.entries(tests))for(const text of texts){
   const task_id='Q'+String(manifest.tasks.length+1).padStart(2,'0')
   manifest.tasks.push(task_id)
   const start=performance.now(),[A,B]=predict(text),timeout=performance.now()-start>30000
   predictions.push({task_id,text,gold,A,B})
   for(const agent of ['A','B']){
     const row={agent,task_id,status:timeout?'timeout':({A,B})[agent]===gold?'pass':'fail'}
     events.push({...row,event_id:'local-'+agent+task_id});summary.push(row)
   }
 }
 return {manifest,events,summary,predictions}
}
if(typeof module!=='undefined')module.exports=replay

// Compare the archived cloud run with freshly computed local predictions.
function checkProof(proof,local){
 const same=(left,right)=>JSON.stringify(left)===JSON.stringify(right)
 if(proof.runner!=='Sandcovery'||proof.verifier!=='BoxLite'||proof.verification!=='MATCH'||proof.simulated_fault!==false)return false
 const remote=proof.benchmark
 if(!same(remote.predictions,local.predictions)||!same(remote.manifest,local.manifest)||!same(remote.summary,local.summary))return false
 if(remote.events.length!==local.events.length||remote.events.some((r,i)=>['task_id','agent','status'].some(k=>r[k]!==local.events[i][k])))return false
 return ['A','B'].every(a=>same(proof.mismatches[a],local.predictions.filter(r=>r[a]!==r.gold).map(r=>r.task_id)))
}
if(typeof module!=='undefined')module.exports.checkProof=checkProof
