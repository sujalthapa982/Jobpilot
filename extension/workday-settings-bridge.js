// Only the local JobPilot dashboard may save or clear a candidate credential.
(() => {
  if(window.top!==window || !['/','/index.html'].includes(location.pathname)) return;
  window.addEventListener('message', async event => {
    const m=event.data;
    if(event.source!==window || event.origin!==location.origin || m?.type!=='JP_WD_SETTINGS_REQUEST' || typeof m.requestId!=='string') return;
    if(!['status','save','clear'].includes(m.action)) return;
    let result;
    try { result=await chrome.runtime.sendMessage({type:'JOBPILOT_LOCAL_WD_SETTINGS',action:m.action,candidateId:m.candidateId,password:m.action==='save'?m.password:undefined}); }
    catch { result={ok:false,error:'Extension connection lost. Reload the JobPilot tab.'}; }
    window.postMessage({type:'JP_WD_SETTINGS_RESPONSE',requestId:m.requestId,ok:result?.ok===true,hasPassword:result?.hasPassword===true,error:result?.error||''},location.origin);
  });
})();
