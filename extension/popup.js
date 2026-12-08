const $=s=>document.querySelector(s);
const CANDIDATE_API_BASES=['http://127.0.0.1:8000','http://localhost:8000'];
let API='http://127.0.0.1:8000';
let candidates=[],currentTab=null;

async function resolveApi() {
  const saved=(await chrome.storage.local.get('apiBase')).apiBase;
  const bases=saved?[saved,...CANDIDATE_API_BASES.filter(b=>b!==saved)]:CANDIDATE_API_BASES;
  for(const base of bases) {
    try {
      const r=await fetch(base+'/api/health');
      if(r.ok) { API=base; await chrome.storage.local.set({apiBase:base}); return base; }
    } catch {}
  }
  throw new Error('Cannot reach local JobPilot server on 127.0.0.1:8000 or localhost:8000. Start JobPilot first.');
}

async function request(path,options={}) {
  const r=await fetch(API+path,{credentials:'include',...options,headers:{'Content-Type':'application/json',...(options.headers||{})}});
  if(!r.ok)throw new Error(`JobPilot API ${r.status}: ${await r.text()}`);
  return r.json();
}
function msg(s,error=false){$('#message').textContent=s;$('#message').classList.toggle('error',error)}

async function ensureSiteAccess() {
  const perms={origins:['http://*/*','https://*/*']};
  try {
    if(await chrome.permissions.contains(perms)) return true;
    return await chrome.permissions.request(perms);
  } catch {
    return false;
  }
}

async function loadOptions() {
  const saved=await chrome.storage.local.get(['optAutoSubmit','optAiAnswers','optPauseLogin','optAutoLogin']);
  $('#opt-auto-submit').checked=saved.optAutoSubmit!==false;
  $('#opt-ai-answers').checked=saved.optAiAnswers!==false;
  $('#opt-auto-login').checked=saved.optAutoLogin!==false;
  $('#opt-pause-login').checked=saved.optPauseLogin!==false;
  await chrome.storage.local.remove('optWdPassword');
}
function getOptions() {
  return {
    autoSubmit: $('#opt-auto-submit').checked,
    useAiAnswers: $('#opt-ai-answers').checked,
    autoLogin: $('#opt-auto-login').checked,
    autoCreateAccount: $('#opt-auto-login').checked,
    pauseOnLogin: $('#opt-pause-login').checked
  };
}
$('#opt-auto-submit').onchange=()=>chrome.storage.local.set({optAutoSubmit:$('#opt-auto-submit').checked});
$('#opt-ai-answers').onchange=()=>chrome.storage.local.set({optAiAnswers:$('#opt-ai-answers').checked});
$('#opt-auto-login').onchange=()=>chrome.storage.local.set({optAutoLogin:$('#opt-auto-login').checked});
$('#opt-pause-login').onchange=()=>chrome.storage.local.set({optPauseLogin:$('#opt-pause-login').checked});
let passwordDirty=false;
$('#opt-wd-password').oninput=()=>{passwordDirty=true;};
async function loadCandidatePassword(){const cid=$('#candidate').value;const key='wdPassword:'+cid;const saved=cid?(await chrome.storage.session.get(key))[key]:'';$('#opt-wd-password').value='';$('#opt-wd-password').placeholder=saved?'Saved in browser session':'Enter candidate password';passwordDirty=false;}
async function saveCandidatePassword(){const cid=$('#candidate').value;if(!cid)throw Error('Select a candidate first.');const key='wdPassword:'+cid;const password=$('#opt-wd-password').value;if(passwordDirty&&password){await chrome.storage.session.set({[key]:password});await loadCandidatePassword();}return (await chrome.storage.session.get(key))[key]||'';}

$('#save-wd-password').onclick=async()=>{try{const password=await saveCandidatePassword();if(!password)throw Error('Enter a password or save one in Workday details.');msg('Workday password saved for this browser session and selected candidate.');}catch(e){msg(e.message,true);}};
async function getCurrentProbes(){
  if(!currentTab?.id)throw Error('Open the Workday page first.');
  if(!await ensureSiteAccess())throw Error('Site permission required.');
  await chrome.scripting.executeScript({target:{tabId:currentTab.id,allFrames:true},files:['content.js']});
  return chrome.scripting.executeScript({target:{tabId:currentTab.id,allFrames:true},func:()=>window.__jobpilotProbe?.()});
}
$('#fill-wd-password').onclick=async()=>{try{const cid=$('#candidate').value;if(!cid)throw Error('Select a candidate first.');const password=await saveCandidatePassword();if(!password)throw Error('Save the candidate password in Workday details first.');const profile=await request('/api/extension/profile/'+encodeURIComponent(cid));const probes=await getCurrentProbes();const frame=probes.find(p=>p.result?.trustedWorkday&&p.result?.isLoginWall);if(!frame)throw Error('No supported HTTPS Workday sign-in or registration frame found.');const result=await chrome.tabs.sendMessage(currentTab.id,{type:'JOBPILOT_FILL_AUTH_ONLY',email:profile.email,password},{frameId:frame.frameId});msg(result.message,!result.ok);}catch(e){msg(e.message,true);}};
$('#create-wd-account').onclick=async()=>{try{const cid=$('#candidate').value;if(!cid)throw Error('Select a candidate first.');const password=await saveCandidatePassword();if(!password)throw Error('Save candidate password in Workday details first.');const profile=await request('/api/extension/profile/'+encodeURIComponent(cid));const probes=await getCurrentProbes();const frame=probes.find(p=>p.result?.trustedWorkday&&p.result?.isLoginWall);if(!frame)throw Error('Open the HTTPS Workday Create Account or Sign In page.');const result=await chrome.tabs.sendMessage(currentTab.id,{type:'JOBPILOT_ATTEMPT_LOGIN',email:profile.email,password,answerBank:profile.answer_bank||{},firstReferral:profile.answer_bank?.['Workday referral rule']!=='Saved answer',allowCreateAccount:true},{frameId:frame.frameId});msg(result.message,!['account_created','logged_in'].includes(result.status));}catch(e){msg(e.message,true);}};
$('#attach-resume-only').onclick=async()=>{try{const cid=$('#candidate').value;if(!cid)throw Error('Select a candidate first.');const resume=await getResume(cid);const probes=await getCurrentProbes();const frame=probes.find(p=>p.result?.hasResumeField);if(!frame)throw Error('No resume field detected on this page.');const result=await chrome.tabs.sendMessage(currentTab.id,{type:'JOBPILOT_ATTACH_RESUME_ONLY',resume},{frameId:frame.frameId});msg(result.message,!result.attached);}catch(e){msg(e.message,true);}};

async function getResume(cid){
  const r=await fetch(API+'/api/extension/resume/'+encodeURIComponent(cid));
  if(!r.ok)throw Error('Resume download failed (HTTP '+r.status+'). Re-upload the resume in JobPilot.');
  const blob=await r.blob(),buf=await blob.arrayBuffer(),bytes=new Uint8Array(buf);
  let binary='';for(let i=0;i<bytes.length;i+=0x8000)binary+=String.fromCharCode(...bytes.subarray(i,i+0x8000));
  return {name:decodeURIComponent(r.headers.get('content-disposition')?.match(/filename\*=utf-8''([^;]+)/i)?.[1]||r.headers.get('content-disposition')?.match(/filename="?([^";]+)"?/i)?.[1]||'resume.pdf'),type:blob.type||'application/octet-stream',base64:btoa(binary)};
}

async function refreshBatch(){
  const result=await chrome.runtime.sendMessage({type:'JOBPILOT_GET_BATCH'});
  const s=result?.state;
  const ctr=$('#batch-counters');
  if(!s){
    ctr.hidden=true;
    $('#batch-status').textContent='No bulk run active.';
    $('#start-batch').disabled=false;
    $('#continue-batch').disabled=true;
    $('#retry-current').disabled=true;
    $('#stop-batch').disabled=true;
    return;
  }
  const total=s.queue?.length||0;
  const idx=s.index||0;
  const remaining=Math.max(0,total-idx);
  const currentNum=idx<total?idx+1:total;
  ctr.hidden=false;
  ctr.innerHTML=`<div class="c-box"><b>${currentNum}/${total}</b><span>Working</span></div><div class="c-box done"><b>${s.submitted||0}</b><span>Done</span></div><div class="c-box rem"><b>${remaining}</b><span>Left</span></div><div class="c-box ${s.exceptions?'err':''}"><b>${s.exceptions||0}</b><span>Attention</span></div>`;
  const finished=!!s.finishedAt && idx>=total;
  const activeItem=s.queue?.[idx] ? ` · Current: ${s.queue[idx].company||''} — ${s.queue[idx].job_title||''}` : '';
  $('#batch-status').textContent=`${s.running?'RUNNING': finished?'BATCH COMPLETE':'PAUSED'} · ${idx}/${total} processed · ${s.submitted} submitted · ${s.exceptions} attention.${s.running||!finished?activeItem:''} ${s.lastMessage||''}`;
  $('#start-batch').disabled=!!s.running;
  $('#continue-batch').disabled=!!s.running||idx>=total;
  $('#retry-current').disabled=!!s.running||idx>=total||!s.tabId;
  $('#stop-batch').disabled=!s.running;
}

function updateCandidateAttention(cid){
  const box=$('#candidate-attention');
  const c=candidates.find(x=>x.id===cid);
  if(!c){box.hidden=true;return;}
  const miss=[];
  if(!String(c.email||'').trim()) miss.push('Email');
  if(!String(c.phone||'').trim()) miss.push('Phone');
  if(!String(c.location||'').trim()) miss.push('Location');
  if(!c.resume_name) miss.push('Resume');
  const blanks=Object.entries(c.answer_bank||{}).filter(([,v])=>!String(v||'').trim()).map(([k])=>k);
  for(const k of blanks) miss.push(k);
  if(!miss.length){box.hidden=true;return;}
  box.hidden=false;
  box.innerHTML=`<b>Needs attention (${miss.length})</b>Missing in JobPilot profile: ${miss.slice(0,6).map(x=>String(x).replace(/[<>&]/g,'')).join(', ')}${miss.length>6?` +${miss.length-6} more`:''}`;
}

async function refreshQueue(){
  const cid=$('#candidate').value;
  updateCandidateAttention(cid);
  if(!cid){$('#queue-count').textContent='—';$('#submitted-count').textContent='—';return}
  try{
    const apps=await request('/api/applications?candidate_id='+encodeURIComponent(cid));
    $('#queue-count').textContent=apps.filter(x=>x.status==='prepared').length;
    $('#submitted-count').textContent=apps.filter(x=>x.status==='submitted').length;
    const saved=await chrome.storage.local.get(['lastApplicationId','lastCandidateId']);
    $('#mark-submitted').disabled=!(saved.lastApplicationId&&saved.lastCandidateId===cid);
  }catch(e){msg(e.message,true)}
  await refreshBatch();
}

async function init(){
  try{
    await loadOptions();
    await resolveApi();
    await request('/api/health');$('#connection').className='online';
    candidates=await request('/api/candidates');
    $('#candidate').innerHTML='<option value="">Select candidate</option>'+candidates.map(c=>`<option value="${c.id}">${String(c.name).replace(/[<>&]/g,'')}</option>`).join('');
    const saved=await chrome.storage.local.get('activeCandidateId');
    const preferred=candidates.some(c=>c.id===saved.activeCandidateId)?saved.activeCandidateId:(candidates[0]?.id||'');
    $('#candidate').value=preferred;
    await loadCandidatePassword();
    if(preferred) await chrome.storage.local.set({activeCandidateId:preferred});
    const [tab]=await chrome.tabs.query({active:true,currentWindow:true});currentTab=tab;
    if(tab && /^https?:/.test(tab.url||'')){
      $('#page-title').textContent=tab.title||tab.url;
      const host=new URL(tab.url).hostname;
      const ats=host.includes('greenhouse')?'Greenhouse':host.includes('lever.co')?'Lever':host.includes('ashbyhq')?'Ashby':host.includes('smartrecruiters')?'SmartRecruiters':host.includes('myworkdayjobs')||host.includes('workday')?'Workday':'Application page';
      $('#ats-label').textContent=ats+' · '+host;
    } else {
      $('#page-title').textContent=tab?.title||'No active webpage';
      $('#ats-label').textContent='Open an http/https job page';
    }
    msg('Connected to local JobPilot ('+API.replace('http://','')+').');
    await refreshQueue();
  }catch(e){msg(e.message,true)}
}

$('#candidate').onchange=async()=>{const cid=$('#candidate').value;if(cid)await chrome.storage.local.set({activeCandidateId:cid});await loadCandidatePassword();await refreshQueue()};
$('#refresh').onclick=refreshQueue;

$('#start-batch').onclick=async()=>{
  const cid=$('#candidate').value;if(!cid)return msg('Select a candidate profile first.',true);
  const granted=await ensureSiteAccess();
  if(!granted)return msg('Site access permission is required so JobPilot can open and fill external job pages.',true);
  try{
    await saveCandidatePassword();
    msg('Preparing queue and starting bulk apply…');
    const result=await chrome.runtime.sendMessage({type:'JOBPILOT_START_BATCH',candidate_id:cid,apiBase:API,options:getOptions()});
    if(!result?.ok)throw new Error(result?.error||'Could not start batch.');
    msg(`Bulk run started with ${result.count} prepared application(s).`);
    await refreshQueue();
  }catch(e){msg(e.message,true)}
};

$('#continue-batch').onclick=async()=>{
  const granted=await ensureSiteAccess();
  if(!granted)return msg('Site access permission is required to skip and continue.',true);
  try{
    const r=await chrome.runtime.sendMessage({type:'JOBPILOT_RESUME_BATCH',apiBase:API,options:getOptions()});
    if(!r?.ok)throw new Error(r?.error||'Could not skip & continue.');
    msg('Skipped paused job and continuing batch.');
    await refreshQueue();
  }catch(e){msg(e.message,true)}
};

$('#retry-current').onclick=async()=>{
  const granted=await ensureSiteAccess();
  if(!granted)return msg('Site access permission is required.',true);
  try{
    await saveCandidatePassword();
    const r=await chrome.runtime.sendMessage({type:'JOBPILOT_RETRY_CURRENT',apiBase:API,options:getOptions()});
    if(!r?.ok)throw new Error(r?.error||'Could not continue current tab.');
    msg('Continuing current application tab and batch.');
    await refreshQueue();
  }catch(e){msg(e.message,true)}
};

$('#stop-batch').onclick=async()=>{
  try{
    const r=await chrome.runtime.sendMessage({type:'JOBPILOT_STOP_BATCH'});
    if(!r?.ok)throw new Error(r?.error||'Could not stop batch.');
    msg('Batch stopped.');
    await refreshQueue();
  }catch(e){msg(e.message,true)}
};

$('#fill').onclick=async()=>{
  const cid=$('#candidate').value;if(!cid)return msg('Select a candidate profile first.',true);
  if(!currentTab?.id||!/^https?:/.test(currentTab.url||''))return msg('Open a normal application webpage first.',true);
  try{
    await ensureSiteAccess();
    const profile=await request('/api/extension/profile/'+encodeURIComponent(cid));
    try {
      await chrome.scripting.executeScript({target:{tabId:currentTab.id,allFrames:true},files:['content.js']});
    } catch {
      await chrome.scripting.executeScript({target:{tabId:currentTab.id,frameIds:[0]},files:['content.js']});
    }
    let probes=[];
    try {
      probes=await chrome.scripting.executeScript({target:{tabId:currentTab.id,allFrames:true},func:()=>window.__jobpilotProbe?window.__jobpilotProbe():null});
    } catch {
      probes=await chrome.scripting.executeScript({target:{tabId:currentTab.id,frameIds:[0]},func:()=>window.__jobpilotProbe?window.__jobpilotProbe():null});
    }
    const auth=probes.find(p=>p.result?.isLoginWall);
    if(auth){msg('Workday login detected. Click Create / sign in account.',true);return;}
    const targetFrame=(probes.find(p=>p.result?.hasForm)||probes[0])?.frameId??0;
    const resume=await getResume(cid).catch(e=>({error:e.message}));
    const result=await chrome.tabs.sendMessage(currentTab.id,{type:'JOBPILOT_AUTOFILL_CURRENT_PAGE',profile,resume,options:getOptions()},{frameId:targetFrame});
    if(!result?.ok)throw new Error(result?.message||'Autofill failed.');
    await chrome.storage.local.set({activeCandidateId:cid});
    try {
      const apps=await request('/api/applications?candidate_id='+encodeURIComponent(cid));
      const basePath=u=>{try{const p=new URL(u);return (p.origin+p.pathname).replace(/\/apply(\/.*)?$/i,'').replace(/\/+$/,'').toLowerCase();}catch{return String(u||'').split('?')[0].toLowerCase();}};
      const reqId=u=>{const m=String(u||'').match(/\/job\/[^/]+\/([^/?#]+)/i);return m?m[1].toLowerCase():'';};
      const curBase=basePath(currentTab.url), curReq=reqId(currentTab.url), curHost=new URL(currentTab.url).hostname;
      const match=apps.find(a=>{
        const b1=basePath(a.apply_url||a.job_url), b2=basePath(a.job_url), r=reqId(a.job_url);
        return b1===curBase || b2===curBase || (b2.length>8 && curBase.startsWith(b2)) || (curReq && r===curReq && new URL(a.job_url).hostname===curHost);
      });
      if(match) {
        await chrome.storage.local.set({lastApplicationId:match.id,lastCandidateId:cid});
        await chrome.runtime.sendMessage({type:'JOBPILOT_TRACK_TAB',tabId:currentTab.id,applicationId:match.id,candidateId:cid,status:match.status});
      }
    } catch {}
    msg(result.message||'Current page autofilled. Tracking confirmation automatically.');
    await refreshQueue();
  }catch(e){msg('Could not autofill this page: '+e.message,true)}
};

$('#mark-submitted').onclick=async()=>{
  const saved=await chrome.storage.local.get(['lastApplicationId','lastCandidateId']);
  if(!saved.lastApplicationId)return;
  try{
    await request('/api/applications/'+saved.lastApplicationId,{method:'PATCH',body:JSON.stringify({status:'submitted',notes:'Manually marked submitted by user.'})});
    await chrome.storage.local.remove(['lastApplicationId','lastCandidateId']);
    $('#mark-submitted').disabled=true;msg('Submission recorded ✓.');await refreshQueue();
  }catch(e){msg(e.message,true)}
};

$('#open-next').onclick=async()=>{
  const cid=$('#candidate').value;if(!cid)return msg('Select a candidate profile first.',true);
  try{
    const d=await request('/api/extension/next?candidate_id='+encodeURIComponent(cid));
    if(!d.application)return msg('No prepared applications remain.',true);
    await chrome.storage.local.set({lastApplicationId:d.application.application_id,lastCandidateId:cid});
    const newTab=await chrome.tabs.create({url:(d.application.apply_url || d.application.job_url),active:true});
    if(newTab?.id) {
      await chrome.runtime.sendMessage({type:'JOBPILOT_TRACK_TAB',tabId:newTab.id,applicationId:d.application.application_id,candidateId:cid,status:'in_progress'}).catch(()=>{});
    }
    msg(`Opened ${d.application.company||''} — ${d.application.job_title||''}.`);
    await refreshQueue();
  }catch(e){msg(e.message,true)}
};

init();
setInterval(()=>{refreshBatch().catch(()=>{});refreshQueue().catch(()=>{});},2000);
