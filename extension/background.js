const DEFAULT_API='http://127.0.0.1:8000';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));

function isWebUrl(url) {
  try {
    const u=new URL(url);
    return u.protocol==='http:' || u.protocol==='https:';
  } catch {
    return false;
  }
}

async function getApiBase() {
  const s=await getState();
  if(s?.apiBase) return s.apiBase;
  const stored=(await chrome.storage.local.get('apiBase')).apiBase;
  return stored || DEFAULT_API;
}

async function api(path,options={}) {
  const base=await getApiBase();
  const response=await fetch(base+path,{...options,headers:{'Content-Type':'application/json',...(options.headers||{})}});
  if(!response.ok) throw new Error(`JobPilot API ${response.status}: ${await response.text()}`);
  return response.json();
}

async function report(application_id,status,stage,message,page_url='',confirmation_text='') {
  return api('/api/extension/report',{method:'POST',body:JSON.stringify({application_id,status,stage,message,page_url,confirmation_text})});
}

async function getState(){const state=(await chrome.storage.local.get('jobpilotBatch')).jobpilotBatch||null;if(state?.options&&Object.hasOwn(state.options,'workdayPassword')){delete state.options.workdayPassword;await chrome.storage.local.set({jobpilotBatch:state});}return state;}
async function setState(state){if(state?.options) delete state.options.workdayPassword;await chrome.storage.local.set({jobpilotBatch:state});}

async function getTrackedTabs(){return (await chrome.storage.local.get('trackedAppsByTab')).trackedAppsByTab||{};}
async function trackTabApp(tabId, applicationId, candidateId, status='in_progress') {
  if(!tabId || !applicationId) return;
  const map=await getTrackedTabs();
  map[String(tabId)]={application_id:applicationId,candidate_id:candidateId||'',status,updatedAt:Date.now()};
  // Keep recent 150 tracked tabs
  const keys=Object.keys(map);
  if(keys.length>150) {
    keys.sort((a,b)=>(map[a].updatedAt||0)-(map[b].updatedAt||0));
    for(const k of keys.slice(0,keys.length-150)) delete map[k];
  }
  await chrome.storage.local.set({trackedAppsByTab:map});
}
function syncBatchOutcome(s, applicationId, outcome) {
  if(!s || !applicationId) return;
  if(!Array.isArray(s.submittedIds)) s.submittedIds=[];
  if(!Array.isArray(s.exceptionIds)) s.exceptionIds=[];
  if(outcome==='submitted') {
    s.exceptionIds=s.exceptionIds.filter(id=>id!==applicationId);
    if(!s.submittedIds.includes(applicationId)) s.submittedIds.push(applicationId);
  } else {
    if(!s.submittedIds.includes(applicationId) && !s.exceptionIds.includes(applicationId)) {
      s.exceptionIds.push(applicationId);
    }
  }
  s.submitted=s.submittedIds.length;
  s.exceptions=s.exceptionIds.length;
}

async function markTrackedSubmitted(tabId, pageUrl, confirmationText) {
  const map=await getTrackedTabs();
  const entry=map[String(tabId)];
  if(!entry || entry.status==='submitted') return false;
  await report(entry.application_id,'submitted','confirmation','Submission confirmation detected automatically.',pageUrl||'',confirmationText||'');
  entry.status='submitted';
  entry.updatedAt=Date.now();
  map[String(tabId)]=entry;
  await chrome.storage.local.set({trackedAppsByTab:map});
  const s=await getState();
  if(s && s.currentApplicationId===entry.application_id) {
    syncBatchOutcome(s, entry.application_id, 'submitted');
    s.lastMessage=`Submission verified: ${confirmationText||'Portal confirmation detected'}`;
    s.lastCompletedStatus='submitted';
    s.processing=false;
    s.opening=false;
    s.submittingClicked=false;
    s.pausedForReview=false;
    s.currentApplicationId=null;
    s.index=Math.max(s.index||0, (s.queue||[]).findIndex(q=>q.application_id===entry.application_id)+1);
    await setState(s);
    await pushHud(tabId, s, 'Submission verified · advancing queue…');
    if(s.running) await scheduleNext(1200);
  } else if(s && s.queue?.some(q=>q.application_id===entry.application_id)) {
    syncBatchOutcome(s, entry.application_id, 'submitted');
    await setState(s);
    await pushHud(s.tabId||tabId, s, 'Submission verified');
  }
  return true;
}

async function notifyBatch(title,message) {
  try { await chrome.notifications.create('jobpilot-'+Date.now(),{type:'basic',iconUrl:'icons/icon128.png',title,message}); } catch(e) { console.warn('Notification unavailable',e); }
}

async function pushHud(tabId, s, stageText='') {
  if(!tabId || !s) return;
  const total=s.queue?.length || 0;
  const idx=s.index || 0;
  const item=s.queue?.[idx] || null;
  const remaining=Math.max(0, total - idx);
  const currentNum=idx < total ? idx + 1 : total;
  const hud={
    running:!!s.running,
    total,
    index:idx,
    currentNum,
    submitted:s.submitted || 0,
    exceptions:s.exceptions || 0,
    remaining,
    company:item?.company || '',
    jobTitle:item?.job_title || '',
    stage:stageText || s.lastStage || (s.running ? 'Working…' : 'Paused'),
    lastMessage:s.lastMessage || ''
  };
  try {
    await chrome.scripting.executeScript({target:{tabId,frameIds:[0]},files:['content.js']});
    await chrome.tabs.sendMessage(tabId,{type:'JOBPILOT_HUD_UPDATE',hud},{frameId:0});
  } catch {}
}

async function stopBatch(reason, notify=true) {
  try { await chrome.alarms.clear('jobpilot-next'); } catch {}
  const s=await getState(); if(!s)return;
  s.running=false;s.processing=false;s.submittingClicked=false;s.lastMessage=reason;s.finishedAt=new Date().toISOString();
  await setState(s);
  if(s.tabId) await pushHud(s.tabId, s, reason);
  if(notify) {
    await notifyBatch('JobPilot batch finished',`${s.submitted} submitted, ${s.exceptions} items needing attention. Click the JobPilot extension to review.`);
  }
}

async function resumeAsBase64(candidateId) {
  const base=await getApiBase();
  const r=await fetch(`${base}/api/extension/resume/${encodeURIComponent(candidateId)}`);
  if(!r.ok) throw new Error('Resume download failed (HTTP '+r.status+'). Re-upload the candidate resume in JobPilot.');
  const blob=await r.blob(),buf=await blob.arrayBuffer(),bytes=new Uint8Array(buf);
  let binary='';for(let i=0;i<bytes.length;i+=0x8000)binary+=String.fromCharCode(...bytes.subarray(i,i+0x8000));
  return {name:decodeURIComponent(r.headers.get('content-disposition')?.match(/filename\*=utf-8''([^;]+)/i)?.[1]||r.headers.get('content-disposition')?.match(/filename="?([^";]+)"?/i)?.[1]||'resume.pdf'),type:blob.type||'application/octet-stream',base64:btoa(binary)};
}

async function waitForTabComplete(tabId, timeoutMs=45000) {
  const started=Date.now();
  while(Date.now()-started<timeoutMs) {
    let tab;
    try { tab=await chrome.tabs.get(tabId); } catch { throw new Error('The application tab was closed before it finished loading.'); }
    if(tab.status==='complete' && tab.url && isWebUrl(tab.url)) return tab;
    await sleep(400);
  }
  throw new Error('The application page did not finish loading in time.');
}

async function probeTabFrames(tabId) {
  try {
    await chrome.scripting.executeScript({target:{tabId,allFrames:true},files:['content.js']});
  } catch {
    try { await chrome.scripting.executeScript({target:{tabId,frameIds:[0]},files:['content.js']}); } catch {}
  }
  let raw=[];
  try {
    raw=await chrome.scripting.executeScript({target:{tabId,allFrames:true},func:()=>window.__jobpilotProbe?window.__jobpilotProbe():null});
  } catch {
    try {
      raw=await chrome.scripting.executeScript({target:{tabId,frameIds:[0]},func:()=>window.__jobpilotProbe?window.__jobpilotProbe():null});
    } catch { return []; }
  }
  return (raw||[]).filter(r=>r?.result).map(r=>({frameId:r.frameId,...r.result}));
}

function pickBestFrame(probes, key) {
  const matching=probes.filter(p=>p[key]);
  if(!matching.length) return null;
  matching.sort((a,b)=>(b.score||0)-(a.score||0) || (a.frameId===0?-1:1));
  return matching[0];
}

let openingCurrent=false;

async function scheduleNext(delayMs=1000){
  const s=await getState();
  if(!s?.running || s.processing || s.opening) return;
  try { await chrome.alarms.clear('jobpilot-next'); } catch {}
  await chrome.alarms.create('jobpilot-next',{when:Date.now()+Math.max(1000,delayMs)});
}

async function openCurrent() {
  if(openingCurrent) return;
  openingCurrent=true;
  let item=null;
  try {
    try { await chrome.alarms.clear('jobpilot-next'); } catch {}
    const s=await getState();
    if(!s||!s.running) return;
    if(s.index>=s.queue.length){await stopBatch(`Batch complete. ${s.submitted} submitted; ${s.exceptions} needing attention.`);return;}
    // Persistent lock prevents duplicate tab creation after alarms/service-worker wakeups.
    if(s.opening || s.processing) return;
    item=s.queue[s.index];
    if(item.application_id!==s.currentApplicationId && s.currentApplicationId) {
      throw new Error('Queue ownership mismatch; refusing to open another application.');
    }
    s.opening=true;
    s.currentApplicationId=item.application_id;
    s.lastStage='Opening current job…';
    await setState(s);
    const dest=item.apply_url||item.job_url;
    if(!isWebUrl(dest)) throw new Error('Invalid or unsupported job URL. Manual review required.');
    // A previous tab is closed only after a confirmed submission.
    if(s.tabId && s.lastCompletedStatus==='submitted') {
      try { await chrome.tabs.remove(s.tabId); } catch {}
    }
    const tab=await chrome.tabs.create({url:dest,active:true});
    const latest=await getState();
    if(!latest || latest.currentApplicationId!==item.application_id) {
      try { await chrome.tabs.remove(tab.id); } catch {}
      throw new Error('Queue changed while opening the job; stopped safely.');
    }
    latest.tabId=tab.id;
    latest.opening=false;
    latest.lastStage='Waiting for employer page and application form…';
    await trackTabApp(tab.id,item.application_id,item.candidate_id,'in_progress');
    await setState(latest);
    await waitForTabComplete(tab.id);
    await pushHud(tab.id,latest,'Page loaded · waiting for Workday application UI…');
    await processLoadedTab(tab.id);
  } catch(e) {
    const latest=await getState();
    if(latest && item && latest.currentApplicationId===item.application_id) {
      latest.opening=false;
      latest.running=false;
      latest.processing=false;
      latest.submittingClicked=false;
      latest.pausedForReview=true;
      latest.lastCompletedStatus='needs_review';
      latest.lastMessage=`Paused for review (${item.company||'current job'}): ${e.message}`;
      await setState(latest);
      try {
        await report(item.application_id,'needs_review','navigation',`Application was not advanced: ${e.message}`,item.apply_url||item.job_url||'');
        if(latest.tabId) await pushHud(latest.tabId,latest,'Navigation issue · paused for review');
      } catch {}
      await notifyBatch('JobPilot paused for review',e.message);
    } else if(latest) {
      latest.running=false;latest.processing=false;latest.opening=false;
      latest.lastMessage='Stopped safely: '+e.message;await setState(latest);
    }
  } finally {
    openingCurrent=false;
  }
}
async function tryWorkdayLogin(tabId, frameId, item) {
  const s=await getState();
  if(!s?.running) return {ok:false,stopped:true};
  if(s.options?.autoLogin===false) {
    return {ok:false,reason:'Workday sign-in required (auto-login is turned off).'};
  }
  const email=(item?.email||'').trim();
  const key='wdPassword:'+item.candidate_id;
  const password=(await chrome.storage.session.get(key))[key]||'';
  const frame=(await probeTabFrames(tabId)).find(p=>p.frameId===frameId);
  if(!frame?.trustedWorkday || !frame.isLoginWall) return {ok:false,reason:'Password autofill restricted to a detected HTTPS Workday login frame.'};
  if(!email || !password) {
    return {ok:false,reason:'Missing candidate email or Workday password. Save it in Candidates → Workday details.'};
  }
  await pushHud(tabId, s, 'Signing into Workday with candidate email…');
  await report(item.application_id,'in_progress','auto_login',`Attempting Workday sign-in for ${email}.`);
  try {
    const res=await chrome.tabs.sendMessage(tabId,{
      type:'JOBPILOT_ATTEMPT_LOGIN',
      email,
      password,
      answerBank:item.answer_bank||{},
      allowCreateAccount:s.options?.autoCreateAccount!==false,
      firstReferral:item.answer_bank?.['Workday referral rule']!=='Saved answer'
    },{frameId});
    if(res?.status==='logged_in' || res?.status==='account_created') {
      await report(item.application_id,'in_progress','auto_login',res.message||'Signed in successfully.');
      await sleep(1400);
      return {ok:true,message:res.message};
    }
    return {ok:false,reason:res?.message||'Workday sign-in requires quick manual confirmation on this tab.'};
  } catch(e) {
    return {ok:false,reason:`Sign-in handoff error: ${e.message}`};
  }
}

async function resolveFormFrame(tabId, item) {
  let redirectedIframe=false;
  let loginTried=false;
  for(let hop=0;hop<4;hop++) {
    let probes=await probeTabFrames(tabId);
    let conf=pickBestFrame(probes,'isConfirmation');
    if(conf) return {status:'already_confirmed',confirmationText:conf.confirmationText||''};
    let formFrame=pickBestFrame(probes,'hasForm');
    // Workday is a SPA: document.readyState can be complete while its application
    // shell is still rendering. Require the spinner to disappear and the form
    // signature to remain stable before handing control to the autofiller.
    if(formFrame) {
      let lastSignature=formFrame.pageSignature||'';
      let stableCount=0;
      let ready=false;
      const stableSince=Date.now();
      while(Date.now()-stableSince<45000) {
        await sleep(650);
        const latest=await probeTabFrames(tabId);
        const candidate=pickBestFrame(latest,'hasForm');
        if(!candidate || candidate.hasSpinner) { stableCount=0; continue; }
        const signature=candidate.pageSignature||'';
        stableCount=signature===lastSignature ? stableCount+1 : 0;
        lastSignature=signature;
        if(stableCount>=2) { ready=true; formFrame=candidate; break; }
      }
      if(ready) return {status:'ready',frameId:formFrame.frameId,probe:formFrame,tabId};
    }

    let loginFrame=pickBestFrame(probes,'isLoginWall');
    if(loginFrame && !loginTried) {
      loginTried=true;
      const loginRes=await tryWorkdayLogin(tabId, loginFrame.frameId, item);
      if(loginRes.stopped) return {status:'stopped',tabId};
      if(loginRes.ok) continue;
      return {status:'login_required',reason:loginRes.reason,tabId};
    }
    if(loginFrame && loginTried) {
      return {status:'login_required',reason:'Workday sign-in still requires manual action.',tabId};
    }

    if(!redirectedIframe) {
      const hint=probes.find(p=>p.iframeHintUrl && isWebUrl(p.iframeHintUrl))?.iframeHintUrl;
      if(hint) {
        const curTab=await chrome.tabs.get(tabId);
        if(hint!==curTab.url) {
          redirectedIframe=true;
          await chrome.tabs.update(tabId,{url:hint});
          await waitForTabComplete(tabId,35000);
          await sleep(1600);
          continue;
        }
      }
    }

    let applyFrame=pickBestFrame(probes,'applyFound');
    if(!applyFrame) {
      await sleep(2400);
      probes=await probeTabFrames(tabId);
      conf=pickBestFrame(probes,'isConfirmation');
      if(conf) return {status:'already_confirmed',confirmationText:conf.confirmationText||''};
      formFrame=pickBestFrame(probes,'hasForm');
      if(formFrame) {
        let lastSignature=formFrame.pageSignature||'';
        let stableCount=0;
        let ready=false;
        const stableSince=Date.now();
        while(Date.now()-stableSince<45000) {
          await sleep(650);
          const latest=await probeTabFrames(tabId);
          const candidate=pickBestFrame(latest,'hasForm');
          if(!candidate || candidate.hasSpinner) { stableCount=0; continue; }
          const signature=candidate.pageSignature||'';
          stableCount=signature===lastSignature ? stableCount+1 : 0;
          lastSignature=signature;
          if(stableCount>=2) { formFrame=candidate; ready=true; break; }
        }
        if(ready) return {status:'ready',frameId:formFrame.frameId,probe:formFrame,tabId};
      }
      loginFrame=pickBestFrame(probes,'isLoginWall');
      if(loginFrame) {
        if(!loginTried) {
          loginTried=true;
          const loginRes=await tryWorkdayLogin(tabId, loginFrame.frameId, item);
          if(loginRes.stopped) return {status:'stopped',tabId};
          if(loginRes.ok) continue;
          return {status:'login_required',reason:loginRes.reason,tabId};
        }
        return {status:'login_required',reason:'Workday sign-in required.',tabId};
      }
      applyFrame=pickBestFrame(probes,'applyFound');
      if(!applyFrame) return {status:'no_form',tabId};
    }

    const currentTab=await chrome.tabs.get(tabId);
    const prevUrl=currentTab.url;
    const prevApplyKey=(applyFrame.applyKey||'').toLowerCase();
    const tabsBefore=await chrome.tabs.query({});
    const knownTabIds=new Set(tabsBefore.map(t=>t.id));
    await report(item.application_id,'in_progress','apply_button_detected',`Detected Apply action: ${applyFrame.applyText||'Apply'}.`,prevUrl);
    const sHud=await getState(); if(sHud) await pushHud(tabId, sHud, `Clicking "${applyFrame.applyText||'Apply'}"…`);

    let clickRes=null;
    try {
      clickRes=await chrome.tabs.sendMessage(tabId,{type:'JOBPILOT_CLICK_APPLY'},{frameId:applyFrame.frameId});
    } catch {}
    if(!clickRes?.ok && applyFrame.applyHref && isWebUrl(applyFrame.applyHref)) {
      await chrome.tabs.update(tabId,{url:applyFrame.applyHref});
    } else if(!clickRes?.ok) {
      throw new Error(clickRes?.message||'Could not activate the detected Apply button.');
    }

    let nextHopNeeded=false;
    for(let attempt=0;attempt<34;attempt++) {
      await sleep(750);
      const sCheck=await getState();
      if(!sCheck?.running) return {status:'stopped',tabId};
      try {
        const allTabs=await chrome.tabs.query({});
        const opened=allTabs.find(t=>!knownTabIds.has(t.id) && (t.openerTabId===tabId || t.active) && isWebUrl(t.url||''));
        if(opened) {
          const oldId=tabId;
          tabId=opened.id;
          sCheck.tabId=tabId;
          await trackTabApp(tabId, item.application_id, item.candidate_id, 'in_progress');
          await setState(sCheck);
          try { if(oldId!==tabId) await chrome.tabs.remove(oldId); } catch {}
        }
        const cur=await chrome.tabs.get(tabId);
        if(cur.status==='loading') continue;
        probes=await probeTabFrames(tabId);
        conf=pickBestFrame(probes,'isConfirmation');
        if(conf) return {status:'already_confirmed',confirmationText:conf.confirmationText||'',tabId};
        formFrame=pickBestFrame(probes,'hasForm');
        if(formFrame && !formFrame.hasSpinner) {
          await sleep(700);
          return {status:'ready',frameId:formFrame.frameId,probe:formFrame,tabId};
        }
        loginFrame=pickBestFrame(probes,'isLoginWall');
        if(loginFrame && attempt>=2) {
          if(!loginTried) {
            loginTried=true;
            const loginRes=await tryWorkdayLogin(tabId, loginFrame.frameId, item);
            if(loginRes.stopped) return {status:'stopped',tabId};
            if(loginRes.ok) { nextHopNeeded=true; break; }
            return {status:'login_required',reason:loginRes.reason,tabId};
          }
          return {status:'login_required',reason:'Workday sign-in required.',tabId};
        }
        const nextApply=pickBestFrame(probes,'applyFound');
        if(nextApply && (cur.url!==prevUrl || (nextApply.applyKey||'').toLowerCase()!==prevApplyKey)) {
          nextHopNeeded=true;
          break;
        }
      } catch {}
    }
    if(nextHopNeeded) continue;
    return {status:'no_form_after_apply',tabId};
  }
  return {status:'no_form_after_apply',tabId};
}

async function processLoadedTab(tabId) {
  let s=await getState();
  if(!s||!s.running||s.tabId!==tabId||s.processing||s.index>=s.queue.length)return;
  const item=s.queue[s.index];
  if(item.application_id!==s.currentApplicationId)return;
  s.processing=true;s.pausedForLogin=false;await setState(s);
  await trackTabApp(tabId, item.application_id, item.candidate_id, 'in_progress');

  const pauseForManualLogin=async(message,pageUrl)=>{
    await report(item.application_id,'needs_review','login_required',message,pageUrl);
    const latest=await getState();
    if(!latest) return;
    latest.running=false;
    latest.processing=false;
    latest.submittingClicked=false;
    latest.pausedForLogin=true;
    latest.lastMessage=`Paused: ${message}`;
    await setState(latest);
    await pushHud(tabId, latest, 'Paused · complete sign-in here, then click Continue ↻');
    await notifyBatch('JobPilot paused for Workday sign-in',`Sign in on ${item.company||'Workday'} in the open tab, then click Continue ↻ on the counter.`);
  };

  const finishItem=async(status,stage,message,pageUrl='',confirmationText='')=>{
    await report(item.application_id,status,stage,message,pageUrl,confirmationText);
    await trackTabApp(tabId, item.application_id, item.candidate_id, status);
    const latest=await getState();
    if(!latest) return;
    syncBatchOutcome(latest, item.application_id, status==='submitted'?'submitted':'exception');
    if(status==='submitted') {
      latest.lastMessage=`Submitted ✓: ${item.company} — ${item.job_title}`;
      latest.lastCompletedStatus='submitted';
      latest.index++;
      latest.currentApplicationId=null;
      latest.processing=false;
      latest.submittingClicked=false;
      latest.pausedForLogin=false;
      await setState(latest);
      await pushHud(tabId, latest, 'Submission verified ✓ · Opening next job…');
      if(latest.running) await scheduleNext(1100);
    } else {
      // Never silently skip an application that did not reach a verified
      // submission state. Keep the current job selected and pause for review.
      latest.lastMessage=`Paused for review (${item.company}): ${message}`;
      latest.lastCompletedStatus=status;
      latest.running=false;
      latest.processing=false;
      latest.submittingClicked=false;
      latest.pausedForLogin=false;
      latest.pausedForReview=true;
      await setState(latest);
      await pushHud(tabId, latest, 'Application not verified · Paused for review');
      await notifyBatch('JobPilot paused for application review',`${item.company||'Current employer'}: ${message}`);
    }
  };

  try {
    await sleep(1500);
    let tab=await chrome.tabs.get(tabId);
    if(!isWebUrl(tab.url)) throw new Error('Not a supported http/https webpage.');
    await report(item.application_id,'in_progress','page_opened','Application page opened by JobPilot.',tab.url);

    const resolved=await resolveFormFrame(tabId,item);
    if(resolved.tabId) tabId=resolved.tabId;
    tab=await chrome.tabs.get(tabId);

    if(resolved.status==='stopped') {
      s=await getState(); if(s){s.processing=false;await setState(s);} return;
    }
    if(resolved.status==='already_confirmed') {
      const txt=resolved.confirmationText||'';
      if(/already applied|submitted/i.test(txt)) {
        await finishItem('submitted','confirmation','Employer portal confirms you have already applied.',tab.url,txt);
      } else {
        await finishItem('needs_review','preflight','Existing confirmation detected; no new submission attempted.',tab.url,txt);
      }
      return;
    }
    if(resolved.status==='login_required') {
      const msg=resolved.reason || 'Employer portal (e.g. Workday) requires sign-in before continuing.';
      if((await getState())?.options?.pauseOnLogin!==false) {
        await pauseForManualLogin(msg,tab.url);
      } else {
        await finishItem('needs_review','login_required',msg,tab.url);
      }
      return;
    }
    if(resolved.status==='no_form' || resolved.status==='no_form_after_apply') {
      const msg=resolved.status==='no_form_after_apply'
        ? 'Apply was clicked, but an application form was not detected within 25 seconds.'
        : 'No clear Apply button or application form was found on this page.';
      await finishItem('needs_review','preflight',msg,tab.url);
      return;
    }

    const resume=await resumeAsBase64(item.candidate_id).catch(e=>({error:e.message}));
    if(resume && item.resume_name) resume.name=item.resume_name;

    let targetFrameId=resolved.frameId;
    let sameSigRetries=0;
    let midLoginTried=false;
    for(let step=1;step<=15;step++) {
      s=await getState();
      if(!s||!s.running) { if(s){s.processing=false;await setState(s);} return; }
      await pushHud(tabId, s, `Step ${step} · filling & validating form…`);
      let result=null;
      try {
        result=await chrome.tabs.sendMessage(tabId,{
          type:'JOBPILOT_AUTOMATE_STEP',
          application:item,
          resume,
          options:s.options||{autoSubmit:true,useAiAnswers:true},
          step
        },{frameId:targetFrameId});
      } catch(err) {
        s=await getState();
        const maxWait=s?.submittingClicked ? 18000 : 8000;
        const startPoll=Date.now();
        let conf=null, nextForm=null, login=null;
        while(Date.now()-startPoll<maxWait) {
          await sleep(900);
          try { tab=await chrome.tabs.get(tabId); } catch { break; }
          if(tab.status==='loading') continue;
          const probes=await probeTabFrames(tabId);
          conf=pickBestFrame(probes,'isConfirmation');
          if(conf) break;
          login=pickBestFrame(probes,'isLoginWall');
          if(login) break;
          nextForm=pickBestFrame(probes,'hasForm');
          if(nextForm && !nextForm.hasSpinner && !s?.submittingClicked) break;
        }
        if(conf) {
          await finishItem('submitted','confirmation','Submission confirmation detected after navigation.',tab.url,conf.confirmationText||'');
          return;
        }
        if(s?.submittingClicked) {
          await finishItem('submission_unknown','response','Submit was clicked and page navigated, but confirmation could not be verified within 18s.',tab.url);
          return;
        }
        if(login) {
          if(!midLoginTried) {
            midLoginTried=true;
            const loginRes=await tryWorkdayLogin(tabId, login.frameId, item);
            if(loginRes.ok) {
              const postProbes=await probeTabFrames(tabId);
              const postForm=pickBestFrame(postProbes,'hasForm');
              if(postForm) { targetFrameId=postForm.frameId; continue; }
            }
          }
          const msg='Employer portal requested sign-in mid-flow.';
          if(s?.options?.pauseOnLogin!==false) await pauseForManualLogin(msg,tab.url);
          else await finishItem('needs_review','login_required',msg,tab.url);
          return;
        }
        if(!nextForm) {
          await finishItem('needs_review','navigation',`Page navigated during step ${step}, but form disappeared: ${err.message}`,tab.url);
          return;
        }
        targetFrameId=nextForm.frameId;
        continue;
      }

      if(!result) throw new Error('No automation result returned from page.');
      if(result.status==='next_step') {
        const prevSig=result.prevSignature||'';
        const prevUrl=result.prevUrl||tab.url;
        await pushHud(tabId, s, `Step ${step} saved · waiting for next section…`);
        const waitStarted=Date.now();
        let advancedForm=null, conf=null, login=null, samePageErr='';
        while(Date.now()-waitStarted<20000) {
          await sleep(750);
          const sCheck=await getState();
          if(!sCheck?.running) { if(sCheck){sCheck.processing=false;await setState(sCheck);} return; }
          try { tab=await chrome.tabs.get(tabId); } catch { break; }
          if(tab.status==='loading') continue;
          const probes=await probeTabFrames(tabId);
          conf=pickBestFrame(probes,'isConfirmation');
          if(conf) break;
          login=pickBestFrame(probes,'isLoginWall');
          if(login) break;
          const candidateForm=pickBestFrame(probes,'hasForm');
          if(candidateForm) {
            if(candidateForm.hasSpinner && Date.now()-waitStarted<15000) continue;
            const moved=(candidateForm.pageSignature && candidateForm.pageSignature!==prevSig) || tab.url!==prevUrl;
            if(moved) {
              advancedForm=candidateForm;
              sameSigRetries=0;
              break;
            }
            if(candidateForm.pageError && Date.now()-waitStarted>=2400) {
              samePageErr=candidateForm.pageError;
              advancedForm=candidateForm;
              break;
            }
            if(!candidateForm.hasSpinner && Date.now()-waitStarted>=4200) {
              advancedForm=candidateForm;
              break;
            }
          }
        }

        if(conf) {
          await finishItem('submitted','confirmation','Submission confirmation detected.',tab.url,conf.confirmationText||'');
          return;
        }
        if(login) {
          if(!midLoginTried) {
            midLoginTried=true;
            const loginRes=await tryWorkdayLogin(tabId, login.frameId, item);
            if(loginRes.ok) {
              const postProbes=await probeTabFrames(tabId);
              const postConf=pickBestFrame(postProbes,'isConfirmation');
              if(postConf) {
                await finishItem('submitted','confirmation','Submission confirmation detected.',tab.url,postConf.confirmationText||'');
                return;
              }
              const postForm=pickBestFrame(postProbes,'hasForm');
              if(postForm) { targetFrameId=postForm.frameId; continue; }
            }
          }
          const msg='Employer portal requested sign-in before the next step.';
          if((await getState())?.options?.pauseOnLogin!==false) await pauseForManualLogin(msg,tab.url);
          else await finishItem('needs_review','login_required',msg,tab.url);
          return;
        }
        if(!advancedForm) {
          await finishItem('needs_review','navigation','Moved to next step, but no form fields or confirmation rendered within 20s.',tab.url);
          return;
        }
        if(samePageErr) {
          sameSigRetries++;
          if(sameSigRetries>1) {
            await finishItem('needs_review','validation',`Portal stayed on step ${step} due to validation: ${samePageErr}`,tab.url);
            return;
          }
        }
        await sleep(500);
        targetFrameId=advancedForm.frameId;
        continue;
      }

      const finalStatus=result.status==='apply_action_required'?'needs_review':(result.status||'failed');
      await finishItem(finalStatus,result.stage||'automation',result.message||'Automation completed.',tab.url,result.confirmation_text||'');
      return;
    }
    await finishItem('needs_review','step_limit','The application exceeded 15 steps. Paused for manual review.',tab.url);
  } catch(e) {
    const latest=await getState();
    const unknown=!!latest?.submittingClicked;
    await finishItem(
      unknown?'submission_unknown':'needs_review',
      'extension_error',
      unknown?`Submit was triggered, but outcome could not be confirmed: ${e.message}`:`Automation paused: ${e.message}`,
      item.apply_url||item.job_url
    );
  }
}

// Auto-update application to 'submitted' whenever a tracked tab reaches confirmation,
// auto-resume login-paused Workday tabs once sign-in finishes, and keep HUD live!
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab)=>{
  if(changeInfo.status!=='complete' || !isWebUrl(tab?.url||'')) return;
  (async()=>{
    const s=await getState();
    if(s?.running && s.tabId===tabId) {
      await pushHud(tabId, s, 'Page loaded · applying…');
    }
    const probes=await probeTabFrames(tabId);
    if(s && !s.running && s.pausedForLogin && s.tabId===tabId && !s.processing) {
      const hasForm=pickBestFrame(probes,'hasForm');
      const isLogin=pickBestFrame(probes,'isLoginWall');
      if(hasForm && !isLogin) {
        s.running=true;
        s.pausedForLogin=false;
        s.lastMessage=`Signed in — resuming ${s.queue[s.index]?.company||''}`;
        await setState(s);
        await pushHud(tabId, s, 'Sign-in detected · resuming application…');
        processLoadedTab(tabId).catch(()=>{});
        return;
      }
    }
    const map=await getTrackedTabs();
    const entry=map[String(tabId)];
    if(!entry || entry.status==='submitted') return;
    if(s?.running && s.tabId===tabId && s.processing) return;
    const conf=pickBestFrame(probes,'isConfirmation');
    if(conf) {
      await markTrackedSubmitted(tabId, tab.url, conf.confirmationText||'');
    } else {
      for(const p of probes) {
        try { await chrome.tabs.sendMessage(tabId,{type:'JOBPILOT_WATCH_CONFIRMATION'},{frameId:p.frameId}); } catch {}
      }
    }
  })().catch(()=>{});
});

chrome.runtime.onMessage.addListener((message,sender,sendResponse)=>{
  (async()=>{
    if(message?.type==='JOBPILOT_LOCAL_WD_SETTINGS') {
      let u;try{u=new URL(sender.url||'');}catch{throw Error('Untrusted settings sender.');}
      if(sender.frameId!==0 || !['http://127.0.0.1:8000','http://localhost:8000'].includes(u.origin) || !['/','/index.html'].includes(u.pathname)) throw Error('Settings are restricted to the local JobPilot dashboard.');
      const cid=message.candidateId;
      if(typeof cid!=='string'||!/^[a-zA-Z0-9_-]{1,128}$/.test(cid)) throw Error('Invalid candidate.');
      const key='wdPassword:'+cid;
      if(message.action==='save') {
        if(typeof message.password!=='string'||!message.password.length||message.password.length>512) throw Error('Enter a valid Workday password.');
        await chrome.storage.session.set({[key]:message.password});
      } else if(message.action==='clear') await chrome.storage.session.remove(key);
      else if(message.action!=='status') throw Error('Unknown settings action.');
      return {ok:true,hasPassword:!!(await chrome.storage.session.get(key))[key]};
    }
    if(message?.apiBase) await chrome.storage.local.set({apiBase:message.apiBase});

    if(message?.type==='JOBPILOT_TRACK_TAB') {
      await trackTabApp(message.tabId, message.applicationId, message.candidateId, message.status||'in_progress');
      return {ok:true};
    }

    if(message?.type==='JOBPILOT_TAB_CONFIRMED') {
      const tabId=sender?.tab?.id;
      if(tabId) {
        const batch=await getState();
        // While the sequential worker owns this tab, it alone finalizes the item.
        // This avoids a race where the observer and worker both increment the queue.
        if(batch?.running && batch.processing && batch.tabId===tabId) return {ok:true,deferred:true};
        const updated=await markTrackedSubmitted(tabId, message.page_url||sender.tab.url||'', message.confirmation_text||'');
        return {ok:true,updated};
      }
      return {ok:false};
    }

    if(message?.type==='JOBPILOT_START_BATCH') {
      if((await getState())?.running) throw new Error('A batch is already active.');
      let data=await api(`/api/extension/queue?candidate_id=${encodeURIComponent(message.candidate_id)}&limit=100`);
      if(!data.queue?.length) {
        await api('/api/extension/prepare-queue',{method:'POST',body:JSON.stringify({candidate_id:message.candidate_id,threshold:75,job_ids:[]})});
        data=await api(`/api/extension/queue?candidate_id=${encodeURIComponent(message.candidate_id)}&limit=100`);
      }
      if(!data.queue?.length) throw new Error('No eligible jobs in queue. Import jobs or prepare matches first.');
      const state={
        running:true,processing:false,opening:false,submittingClicked:false,pausedForLogin:false,
        candidateId:message.candidate_id,
        apiBase:message.apiBase||await getApiBase(),
        options:message.options||{autoSubmit:true,useAiAnswers:true,pauseOnLogin:true,autoLogin:true,autoCreateAccount:true,},
        queue:data.queue,index:0,submitted:0,exceptions:0,
        submittedIds:[],exceptionIds:[],lastCompletedStatus:'',
        tabId:null,currentApplicationId:null,
        startedAt:new Date().toISOString(),lastMessage:'Starting bulk application run.'
      };
      await setState(state);await scheduleNext(150);return {ok:true,count:data.queue.length};
    }

    if(message?.type==='JOBPILOT_RESUME_BATCH') {
      const s=await getState();if(!s||s.index>=s.queue.length||s.running)throw new Error('No paused batch to resume.');
      if(message.options) s.options=message.options;
      if(message.apiBase) s.apiBase=message.apiBase;
      const curAppId=s.queue[s.index]?.application_id;
      if(curAppId && s.currentApplicationId===curAppId) {
        const st=s.submittingClicked?'submission_unknown':'skipped';
        await report(curAppId,st,'user_skip','User pressed Skip/Next; current application was abandoned and left open for manual review.');
        syncBatchOutcome(s, curAppId, st==='skipped'?'exception':'exception');
        s.lastCompletedStatus=st;
        s.index++;
      }
      s.running=true;s.processing=false;s.opening=false;s.submittingClicked=false;s.pausedForLogin=false;s.pausedForReview=false;
      await setState(s);await scheduleNext(250);return {ok:true};
    }

    if(message?.type==='JOBPILOT_RETRY_CURRENT') {
      const s=await getState();
      if(!s||s.index>=s.queue.length||s.running||!s.tabId) throw new Error('No paused application tab to retry.');
      try { await chrome.tabs.get(s.tabId); } catch { throw new Error('The paused tab was closed. Use Skip & continue instead.'); }
      if(message.options) s.options=message.options;
      if(message.apiBase) s.apiBase=message.apiBase;
      s.running=true;s.processing=false;s.submittingClicked=false;s.pausedForLogin=false;
      s.currentApplicationId=s.queue[s.index].application_id;
      s.lastMessage=`Continuing ${s.queue[s.index].company||''} — ${s.queue[s.index].job_title||''}`;
      await setState(s);
      await pushHud(s.tabId, s, 'Resuming application on this tab…');
      processLoadedTab(s.tabId).catch(async e=>{
        const latest=await getState();
        if(latest){latest.running=false;latest.processing=false;latest.lastMessage='Retry stopped: '+e.message;await setState(latest);}
      });
      return {ok:true};
    }

    if(message?.type==='JOBPILOT_STOP_BATCH') {
      await stopBatch('Stopped by user.', false);
      return {ok:true};
    }

    if(message?.type==='JOBPILOT_GENERATE_ANSWER') {
      return await api('/api/ai/application-answer',{method:'POST',body:JSON.stringify({
        candidate_id:message.candidate_id,job_id:message.job_id||'',job_title:message.job_title||'',
        job_description:message.job_description||'',question:message.question||''
      })});
    }

    if(message?.type==='JOBPILOT_GET_BATCH') return {state:await getState()};

    if(message?.type==='JOBPILOT_SUBMITTING') {
      const s=await getState();
      if(s && s.currentApplicationId===message.application_id) {
        s.submittingClicked=true;
        await setState(s);
        if(s.tabId) await pushHud(s.tabId, s, 'Submitting application…');
      }
      try { await report(message.application_id,'submitting','submit_clicked','JobPilot triggered the application submit control.',message.page_url||''); } catch(e) { return {ok:false,error:e.message}; }
      return {ok:true};
    }
  })().then(sendResponse).catch(e=>sendResponse({ok:false,error:e.message}));
  return true;
});

chrome.runtime.onInstalled.addListener(()=>console.info('JobPilot automation engine v0.10.0 installed.'));
chrome.alarms.onAlarm.addListener(a=>{
  if(a.name==='jobpilot-next') {
    openCurrent().catch(async e=>{
      const s=await getState();
      if(s){s.running=false;s.processing=false;s.submittingClicked=false;s.lastMessage='Stopped safely: '+e.message;await setState(s);}
    });
  }
});
chrome.runtime.onStartup.addListener(async()=>{
  const s=await getState();
  if(s?.running){s.running=false;s.processing=false;s.opening=false;s.submittingClicked=false;s.lastMessage='Interrupted batch after browser restart: check tracker before resuming.';await setState(s);}
});
