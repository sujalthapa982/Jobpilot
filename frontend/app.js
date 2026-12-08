const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const state={page:'dashboard',candidates:[],jobs:[],matches:[],applications:[],selectedCandidate:null,threshold:75,selectedJobs:new Set(),dark:false};
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
async function api(path,opts={}){const r=await fetch('/api'+path,opts);let d;try{d=await r.json()}catch{d={detail:await r.text()}}if(!r.ok)throw new Error(d.detail||'Request failed');return d}
function toast(msg){const t=$('#toast');t.textContent=msg;t.classList.add('show');setTimeout(()=>t.classList.remove('show'),3000)}
function nav(page){state.page=page;$$('.page').forEach(x=>x.classList.toggle('active',x.id==='page-'+page));$$('.nav-item').forEach(x=>x.classList.toggle('active',x.dataset.page===page));$('#crumb-current').textContent=({dashboard:'Overview',datasets:'Datasets',candidates:'Candidates',jobs:'Job discovery',applications:'Applications',extension:'Extension',settings:'Settings',ai:'JobPilot AI'})[page];if(page==='datasets')loadImports();if(page==='candidates')loadCandidates();if(page==='jobs'){loadCandidates();loadIntegrationStatus()}if(page==='ai'){loadCandidates();loadIntegrationStatus()};if(page==='settings')loadIntegrationStatus();if(page==='applications')loadApplications();if(page==='extension'){loadCandidates();loadQueue()} }
$$('[data-page]').forEach(b=>b.addEventListener('click',()=>nav(b.dataset.page)));$$('[data-goto]').forEach(b=>b.addEventListener('click',()=>nav(b.dataset.goto)));
const themeToggle=$('#theme-toggle');if(themeToggle)themeToggle.onclick=()=>toast('JobPilot uses the Sterling Path midnight theme.');$('#help-btn').onclick=()=>toast('Tip: import a CSV/XLSX, create a candidate, then run matching.');
async function refreshOverview(){const d=await api('/overview');$('#stat-jobs').textContent=d.jobs;$('#stat-candidates').textContent=d.candidates;$('#stat-prepared').textContent=d.prepared;$('#stat-submitted').textContent=d.submitted;$('#nav-jobs-count').textContent=d.jobs;$('#nav-app-count').textContent=d.applications;const a=await api('/applications');state.applications=a;renderRecent(a.slice(0,5));renderPipeline(a)}
function renderPipeline(a){const counts=['prepared','in_progress','submitting','submitted','submission_unknown','needs_review','interview','rejected','failed','skipped'].map(s=>({s,n:a.filter(x=>x.status===s).length}));const max=Math.max(1,...counts.map(x=>x.n));$('#pipeline-bars').innerHTML=counts.some(x=>x.n)?counts.map(x=>`<div class="bar-col"><b>${x.n}</b><div class="bar" style="height:${Math.max(5,x.n/max*72)}px"></div><span>${x.s.replace('_',' ')}</span></div>`).join(''):'<div class="empty-inline">Your application activity will appear here.</div>'}
function appRows(a){return `<table class="data-table"><thead><tr><th>Role</th><th>Candidate</th><th>Match</th><th>Status</th><th>Updated</th></tr></thead><tbody>${a.map(x=>`<tr><td><b>${esc(x.job_title)}</b><br><span class="muted">${esc(x.company)}</span></td><td>${esc(x.candidate_name||'')}</td><td>${Math.round(x.match_score)}%</td><td><span class="status-chip ${x.status==='submitted'||x.status==='interview'?'success':x.status==='failed'||x.status==='submission_unknown'||x.status==='needs_review'?'danger':'neutral'}">${esc(x.status)}</span></td><td>${new Date(x.updated_at).toLocaleDateString()}</td></tr>`).join('')}</tbody></table>`}
function renderRecent(a){$('#recent-apps').innerHTML=a.length?appRows(a):'<div class="empty-state compact"><span class="empty-symbol">↗</span><b>No applications yet</b><p>Import a dataset, create a candidate and prepare your first batch.</p></div>'}
async function loadImports(){
  const a=await api('/imports');
  $('#imports-list').innerHTML=a.length?`<table class="data-table"><thead><tr><th>File</th><th>Rows</th><th>Imported</th><th>Duplicates</th><th>Skipped</th><th>Date</th><th>Actions</th></tr></thead><tbody>${a.map(x=>`<tr><td><b>${esc(x.filename)}</b></td><td>${x.total_rows}</td><td>${x.imported_rows}</td><td>${x.duplicate_rows}</td><td>${x.failed_rows}</td><td>${new Date(x.created_at).toLocaleString()}</td><td><button class="button secondary btn-sm" data-delete-import="${esc(x.id)}" data-filename="${esc(x.filename)}">Delete</button></td></tr>`).join('')}</tbody></table>`:'<div class="empty-state compact">No datasets imported yet.</div>';
  $$('[data-delete-import]').forEach(b=>b.onclick=async()=>{
    if(!confirm(`Delete dataset "${b.dataset.filename}" and all jobs and applications imported from it?`))return;
    try{
      const d=await api('/imports/'+b.dataset.deleteImport,{method:'DELETE'});
      state.matches=[];state.selectedJobs.clear();
      toast(`Deleted dataset (${d.jobs_deleted} job(s) removed)`);
      await loadImports();await refreshOverview();
    }catch(e){toast(e.message);}
  });
}
$('#clear-all-datasets')?.addEventListener('click',async()=>{
  if(!confirm('Delete ALL imported datasets, discovered jobs, and application records? Candidate profiles and resumes will be kept.'))return;
  try{
    const d=await api('/jobs',{method:'DELETE'});
    state.matches=[];state.selectedJobs.clear();
    toast(`Cleared ${d.jobs_deleted} job(s) and ${d.imports_deleted} dataset(s)`);
    await loadImports();await refreshOverview();
  }catch(e){toast(e.message);}
});
$('#choose-dataset').onclick=$('#browse-dataset').onclick=()=>$('#dataset-file').click();const dz=$('.upload-card');dz.addEventListener('dragover',e=>{e.preventDefault();dz.style.borderColor='#78956a'});dz.addEventListener('dragleave',()=>dz.style.borderColor='');dz.addEventListener('drop',e=>{e.preventDefault();dz.style.borderColor='';if(e.dataTransfer.files[0])uploadDataset(e.dataTransfer.files[0])});$('#dataset-file').onchange=e=>{if(e.target.files[0])uploadDataset(e.target.files[0])};
async function uploadDataset(file){$('#dataset-upload-status').textContent='Importing '+file.name+'…';const fd=new FormData();fd.append('file',file);try{const d=await api('/jobs/import',{method:'POST',body:fd});$('#dataset-upload-status').textContent=`Imported ${d.imported_rows} jobs · ${d.duplicate_rows} duplicates · ${d.failed_rows} skipped`;toast('Dataset imported successfully');await loadImports();await refreshOverview()}catch(e){$('#dataset-upload-status').textContent=e.message;toast(e.message)}}
async function loadCandidates(){state.candidates=await api('/candidates');$('#candidate-count-label').textContent=state.candidates.length+' profiles';renderCandidateList();fillCandidateSelects()}
function fillCandidateSelects(){const opts=state.candidates.map(c=>`<option value="${c.id}">${esc(c.name)}</option>`).join('');for(const id of ['match-candidate','application-candidate-filter','extension-candidate','direct-job-candidate']){const el=$('#'+id);if(!el)continue;const val=el.value;el.innerHTML=(id==='match-candidate'||id==='extension-candidate'?'<option value="">Select candidate</option>':'<option value="">All candidates</option>')+opts;if([...el.options].some(o=>o.value===val))el.value=val}}
function renderCandidateList(){const root=$('#candidate-list');if(!state.candidates.length){root.innerHTML='<div class="empty-state"><span class="empty-symbol">♙</span><b>No candidate profiles</b><p>Add a profile or upload a resume to extract candidate information.</p><button class="button primary" id="empty-add-candidate">Create candidate</button></div>';$('#empty-add-candidate').onclick=showCandidateModal;return}root.innerHTML=state.candidates.map(c=>{const att=getCandidateAttention(c).issues.length;return `<div class="candidate-list-item ${state.selectedCandidate===c.id?'selected':''}" data-id="${c.id}"><div class="candidate-avatar">${esc((c.name||'?').split(' ').map(x=>x[0]).slice(0,2).join('').toUpperCase())}</div><span><b>${esc(c.name)}</b><small>${esc(c.headline||c.email||'Candidate profile')}</small></span>${att?`<span class="attention-pill" title="${att} item(s) need attention">! ${att}</span>`:`<span class="count">${c.skills.length} skills</span>`}</div>`;}).join('');$$('.candidate-list-item').forEach(x=>x.onclick=()=>selectCandidate(x.dataset.id));if(!state.selectedCandidate||!state.candidates.some(c=>c.id===state.selectedCandidate))selectCandidate(state.candidates[0].id)}
function showCandidateModal(){const root=$('#modal-root');root.innerHTML=`<div class="modal-backdrop"><div class="modal"><h2>Create candidate profile</h2><p>Each profile has its own resume, parsed details and application history.</p><div class="field"><label>Candidate name</label><input id="new-candidate-name" placeholder="e.g. Alex Morgan" autofocus></div><div class="field" style="margin-top:10px"><label>Email (optional)</label><input id="new-candidate-email" placeholder="alex@example.com"></div><div class="field" style="margin-top:10px"><label>Country</label><input id="new-candidate-country" placeholder="e.g. India or United States"></div><div class="modal-actions"><button class="button secondary" id="cancel-modal">Cancel</button><button class="button primary" id="save-candidate">Create profile</button></div></div></div>`;$('#cancel-modal').onclick=()=>root.innerHTML='';$('#save-candidate').onclick=async()=>{const name=$('#new-candidate-name').value.trim();if(!name)return toast('Enter a candidate name');try{const c=await api('/candidates',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name,email:$('#new-candidate-email').value,country:$('#new-candidate-country').value})});root.innerHTML='';state.selectedCandidate=c.id;await loadCandidates();toast('Candidate profile created')}catch(e){toast(e.message)}}}
$('#add-candidate').onclick=$('#empty-add-candidate')?.addEventListener?.('click',showCandidateModal);$('#add-candidate').onclick=showCandidateModal;
const US_STATE_ABBR={al:'Alabama',ak:'Alaska',az:'Arizona',ar:'Arkansas',ca:'California',co:'Colorado',ct:'Connecticut',de:'Delaware',fl:'Florida',ga:'Georgia',hi:'Hawaii',id:'Idaho',il:'Illinois',in:'Indiana',ia:'Iowa',ks:'Kansas',ky:'Kentucky',la:'Louisiana',me:'Maine',md:'Maryland',ma:'Massachusetts',mi:'Michigan',mn:'Minnesota',ms:'Mississippi',mo:'Missouri',mt:'Montana',ne:'Nebraska',nv:'Nevada',nh:'New Hampshire',nj:'New Jersey',nm:'New Mexico',ny:'New York',nc:'North Carolina',nd:'North Dakota',oh:'Ohio',ok:'Oklahoma',or:'Oregon',pa:'Pennsylvania',ri:'Rhode Island',sc:'South Carolina',sd:'South Dakota',tn:'Tennessee',tx:'Texas',ut:'Utah',vt:'Vermont',va:'Virginia',wa:'Washington',wv:'West Virginia',wi:'Wisconsin',wy:'Wyoming',dc:'District of Columbia'};
function parseCandidateLoc(loc){
  const raw=String(loc||'').trim();
  const zipMatch=raw.match(/\b(\d{5}(?:-\d{4})?)\b/);
  const parts=raw.replace(/\b\d{5}(?:-\d{4})?\b/,'').split(',').map(x=>x.trim()).filter(Boolean);
  const city=parts[0]||'';
  let st=parts[1]||'';
  if(st && US_STATE_ABBR[st.toLowerCase()]) st=US_STATE_ABBR[st.toLowerCase()];
  return {city,state:st,zip:zipMatch?zipMatch[1]:'',country:/india/i.test(raw)?'India':'United States of America'};
}
function getCandidateAttention(c){
  const issues=[];
  if(!String(c.email||'').trim()) issues.push('Email missing');
  if(!String(c.phone||'').trim()) issues.push('Phone number missing');
  if(!String(c.location||'').trim()) issues.push('Location missing');
  if(!c.resume_name) issues.push('Resume not uploaded');
  if(!c.skills?.length) issues.push('Skills list empty');
  const bank=c.answer_bank||{};
  const blankAnswers=Object.entries(bank).filter(([,v])=>!String(v||'').trim()).map(([k])=>k);
  for(const k of blankAnswers) issues.push('Blank answer: '+k);
  return {issues,blankAnswers};
}
function buildWorkdayTemplateEntries(c){
  const parts=(c.name||'').trim().split(/\s+/);
  const loc=parseCandidateLoc(c.location);
  return [
    ['First Name', parts[0]||''],
    ['Last Name', parts.slice(1).join(' ')||''],
    ['Address Line 1', ''],
    ['City', loc.city],
    ['State', loc.state],
    ['Postal Code', loc.zip],
    ['Country', loc.country],
    ['Phone Device Type', 'Mobile'],
    ['Workday referral rule', 'First available'],
    ['Previous Worker', ''],
    ['Work Authorization', 'Yes'],
    ['Sponsorship', 'No'],
    ['At least 18 years old', 'Yes'],
    ['Desired Compensation', ''],
    ['Non-Compete Agreement', 'No'],
    ['Relatives Employed', 'No'],
    ['Gender', 'Decline to Self Identify'],
    ['Race/Ethnicity', 'Decline to Self Identify'],
    ['Veteran Status', 'I am not a protected veteran'],
    ['Disability Status', 'I do not wish to answer'],
    ['Terms and Conditions', 'Yes']
  ];
}
function parseAnswerLines(text){
  const answers={};
  for(const line of String(text||'').split('\n')){
    const t=line.trim();
    if(!t) continue;
    const i=t.indexOf('=');
    if(i<1) throw Error('Format each line as: Question = Answer (missing "=" on: '+t.slice(0,40)+')');
    const k=t.slice(0,i).trim();
    const v=t.slice(i+1).trim();
    if(!k) throw Error('Question cannot be blank before "="');
    answers[k]=v;
  }
  return answers;
}
function wdSettingsRequest(action,candidateId,password){
  return new Promise((resolve,reject)=>{
    const requestId=crypto.randomUUID();
    const handler=e=>{if(e.source!==window||e.origin!==location.origin||e.data?.type!=='JP_WD_SETTINGS_RESPONSE'||e.data.requestId!==requestId)return;clearTimeout(timer);window.removeEventListener('message',handler);e.data.ok?resolve(e.data):reject(Error(e.data.error||'Extension settings unavailable.'));};
    const timer=setTimeout(()=>{window.removeEventListener('message',handler);reject(Error('Install or reload JobPilot v0.10.0 extension, then refresh this page.'));},3000);
    window.addEventListener('message',handler);
    window.postMessage({type:'JP_WD_SETTINGS_REQUEST',requestId,action,candidateId,password},location.origin);
  });
}
async function selectCandidate(id){
  state.selectedCandidate=id;renderCandidateList();
  const c=state.candidates.find(x=>x.id===id);if(!c)return;
  const {issues}=getCandidateAttention(c);
  const root=$('#candidate-detail');
  const missStyle=v=>!String(v||'').trim()?' style="border-color:#d44858!important;background:#240d12!important"':'';
  root.innerHTML=`<div class="candidate-detail-head"><div class="candidate-avatar">${esc(c.name.split(' ').map(x=>x[0]).slice(0,2).join('').toUpperCase())}</div><div><h2>${esc(c.name)}</h2><p>${esc(c.email||'No email')} · ${esc(c.location||'Location not set')}</p></div><div class="detail-actions"><button class="button secondary" id="delete-candidate">Delete</button><button class="button primary" id="save-profile">Save changes</button></div></div>${issues.length?`<div class="attention-card"><b>Attention needed before bulk apply (${issues.length})</b>Complete the fields highlighted in red so Workday applications don't pause:<div class="attention-pills">${issues.map(x=>`<span class="attention-pill">${esc(x)}</span>`).join('')}</div></div>`:''}<div class="profile-form"><div class="field"><label>Full name</label><input id="p-name" value="${esc(c.name)}"${missStyle(c.name)}></div><div class="field"><label>Headline</label><input id="p-headline" value="${esc(c.headline)}" placeholder="e.g. Data Analyst"></div><div class="field"><label>Email *</label><input id="p-email" value="${esc(c.email)}"${missStyle(c.email)}></div><div class="field"><label>Phone *</label><input id="p-phone" value="${esc(c.phone)}"${missStyle(c.phone)}></div><div class="field"><label>Location *</label><input id="p-location" value="${esc(c.location)}" placeholder="City, State / Region"${missStyle(c.location)}></div><div class="field"><label>Country</label><input id="p-country" value="${esc(c.country||'')}" placeholder="e.g. India or United States"></div><div class="field"><label>Skills (comma separated) *</label><input id="p-skills" value="${esc(c.skills.join(', '))}"${missStyle(c.skills.length?'ok':'')}></div><div class="field full"><label>Summary</label><textarea id="p-summary">${esc(c.summary)}</textarea></div><div class="field full"><label>Education (one item per line)</label><textarea id="p-education">${esc(c.education.join('\n'))}</textarea></div><div class="field full"><label>Experience (one item per line)</label><textarea id="p-experience">${esc(c.experience.join('\n'))}</textarea></div><div class="field full"><label>Projects (one item per line)</label><textarea id="p-projects">${esc(c.projects.join('\n'))}</textarea></div><div class="field full"><label>Links (one URL per line)</label><textarea id="p-links">${esc(c.links.join('\n'))}</textarea></div><div class="field full"><label>Certifications (one item per line)</label><textarea id="p-certifications">${esc(c.certifications.join('\n'))}</textarea></div></div><div class="resume-strip"${!c.resume_name?' style="border-color:#c43c4b;background:#2f1218"':''}><span>▧</span><div><b>${c.resume_name?esc(c.resume_name):'No resume uploaded (Required)'}</b><small>${c.resume_name?'Stored locally · PDF, DOCX or TXT':'Upload a PDF/DOCX/TXT resume to attach during bulk apply'}</small></div><input id="resume-file" type="file" accept=".pdf,.docx,.txt" hidden><button class="button secondary" id="upload-resume">${c.resume_name?'Replace resume':'Upload resume'}</button></div>`;
  const wd=document.createElement('section');wd.className='field';wd.style.cssText='margin-top:20px;padding:16px;border:1px solid var(--border,#46536a);border-radius:12px';
  const saved=c.answer_bank||{};
  wd.innerHTML=`<h3>Workday details</h3><p class="muted">Set once per browser session. Password is held by the extension, never saved to the database. Use only candidate-authorized credentials.</p><div class="field"><label>Workday password</label><input type="password" id="wd-main-password" autocomplete="new-password" spellcheck="false" placeholder="Enter or update password"></div><small id="wd-main-status" role="status">Checking extension…</small><div class="profile-form" style="margin-top:12px"><div class="field"><label>Previously employed by this employer?</label><select id="wd-main-former"><option value="">Select confirmed answer</option><option value="Yes">Yes</option><option value="No">No</option></select></div><div class="field"><label>Country</label><input id="wd-main-country" value="${esc(saved.Country||'')}" placeholder="e.g. United States of America"></div><div class="field full"><label>Referral source rule</label><select id="wd-main-referral"><option value="First available">First available option (including nested options)</option><option value="Saved answer">Use verified answer bank</option></select><small class="muted">First option may not reflect the actual referral source. Choose the saved-answer mode when accuracy matters.</small></div></div><div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px"><button class="button primary" id="wd-main-save" type="button">Save Workday details</button><button class="button secondary" id="wd-main-clear" type="button">Clear saved password</button></div>`;
  root.append(wd);
  const status=wd.querySelector('#wd-main-status'), pw=wd.querySelector('#wd-main-password');
  const former=wd.querySelector('#wd-main-former'),country=wd.querySelector('#wd-main-country'),referral=wd.querySelector('#wd-main-referral');
  former.value=saved['Previous Worker']||saved['Former Employee']||'';referral.value=saved['Workday referral rule']==='Saved answer'?'Saved answer':'First available';
  const showStatus=x=>{status.textContent=x.hasPassword?'Password saved for this candidate (browser session).':'No password saved for this candidate.';};
  wdSettingsRequest('status',id).then(showStatus).catch(e=>status.textContent=e.message);
  wd.querySelector('#wd-main-save').onclick=async()=>{const button=wd.querySelector('#wd-main-save');button.disabled=true;try{
    if(!former.value||!country.value.trim())throw Error('Confirm previous employment and country first.');
    const password=pw.value;const response=await wdSettingsRequest(password?'save':'status',id,password||undefined);pw.value='';showStatus(response);
    const latest=(await api('/extension/profile/'+encodeURIComponent(id))).answer_bank||{};
    const answers={...latest,'Previous Worker':former.value,Country:country.value.trim(),'Workday referral rule':referral.value};
    await api('/candidates/'+encodeURIComponent(id)+'/answers',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({answers})});
    c.answer_bank=answers;toast(response.hasPassword?'Workday details saved':'Answers saved; enter a password before running automation.');
    if(state.selectedCandidate===id)selectCandidate(id);
  }catch(e){status.textContent=e.message;toast(e.message);}finally{button.disabled=false;}};
  wd.querySelector('#wd-main-clear').onclick=async()=>{try{showStatus(await wdSettingsRequest('clear',id));pw.value='';}catch(e){status.textContent=e.message;}};
  const bank=document.createElement('div');bank.className='field';bank.style.marginTop='20px';
  bank.innerHTML=`<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap"><label style="margin:0">Candidate-approved Workday &amp; screening answers (red = needs your attention)</label><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="button secondary btn-sm" type="button" id="insert-wd-template">Insert full Workday answer template</button><button class="button secondary btn-sm" type="button" id="add-answer-row">+ Add question</button><button class="button secondary btn-sm" type="button" id="toggle-raw-bank">Raw text mode</button></div></div><div id="bank-structured" class="bank-table"></div><textarea id="p-answers" rows="12" style="display:none;margin-top:10px" placeholder="Question = Answer (one per line)"></textarea><div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap"><button class="button primary" id="save-answers">Save verified answers</button></div>`;
  root.append(bank);
  let workingAnswers={...(c.answer_bank||{})};
  let rawMode=false;
  const renderBankTable=()=>{
    const tbl=$('#bank-structured');
    const entries=Object.entries(workingAnswers);
    if(!entries.length){
      tbl.innerHTML='<div class="empty-inline" style="padding:14px">No answers saved yet. Click <b>Insert full Workday answer template</b> to populate standard Workday questions.</div>';
      return;
    }
    tbl.innerHTML=entries.map(([q,a],idx)=>{
      const missing=!String(a||'').trim();
      return `<div class="bank-row ${missing?'missing':''}" data-idx="${idx}"><span class="bank-row-label">${esc(q)}${missing?' <small style="color:#ff7b85">(Needs attention)</small>':''}</span><input type="text" data-bank-val="${idx}" value="${esc(a)}" placeholder="${missing?'Required — enter answer':'Answer'}"><button type="button" class="bank-del" data-bank-del="${idx}" title="Remove">✕</button></div>`;
    }).join('');
    $$('[data-bank-val]').forEach(inp=>{
      inp.oninput=()=>{
        const k=Object.keys(workingAnswers)[Number(inp.dataset.bankVal)];
        if(k!==undefined){
          workingAnswers[k]=inp.value;
          inp.closest('.bank-row')?.classList.toggle('missing', !inp.value.trim());
        }
      };
    });
    $$('[data-bank-del]').forEach(btn=>{
      btn.onclick=()=>{
        const k=Object.keys(workingAnswers)[Number(btn.dataset.bankDel)];
        if(k!==undefined){ delete workingAnswers[k]; renderBankTable(); }
      };
    });
  };
  const syncTextFromObj=()=>{$('#p-answers').value=Object.entries(workingAnswers).map(([q,a])=>`${q} = ${a}`).join('\n');};
  renderBankTable();syncTextFromObj();
  $('#toggle-raw-bank').onclick=()=>{
    try{
      if(rawMode){ workingAnswers=parseAnswerLines($('#p-answers').value); rawMode=false; $('#p-answers').style.display='none'; $('#bank-structured').style.display='flex'; $('#toggle-raw-bank').textContent='Raw text mode'; renderBankTable(); }
      else { syncTextFromObj(); rawMode=true; $('#bank-structured').style.display='none'; $('#p-answers').style.display='block'; $('#toggle-raw-bank').textContent='Table mode'; }
    }catch(e){toast(e.message);}
  };
  $('#add-answer-row').onclick=()=>{
    const q=prompt('Enter the exact question label (e.g. Desired Compensation):');
    if(!q||!q.trim())return;
    if(rawMode){try{workingAnswers=parseAnswerLines($('#p-answers').value);}catch(e){return toast(e.message);}}
    if(!(q.trim() in workingAnswers)) workingAnswers[q.trim()]='';
    if(rawMode) syncTextFromObj(); else renderBankTable();
  };
  $('#insert-wd-template').onclick=()=>{
    if(rawMode){try{workingAnswers=parseAnswerLines($('#p-answers').value);}catch(e){return toast(e.message);}}
    const existingKeys=new Set(Object.keys(workingAnswers).map(k=>k.toLowerCase()));
    let added=0;
    for(const [k,v] of buildWorkdayTemplateEntries(c)){
      if(!existingKeys.has(k.toLowerCase())){ workingAnswers[k]=v; added++; }
    }
    if(!added) return toast('Workday template keys are already present');
    if(rawMode) syncTextFromObj(); else renderBankTable();
    toast('Workday template added — fill any RED boxes, then click Save verified answers');
  };
  $('#save-answers').onclick=async()=>{
    try{
      const answers=rawMode?parseAnswerLines($('#p-answers').value):{...workingAnswers};
      if(!confirm('Confirm these answers are accurate and approved by this candidate.'))return;
      await api('/candidates/'+id+'/answers',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({answers})});
      c.answer_bank=answers;
      toast('Verified answers saved');
      await loadCandidates();state.selectedCandidate=id;selectCandidate(id);
    }catch(e){toast(e.message);}
  };
$('#save-profile').onclick=async()=>{try{const data={name:$('#p-name').value,email:$('#p-email').value,phone:$('#p-phone').value,location:$('#p-location').value,country:$('#p-country').value,headline:$('#p-headline').value,skills:$('#p-skills').value.split(',').map(x=>x.trim()).filter(Boolean),summary:$('#p-summary').value,education:$('#p-education').value.split('\n').filter(Boolean),experience:$('#p-experience').value.split('\n').filter(Boolean),projects:$('#p-projects').value.split('\n').filter(Boolean),links:$('#p-links').value.split('\n').filter(Boolean),certifications:$('#p-certifications').value.split('\n').filter(Boolean)};await api('/candidates/'+id,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});toast('Candidate profile saved');await loadCandidates();state.selectedCandidate=id;selectCandidate(id)}catch(e){toast(e.message)}};
$('#upload-resume').onclick=()=>$('#resume-file').click();$('#resume-file').onchange=async e=>{if(!e.target.files[0])return;const fd=new FormData();fd.append('file',e.target.files[0]);toast('Parsing resume…');try{const d=await api('/candidates/'+id+'/resume',{method:'POST',body:fd});toast('Resume parsed. Review extracted details.');await loadCandidates();state.selectedCandidate=id;selectCandidate(id)}catch(e){toast(e.message)}};
$('#delete-candidate').onclick=async()=>{if(!confirm('Delete this candidate and their application records?'))return;await api('/candidates/'+id,{method:'DELETE'});state.selectedCandidate=null;await loadCandidates();toast('Candidate deleted')}}
$('#add-direct-job')?.addEventListener('click',async()=>{
  const cid=$('#direct-job-candidate').value, url=$('#direct-job-url').value.trim();
  if(!cid)return toast('Select the candidate profile first.');
  if(!url)return toast('Paste a job application URL.');
  const btn=$('#add-direct-job');btn.disabled=true;$('#direct-job-status').textContent='Validating link and adding it to the queue…';
  try{const d=await api('/jobs/direct',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({candidate_id:cid,job_url:url,job_title:$('#direct-job-title').value,company:$('#direct-job-company').value,location:$('#direct-job-location').value})});
    $('#direct-job-status').textContent=`${d.portal}: ${d.job_title} · ${d.status}${d.duplicate?' (already in queue)':' (added)'}`;
    toast(d.message);$('#direct-job-url').value='';await refreshOverview();await loadApplications();
  }catch(e){$('#direct-job-status').textContent=e.message;toast(e.message);}finally{btn.disabled=false;}
});
$('#match-threshold').oninput=e=>{$('#threshold-label').textContent=e.target.value+'%';state.threshold=Number(e.target.value)};
$('#run-matching').onclick=async()=>{const cid=$('#match-candidate').value;if(!cid)return toast('Select a candidate first');try{state.matches=await api(`/matches/${cid}?threshold=0`);state.selectedJobs=new Set();renderMatches();$('#match-result-caption').textContent=`${state.matches.length} jobs scored against ${state.candidates.find(c=>c.id===cid)?.name||'candidate'}.`;updateBulkBar()}catch(e){toast(e.message)}};
function renderMatches(){const q=$('#job-search').value.toLowerCase();const effort=$('#application-effort-filter')?.value||'';const sort=$('#application-sort')?.value||'match';let rows=state.matches.filter(j=>(j.job_title+' '+j.company+' '+j.location).toLowerCase().includes(q)&&(!effort||(j.application_type||'unknown')===effort));if(sort==='easy'||sort==='quick'){const rank={quick_apply:0,short:1,unknown:2,long:3};rows.sort((a,b)=>(rank[a.application_type||'unknown']-rank[b.application_type||'unknown'])||(b.score-a.score));}else if(sort==='newest'){rows.sort((a,b)=>String(b.posted_at||'').localeCompare(String(a.posted_at||'')));}else rows.sort((a,b)=>b.score-a.score);const root=$('#match-results');if(!rows.length){root.innerHTML='<div class="empty-state"><span class="empty-symbol">⌕</span><b>No matching jobs found</b><p>Import more jobs or adjust your search.</p></div>';return}root.innerHTML=rows.map(j=>{const eligible=j.score>=state.threshold;return `<article class="job-card"><div class="job-card-top"><div class="company-mark">${esc((j.company||'J').slice(0,2).toUpperCase())}</div><div class="match-score">${j.score}% <small style="font:9px 'DM Sans';color:var(--muted)">match</small></div></div><h3>${esc(j.job_title)}</h3><div class="company">${esc(j.company||'Company not provided')}</div><div class="job-meta"><span>⌖ ${esc(j.location||'Location not listed')}</span><span>${eligible?'Eligible at current threshold':'Below threshold'}</span></div><div class="job-meta"><span>Application: ${esc(({quick_apply:'Verified One-Click Apply',short:'Short application',long:'Long application',unknown:'Unknown / unverified'})[j.application_type||'unknown'])}</span></div><div class="score-track"><span style="width:${j.score}%"></span></div><div class="skill-tags">${j.matched_skills.slice(0,5).map(s=>`<span class="skill-tag">✓ ${esc(s)}</span>`).join('')}${j.missing_skills.slice(0,3).map(s=>`<span class="skill-tag missing">+ ${esc(s)}</span>`).join('')}</div><div class="job-card-actions"><a href="${esc(j.job_url)}" target="_blank" rel="noopener">Open job ↗</a><label><input type="checkbox" data-job="${j.id}" ${state.selectedJobs.has(j.id)?'checked':''} ${eligible?'':'disabled'}> Select</label></div></article>`}).join('');$$('[data-job]').forEach(x=>x.onchange=()=>{if(x.checked)state.selectedJobs.add(x.dataset.job);else state.selectedJobs.delete(x.dataset.job);updateBulkBar()})}
$('#job-search').oninput=renderMatches;$('#application-effort-filter')?.addEventListener('change',renderMatches);$('#application-sort')?.addEventListener('change',renderMatches);$('#match-threshold').onchange=()=>{state.selectedJobs.clear();renderMatches();updateBulkBar()};function updateBulkBar(){const eligible=state.matches.filter(j=>j.score>=state.threshold);$('#bulk-count').textContent=state.selectedJobs.size?`${state.selectedJobs.size} selected jobs`:`${eligible.length} eligible jobs`;$('#bulk-bar').classList.toggle('show',eligible.length>0)}
function showQueueLaunchModal(cand, preparedCount){
  const root=$('#modal-root');
  const {issues}=cand?getCandidateAttention(cand):{issues:[]};
  root.innerHTML=`<div class="modal-backdrop"><div class="modal" style="width:min(520px,100%)"><h2>${preparedCount} Application(s) Ready in Queue</h2><p>Your applications for <b>${esc(cand?.name||'this candidate')}</b> are now queued and ready.</p><ol class="guide-steps"><li>Click the <b>JobPilot Extension</b> icon in your Chrome / Edge toolbar (top-right puzzle icon).</li><li>Confirm <b>${esc(cand?.name||'the candidate')}</b> is selected under Active Candidate.</li><li>Click <b>Start bulk apply →</b> — a live progress counter will appear on screen as each job runs!</li></ol>${issues.length?`<div class="attention-card"><b>Attention needed on candidate profile (${issues.length})</b>Fix these red items first so Workday doesn't pause:<div class="attention-pills">${issues.map(x=>`<span class="attention-pill">${esc(x)}</span>`).join('')}</div></div>`:''}<div class="modal-actions">${issues.length?`<button class="button secondary" id="guide-fix-cand">Fix candidate details</button>`:''}<button class="button secondary" id="guide-ext-tab">Extension guide</button><button class="button primary" id="guide-apps">View queue &amp; tracker</button></div></div></div>`;
  $('#guide-fix-cand')?.addEventListener('click',()=>{root.innerHTML='';if(cand){state.selectedCandidate=cand.id;nav('candidates');}});
  $('#guide-ext-tab').onclick=()=>{root.innerHTML='';nav('extension');};
  $('#guide-apps').onclick=()=>{root.innerHTML='';nav('applications');};
}
$('#prepare-bulk').onclick=async()=>{const cid=$('#match-candidate').value;if(!cid)return toast('Select a candidate');const cand=state.candidates.find(c=>c.id===cid);const selected=state.selectedJobs.size?state.matches.filter(j=>state.selectedJobs.has(j.id)):state.matches.filter(j=>j.score>=state.threshold);if(!selected.length)return toast('No jobs selected');if(!confirm(`Prepare ${selected.length} application(s) for ${cand?.name}? This will add them to your extension queue.`))return;try{const d=await api('/applications/prepare',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({candidate_id:cid,threshold:state.threshold,job_ids:selected.map(j=>j.id)})});toast(`${d.prepared} applications prepared`);await refreshOverview();showQueueLaunchModal(cand, d.prepared);}catch(e){toast(e.message)}};
async function loadApplications(){state.applications=await api('/applications');fillCandidateSelects();renderApplications()};
function renderApplications(){
  let rows=state.applications;
  const st=$('#application-filter').value,cid=$('#application-candidate-filter').value;
  if(st)rows=rows.filter(x=>x.status===st);
  if(cid)rows=rows.filter(x=>x.candidate_id===cid);
  $('#applications-table').innerHTML=rows.length?`<table class="data-table"><thead><tr><th>Job</th><th>Candidate</th><th>Match</th><th>Automatic status / result</th><th>Attempts</th><th>Actions</th></tr></thead><tbody>${rows.map(x=>`<tr><td><b>${esc(x.job_title)}</b><br><span class="muted">${esc(x.company)}</span></td><td>${esc(x.candidate_name)}</td><td>${Math.round(x.match_score)}%</td><td style="white-space:normal;max-width:340px"><span class="status-chip ${x.status==='submitted'||x.status==='interview'?'success':x.status==='failed'||x.status==='submission_unknown'||x.status==='needs_review'?'danger':'neutral'}">${esc(x.status)}</span><br><span class="muted">${esc(x.result_message||x.notes||'Waiting for automation result')}</span></td><td>${x.attempt_count||0}${x.submitted_at?'<br><span class="muted">'+new Date(x.submitted_at).toLocaleDateString()+'</span>':''}</td><td><div style="display:flex;gap:6px;align-items:center"><a href="${esc(x.job_url)}" target="_blank" rel="noopener">Open ↗</a><button class="button secondary btn-sm" data-events-id="${esc(x.id)}">Events</button>${['needs_review','failed','skipped'].includes(x.status)?`<button class="button secondary btn-sm" data-requeue-id="${esc(x.id)}">Re-queue</button>`:''}${x.status!=='submitted'?`<button class="button secondary btn-sm" data-submitted-id="${esc(x.id)}">Submitted ✓</button>`:''}</div></td></tr>`).join('')}</tbody></table>`:'<div class="empty-state compact">No applications in this view.</div>';
  $$('[data-events-id]').forEach(b=>b.onclick=()=>showEventsModal(b.dataset.eventsId));
  $$('[data-requeue-id]').forEach(b=>b.onclick=async()=>{try{await api('/applications/'+b.dataset.requeueId,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({status:'prepared',notes:'Re-queued from tracker'})});toast('Re-queued for bulk apply');await loadApplications();await refreshOverview();}catch(e){toast(e.message);}});
  $$('[data-submitted-id]').forEach(b=>b.onclick=async()=>{try{await api('/applications/'+b.dataset.submittedId,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({status:'submitted',notes:'Manually marked submitted in tracker'})});toast('Marked submitted');await loadApplications();await refreshOverview();}catch(e){toast(e.message);}});
}
async function showEventsModal(aid){
  try{
    const evs=await api('/applications/'+aid+'/events');
    const root=$('#modal-root');
    root.innerHTML=`<div class="modal-backdrop"><div class="modal" style="width:min(620px,100%)"><h2>Application event log</h2><p>Step-by-step automation trace for this application.</p><div style="max-height:340px;overflow:auto;margin-top:12px">${evs.length?evs.map(e=>`<div style="padding:10px;border-bottom:1px solid var(--line);font-size:11px"><b>${esc(e.event_type)}</b> · <span class="muted">${new Date(e.created_at).toLocaleString()}</span><div style="margin-top:4px">${esc(e.message)}</div>${e.confirmation_text?`<div class="muted" style="margin-top:3px">Confirmation: ${esc(e.confirmation_text)}</div>`:''}</div>`).join(''):'<p>No events recorded yet.</p>'}</div><div class="modal-actions"><button class="button primary" id="close-events">Close</button></div></div></div>`;
    $('#close-events').onclick=()=>root.innerHTML='';
  }catch(e){toast(e.message);}
}
$('#requeue-exceptions')?.addEventListener('click',async()=>{
  const cid=$('#application-candidate-filter').value||'';
  if(!confirm('Reset all Needs Review, Failed, and Skipped applications'+(cid?' for this candidate':'')+' back to Prepared so bulk apply can retry them?'))return;
  try{const d=await api('/applications/requeue',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({candidate_id:cid,statuses:['needs_review','failed','skipped']})});toast(`Re-queued ${d.requeued} application(s)`);await loadApplications();await refreshOverview();}catch(e){toast(e.message);}
});
$('#application-filter').onchange=renderApplications;$('#application-candidate-filter').onchange=renderApplications;
async function loadQueue(){const cid=$('#extension-candidate').value;if(!cid){$('#extension-queue').textContent='Select a candidate to inspect the prepared queue.';return}try{const d=await api('/extension/next?candidate_id='+encodeURIComponent(cid));$('#extension-queue').innerHTML=d.application?`<div class="queue-card"><b>${esc(d.application.job_title)}</b><p>${esc(d.application.company)} · ${esc(d.application.job_url)}</p><small>Next prepared application. Open the job URL and use the extension to autofill.</small><p><a href="${esc(d.application.job_url)}" target="_blank" rel="noopener">Open application page ↗</a></p></div>`:'No prepared applications remain for this candidate.'}catch(e){$('#extension-queue').textContent=e.message}}$('#refresh-queue').onclick=loadQueue;$('#extension-candidate').onchange=loadQueue;
// Initial data loading is started after local authentication succeeds.


// US job discovery and AI assistant
let aiHistory=[];let aiConversationId="";
async function loadIntegrationStatus(){
  try{const s=await api('/integrations/status');const el=$('#integration-status');if(el)el.textContent=`AI: ${s.ollama?'Ollama connected ('+(s.ollama_model||'local')+')':(s.openai?'OpenAI connected':'Ollama not detected · start Ollama')} · Adzuna: ${s.adzuna?'connected':'not connected'} · USAJOBS: ${s.usajobs?'connected':'not connected'} · ATS boards: ${s.ats_boards}`;}catch(e){const el=$('#integration-status');if(el)el.textContent=e.message;}
}
function syncCandidateSelects(){const opts=state.candidates.map(c=>`<option value="${c.id}">${esc(c.name)}</option>`).join('');for(const id of ['discovery-candidate','ai-candidate']){const el=$('#'+id);if(!el)continue;const old=el.value;el.innerHTML='<option value="">Select candidate</option>'+opts;if(old&&state.candidates.some(c=>c.id===old))el.value=old;else if(state.selectedCandidate)el.value=state.selectedCandidate;}}
const originalLoadCandidates=loadCandidates;
loadCandidates=async function(){await originalLoadCandidates();syncCandidateSelects()};
$('#discover-jobs')?.addEventListener('click',async()=>{
 const cid=$('#discovery-candidate').value||$('#match-candidate').value;
 if(!cid)return toast('Select a candidate profile first');
 const titles=$('#discovery-titles').value.split(',').map(x=>x.trim()).filter(Boolean);
 $('#discover-jobs').disabled=true;$('#discovery-status').textContent='Searching connected job sources…';$('#discovery-warnings').textContent='';$('#platform-shortcuts').innerHTML='';
 try{
  const d=await api('/search/run',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({candidate_id:cid,country:$('#discovery-country')?.value||'US',titles,location:$('#discovery-location').value||($('#discovery-country')?.value==='IN'?'India':'United States'),remote_only:$('#discovery-remote').checked,results_per_title:25})});
  $('#discovery-status').textContent=`${d.message} Search titles: ${d.titles.join(', ')}. Sources: ${Object.entries(d.provider_counts).map(([k,v])=>`${k} ${v}`).join(' · ')||'No provider results'}.`;
  $('#platform-shortcuts').innerHTML=Object.entries(d.platform_links).map(([k,u])=>`<a href="${esc(u)}" target="_blank" rel="noopener">Open ${esc(k)} search ↗</a>`).join('');
  $('#discovery-warnings').textContent=d.warnings.length?'Connection notes: '+d.warnings.join(' | '):'';
  state.matches=d.results||[];state.selectedJobs=new Set();state.threshold=Number($('#match-threshold').value||75);renderMatches();$('#match-result-caption').textContent=`${state.matches.length} ranked jobs from your selected market. ${d.imported} newly saved; ${d.duplicates} duplicates skipped.`;updateBulkBar();await refreshOverview();toast(`Found ${d.found} jobs`);
 }catch(e){$('#discovery-status').textContent=e.message;toast(e.message)}finally{$('#discover-jobs').disabled=false}
});
function appendAI(role,content){const root=$('#ai-messages');const welcome=root.querySelector('.ai-welcome');if(welcome)welcome.remove();const div=document.createElement('div');div.className='ai-message '+role;const label=document.createElement('b');label.textContent=role==='assistant'?'JobPilot AI':'You';const body=document.createElement('div');body.textContent=content;div.append(label,body);root.append(div);root.scrollTop=root.scrollHeight;}
$('#ai-form')?.addEventListener('submit',async e=>{e.preventDefault();const cid=$('#ai-candidate').value||state.selectedCandidate;const msg=$('#ai-prompt').value.trim();if(!cid)return toast('Select a candidate profile');if(!msg)return;appendAI('user',msg);$('#ai-prompt').value='';const send=$('#ai-form button');send.disabled=true;const wait=document.createElement('div');wait.className='ai-message assistant';wait.textContent='Thinking…';$('#ai-messages').append(wait);
 try{const d=await api('/ai/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({candidate_id:cid,message:msg,conversation_id:aiConversationId,history:aiHistory})});wait.remove();aiConversationId=d.conversation_id||aiConversationId;appendAI('assistant',d.answer);aiHistory.push({role:'user',content:msg},{role:'assistant',content:d.answer});aiHistory=aiHistory.slice(-12)}catch(err){wait.remove();appendAI('assistant','I could not complete that request: '+err.message)}finally{send.disabled=false}
});
$$('.ai-suggestion').forEach(b=>b.addEventListener('click',()=>{$('#ai-prompt').value=b.dataset.prompt;$('#ai-prompt').focus()}));
$('#clear-ai-chat')?.addEventListener('click',()=>{aiHistory=[];aiConversationId='';$('#ai-messages').innerHTML='<div class="ai-welcome"><div class="ai-mark">✳</div><b>Your career copilot is ready.</b><p>Ask about suitable roles, skill gaps, resume improvements or application questions.</p></div>'});
$('#save-integrations')?.addEventListener('click',async()=>{try{const d=await api('/integrations/keys',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({openai_api_key:$('#key-openai').value||null,ollama_base_url:$('#key-ollama-url').value||'http://127.0.0.1:11434',ollama_model:$('#key-ollama-model').value||'qwen3.5:4b',adzuna_app_id:$('#key-adzuna-id').value||null,adzuna_app_key:$('#key-adzuna-key').value||null,usajobs_api_key:$('#key-usajobs').value||null,usajobs_email:$('#key-usajobs-email').value||null})});['key-openai','key-adzuna-id','key-adzuna-key','key-usajobs','key-usajobs-email'].forEach(id=>$('#'+id).value='');toast('Connections saved locally on this computer');await loadIntegrationStatus()}catch(e){toast(e.message)}});


// Local account gate: first launch creates one owner account on this computer.
function renderAuthScreen(setup=false, error=''){
 document.body.classList.add('auth-locked');
 let root=document.getElementById('auth-root');
 if(!root){root=document.createElement('div');root.id='auth-root';document.body.appendChild(root)}
 root.innerHTML=`<div class="auth-backdrop"><section class="auth-card"><div class="auth-brand"><span class="brand-mark">J</span><span>jobpilot<span class="brand-dot">.</span></span></div><div class="auth-eyebrow">LOCAL WORKSPACE SECURITY</div><h1>${setup?'Create your account':'Welcome back'}<span class="period">.</span></h1><p>${setup?'Set up the owner account for this JobPilot installation. Your data stays on this computer.':'Log in to unlock your JobPilot workspace.'}</p><form id="auth-form"><label>Email address</label><input id="auth-email" type="email" autocomplete="username" placeholder="you@example.com" required><label>Password</label><input id="auth-password" type="password" autocomplete="${setup?'new-password':'current-password'}" placeholder="${setup?'At least 10 characters':'Your password'}" minlength="10" required>${setup?'<small class="auth-hint">This is a local account, not a cloud account. Keep your password safe.</small>':''}<div class="auth-error" id="auth-error">${esc(error)}</div><button class="button primary auth-submit" type="submit">${setup?'Create local account':'Log in'} →</button></form><div class="auth-foot">Free local authentication · No subscription · No cloud sync</div></section></div>`;
 $('#auth-form').onsubmit=async e=>{e.preventDefault();const btn=$('.auth-submit');btn.disabled=true;$('#auth-error').textContent='';try{await api('/auth/'+(setup?'register':'login'),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:$('#auth-email').value,password:$('#auth-password').value})});root.remove();document.body.classList.remove('auth-locked');await startWorkspace()}catch(err){$('#auth-error').textContent=err.message;btn.disabled=false}};
}
async function startWorkspace(){try{await refreshOverview();await loadCandidates();const status=await api('/auth/status');const mini=document.querySelector('.user-mini');if(mini)mini.innerHTML=`<div class="user-avatar">${esc((status.user?.email||'JP').slice(0,2).toUpperCase())}</div><span><b>${esc(status.user?.email||'Local account')}</b><small>Local owner account</small></span><button class="auth-logout" id="auth-logout">Log out</button>`;$('#auth-logout')?.addEventListener('click',async()=>{await api('/auth/logout',{method:'POST'});location.reload()})}catch(e){toast('Cannot load workspace: '+e.message)}}
(async()=>{try{const s=await api('/auth/status');if(s.authenticated){await startWorkspace()}else{renderAuthScreen(s.setup_required)}}catch(e){toast('Cannot connect to local API: '+e.message)}})();

// Country-aware search defaults for India and the United States.
$('#discovery-country')?.addEventListener('change',()=>{
 const country=$('#discovery-country').value;
 const loc=$('#discovery-location');
 if(loc && ['United States','India'].includes(loc.value)) loc.value=country==='IN'?'India':'United States';
});

// Authorized employer API: selected records only, independent of browser test queue.
let authorizedPreviewCandidate=null, authorizedBusy=false;
function clearAuthorized(){if(authorizedBusy)return;authorizedPreviewCandidate=null;$('#authorized-list').replaceChildren();$('#authorized-confirm').checked=false;$('#authorized-run').disabled=true;}
$('#extension-candidate').addEventListener('change',clearAuthorized);
$('#authorized-preview').onclick=async()=>{if(authorizedBusy)return;clearAuthorized();const cid=$('#extension-candidate').value;if(!cid)return toast('Select a candidate');try{const d=await api('/authorized/preview?candidate_id='+encodeURIComponent(cid));if(cid!==$('#extension-candidate').value)return;authorizedPreviewCandidate=cid;$('#authorized-list').innerHTML=`<p>${d.eligible.length} authorized destinations; ${d.other_jobs} other jobs require a different workflow; ${d.remaining_configured} additional configured jobs outside this batch.</p><p>Configured boards: ${esc(d.configured_boards.join(', ')||'None — configure employer keys in .env')}</p>`+(d.eligible.length?'<button class="button secondary" id="authorized-all">Select all listed jobs</button>':'')+d.eligible.map(j=>`<label style="display:block;margin:8px 0"><input type="checkbox" data-auth-id="${esc(j.id)}"> ${esc(j.job_title)} — ${esc(j.company)} (${esc(j.board)}/${esc(j.job_id)})</label>`).join('');$('#authorized-run').disabled=!d.eligible.length;if($('#authorized-all'))$('#authorized-all').onclick=()=>$$('[data-auth-id]').forEach(x=>x.checked=true);}catch(e){toast(e.message)}};
$('#authorized-run').onclick=async()=>{if(authorizedBusy)return;const cid=$('#extension-candidate').value;const ids=$$('[data-auth-id]:checked').map(x=>x.dataset.authId);if(!ids.length||!$('#authorized-confirm').checked||cid!==authorizedPreviewCandidate)return toast('Select jobs and confirm authorization first');authorizedBusy=true;$('#authorized-run').disabled=true;$('#authorized-preview').disabled=true;$('#extension-candidate').disabled=true;$('#authorized-result').textContent='Processing selected jobs. Keep the local server running. Application statuses update as each job completes.';try{const d=await api('/authorized/run',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({candidate_id:cid,application_ids:ids,confirmed:true})});$('#authorized-result').textContent=`Total: ${d.total} | Accepted: ${d.counts.submitted} | Needs review: ${d.counts.needs_review} | Unconfirmed: ${d.counts.submission_unknown} | Skipped: ${d.counts.skipped}\n`+d.results.map(x=>`${x.status}: ${x.message}`).join('\n');await refreshOverview();}catch(e){$('#authorized-result').textContent='Batch result unavailable: '+e.message+'. Check the Applications tracker before retrying.';}finally{authorizedBusy=false;$('#authorized-preview').disabled=false;$('#extension-candidate').disabled=false;clearAuthorized();}};

// Live tracker sync so submitted statuses update without manual page reload.
async function syncLiveViews(){
  if(document.body.classList.contains('auth-locked'))return;
  try{
    if(state.page==='dashboard') await refreshOverview();
    else if(state.page==='applications') { await refreshOverview(); await loadApplications(); }
    else if(state.page==='extension') await loadQueue();
  }catch{}
}
setInterval(syncLiveViews, 5000);
window.addEventListener('focus', syncLiveViews);
