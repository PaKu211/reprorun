'use strict';
const $=s=>document.querySelector(s), main=$('#workspace'),dialog=$('dialog')
const esc=x=>String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c])
const pct=x=>x==null?'—':Number((x*100).toFixed(2))+'%'
const fmt=x=>x.missing.length?pct(x.low)+'–'+pct(x.high):pct(x.low)
const pre=x=>'<pre>'+esc(JSON.stringify(x,null,2))+'</pre>'
const names={baseline:'Recorded timeouts',missing:'Missing logs',conflict:'Conflicting data',live:'Local model run',custom:'Imported data'}
let mode='baseline',input=RR.sample(),audit=RR.run(input),view='audit',review=null,custom,local,filter='all',timer
function modal(s){$('#details').innerHTML=s;dialog.showModal();dialog.scrollTop=0}
function notice(s){clearTimeout(timer);$('#notice').textContent=s;timer=setTimeout(()=>$('#notice').textContent='',3500)}
function download(name,content){
 const url=URL.createObjectURL(new Blob([content],{type:name.endsWith('csv')?'text/csv':'application/json'}))
 const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),3000)
}
function load(which){
 mode=which;input=mode==='custom'?custom:mode==='live'?local:RR.sample(mode)
 audit=RR.run(input);review=null;filter='all';view='audit';render()
}
function label(a){return mode==='live'?(a==='A'?'Nearest example':'Naive Bayes'):'Agent '+a}
const badge=(status)=>`<span class="tag ${{pass:'good',fail:'bad',timeout:'orange'}[status]||''}">${status||'Omitted'}</span>`
function title(h,sub,btns=''){
 return `<div class="row head"><div><div class="eyebrow">${mode==='custom'?'IMPORTED RUN':mode==='live'?'LOCAL EXPERIMENT · SYNTHETIC':'SUPPORT DESK · SYNTHETIC DEMO'}</div><h1>${h}</h1><p>${sub}</p></div><div class="actions">${btns}</div></div>`
}
function score(a){
 const x=audit.scores[a],show=x.claim!==null&&(x.claim!==x.low||x.missing.length)
 return `<div class="scoreline ${a}line"><div class="row"><div class="row"><b class="avatar ${a}">${a}</b><h3>${label(a)}</h3></div>
 <div class="row">${show?`<span class="old" title="Reported score">${pct(x.claim)}</span>`:''}<div class="big">${fmt(x)}</div></div></div>
 <div class="matrix" style="grid-template-columns:repeat(${Math.min(25,x.n)},1fr)">${audit.rows.map((r,i)=>`<button class="cell ${r[a].status}" title="${r.id} · ${r[a].status}" aria-label="${a} ${r.id} ${r[a].status}" data-task="${i}"></button>`).join('')}</div>
 <div class="row small"><span>${x.pass} passed · ${x.fail} failed${x.timeout?' · '+x.timeout+' timed out':''}${x.missing.length?' · '+x.missing.length+' missing':''}</span><span>Reported ${x.hits}/${x.submitted} · ${pct(x.claim)}</span></div></div>`
}
function decision(){
 const v=audit.verdict,{A,B}=audit.scores
 const choose=['A','B'].includes(v),gap=Math.abs(A.pass-B.pass)
 const headline=choose?label(v)+' leads':v==='TIE'?'Scores tied':'Hold release'
 const desc=choose?`${label(v)} passed ${gap} more ${gap===1?'task':'tasks'} under the same ${A.n}-task rule. The margin is ${Number((gap/A.n*100).toFixed(3))} percentage ${gap/A.n===0.01?'point':'points'} on this run.`:v==='TIE'?`Both passed ${A.pass} of ${A.n} tasks. Inspect the individual failures before making a choice.`:`${A.missing.length+B.missing.length} outcomes lack event records. The ranges show every possible score. Resolve missing evidence before comparing.`
 return `<aside class="side panel"><div class="eyebrow">RELEASE REVIEW</div><h2>${headline}</h2><p>${desc}</p>
 <div class="bottom">${review?`<small>Review recorded · ${review.decision}</small><button data-act="edit">Revise decision</button>`:choose?`<button data-act="accept">Recommend ${v}</button><button class="secondary" data-act="hold">Hold for review</button>`:`<button data-act="inspect">Review evidence</button><button class="secondary" data-act="hold">Record hold</button>`}</div></aside>`
}
function panel(){
 const controls=`<select aria-label="Choose a scenario" id="scenario">${Object.entries(names).filter(([id])=>id==='live'?local:id==='custom'?custom:true).map(([id,name])=>`<option ${mode===id?'selected':''} value="${id}">${name}</option>`).join('')}</select><button class="primary" data-act="export">Export audit</button>`
 const head=title('Release audit',mode==='live'?'Two local classifiers trained on 21 examples and tested on 25 new tickets.':'Which agent should handle the next release?',controls)
 if(audit.error)return head+`<div class="panel mainpanel"><span class="tag bad">Invalid data</span><h2 class="gap">Comparison blocked</h2><p>${esc(audit.error)}. Correct the input and run the audit again.</p><button class="gap" data-act="reset">Reset demo</button></div>`
 const m=audit.manifest,{A,B}=audit.scores
 const omitted=A.omitted.length+B.omitted.length,unknown=A.missing.length+B.missing.length
 const intro=unknown?'Evidence needed':omitted?`${omitted} outcomes left out of the reports`:mode==='live'?'Predictions ready':'Full coverage'
 return head+`<div class="grid"><section class="panel mainpanel"><div class="row"><h2>Task outcomes</h2><div class="legend">${['pass','fail','timeout','missing'].map(k=>`<span><i class="dot ${k}"></i>${k[0].toUpperCase()+k.slice(1)}</span>`).join('')}</div></div>
 ${score('A')}${score('B')}<div class="row rule"><span>${m.tasks.length} tasks · ${m.seconds}s limit · 1 attempt</span><button class="link" data-act="inspect">View all evidence</button></div></section>${decision()}</div>
 <div class="panel strip row"><div><h3>${intro}</h3><p>${mode==='baseline'?'Agent A reported 19 of 20. Five timeouts bring its release score to 19 of 25.':mode==='missing'?'Agent A could pass 19 to 24 of 25 tasks. Missing logs do not prove a timeout.':mode==='live'?'Open each ticket to compare both predictions against the target category.':'The release rule counts every assigned task, including recorded timeouts.'}</p></div>
 ${mode==='baseline'?'<button data-act="missing">Hide five logs</button>':mode==='missing'?'<button data-act="reset">Restore logs</button>':'<button data-act="inspect">Inspect tasks</button>'}</div>
 <details class="panel trace"><summary>Tool trace <span>${audit.trace.length} calls · Local rules engine</span></summary>${audit.trace.map(t=>`<details class="gap"><summary>${t.name}${t.args.agent?' · '+t.args.agent+' · '+t.args.task_ids.length+' IDs':''}</summary>${pre(t)}</details>`).join('')}</details>
 <div class="row strip panel"><div><h3>Run a fresh benchmark</h3><p>Train and score two ticket classifiers in your browser. No API key required.</p></div><button data-act="replay" class="primary">Run experiment</button></div>`
}
function evidence(){
 if(audit.error)return panel()
 const count=audit.rows.filter(issue).length
 return title('Evidence ledger',names[mode]+' · '+audit.rows.length+' tasks',`<button data-act="filter">${filter==='all'?'Exceptions ('+count+')':'Show all tasks'}</button><button class="primary" data-act="back">Back to audit</button>`)+
 `<section class="panel mainpanel"><h2>${filter==='all'?'All outcomes':'Failures, timeouts and gaps'}</h2><div class="scroll"><table><thead><tr><th>Task</th><th>A reported</th><th>A event</th><th>B reported</th><th>B event</th><th>Record</th></tr></thead><tbody>${audit.rows.map((r,i)=>filter!=='all'&&!issue(r)?'':`<tr><td>${r.id}</td>${['A','B'].map(a=>`<td>${badge(r[a].reported)}</td><td>${badge(r[a].status)}</td>`).join('')}<td><button class="link" data-task="${i}">Inspect</button></td></tr>`).join('')}</tbody></table></div>${count===0&&filter!=='all'?'No exceptions.':''}</section>`
}
function issue(r){return ['A','B'].some(a=>r[a].status!=='pass'||!r[a].reported)}
function experiments(){
 return title('Experiments','Keep fresh results separate from historical evidence.')+`<div class="run">
 <section class="panel mainpanel"><span class="tag blue">Historical · Synthetic</span><h2>Support resolution</h2><p>Audit 25 assigned tasks with five omitted timeouts. Remove the logs and see why the recommendation changes.</p><button data-act="reset">Open historical audit</button></section>
 <section class="panel mainpanel"><span class="tag good">Local ML · Synthetic</span><h2>Ticket routing</h2><p>Train a nearest-example classifier and a multinomial Naive Bayes model. Score their predictions for billing, access and shipping.</p><button data-act="replay" class="primary">Run experiment</button></section></div>
 <section class="panel mainpanel gap"><div class="row"><h2>Cloud verification</h2><span class="tag blue">Recorded run</span></div>
<p>Sandcovery ran the Python classifiers. BoxLite independently scored their predictions. Check both against a fresh JavaScript run on this device.</p>
<div class="actions gap"><button id="cloudCheck" class="primary">Check 50 predictions</button><a href="cloud-run.json" download>Download run JSON</a></div>
<div id="checkResult" role="status" class="word"></div></section>
<section class="panel mainpanel gap"><h2>Discover candidates</h2><p>Search Wellknown for providers to evaluate next. Registry listings are separate from benchmark evidence. Only the search phrase leaves your browser.</p><form id="find"><label for="q">Search phrase</label><input id="q" value="customer support" maxlength="90" required><button>Search Wellknown</button></form><div id="results" class="word" aria-live="polite"></div></section>`
}
function render(){
 main.innerHTML=view==='audit'?panel():view==='evidence'?evidence():view==='session'?sessionPage():experiments()
 document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('active',b.dataset.view===view))
 if(view==='session')readSession()
 if($('#scenario'))$('#scenario').onchange=e=>load(e.target.value)
 if($('#find'))$('#find').onsubmit=search
 if($('#cloudCheck'))$('#cloudCheck').onclick=validateCloud
}
async function search(e){
 e.preventDefault()
 const box=$('#results'),q=$('#q').value.trim()
 box.textContent='Searching…'
 try{
 const res=await fetch('https://wellknown.network/api/v1/search?limit=5&q='+encodeURIComponent(q),{signal:AbortSignal.timeout(9000)})
 if(!res.ok)throw Error()
 const data=await res.json(),items=data.results||data.agents||data.items||data.data
 box.innerHTML=Array.isArray(items)?items.slice(0,5).map(x=>`<details class="gap"><summary>${esc(x.name||x.agent?.name||x.handle||x.id||'View record')}</summary>${pre(x)}</details>`).join('')||'No matches.':pre(data)
 }catch{box.textContent='Wellknown is unavailable. No registry results were used.'}
}
function inspect(i){
 const r=audit.rows[i],pred=mode==='live'?input.predictions[i]:null
 modal(`<div class="eyebrow">EVIDENCE RECORD</div><h2 class="word">${r.id}</h2>${pred?`<p>“${esc(pred.text)}” · Target: ${pred.gold}</p>`:''}${['A','B'].map(a=>`<h3>${label(a)}${pred?' · '+pred[a]:''}</h3><p>Reported ${badge(r[a].reported)} &nbsp; Observed ${badge(r[a].status)}</p><p class="small word">${r[a].event?'Event ID · '+r[a].event:'No event available'}</p>`).join('')}<p class="gap small">${audit.manifest.dataset} · ${audit.manifest.grader}</p>`)
}
async function exportAudit(){
 const payload={format:'ReproRun/1',created:new Date().toISOString(),source:names[mode],input,audit,review}
 if(globalThis.crypto?.subtle){
   const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(payload.input)))
   payload.input_sha256=Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('')
 }
 download('reprorun-'+mode+'.json',JSON.stringify(payload,null,2))
}
function imports(){
 modal(`<h2>Import a benchmark</h2><p>Use a shared task list, grader and time limit. Files stay in this tab. Download an example to see the exact columns.</p>
 <div class="actions">${['manifest.json','summary.csv','events.csv'].map(k=>`<button data-act="sample" data-name="${k}">${k}</button>`).join('')}</div>
 <form id="files">${['Task manifest · JSON','Reported results · CSV','Event log · CSV'].map(t=>`<label>${t}<input type="file" required></label>`).join('')}<p id="err" role="alert"></p><button class="primary gap">Run audit</button></form>`)
 $('#files').onsubmit=async e=>{
   e.preventDefault()
   try{
     const files=Array.from(e.target.querySelectorAll('input'),x=>x.files[0])
     if(files.some(f=>f.size>1048576))throw Error('Limit each file to 1 MB.')
     const [m,s,v]=await Promise.all(files.map(f=>f.text()))
     custom={manifest:JSON.parse(m),summary:RR.csv(s),events:RR.csv(v,true)}
     dialog.close();load('custom')
   }catch(err){$('#err').textContent=err.message}
 }
}
document.addEventListener('click',e=>{
 const b=e.target.closest('button');if(!b)return
 if(b.dataset.view){view=b.dataset.view;render();return}
 if(b.dataset.task!==undefined)return inspect(+b.dataset.task)
 const act=b.dataset.act||b.id
 switch(act){
 case 'method':modal(`<h2>What counts as a pass?</h2><h3>Reported score</h3><p>Passes divided by passes and failures in the summary. Timed-out and omitted rows are excluded from this particular metric.</p><h3>Release score</h3><p>Verified passes divided by all assigned tasks. A recorded timeout misses the deadline. A missing event produces a range from zero to one possible pass for that task.</p><h3>Decision rule</h3><p>Missing evidence pauses the decision. Conflicts block the audit. Results describe this sample only. We trust the supplied grader and cannot authenticate logs. Recording a recommendation never deploys software.</p>`);break
 case 'import':imports();break
 case 'sample':{const k=b.dataset.name.split('.')[0],x=RR.sample()[k];download(b.dataset.name,k==='manifest'?JSON.stringify(x,null,2):[Object.keys(x[0]),...x.map(r=>Object.values(r))].join('\n'));break}
 case 'reset':load('baseline');break
 case 'missing':load('missing');break
 case 'inspect':view='evidence';filter='all';render();break
 case 'filter':filter=filter==='all'?'errors':'all';render();break
 case 'back':view='audit';render();break
 case 'export':exportAudit();break
 case 'replay':local=replay();load('live');notice('50 predictions scored locally');break
 case 'edit':review=null;render();break
 case 'accept':case 'hold':{
   const decision=act==='hold'?'Hold':'Recommend '+audit.verdict
   modal(`<h2>${decision}</h2><p>This records your review in the exported audit. It does not deploy software. Changing runs clears the current review.</p><label>Reason (optional)<input maxlength="300" id="reason"></label><button class="primary" id="record">Record decision</button>`)
   $('#record').onclick=()=>{review={decision,reason:$('#reason').value,time:new Date().toISOString()};dialog.close();render()};break
 }
 }
 if(['replay','inspect','back','reset'].includes(act))window.scrollTo(0,0)
})
render()
function sessionPage(){
 return '<div class="head"><div class="eyebrow">RECORDED MCP SESSION · SYNTHETIC DATA</div><h1>How the agent checked the claim</h1><p>Codex used three read-only tools through the ReproRun stdio client. Replay the same inputs locally to check each response.</p></div><section id="session" class="panel mainpanel">Loading the recorded session…</section>'
}
async function readSession(){
 const box=$('#session')
 try{
  const {trace}=await (await fetch('./agent-session.json')).json()
  const explanations=[
    'A reports 20 of 25 tasks. B reports all 25. Find the five missing outcomes before choosing.',
    'The agent requested only T21 through T25 for A. Each event records a timeout.',
    'The same rule applies to both agents. B completes 21 tasks and A completes 19. A reviewer makes the final call.'
  ]
  box.innerHTML='<div class="row"><h2>Support resolution</h2><button class="primary" id="verify">Replay calls</button></div><p id="match" role="status" class="word small"></p>'+
  trace.map((t,i)=>'<div class="logitem"><h3>'+esc(t.tool)+'</h3><p>'+explanations[i]+'</p><details><summary>Request and response</summary>'+pre(t)+'</details></div>').join('')+
  '<a href="https://github.com/PaKu211/reprorun" target="_blank" rel="noopener">Run the MCP server</a>'
  box.querySelector('#verify').onclick=async()=>{
   const msg=box.querySelector('#match'),data=RR.sample()
   const raw=new TextEncoder().encode(JSON.stringify(data))
   const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',raw)),b=>b.toString(16).padStart(2,'0')).join('')
   const ok=trace.length===3&&trace.every(t=>hash===t.response.digest&&JSON.stringify(RR.tool(t.tool,data,t.args))===JSON.stringify(t.response.result))
   msg.textContent=ok?'3/3 responses reproduced · Input SHA-256 '+hash:'Mismatch detected. Hold for review.'
  }
 }catch{box.textContent='Session file unavailable. Serve this folder over HTTP or open the trace in the repository.'}
}
async function validateCloud(){
 const el=$('#checkResult')
 el.textContent='Checking the recorded run…'
 try{
  const record=await (await fetch('cloud-run.json')).json()
  if(!checkProof(record,replay())){
   el.textContent='Hold for review. The local and recorded results disagree.'
   return
  }
  el.innerHTML='<h3 class="gap">50/50 predictions match</h3><p>Both graders found the same errors. A missed Q05 and Q14. B missed Q05 and Q09.</p><p class="small">Recorded '+esc(record.finished_utc.slice(0,19).replace('T',' '))+' UTC · Synthetic tickets · No cloud call was made during this check.</p>'
 }catch{el.textContent='Verification unavailable. Check the recorded file before drawing a conclusion.'}
}
