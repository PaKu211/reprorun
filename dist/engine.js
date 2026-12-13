'use strict';
const RR = (()=>{
const agents=['A','B'], list=fn=>agents.map(fn), each=fn=>Object.fromEntries(list(a=>[a,fn(a)]))
const ids=Array.from({length:25},(_,i)=>'T'+String(i+1).padStart(2,'0'))
function sample(mode='baseline'){
 const manifest={tasks:ids.slice(),dataset:'support-v1',grader:'resolution-v1',seconds:30,attempts:1}
 const summary=[],events=[]
 for(const agent of agents) for(const [i,task_id] of ids.entries()){
   const status=agent==='B'?(i<21?'pass':'fail'):i<19?'pass':i===19?'fail':'timeout'
   const row={agent,task_id,status}
   if(status!=='timeout')summary.push(row)
   if(mode==='missing'&&status==='timeout')continue
   events.push({...row,event_id:agent+'-'+task_id})
 }
 if(mode==='conflict')events[0].status='fail'
 return {manifest,summary,events}
}
function check(ok,msg){if(!ok)throw Error(msg)}
function audit(input){
 try{
 const {manifest:m,summary,events}=input, tasks=m.tasks
 const valid=x=>typeof x==='string'&&/^[a-zA-Z0-9_.-]{1,90}$/.test(x)
 check(Array.isArray(tasks)&&tasks.length>0&&tasks.length<=2000&&tasks.every(valid)&&new Set(tasks).size===tasks.length,'Expected 1–2000 unique task IDs.')
 check(m.attempts===1&&valid(m.dataset)&&valid(m.grader)&&Number.isInteger(m.seconds)&&m.seconds>0,'Use a shared dataset, grader, positive integer time limit and one attempt.')
 const set=new Set(tasks),seen=new Set(),n=tasks.length
 const index=(rows,isEvent)=>{
   check(Array.isArray(rows)&&rows.length<=2*n,'Invalid number of rows.')
   const out=each(()=>new Map())
   for(const r of rows){
     check(agents.includes(r.agent)&&set.has(r.task_id)&&['pass','fail','timeout'].includes(r.status),'Unknown task, agent or outcome.')
     const k=r.agent+'/'+r.task_id
     check(!out[r.agent].has(r.task_id),'Duplicate result for '+k)
     if(isEvent){
       check(valid(r.event_id)&&!seen.has(r.event_id),'Invalid or repeated evidence ID for '+k)
       seen.add(r.event_id)
     }
     out[r.agent].set(r.task_id,r)
   }
   return out
 }
 const s=index(summary,false),e=index(events,true)
 const rows=tasks.map(id=>({id,...each(a=>{
   const report=s[a].get(id),ev=e[a].get(id)
   check(!ev||!report||ev.status===report.status,'Report and event disagree on '+a+'/'+id)
   return {reported:report?.status||null,status:ev?.status||'missing',event:ev?.event_id||null}
 })}))
 const scores=each(a=>{
   const pick=fn=>rows.filter(r=>fn(r[a])).map(r=>r.id)
   const submitted=pick(x=>['pass','fail'].includes(x.reported)).length
   const hits=pick(x=>x.reported==='pass').length
   const pass=pick(x=>x.status==='pass').length
   const missing=pick(x=>x.status==='missing'),omitted=pick(x=>!x.reported)
   return {n,hits,submitted,pass,missing,omitted,fail:pick(x=>x.status==='fail').length,
     timeout:pick(x=>x.status==='timeout').length,claim:submitted?hits/submitted:null,
     low:pass/n,high:(pass+missing.length)/n}
 })
 const {A,B}=scores
 const verdict=A.missing.length+B.missing.length?'INCOMPLETE':A.pass===B.pass?'TIE':A.pass>B.pass?'A':'B'
 return {verdict,scores,rows,manifest:m}
 }catch(err){return {verdict:'INVALID',error:err.message}}
}
function tool(name,input,query={}){
 const result=audit(input)
 if(result.error)return result
 if(name==='compare_reports')return each(a=>{const {hits,submitted,claim,omitted}=result.scores[a];return {hits,submitted,claim,omitted}})
 if(name==='lookup_events'){
   const {agent,task_ids}=query
   check(agents.includes(agent)&&Array.isArray(task_ids)&&task_ids.every(t=>input.manifest.tasks.includes(t)),'Invalid evidence request')
   return result.rows.filter(r=>task_ids.includes(r.id)).map(r=>({task:r.id,...r[agent]}))
 }
 if(name==='audit_release'){const {verdict,scores}=result;return {verdict,scores}}
 throw Error('Unknown tool')
}
function run(input){
 const trace=[]
 function call(name,args={}){
   const output=tool(name,input,args)
   trace.push({name,args,output})
   return output
 }
 const comparison=call('compare_reports')
 if(!comparison.error)for(const a of agents)if(comparison[a].omitted.length)call('lookup_events',{agent:a,task_ids:comparison[a].omitted})
 call('audit_release')
 return {...audit(input),trace}
}
// Restricted CSV: exactly these columns, plain tokens only, no embedded comma/newline.
function csv(str,events=false){
 const fields=['agent','task_id','status',...(events?['event_id']:[])]
 const [header,...lines]=str.trim().split(/\r?\n/)
 check(header===fields.join(','),'Expected '+fields.join(','))
 return lines.map(line=>{const v=line.split(',');check(v.length===fields.length,'Invalid CSV column count');return Object.fromEntries(fields.map((k,i)=>[k,v[i]]))})
}
return {sample,run,audit,tool,csv}
})()
if(typeof module!=='undefined')module.exports=RR
