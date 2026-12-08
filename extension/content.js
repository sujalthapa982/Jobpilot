(() => {
  if (window.__jobpilotContentLoaded) return;
  window.__jobpilotContentLoaded = true;
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  const norm = s => (s || '').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();

  const US_STATES = {
    al:'alabama',ak:'alaska',az:'arizona',ar:'arkansas',ca:'california',co:'colorado',ct:'connecticut',
    de:'delaware',fl:'florida',ga:'georgia',hi:'hawaii',id:'idaho',il:'illinois',in:'indiana',ia:'iowa',
    ks:'kansas',ky:'kentucky',la:'louisiana',me:'maine',md:'maryland',ma:'massachusetts',mi:'michigan',
    mn:'minnesota',ms:'mississippi',mo:'missouri',mt:'montana',ne:'nebraska',nv:'nevada',nh:'new hampshire',
    nj:'new jersey',nm:'new mexico',ny:'new york',nc:'north carolina',nd:'north dakota',oh:'ohio',
    ok:'oklahoma',or:'oregon',pa:'pennsylvania',ri:'rhode island',sc:'south carolina',sd:'south dakota',
    tn:'tennessee',tx:'texas',ut:'utah',vt:'vermont',va:'virginia',wa:'washington',wv:'west virginia',
    wi:'wisconsin',wy:'wyoming',dc:'district of columbia'
  };

  function isVisible(el) {
    if (!el) return false;
    const style = getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function labelFor(el) {
    const bits=[el.name,el.id,el.placeholder,el.getAttribute('aria-label'),el.autocomplete,
      el.getAttribute('data-automation-id'),el.getAttribute('data-qa'),el.getAttribute('data-testid'),
      el.getAttribute('title'),el.getAttribute('aria-describedby')];
    if(el.labels) for(const l of el.labels) bits.push(l.innerText);
    const parent=el.closest('label'); if(parent) bits.push(parent.innerText);
    const labelled=el.getAttribute('aria-labelledby');
    if(labelled) labelled.split(/\s+/).forEach(id=>bits.push(document.getElementById(id)?.innerText));
    const described=el.getAttribute('aria-describedby');
    if(described) described.split(/\s+/).forEach(id=>bits.push(document.getElementById(id)?.innerText));
    const prev=el.previousElementSibling; if(prev) bits.push(prev.innerText);
    const group=el.closest('[role="group"],fieldset,[data-automation-id*="formField"]');
    if(group) bits.push(group.querySelector('legend,label,h3,h4,span,[data-automation-id="formLabel"]')?.innerText || group.innerText?.slice(0,220));
    const container=el.closest('[class*="field"],[class*="Field"],[data-automation-id*="formField"]');
    if(container) bits.push(container.innerText?.slice(0,220));
    return norm(bits.filter(Boolean).join(' '));
  }

  function questionCandidates(el) {
    const raw=[];
    if(el.labels?.length) for(const l of el.labels) raw.push(l.innerText);
    const parent=el.closest('label'); if(parent) raw.push(parent.innerText);
    const labelled=el.getAttribute('aria-labelledby');
    if(labelled) labelled.split(/\s+/).forEach(id=>{const t=document.getElementById(id)?.innerText; if(t) raw.push(t);});
    raw.push(el.getAttribute('aria-label'), el.placeholder, el.name, el.getAttribute('data-automation-id'));
    const grp=el.closest('fieldset,[role="group"],[class*="field"],[class*="Field"],[class*="question"],[data-automation-id*="formField"]');
    if(grp) {
      const heading=grp.querySelector('legend,label,.label,[class*="label"],[class*="question"],[data-automation-id="formLabel"]');
      if(heading) raw.push(heading.innerText);
    }
    const clean=raw.filter(Boolean).map(s=>s.replace(/[*•]+/g,' ').replace(/\((required|optional)\)/gi,' ').trim()).filter(Boolean);
    return [...new Set(clean)];
  }

  function findBankAnswer(bank, candidates) {
    if(!bank || !Object.keys(bank).length) return undefined;
    const entries=Object.entries(bank).map(([k,v])=>[norm(k.replace(/\b(required|optional)\b/gi,'')), k, v]).filter(([nk])=>nk);
    for(const cand of candidates) {
      const nc=norm(cand);
      if(!nc) continue;
      const exact=entries.find(([nk])=>nk===nc);
      if(exact) return exact[2];
    }
    for(const cand of candidates) {
      const nc=norm(cand);
      if(!nc) continue;
      const prefix=entries.find(([nk])=>nk.length>=8 && (nc.startsWith(nk) || nk.startsWith(nc)));
      if(prefix) return prefix[2];
    }
    return undefined;
  }

  // Matches repeated Workday questions across different company names and wording variations.
  function matchSemanticAnswer(candidates, bank, app) {
    const direct=findBankAnswer(bank, candidates);
    if(direct!==undefined && String(direct).trim()!=='') return direct;
    const text=candidates.join(' ').toLowerCase();
    const lookup=(keys)=>{
      const val=findBankAnswer(bank, keys);
      return (val!==undefined && String(val).trim()!=='') ? val : undefined;
    };
    if(/how did you hear|hear about us|referral source/.test(text))
      return lookup(['How Did You Hear About Us?','How did you hear','Referral Source']);
    if(/current or former employee|previously worked|ever worked for|former employee|worked (for|with) .* before|contractor.*temporary/.test(text))
      return lookup(['Previous Worker','Former Employee','Have you previously worked for this company?','Current or former employee']);
    if(/legal right to (reside and )?work|legally authorized to work|authorized to work|eligible to work/.test(text))
      return lookup(['Work Authorization','Are you legally authorized to work in the United States?','Legal right to work']);
    if(/require sponsorship|visa sponsorship|sponsorship to maintain|sponsorship now or in the future/.test(text))
      return lookup(['Sponsorship','Visa Sponsorship','Will you now or in the future require sponsorship?']);
    if(/at least 18|18 years of age|over 18|legal age/.test(text))
      return lookup(['At least 18 years old','18+','Are you at least 18 years of age?']);
    if(/current ctc|current cost to company|current salary|present ctc/.test(text))
      return lookup(['Current CTC','Current Salary','Current Compensation']);
    if(/expected ctc|expected cost to company|expected salary|salary expectation|desired compensation|compensation requirement/.test(text))
      return lookup(['Expected CTC','Expected Salary','Desired Compensation','Salary']);
    if(/notice period|serving notice|days to join|joining availability/.test(text))
      return lookup(['Notice Period','Current Notice Period','Availability to Join']);
    if(/non.?compete|non.?solicitation/.test(text))
      return lookup(['Non-Compete Agreement','Non-Compete','Have you signed a non-compete?']);
    if(/relatives.*employed|family member.*work|relative.*working/.test(text))
      return lookup(['Relatives Employed','Relatives','Do you have any relatives currently employed?']);
    if(/specify your gender|\bgender\b/.test(text))
      return lookup(['Gender','Please specify your Gender']);
    if(/race.?ethnicity|\bethnicity\b|\brace\b/.test(text))
      return lookup(['Race/Ethnicity','Race','Ethnicity','Please specify your Race/Ethnicity']);
    if(/\bveteran\b/.test(text))
      return lookup(['Veteran Status','Veteran']);
    if(/\bdisability\b/.test(text))
      return lookup(['Disability Status','Disability']);
    if(/terms and conditions|privacy policy|i have reviewed|i acknowledge|certify.*accurate/.test(text))
      return lookup(['Terms and Conditions','Accept Terms and Conditions','Terms']);
    if(/country phone code/.test(text))
      return lookup(['Country Phone Code','Country']);
    return undefined;
  }

  function parseLocationParts(loc) {
    const raw=String(loc||'').trim();
    const zipMatch=raw.match(/\b(\d{5}(?:-\d{4})?)\b/);
    const parts=raw.replace(/\b\d{5}(?:-\d{4})?\b/,'').split(',').map(x=>x.trim()).filter(Boolean);
    const city=parts[0]||'';
    let state=parts[1]||'';
    if(state && US_STATES[state.toLowerCase()]) state=US_STATES[state.toLowerCase()];
    const country=/india/i.test(raw)?'India':'United States of America';
    return {city,state,zip:zipMatch?zipMatch[1]:'',country};
  }

  function classify(s, el) {
    const aid=(el?.getAttribute?.('data-automation-id')||'').toLowerCase();
    if(aid==='legalnamesection_firstname' || aid==='preferrednamesection_firstname') return 'first';
    if(aid==='legalnamesection_lastname' || aid==='preferrednamesection_lastname') return 'last';
    if(aid==='addresssection_addressline1') return 'address';
    if(aid==='addresssection_city') return 'city';
    if(aid==='addresssection_postalcode') return 'postal';
    if(aid==='addresssection_countryregion') return 'state';
    if(aid==='countrydropdown') return 'country';
    if(aid==='phone-device-type') return 'phone_type';
    if(aid==='phone-extension' || /phone.?ext|extension/.test(s)) return 'phone_ext';
    if(aid==='phone-number') return 'phone';
    if(aid==='sourceprompt' || /howdidyouhear/i.test(aid)) return 'how_heard';
    if(aid==='linkedinquestion' || aid==='linkedinurl') return 'linkedin';

    if(/first.?name|given.?name|forename/.test(s))return 'first';
    if(/last.?name|family.?name|surname/.test(s))return 'last';
    if(/full.?name|your.?name|candidate.?name|legal.?name/.test(s))return 'name';
    if(/e.?mail|email.?address/.test(s))return 'email';
    if(/phone.?device|device.?type/.test(s))return 'phone_type';
    if(/phone|mobile|telephone|contact.?number/.test(s))return 'phone';
    if(/linkedin/.test(s))return 'linkedin';
    if(/github/.test(s))return 'github';
    if(/portfolio|website|personal.?site|personal.?url/.test(s))return 'website';
    if(/postal.?code|zip.?code|\bzip\b/.test(s))return 'postal';
    if(/address.?line|street.?address/.test(s))return 'address';
    if(/\bcity\b|current.?location|your.?location/.test(s))return 'city';
    if(/\bstate\b|province|region/.test(s) && !/united states/i.test(s))return 'state';
    if(/\bcountry\b/.test(s))return 'country';
    if(/location|address|where.*located/.test(s))return 'location';
    if(/how did you hear|hear about us|referral source/.test(s))return 'how_heard';
    if(/school|university|college|institution|education/.test(s))return 'education';
    if(/work.?experience|employment.?history|professional.?experience|previous.?role/.test(s))return 'experience';
    if(/skills|technologies|technical.?stack|programming.?languages/.test(s))return 'skills';
    if(/summary|about.?you|professional.?profile|career.?objective|cover.?letter/.test(s))return 'summary';
    if(/degree|qualification|academic.?qualification/.test(s))return 'degree';
    if(/resume|curriculum.?vitae|\bcv\b/.test(s))return 'resume';
    return null;
  }

  function nativeSet(el, value) {
    if(value == null || value === '' || el.disabled || el.readOnly) return false;
    const text=String(value);
    if(el.type==='number' && !/^-?\d+(\.\d+)?$/.test(text))return false;
    if(el instanceof HTMLSelectElement) {
      const target=norm(text);
      const synonyms={us:['united states','usa','united states of america'],usa:['united states','us','united states of america'],uk:['united kingdom','great britain'],yes:['true','1'],no:['false','0']};
      const alts=[target,...(synonyms[target]||[])];
      const option=[...el.options].find(o=>alts.includes(norm(o.value)) || alts.includes(norm(o.textContent)))
        || [...el.options].find(o=>o.value && (norm(o.textContent).startsWith(target) || (target.length>=4 && norm(o.textContent).includes(target))));
      if(!option || !option.value) return false;
      const setter=Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value')?.set;
      if(setter) setter.call(el,option.value); else el.value=option.value;
    } else {
      const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto,'value')?.set;
      if(setter) setter.call(el,text); else el.value=text;
    }
    el.dispatchEvent(new Event('input',{bubbles:true}));
    el.dispatchEvent(new Event('change',{bubbles:true}));
    el.dispatchEvent(new Event('blur',{bubbles:true}));
    return true;
  }

  function buildOptionSynonyms(want) {
    const target=norm(want);
    const alts=[target];
    if(US_STATES[target]) alts.push(norm(US_STATES[target]));
    if(['us','usa','united states','united states of america'].includes(target))
      alts.push('united states of america','united states','usa');
    if(/decline|do not wish|prefer not|not disclosed/.test(target))
      alts.push('decline to self identify','i do not wish to answer','prefer not to say','not disclosed','i decline to self identify','decline to state');
    if(/not a protected veteran|no veteran|not a veteran/.test(target))
      alts.push('i am not a protected veteran','no','not a protected veteran');
    if(/asian/.test(target))
      alts.push('asian','asian india','asian not hispanic or latino');
    return [...new Set(alts)];
  }

  async function fillWorkdayDropdown(box, desiredList) {
    const candidates=(Array.isArray(desiredList)?desiredList:[desiredList]).filter(Boolean).map(String);
    if(!candidates.length) return false;
    const currentText=norm(box.innerText || box.value || '');
    if(currentText && !/^(select|select one|choose|please select|--)/.test(currentText)) {
      if(box.tagName!=='INPUT' || box.value) return false;
    }
    box.scrollIntoView({block:'center',behavior:'instant'});
    box.click();
    await sleep(360);

    const searchInput=[...document.querySelectorAll('[role="listbox"] input,[data-automation-id="activeListContainer"] input,[data-automation-id="searchBox"]')].find(isVisible);
    if(searchInput && candidates[0]) {
      nativeSet(searchInput, candidates[0]);
      searchInput.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',keyCode:13,bubbles:true}));
      await sleep(380);
    }

    const optionEls=[...document.querySelectorAll('[role="option"],[data-automation-id="promptOption"],[class*="select__option"],li[data-value]')].filter(isVisible);
    let matched=null;
    for(const want of candidates) {
      const alts=buildOptionSynonyms(want);
      matched = optionEls.find(o=>alts.includes(norm(o.innerText)))
        || optionEls.find(o=>alts.some(a=>a.length>=3 && (norm(o.innerText).startsWith(a) || norm(o.innerText).includes(a))));
      if(matched) break;
    }

    if(matched) {
      matched.scrollIntoView({block:'nearest'});
      matched.click();
      await sleep(240);
      return true;
    }
    document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',keyCode:27,bubbles:true}));
    await sleep(120);
    return false;
  }

  async function fillWorkdayMultiSelects(map, bank, app) {
    let filled=0;
    const containers=[...document.querySelectorAll('[data-automation-id="multiSelectContainer"],[data-automation-id="responsiveMonikerInput"]')].filter(isVisible);
    for(const container of containers) {
      if(container.closest('[data-automation-id*="skill" i]')) continue;
      if(container.querySelector('[data-automation-id="selectedItem"]')) continue; // already has a pill like Country Phone Code or Social Media
      const input=container.querySelector('input');
      const icon=container.querySelector('[data-automation-id="promptIcon"]') || container.parentElement?.querySelector('[data-automation-id="promptIcon"]');
      const fieldBox=container.closest('[data-automation-id*="formField"],fieldset') || container;
      const cands=questionCandidates(input || fieldBox);
      const labelText=fieldBox.querySelector('label,[data-automation-id="formLabel"]')?.innerText || '';
      if(labelText) cands.unshift(labelText);

      let desired=matchSemanticAnswer(cands, bank, app);
      const joined=norm(cands.join(' '));
      if(authKind(input||fieldBox)==='source'||authKind(fieldBox)==='source'){
        const box=input||icon||container;
        if(bank['Workday referral rule']!=='Saved answer'){if(await firstReferralOption(box))filled++;}
        else if(desired && await authSelect(box,'source',desired))filled++;
        continue;
      }
      let candidates=[];
      if(desired!==undefined) candidates=[desired];
      
      else if(/country phone code/.test(joined)) candidates=[map.country_phone_code,'United States of America (+1)','+1'];
      if(!candidates.length) continue;

      try {
        (icon || input || container).scrollIntoView({block:'center',behavior:'instant'});
        (icon || input || container).click();
        await sleep(420);
        let initialOpts=[...document.querySelectorAll('[data-automation-id="promptOption"],[role="option"]')].filter(isVisible);
        if(!initialOpts.length && input && !input.readOnly && candidates[0]) {
          nativeSet(input, candidates[0]);
          input.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',keyCode:13,bubbles:true}));
          await sleep(400);
        }
        for(let depth=0;depth<2;depth++) {
          if(container.querySelector('[data-automation-id="selectedItem"]')) { filled++; break; }
          const opts=[...document.querySelectorAll('[data-automation-id="promptOption"],[role="option"]')].filter(isVisible);
          if(!opts.length) break;
          let picked=null;
          for(const want of candidates) {
            const alts=buildOptionSynonyms(want);
            picked=opts.find(o=>alts.includes(norm(o.innerText))) || opts.find(o=>alts.some(a=>norm(o.innerText).includes(a)));
            if(picked) break;
          }
          if(!picked && depth===1) picked=opts[0]; // leaf inside selected category
          if(picked) { picked.click(); await sleep(350); if(container.querySelector('[data-automation-id="selectedItem"]')) { filled++; break; } }
          else break;
        }
        if(!container.querySelector('[data-automation-id="selectedItem"]')) {
          document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',keyCode:27,bubbles:true}));
        }
      } catch {}
    }
    return filled;
  }

  function phoneDialChoice(app) {
    const source=String(app.country||app.location||app.address||'').toLowerCase();
    const entries=[
      [/india|indian/,'India (+91)'],[/united states|\busa\b|\bus\b/,'United States (+1)'],
      [/united kingdom|\buk\b|england/,'United Kingdom (+44)'],[/canada/,'Canada (+1)'],
      [/australia/,'Australia (+61)'],[/germany/,'Germany (+49)'],[/france/,'France (+33)'],
      [/singapore/,'Singapore (+65)'],[/uae|united arab emirates/,'United Arab Emirates (+971)'],
      [/ireland/,'Ireland (+353)'],[/new zealand/,'New Zealand (+64)']
    ];
    return entries.find(([re])=>re.test(source))?.[1] || '';
  }

  async function fillCustomComboboxes(map, bank, app) {
    let filled=0;
    const boxes=[...document.querySelectorAll('button[aria-haspopup="listbox"],[role="combobox"],[aria-haspopup="listbox"],[data-automation-id="selectWidget"]')].filter(isVisible);
    for(const box of boxes) {
      if(box.disabled || box.getAttribute('aria-disabled')==='true') continue;
      if(box.closest('[data-automation-id*="skill" i],[data-automation-id="multiSelectContainer"]')) continue;
      const cands=questionCandidates(box);
      const label=labelFor(box);
      let desired=matchSemanticAnswer(cands, bank, app);
      const kind=classify(label, box);
      try {
        if((kind==='how_heard'||authKind(box)==='source') && bank['Workday referral rule']!=='Saved answer') {
          if(await firstReferralOption(box)) filled++;
          continue;
        }
      } catch {}
      let fallbackList=null;
      if(/country phone code/i.test(label)) {
        const dial=phoneDialChoice(app);
        if(dial) fallbackList=[dial];
      }
      if(!fallbackList && desired!==undefined && String(desired).trim()!=='') fallbackList=[desired];
      if(!fallbackList) {
        if(kind==='how_heard') continue; // saved-answer mode must not invent an answer
        else if(kind==='phone_type') fallbackList=['Mobile','Cell','Home'];
        else if(kind==='country') fallbackList=[map.country,'India','United States'];
        else if(kind==='state' && map.state) fallbackList=[map.state];
        else if(kind && map[kind]) fallbackList=[map[kind]];
      }
      if(!fallbackList?.length) continue;
      try { if(await fillWorkdayDropdown(box, fallbackList)) filled++; } catch {}
    }
    return filled;
  }

  async function fillWorkdaySkills(skills) {
    if(!Array.isArray(skills) || !skills.length) return 0;
    const container=document.querySelector('[data-automation-id*="skill" i]');
    if(!container || !isVisible(container)) return 0;
    const input=container.querySelector('input[type="text"],input[data-automation-id="searchBox"],input');
    if(!input || !isVisible(input)) return 0;
    let added=0;
    for(const skill of skills.slice(0,8)) {
      if(!skill) continue;
      nativeSet(input, skill);
      input.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',keyCode:13,bubbles:true}));
      await sleep(340);
      const opt=[...document.querySelectorAll('[role="option"],[data-automation-id="promptOption"]')].find(o=>isVisible(o) && norm(o.innerText).includes(norm(skill)));
      if(opt) { opt.click(); added++; await sleep(200); }
    }
    return added;
  }

  function fillRadiosAndCheckboxes(bank, app) {
    let filled=0;
    const seenGroups=new Set();
    for(const radio of document.querySelectorAll('input[type="radio"]')) {
      if(radio.disabled) continue;
      const key=radio.name || radio.closest('[role="radiogroup"],fieldset,[data-automation-id*="formField"]')?.id || '';
      if(key && seenGroups.has(key)) continue;
      const groupRadios=radio.name
        ? [...document.querySelectorAll(`input[type="radio"][name="${CSS.escape(radio.name)}"]`)]
        : [...(radio.closest('[role="radiogroup"],fieldset,[data-automation-id*="formField"]')?.querySelectorAll('input[type="radio"]')||[radio])];
      if(groupRadios.some(r=>r.checked)) { if(key) seenGroups.add(key); continue; }
      if(key) seenGroups.add(key);
      const container=radio.closest('[role="radiogroup"],fieldset,[class*="field"],[class*="question"],[data-automation-id*="formField"]');
      const qText=(container?.querySelector('legend,h3,h4,.label,[class*="label"],[class*="question"],[data-automation-id="formLabel"]')?.innerText || container?.innerText?.split('\n')[0] || '').trim();
      if(!qText) continue;
      const ans=matchSemanticAnswer([qText, container?.getAttribute?.('data-automation-id')||''], bank, app);
      if(ans===undefined) continue;
      const target=norm(ans);
      const match=groupRadios.find(r=>{
        const lbl=norm(r.labels?.[0]?.innerText || r.closest('label')?.innerText || r.value);
        return lbl===target || (target && lbl.startsWith(target));
      });
      if(match) { match.click(); match.dispatchEvent(new Event('change',{bubbles:true})); filled++; }
    }
    for(const cb of document.querySelectorAll('input[type="checkbox"]')) {
      if(cb.disabled || cb.checked || !isVisible(cb)) continue;
      const cands=questionCandidates(cb);
      const joined=norm(cands.join(' '));
      if(/preferred name/i.test(joined)) continue;
      const ans=matchSemanticAnswer(cands, bank, app);
      const disAns=findBankAnswer(bank, ['Disability Status','Disability']);
      if(ans!==undefined && /^(yes|true|1|agree|checked)$/i.test(String(ans).trim())) {
        cb.click(); cb.dispatchEvent(new Event('change',{bubbles:true})); filled++; continue;
      }
      if(/disability|do not want to answer|do not wish to answer|have a disability/i.test(joined) && disAns) {
        const dn=norm(disAns);
        const wantDecline=/decline|do not (wish|want)|prefer not/.test(dn);
        const wantNo=/^(no|false)/.test(dn) || /do not have a disability/.test(dn);
        const wantYes=/^(yes|true)/.test(dn) || /have a disability/.test(dn);
        if((wantDecline && /do not (want|wish) to answer|decline|prefer not/.test(joined))
          || (wantNo && /\bno\b|do not have a disability/.test(joined))
          || (wantYes && /\byes\b|i have a disability/.test(joined))) {
          cb.click(); cb.dispatchEvent(new Event('change',{bubbles:true})); filled++;
        }
      }
    }
    return filled;
  }

  function detectATS() {
    const h=location.hostname.toLowerCase();
    if(h.includes('greenhouse')) return 'Greenhouse';
    if(h.includes('lever.co')) return 'Lever';
    if(h.includes('ashbyhq')) return 'Ashby';
    if(h.includes('smartrecruiters')) return 'SmartRecruiters';
    if(h.includes('myworkdayjobs') || h.includes('workday') || document.querySelector('[data-automation-id*="bottom-navigation"],[data-automation-id*="pageFooter"]')) return 'Workday';
    return 'Generic';
  }

  function detectSecurityBlockers() {
    const blockers=[];
    const captcha=document.querySelector('iframe[src*="captcha"],iframe[src*="turnstile"],iframe[src*="hcaptcha"],.g-recaptcha,.h-captcha,.cf-turnstile,[data-sitekey]');
    if(captcha && isVisible(captcha))
      blockers.push('CAPTCHA or anti-bot challenge detected');
    const otp=document.querySelector('input[autocomplete="one-time-code"],input[name*="otp" i],input[id*="otp" i],input[name*="verification_code" i]');
    if(otp && isVisible(otp))
      blockers.push('One-time verification code required');
    return blockers;
  }

  function detectLegalBlockers() {
    const requiredLegal=[...document.querySelectorAll('input[type="checkbox"]:required,input[type="checkbox"][aria-required="true"]')].filter(el=>
      isVisible(el) && !el.checked && /terms|privacy|consent|certif|attest|accurate|authorization|authorize|agreement|acknowledge|reviewed/i.test(labelFor(el)));
    return requiredLegal.length ? ['Required legal or consent attestation needs your review (save Terms and Conditions = Yes in Answer Bank to auto-accept)'] : [];
  }

  function robustClick(el) {
    if(!el) return false;
    el.scrollIntoView({block:'center',behavior:'instant'});
    try { el.focus?.(); } catch {}
    try { el.dispatchEvent(new MouseEvent('mousedown',{bubbles:true,cancelable:true})); } catch {}
    try { el.dispatchEvent(new MouseEvent('mouseup',{bubbles:true,cancelable:true})); } catch {}
    el.click();
    return true;
  }

  function todayFormatted() {
    const d=new Date();
    const mm=String(d.getMonth()+1).padStart(2,'0');
    const dd=String(d.getDate()).padStart(2,'0');
    return `${mm}/${dd}/${d.getFullYear()}`;
  }

  function findSignInWithEmailButton() {
    const els=[...document.querySelectorAll('[data-automation-id="signInWithEmailButton"],button,a,[role="button"]')].filter(isVisible);
    return els.find(el=>el.getAttribute('data-automation-id')==='signInWithEmailButton'
      || /^sign in with email$/i.test((el.innerText||el.getAttribute('aria-label')||'').trim().replace(/\s+/g,' '))) || null;
  }

  function getAuthButtons() {
    const buttons=[...document.querySelectorAll('button,[role="button"],input[type="submit"],a[role="button"]')].filter(isVisible);
    const signInBtn=buttons.find(el=>el.getAttribute('data-automation-id')==='signInSubmitButton')
      || buttons.find(el=>/^sign in$/i.test((el.innerText||el.value||el.getAttribute('aria-label')||'').trim().replace(/\s+/g,' '))
          && !/apple|google|sso|linkedin/i.test(el.innerText||''));
    const createSubmitBtn=buttons.find(el=>el.getAttribute('data-automation-id')==='createAccountSubmitButton')
      || buttons.find(el=>/^create account$/i.test((el.innerText||el.value||el.getAttribute('aria-label')||'').trim().replace(/\s+/g,' '))
          && el.getAttribute('data-automation-id')!=='createAccountLink' && (el.tagName==='BUTTON' || el.type==='submit'));
    const createLink=[...document.querySelectorAll('[data-automation-id="createAccountLink"],a,button,[role="button"]')].filter(isVisible)
      .find(el=>el.getAttribute('data-automation-id')==='createAccountLink'
          || /^create account$/i.test((el.innerText||el.getAttribute('aria-label')||'').trim().replace(/\s+/g,' ')));
    return {signInBtn, createSubmitBtn, createLink};
  }

  function isLoginWall() {
    if(findSignInWithEmailButton()) return true;
    if(document.querySelector('[data-automation-id="signInSubmitButton"],[data-automation-id="createAccountSubmitButton"]')) {
      const vis=[...document.querySelectorAll('[data-automation-id="signInSubmitButton"],[data-automation-id="createAccountSubmitButton"]')].some(isVisible);
      if(vis) return true;
    }
    return authPasswordFields().length>0;
  }

  function getPageErrorText() {
    const errSelectors=[
      '[data-automation-id="errorBanner"]',
      '[data-automation-id="errorMessage"]',
      '[data-automation-id*="error" i]',
      '[role="alert"]',
      '.error-message',
      '[aria-live="assertive"]'
    ];
    for(const sel of errSelectors) {
      const el=[...document.querySelectorAll(sel)].find(x=>isVisible(x) && (x.innerText||'').trim().length>3);
      if(el) return (el.innerText||'').trim().replace(/\s+/g,' ').slice(0,260);
    }
    return '';
  }

  function hasWorkdaySpinner() {
    return !![...document.querySelectorAll('[data-automation-id="loadingSpinner"],[data-automation-id*="spinner" i],[role="progressbar"],[aria-busy="true"]')].find(isVisible);
  }

  function getPageSignature() {
    const hdr=document.querySelector('[data-automation-id="applyFlowPage"] h2,[data-automation-id="applyFlowPage"] h1,[data-automation-id*="Page" i] h2,[data-automation-id="headerTitle"],h2,h1');
    const sec=[...document.querySelectorAll('[data-automation-id="myInformationPage"],[data-automation-id="myExperiencePage"],[data-automation-id="applicationQuestionsPage"],[data-automation-id="voluntaryDisclosuresPage"],[data-automation-id="selfIdentificationPage"],[data-automation-id="reviewPage"]')].find(isVisible);
    return ((sec?.getAttribute('data-automation-id')||'')+'|'+(hdr?.innerText||'').trim().replace(/\s+/g,' ').slice(0,80));
  }

  async function attemptWorkdayLogin({email='', password='', allowCreateAccount=true, answerBank={}, firstReferral=true}={}) {
    if(!trustedWorkdayOrigin()) return {status:'needs_manual_login',message:'Password autofill restricted to HTTPS Workday career hosts.'};
    const sec0=detectSecurityBlockers();
    if(sec0.length) return {status:'needs_manual_login',message:sec0.join('; ')};

    const emailStepBtn=findSignInWithEmailButton();
    if(emailStepBtn) {
      robustClick(emailStepBtn);
      const t0=Date.now();
      while(Date.now()-t0<6000) {
        await sleep(350);
        if(!isLoginWall()) break;
        if([...document.querySelectorAll('input[type="password"]')].some(isVisible)) break;
      }
      if(!isLoginWall() && (hasApplicationFields() || confirmationText())) {
        return {status:'logged_in',message:'Signed in after email option.'};
      }
    }

    if(!email || !password) {
      return {status:'needs_manual_login',message:'Missing candidate email or Workday password in JobPilot.'};
    }

    const fillAuthInputs=()=>setAuthFields(email,password);

    const sec1=detectSecurityBlockers();
    if(sec1.length) return {status:'needs_manual_login',message:sec1.join('; ')};

    const auth=await fillAuthInputs();
    const {pwCount}=auth;
    if(!pwCount) {
      if(hasApplicationFields()) return {status:'logged_in',message:'Application form already open.'};
      return {status:'needs_manual_login',message:auth.message||'Could not locate password input on sign-in screen.'};
    }

    if(!auth.ok) return {status:'needs_manual_login',message:auth.message};
    await sleep(250);
    let {signInBtn, createSubmitBtn, createLink}=getAuthButtons();
    const onCreateForm=pwCount>=2 || (!!createSubmitBtn && !signInBtn);
    if(onCreateForm&&!allowCreateAccount)return {status:'needs_manual_login',message:'Automatic account creation is disabled.'};

    if(!onCreateForm && signInBtn) {
      robustClick(signInBtn);
      const started=Date.now();
      let loginError='';
      while(Date.now()-started<9000) {
        await sleep(450);
        if(detectSecurityBlockers().length) {
          return {status:'needs_manual_login',message:'CAPTCHA or email verification code required after sign-in.'};
        }
        if(hasApplicationFields() || confirmationText()) {
          return {status:'logged_in',message:'Automatically signed into Workday with candidate email.'};
        }
        if(!isLoginWall() && !hasWorkdaySpinner() && findApplyButton()) {
          return {status:'logged_in',message:'Signed in and returned to job page.'};
        }
        const err=getPageErrorText();
        if(err && !hasWorkdaySpinner()) { loginError=err; break; }
      }

      if(hasApplicationFields() || confirmationText()) {
        return {status:'logged_in',message:'Automatically signed into Workday.'};
      }

      // If Sign In failed (no account on this Workday tenant yet), optionally create account once
      ({createLink}=getAuthButtons());
      if(allowCreateAccount && createLink && /invalid|incorrect|not found|couldn.?t|unable|does not exist|verify/i.test(loginError||'')) {
        robustClick(createLink);
        const waitCreate=Date.now();
        while(Date.now()-waitCreate<5500) {
          await sleep(350);
          const pws=[...document.querySelectorAll('input[type="password"]')].filter(isVisible);
          if(pws.length>=2 || document.querySelector('[data-automation-id="createAccountSubmitButton"]')) break;
        }
      } else {
        return {status:'needs_manual_login',message:loginError || 'Workday did not unlock after auto sign-in. Sign in manually in this tab, then click Continue.'};
      }
    }

    // Create Account path (either directly on Create Account or switched from Sign In)
    const sec2=detectSecurityBlockers();
    if(sec2.length) return {status:'needs_manual_login',message:sec2.join('; ')};
    const info=await fillAuthInputs();
    if(!info.ok) return {status:'needs_manual_login',message:info.message};
    const registration=await fillRegistrationAnswers(answerBank,firstReferral);
    if(registration) return {status:'needs_manual_login',message:registration};
    const verified=await fillAuthInputs();
    if(!verified.ok)return {status:'needs_manual_login',message:verified.message};
    await sleep(250);
    ({createSubmitBtn}=getAuthButtons());
    const invalid=authVisible('input:invalid,select:invalid,textarea:invalid').filter(el=>!el.disabled);
    if(invalid.length)return {status:'needs_manual_login',message:'Registration has invalid or missing fields: '+invalid.map(el=>questionCandidates(el)[0]||el.type||'required field').join(', ')};
    if(info.pwCount>=1 && createSubmitBtn && allowCreateAccount && !createSubmitBtn.disabled && createSubmitBtn.getAttribute('aria-disabled')!=='true') {
      robustClick(createSubmitBtn);
      const started2=Date.now();
      while(Date.now()-started2<9000) {
        await sleep(450);
        if(detectSecurityBlockers().length || /verify your email|verification link|check your email|one-time/i.test(document.body?.innerText||'')) {
          return {status:'needs_manual_login',message:'Workday requests email verification or CAPTCHA; account creation not yet confirmed. Complete it manually, then click Continue job.'};
        }
        if(hasApplicationFields() || confirmationText()) {
          return {status:'account_created',message:'Created Workday account and entered application flow.'};
        }
        const err2=getPageErrorText();
        if(err2 && !hasWorkdaySpinner()) {
          return {status:'needs_manual_login',message:`Workday account creation notice: ${err2}`};
        }
      }
    }
    if(hasApplicationFields() || confirmationText()) return {status:'logged_in',message:'Entered application flow.'};
    return {status:'needs_manual_login',message:'Workday sign-in needs quick manual completion on this open tab.'};
  }

  function trustedWorkdayOrigin() {
    return location.protocol==='https:' && /(^|\.)(myworkdayjobs\.com|myworkdaysite\.com)$/i.test(location.hostname);
  }
  function authPasswordFields() {
    return [...document.querySelectorAll('input')].filter(el=>isVisible(el)&&!el.disabled&&!el.readOnly&&['text','password'].includes(el.type)&&
      (el.type==='password'||/^(new-password|current-password)$/.test(el.autocomplete)||/password/i.test([el.id,el.name,el.getAttribute('data-automation-id')].join(' '))));
  }
  async function setAuthFields(email,password) {
    if(!trustedWorkdayOrigin()) return {ok:false,pwCount:0,message:'Password autofill restricted to HTTPS Workday career hosts.'};
    if(detectSecurityBlockers().length) return {ok:false,pwCount:0,message:'Complete the verification challenge manually first.'};
    if(!email||!password) return {ok:false,pwCount:0,message:'Save the selected candidate’s Workday password in Candidates → Workday details.'};
    const emailField=()=>[...document.querySelectorAll('input')].find(el=>isVisible(el)&&!el.disabled&&!el.readOnly&&['email','text'].includes(el.type)&&(el.type==='email'||el.autocomplete==='username'||/email/i.test([el.name,el.id,el.getAttribute('data-automation-id')].join(' '))));
    for(let attempt=0;attempt<10;attempt++) {
      const el=emailField();
      const fields=authPasswordFields();
      if(!fields.length){await sleep(250);continue;}
      if(el && el.value!==email) {el.focus();nativeSet(el,email);el.blur();}
      for(const field of fields) {if(field.value!==password){field.focus();nativeSet(field,password);field.blur();}}
      await sleep(220);
      const live=authPasswordFields();const currentEmail=emailField();
      if(live.length>0 && live.length===fields.length && live.every(x=>x.value===password) && (!currentEmail||currentEmail.value===email)) return {ok:true,pwCount:live.length,message:`Filled and verified ${live.length} password field(s).`};
    }
    return {ok:false,pwCount:authPasswordFields().length,message:'Workday cleared or rejected the password/email after input. Enter it manually and check password requirements.'};
  }
  const authVisible=selector=>[...document.querySelectorAll(selector)].filter(isVisible);
  function authKind(el) {
    const direct=[...questionCandidates(el),el.id,el.getAttribute('data-automation-id'),el.querySelector('legend,[data-automation-id="formLabel"],label')?.innerText];
    const labelled=el.getAttribute('aria-labelledby');if(labelled)for(const id of labelled.split(/\s+/))direct.push(document.getElementById(id)?.innerText);
    const classifyAuth=raw=>{
      const text=norm(raw),compact=text.replace(/ /g,'');
      if(/how did you (hear|learn)|hear about|referral source|recruitment source|source of application|how did you find|where did you hear|how were you referred|how did you discover|source of referral/.test(text)||/sourceprompt|howdidyouhear/.test(compact)) return 'source';
      if(/previously worked|worked with us|worked with .* before|worked for .* before|worked at .* before|ever (been employed|worked)|former employee|previous worker|prior employment|previously (been )?employed|worked here before|worked for us|current or former employee/.test(text)||/previousworker/.test(compact)) return 'previous';
      if(!/phone|dial|calling code/.test(text)&&(/\bcountry\b/.test(text)||/countrydropdown/.test(compact))) return 'country';
      return '';
    };
    return classifyAuth(direct.filter(Boolean).join(' '))||classifyAuth(labelFor(el));
  }
  function authAnswer(bank, kind) {
    return findBankAnswer(bank, ({source:['How Did You Hear About Us?','Referral Source'],previous:['Previous Worker','Have you worked with us before?','Former Employee'],country:['Country','Country of residence']})[kind]||[]);
  }
  function optionText(el) { return (el.innerText||el.textContent||el.getAttribute('aria-label')||'').trim(); }
  function authAliases(answer,kind) {
    const v=norm(answer), aliases=buildOptionSynonyms(answer);
    if(kind==='source') {
      if(/linkedin/.test(v)) aliases.push('linkedin','social media','social networking');
      if(/indeed|glassdoor|job board|job portal/.test(v)) aliases.push('job board','online job board','job boards','job portal','job sites');
      if(/company website|career site|careers page|company career/.test(v)) aliases.push('company website','career site','careers site','company careers site','corporate website');
    }
    if(kind==='previous') { if(v==='yes') aliases.push('true','1'); if(v==='no') aliases.push('false','0'); }
    return [...new Set(aliases)];
  }
  const authOptionSelector='[role="option"],[role="menuitem"],[data-automation-id="promptOption"],[data-automation-id*="promptOption"],[data-automation-id*="menuItem"]';
  function authSelected(box,kind,answer) {
    const group=box.closest('[data-automation-id*="formField"],fieldset')||box.parentElement;
    const pill=group?.querySelector('[data-automation-id="selectedItem"],[data-automation-id="selectedItemText"]');
    const text=box instanceof HTMLSelectElement?box.selectedOptions[0]?.textContent:(pill?optionText(pill):(box.value||optionText(box)));
    return !!text && authAliases(answer,kind).includes(norm(text)) && (box instanceof HTMLSelectElement || !authVisible(authOptionSelector).length);
  }
  function isReferralOption(el) {
    const text=norm(optionText(el));
    return !!text && !el.disabled && !el.hidden && el.getAttribute('aria-disabled')!=='true' && !/^(select( an? | one| option| a source|$)|choose( an? | one|$)|please select|please choose|none selected|search|back$|clear$|cancel$|no options|no results)/.test(text);
  }
  function referralSelection(box) {
    const group=box.closest('[data-automation-id*="formField"],fieldset')||box.parentElement;
    const pill=group?.querySelector('[data-automation-id="selectedItem"],[data-automation-id="selectedItemText"]');
    if(pill && isVisible(pill))return optionText(pill);
    if(box instanceof HTMLSelectElement){const opt=box.selectedOptions[0];return opt?.value&&isReferralOption(opt)?optionText(opt):'';}
    const text=(box.value||optionText(box)).trim();
    return /how did you|where did you|referral source|recruitment source/i.test(text)||!isReferralOption(box)?'':text;
  }
  async function firstReferralOption(box) {
    if(box instanceof HTMLSelectElement){
      const opt=[...box.options].find(o=>o.value&&isReferralOption(o)&&!o.closest('optgroup[disabled]'));
      return !!opt && nativeSet(box,opt.value) && box.value===opt.value;
    }
    // Preserve an already selected answer on retry; never click a second time just to prove selection.
    if(referralSelection(box)&&!authVisible(authOptionSelector).length)return true;
    const group=box.closest('[data-automation-id*="formField"],fieldset')||box.parentElement;
    const opener=group?.querySelector('[data-automation-id="promptIcon"]')||box;
    const snapshot=()=>new Map(authVisible(authOptionSelector).map(o=>[o,optionText(o)]));
    const controlledId=box.getAttribute('aria-controls')||opener.getAttribute('aria-controls');
    const activeOptions=()=>{
      const controlled=controlledId&&document.getElementById(controlledId);
      const all=authVisible(authOptionSelector).filter(isReferralOption);
      return controlled&&isVisible(controlled)?all.filter(o=>controlled.contains(o)):all;
    };
    let before=snapshot();
    if(opener.getAttribute('aria-expanded')!=='true' && box.getAttribute('aria-expanded')!=='true')robustClick(opener);
    else before=new Map(); // a user already opened this control
    for(let depth=0;depth<6;depth++) {
      let opts=[];
      for(let i=0;i<35;i++){
        await sleep(120);
        const all=activeOptions();
        opts=all.filter(o=>!before.has(o)||before.get(o)!==optionText(o));
        if(opts.length)break;
        if(depth>0 && !all.length && referralSelection(box))return true;
      }
      if(!opts.length)break;
      before=snapshot();
      robustClick(opts[0]);await sleep(350);
      if(!activeOptions().length && referralSelection(box))return true;
      // Wait for a nested menu to replace the options or update their text.
    }
    box.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
    return !!referralSelection(box)&&!authVisible(authOptionSelector).filter(isReferralOption).length;
  }
  async function authSelect(box, kind, answer) {
    if(authSelected(box,kind,answer)) return true;
    if(box instanceof HTMLSelectElement) {
      const opt=[...box.options].find(o=>!o.disabled && o.value && authAliases(answer,kind).includes(norm(o.textContent))) || [...box.options].find(o=>!o.disabled && o.value && authAliases(answer,kind).includes(norm(o.value)));
      return !!opt && nativeSet(box,opt.value) && authSelected(box,kind,answer);
    }
    const group=box.closest('[data-automation-id*="formField"],fieldset')||box.parentElement;
    const opener=group?.querySelector('[data-automation-id="promptIcon"]')||box;
    robustClick(opener);
    const aliases=authAliases(answer,kind), exact=norm(answer);
    for(let depth=0;depth<4;depth++) {
      let opts=[];
      for(let i=0;i<15;i++) { await sleep(120); opts=authVisible(authOptionSelector).filter(o=>!o.disabled&&o.getAttribute('aria-disabled')!=='true'); if(opts.length) break; }
      if(!opts.length) break;
      const match=opts.find(o=>norm(optionText(o))===exact)||opts.find(o=>aliases.includes(norm(optionText(o))));
      if(!match) break;
      robustClick(match); await sleep(300);
      if(authSelected(box,kind,answer)) return true;
      // Some Workday prompts keep a category selected while showing a nested list.
      if(!authVisible(authOptionSelector).length && authSelected(box,kind,answer)) return true;
    }
    document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
    return authSelected(box,kind,answer);
  }
  async function fillRegistrationQuestions(bank, firstReferral=true) {
    const missing=[];
    const radios=authVisible('input[type="radio"],[role="radio"]');
    const seen=new Set();
    for(const r of radios) {
      const group=r.closest('[role="radiogroup"],fieldset,[data-automation-id*="formField"],[role="group"]')||r.parentElement?.parentElement?.parentElement||r.parentElement;
      if(!group||seen.has(group)||authKind(group)!=='previous') continue;
      seen.add(group); const ans=authAnswer(bank,'previous');
      const options=radios.filter(x=>group.contains(x));
      const choice=options.find(x=>authAliases(ans||'', 'previous').includes(norm(x.labels?.[0]?.innerText||x.getAttribute('aria-label')||optionText(x)||x.value)));
      if(!ans||!choice) {missing.push('Previous employment');continue;}
      if(!(choice.checked||choice.getAttribute('aria-checked')==='true')) robustClick(choice);
      if(!(choice.checked||choice.getAttribute('aria-checked')==='true')) missing.push('Previous employment');
    }
    const selectors='select,[role="combobox"],button[aria-haspopup="listbox"],[data-automation-id="sourcePrompt"],[data-automation-id="countryDropdown"],[data-automation-id="multiSelectContainer"],[data-automation-id="responsiveMonikerInput"]';
    const done=new Set();
    for(let box of authVisible(selectors)) {
      const group=box.closest('[data-automation-id*="formField"],fieldset')||box;
      if(done.has(group)) continue;
      const kind=authKind(box)||authKind(group); if(!kind) continue;
      done.add(group);
      if(box.matches('[data-automation-id="multiSelectContainer"],[data-automation-id="responsiveMonikerInput"]')) box=box.querySelector('input,[role="combobox"],button')||box;
      const answer=authAnswer(bank,kind);
      if(kind==='source' && firstReferral) {if(!await firstReferralOption(box))missing.push('Recruitment source');continue;}
      if(!answer||!(await authSelect(box,kind,answer))) missing.push(({source:'Recruitment source',country:'Country',previous:'Previous employment'})[kind]);
    }
    return [...new Set(missing)];
  }

  async function fillRegistrationAnswers(bank, firstReferral=true) {
    const missing=await fillRegistrationQuestions(bank,firstReferral);
    if(missing.length)return 'Registration needs a confirmed answer or supported option: '+missing.join(', ')+'.';
    const unchecked=authVisible('input[type="checkbox"],[role="checkbox"]').filter(el=>!(el.checked||el.getAttribute('aria-checked')==='true') && (el.required||el.getAttribute('aria-required')==='true'||/agree|privacy|terms|consent|acknowledge|certify|accept|declaration/i.test(labelFor(el))) && !/show password|showpassword|remember me|rememberme/i.test(labelFor(el)));
    if(unchecked.length)return 'Account fields filled. Review and check the privacy agreement yourself, then click Continue job (or Create / sign in account).';
    return '';
  }

  function findEmbeddedAtsIframe() {
    const frames=[...document.querySelectorAll('iframe[src]')].filter(f=>
      /greenhouse|lever\.co|ashbyhq|smartrecruiters|myworkdayjobs|bamboohr|icims|jobvite/i.test(f.src) && isVisible(f)
    );
    return frames[0]?.src || '';
  }

  async function fill(app, resume) {
    const bank=app.answer_bank||{};
    const parts=(app.name||'').trim().split(/\s+/);
    const bankFirst=findBankAnswer(bank,['First Name']);
    const bankLast=findBankAnswer(bank,['Last Name']);
    const locParts=parseLocationParts(app.candidate_location||app.location);
    const links=app.links||[];
    const map={
      name:app.name,
      first:bankFirst || parts[0] || '',
      last:bankLast || parts.slice(1).join(' ') || '',
      email:app.email,
      phone:app.phone,
      phone_ext:findBankAnswer(bank,['Phone Extension']) || '',
      country_phone_code:findBankAnswer(bank,['Country Phone Code']) || 'United States of America (+1)',
      location:app.candidate_location||app.location,
      city:findBankAnswer(bank,['City']) || locParts.city || app.candidate_location || app.location || '',
      state:findBankAnswer(bank,['State','Province']) || locParts.state,
      postal:findBankAnswer(bank,['Postal Code','Zip Code','Zip']) || locParts.zip,
      address:findBankAnswer(bank,['Address Line 1','Address','Street Address']) || '',
      country:findBankAnswer(bank,['Country']) || locParts.country,
      linkedin:links.find(x=>/linkedin/i.test(x)),
      github:links.find(x=>/github/i.test(x)),
      website:links.find(x=>/^https?:/.test(x)&&!/linkedin|github/i.test(x)),
      education:(app.education||[]).join('\n'),
      experience:(app.experience||[]).join('\n'),
      skills:(app.skills||[]).join(', '),
      summary:app.summary||'',
      degree:(app.education||[]).join('\n')
    };
    let filled=0, skipped=0, unmatched=0, resumeAttached=false;
    const isSelfId=!!document.querySelector('[data-automation-id="selfIdentificationPage"]') || /voluntary self.?identification/i.test(document.body?.innerText?.slice(0,1200)||'');
    const fields=[...document.querySelectorAll('input:not([type="hidden"]):not([type="password"]):not([type="submit"]):not([type="button"]):not([type="reset"]),textarea,select')];
    for(const el of fields) {
      if(el.type==='file'||el.type==='checkbox'||el.type==='radio') continue;
      if(!isVisible(el)) continue;
      if(el.closest('[data-automation-id*="skill" i],[data-automation-id="multiSelectContainer"],[data-automation-id="responsiveMonikerInput"]')) continue;
      const label=labelFor(el);
      const cands=questionCandidates(el);
      const answer=matchSemanticAnswer(cands, bank, app);
      if(el instanceof HTMLSelectElement && authKind(el)==='source' && bank['Workday referral rule']!=='Saved answer'){if(await firstReferralOption(el))filled++;else skipped++;continue;}
      if(answer!==undefined && String(answer).trim()!==''){
        if(nativeSet(el,answer))filled++; else skipped++;
        continue;
      }
      if(isSelfId && !String(el.value||'').trim()) {
        if(/\bdate\b|mm.?dd.?yyyy/i.test(label) && !/birth|grad/i.test(label)) {
          if(nativeSet(el, todayFormatted())) { filled++; continue; }
        }
        if(/your name|\bname\b|signature/i.test(label) && map.name) {
          if(nativeSet(el, map.name)) { filled++; continue; }
        }
      }
      const kind=classify(label, el);
      if(kind==='phone_ext') {
        if(map.phone_ext && nativeSet(el, map.phone_ext)) filled++;
        continue;
      }
      if(/how many|years of|citizen|sponsor|authorization|highest level|completed|federal contract|which .*experience|salary|compensation|gender|race|ethnicity|veteran|disability/i.test(label)){
        unmatched++; continue;
      }
      if(!kind) { unmatched++; continue; }
      if(!map[kind]) { skipped++; continue; }
      if(nativeSet(el,map[kind])) filled++; else skipped++;
    }

    filled += fillRadiosAndCheckboxes(bank, app);
    if(detectATS()==='Workday') {
      filled += await fillWorkdayMultiSelects(map, bank, app);
    }
    filled += await fillCustomComboboxes(map, bank, app);
    if(detectATS()==='Workday') {
      filled += await fillWorkdaySkills(app.skills);
    }

    const attachment=await attachResume(resume);
    resumeAttached=attachment.attached;

    return {filled,skipped,unmatched,resumeAttached,resumeStatus:attachment.status,resumeMessage:attachment.message,ats:detectATS()};
  }

  function resumeInputs() {
    return [...document.querySelectorAll('input[type="file"]')].filter(el=>{
      if(el.disabled || !isVisible(uploadScope(el))) return false;
      const ctx=norm(labelFor(el)+' '+(uploadScope(el)?.innerText||'').slice(0,300));
      return !/cover letter|portfolio|transcript|writing sample|certificate/i.test(ctx) &&
        (/\b(resume|cv|curriculum vitae)\b/.test(ctx)||el.getAttribute('data-automation-id')==='file-upload-input-ref');
    });
  }
  function uploadScope(input) {
    return input.closest('[data-automation-id*="formField"]')||input.closest('[data-automation-id="file-upload-drop-zone"],fieldset')||input.parentElement;
  }
  function uploadConfirmed(scope,name) {
    if(!scope||!name) return false;
    const markers=[...scope.querySelectorAll('[data-automation-id="file-upload-successful"],[data-automation-id="file-upload-item"],[data-automation-id="delete-file"],[data-automation-id="file-upload-file-name"]')];
    if([...scope.querySelectorAll('[role="progressbar"],[aria-busy="true"],[data-automation-id*="upload-progress" i]')].some(isVisible)) return false;
    const text=(scope.innerText||'').toLowerCase();
    const hasName=text.includes(name.toLowerCase())||markers.some(el=>[el.innerText,el.getAttribute('aria-label'),el.getAttribute('title')].join(' ').toLowerCase().includes(name.toLowerCase()));
    return hasName && markers.some(el=>isVisible(el));
  }
  async function attachResume(resume) {
    const eligible=resumeInputs();
    if(!eligible.length) return {attached:false,status:'not_needed',message:'No resume field on this page.'};
    if(eligible.length!==1) return {attached:false,status:'ambiguous',message:'Multiple possible resume fields; choose the correct field manually.'};
    if(!resume?.base64||!resume.name) return {attached:false,status:'missing_file',message:resume?.error||'No resume bytes received. Re-upload the candidate resume in JobPilot.'};
    const input=eligible[0], scope=uploadScope(input), wd=detectATS()==='Workday';
    if(uploadConfirmed(scope,resume.name)) return {attached:true,status:'confirmed',message:'Resume already confirmed by the page.'};
    if(input.files?.length && input.files[0].name!==resume.name) return {attached:false,status:'different_file',message:'A different file is already attached; review it manually.'};
    try {
      if(!input.files?.length) {
        const binary=atob(resume.base64),bytes=Uint8Array.from(binary,c=>c.charCodeAt(0));
        if(!bytes.length) throw Error('Empty resume file');
        const ext=resume.name.split('.').pop().toLowerCase();
        const type=({pdf:'application/pdf',doc:'application/msword',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',txt:'text/plain'})[ext]||resume.type||'application/octet-stream';
        const file=new File([bytes],resume.name,{type});const dt=new DataTransfer();dt.items.add(file);
        input.files=dt.files;
        input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));
      }
      if(!wd) return input.files?.[0]?.name===resume.name?{attached:true,status:'selected',message:'Resume selected in file input.'}:{attached:false,status:'rejected',message:'File input did not retain the resume.'};
      const started=Date.now();
      while(Date.now()-started<12000) {
        const current=resumeInputs()[0];const activeScope=current?uploadScope(current):scope;
        if(uploadConfirmed(activeScope,resume.name)) return {attached:true,status:'confirmed',message:'Workday displayed the uploaded resume filename.'};
        const err=[...activeScope.querySelectorAll('[role="alert"],[data-automation-id*="error" i]')].find(el=>isVisible(el)&&el.innerText?.trim());
        if(err) return {attached:false,status:'rejected',message:'Workday upload rejected: '+err.innerText.trim().slice(0,160)};
        await sleep(250);
      }
      return {attached:false,status:'unconfirmed',message:'Resume file supplied, but Workday did not confirm the upload. Check the upload area.'};
    } catch(e) {return {attached:false,status:'error',message:'Resume attachment failed: '+e.message};}
  }

  function findApplicationForm() {
    const ats=detectATS();
    if(ats==='Workday' || ats==='Ashby' || ats==='Lever') return document;
    const forms=[...document.querySelectorAll('form')].filter(isVisible);
    return forms.find(f=>f.querySelector('input[type="file"]') &&
      [...f.querySelectorAll('input,textarea')].some(el=>/email/i.test(labelFor(el)))) ||
      forms.find(f=>/application/i.test(norm((f.id||'')+' '+(f.className||'')+' '+(f.innerText||'').slice(0,400)))) ||
      forms.find(f=>[...f.querySelectorAll('input,textarea')].some(el=>/email/i.test(labelFor(el)))) ||
      forms[0] || document;
  }

  function findSubmitButton(ats, scope) {
    const selectors = {
      Greenhouse: ['#submit_app','button[type="submit"]','input[type="submit"]'],
      Lever: ['button[data-qa="btn-submit"]','button[data-qa="submit-button"]','button[type="submit"]','input[type="submit"]'],
      Ashby: ['button[type="submit"]','button[class*="submit"]'],
      SmartRecruiters: ['button[data-test="submit-application"]','button[type="submit"]'],
      Workday: ['button[data-automation-id="bottom-navigation-submit-button"]','button[data-automation-id="pageFooterSubmitButton"]','button[data-automation-id*="submit" i]','button[type="submit"]','button,[role="button"]'],
      Generic: ['button[type="submit"]','input[type="submit"]','button','[role="button"]']
    };
    const list=selectors[ats]||selectors.Generic;
    const candidates=[...new Set([...list,'button[type="submit"]','input[type="submit"]','button','[role="button"]'].flatMap(s=>[...scope.querySelectorAll(s)]))].filter(isVisible);
    const exact=candidates.find(el=>!el.disabled && el.getAttribute('aria-disabled')!=='true' &&
      /^(submit application|submit your application|submit my application|submit demonstration|complete application|send application|submit|apply now|apply)$/i.test((el.innerText||el.value||el.getAttribute('aria-label')||'').trim().replace(/\s+/g,' ')));
    if(exact) return exact;
    if(ats==='Greenhouse') {
      const el=scope.querySelector('#submit_app');
      if(el && !el.disabled && isVisible(el)) return el;
    }
    return null;
  }

  function findNextButton(ats, scope) {
    const selectors = ats==='Workday'
      ? ['button[data-automation-id="bottom-navigation-next-button"]','button[data-automation-id="pageFooterNextButton"]','button[data-automation-id*="next" i]','button[data-automation-id*="continue" i]']
      : ['button[data-automation-id="bottom-navigation-next-button"]','button[data-automation-id="pageFooterNextButton"]'];
    const candidates=selectors.flatMap(s=>[...scope.querySelectorAll(s)]);
    const byText=[...scope.querySelectorAll('button,[role="button"],a[role="button"]')].filter(el=>/^(next|continue|save and continue|review)$/i.test((el.innerText||el.getAttribute('aria-label')||'').trim().replace(/\s+/g,' ')));
    return [...candidates,...byText].find(el=>isVisible(el) && !el.disabled && el.getAttribute('aria-disabled')!=='true')||null;
  }

  function confirmationText() {
    const host=(location.hostname||'').toLowerCase();
    const body=(document.body?.innerText||'').slice(0,24000).replace(/\s+/g,' ').trim();

    // Insight Global: require its actual success heading and a supporting
    // application-specific confirmation sentence. Do not treat the privacy
    // acknowledgement or generic thank-you copy as submission evidence.
    if(host==='insightglobal.com' || host.endsWith('.insightglobal.com')) {
      const visible=[...document.querySelectorAll('h1,h2,[role="status"],[aria-live="polite"]')]
        .filter(isVisible).map(el=>(el.innerText||'').trim()).join(' ');
      if(/application submitted!/i.test(visible) && /successfully submitted/i.test(body))
        return 'Insight Global: Application Submitted!';
      return '';
    }

    // Hirist: require the exact success banner shown in the supplied screenshot.
    if(host==='hirist.com' || host.endsWith('.hirist.com')) {
      const banner=[...document.querySelectorAll('[role="status"],[aria-live],.alert,.alert-success,.success,[class*="success" i],h1,h2')]
        .filter(isVisible).map(el=>(el.innerText||'').trim()).join(' ');
      if(/your application has been submitted successfully!?/i.test(banner))
        return 'Hirist: Your application has been submitted successfully!';
      return '';
    }

    // Workday: accept explicit application-submitted / already-applied UI only.
    // Do not accept generic congratulations, thank-you, received, or URL-only signals.
    if(host.includes('workday') || host.includes('myworkdayjobs')) {
      const wdEl=[...document.querySelectorAll('[data-automation-id="applicationSubmitted"],[data-automation-id="thankYouMessage"],[data-automation-id="confirmationMessage"],[data-automation-id="submissionConfirmation"],[data-automation-id="alreadyApplied"]')]
        .find(isVisible);
      if(wdEl) {
        const t=(wdEl.innerText||'').trim();
        if(/application (?:has been )?submitted|already applied|you have successfully applied/i.test(t)) return t.slice(0,220);
      }
      const explicit=[...document.querySelectorAll('h1,h2,[role="status"],[aria-live="polite"]')]
        .filter(isVisible).map(el=>(el.innerText||'').trim()).find(t=>/application (?:has been )?submitted successfully|you have successfully submitted your application|you have already applied/i.test(t));
      if(explicit) return explicit.slice(0,220);
    }
    return '';
  }

  function startConfirmationObserver() {
    if(window.__jobpilotConfirmObserver) return;
    let notified=false;
    const check=()=>{
      if(notified) return;
      const conf=confirmationText();
      if(conf) {
        notified=true;
        chrome.runtime.sendMessage({type:'JOBPILOT_TAB_CONFIRMED',confirmation_text:conf,page_url:location.href}).catch(()=>{});
      }
    };
    const obs=new MutationObserver(check);
    if(document.body) obs.observe(document.body,{childList:true,subtree:true,characterData:true});
    window.__jobpilotConfirmObserver=obs;
    setTimeout(()=>obs.disconnect(), 300000);
  }

  function hasApplicationFields() {
    if(isLoginWall()) return false;
    if([...document.querySelectorAll('[data-automation-id="myInformationPage"],[data-automation-id="myExperiencePage"],[data-automation-id="applicationQuestionsPage"],[data-automation-id="voluntaryDisclosuresPage"],[data-automation-id="selfIdentificationPage"],[data-automation-id="reviewPage"],[data-automation-id="applyFlowPage"]')].some(isVisible)) return true;
    const wdNav=document.querySelector('button[data-automation-id="bottom-navigation-next-button"],button[data-automation-id="bottom-navigation-submit-button"],button[data-automation-id="pageFooterNextButton"],button[data-automation-id="pageFooterSubmitButton"],[data-automation-id="progressBar"]');
    if(wdNav && isVisible(wdNav)) return true;
    if((/myworkdayjobs|workday/i.test(location.hostname)) && !findApplyButton()) {
      const wdAction=[...document.querySelectorAll('button,[role="button"]')].find(el=>isVisible(el)
        && /^(save and continue|submit|submit application|review)$/i.test((el.innerText||'').trim().replace(/\s+/g,' ')));
      if(wdAction) return true;
    }
    const visibleInputs=[...document.querySelectorAll('input:not([type="hidden"]):not([type="submit"]):not([type="button"]):not([type="search"]),textarea,select,[role="combobox"],button[aria-haspopup="listbox"]')].filter(isVisible);
    const hasEmail=visibleInputs.some(el=>el.type==='email' || /e.?mail/i.test(labelFor(el)));
    const hasFile=document.querySelectorAll('input[type="file"],input[data-automation-id="file-upload-input-ref"]').length>0;
    const hasNameOrPhone=visibleInputs.some(el=>/first.?name|last.?name|full.?name|phone|linkedin|resume|how did you hear|sponsorship|compensation|gender|disability|veteran/i.test(labelFor(el)));
    if(visibleInputs.length>=2 && (hasEmail || hasFile || hasNameOrPhone)) return true;
    const forms=[...document.querySelectorAll('form')].filter(isVisible);
    return forms.some(f=>f.querySelector('input[type="email"],input[type="file"]') || /application/i.test((f.id||'')+' '+(f.className||'')));
  }

  function findApplyButton() {
    for(const wdId of ['autofillWithResume','adventureButton']) {
      const wdEl=[...document.querySelectorAll(`[data-automation-id="${wdId}"]`)].find(el=>isVisible(el) && !el.disabled && el.getAttribute('aria-disabled')!=='true');
      if(wdEl) return wdEl;
    }
    const els=[...document.querySelectorAll('a,button,input[type="button"],input[type="submit"],[role="button"]')];
    const exact=/^(apply|apply now|apply today|apply manually|apply for this job|apply to this job|apply for position|apply for this position|apply online|start application|begin application|continue to application|apply on company website|apply on company site|easy apply|quick apply|i'?m interested|apply with resume)$/i;
    const reject=/filter|coupon|promo|applied|saved/i;
    const special=els.find(el=>isVisible(el) && !el.disabled && el.getAttribute('aria-disabled')!=='true' &&
      (/btn-apply/i.test(el.getAttribute('data-qa')||'') || el.id==='apply_button'));
    if(special) return special;
    const candidates=els.filter(el=>{
      if(!isVisible(el) || el.disabled || el.getAttribute('aria-disabled')==='true') return false;
      const text=(el.innerText||el.value||el.getAttribute('aria-label')||el.title||'').trim().replace(/\s+/g,' ');
      return text.length>0 && text.length<=60 && exact.test(text) && !reject.test(text);
    });
    return candidates.find(el=>/^apply manually$|^apply now$|^apply for this (job|position)$|^apply to this job$|^i'?m interested$/i.test((el.innerText||el.value||'').trim())) || candidates[0] || null;
  }

  async function answerQuestionFields(app) {
    const review=[];
    const fields=[...document.querySelectorAll('textarea,input[type="text"]')].filter(el=>isVisible(el)&&!el.disabled&&!el.readOnly&&!String(el.value||'').trim() && !el.closest('[data-automation-id*="skill" i],[data-automation-id="multiSelectContainer"]'));
    for(const el of fields) {
      const label=labelFor(el);
      const rawQuestion=questionCandidates(el).join(' ');
      if(!label || classify(label, el) || label.length<16) continue;
      if(!/\?/.test(rawQuestion) && !/\b(why|what|how|describe|explain|tell us|give an example|walk us through|scenario|approach|interest|experience)\b/i.test(label)) continue;
      const question=(el.closest('fieldset,[role="group"],[class*="field"],[class*="Field"],[data-automation-id*="formField"]')?.innerText||label).trim().slice(0,1800);
      try {
        const result=await chrome.runtime.sendMessage({type:'JOBPILOT_GENERATE_ANSWER',candidate_id:app.candidate_id,job_id:app.job_id,job_title:app.job_title,job_description:app.description,question});
        if(result?.answer && !result.requires_review && result.confidence==='high') {
          if(nativeSet(el,result.answer)) continue;
        }
        review.push({question:question.slice(0,200),reason:result?.reason||'Needs candidate review.'});
      } catch(e) { review.push({question:question.slice(0,200),reason:'AI answer service unavailable.'}); }
    }
    return review;
  }

  window.__jobpilotProbe = function() {
    const conf=confirmationText();
    const hasForm=hasApplicationFields();
    const apply=!hasForm?findApplyButton():null;
    const visibleCount=document.querySelectorAll('input:not([type="hidden"]),textarea,select,button[aria-haspopup="listbox"]').length;
    return {
      hasForm,
      applyFound:!!apply,
      applyText:apply?(apply.innerText||apply.value||apply.getAttribute('aria-label')||'Apply').trim():'',
      applyKey:apply?(apply.getAttribute('data-automation-id')||apply.innerText||apply.value||'Apply').trim():'',
      applyHref:apply?.href||'',
      isConfirmation:!!conf,
      confirmationText:conf,
      isLoginWall:isLoginWall(),
      trustedWorkday:trustedWorkdayOrigin(),
      hasResumeField:resumeInputs().length>0,
      hasSpinner:hasWorkdaySpinner(),
      pageSignature:getPageSignature(),
      pageError:getPageErrorText(),
      iframeHintUrl:!hasForm&&!apply?findEmbeddedAtsIframe():'',
      ats:detectATS(),
      score:(conf?1000:0)+(hasForm?500+visibleCount:0)+(apply?100:0)
    };
  };

  async function automateStep(app, resume, options={}, step=1) {
    startConfirmationObserver();
    const confBefore=confirmationText();
    if(confBefore) {
      if(/already applied|submitted/i.test(confBefore) || document.querySelector('[data-automation-id="alreadyApplied"],[data-automation-id="applicationSubmitted"]')) {
        return {status:'submitted',stage:'confirmation',message:'Application already submitted / confirmed.',confirmation_text:confBefore};
      }
      return {status:'needs_review',stage:'preflight',message:'Existing confirmation detected; no new submission attempted.',confirmation_text:confBefore};
    }
    const ats=detectATS();
    if(isLoginWall()) return {status:'needs_review',stage:'login_required',message:'Workday sign-in required. Use Fill password only or Continue job.',ats,steps:step};
    const secBlockers=detectSecurityBlockers();
    if(secBlockers.length) return {status:'needs_review',stage:'preflight',message:secBlockers.join('; '),ats,steps:step};

    const scope=findApplicationForm();
    const filled=await fill(app,resume);

    const legalBlockers=detectLegalBlockers();
    if(legalBlockers.length) return {status:'needs_review',stage:'preflight',message:legalBlockers.join('; '),ats,filled:filled.filled,resumeAttached:filled.resumeAttached,steps:step};

    let questionReview=[];
    if(options.useAiAnswers!==false) {
      questionReview=await answerQuestionFields(app);
    }

    if(filled.resumeStatus!=='not_needed' && !filled.resumeAttached) {
      return {status:'needs_review',stage:'resume_upload',message:filled.resumeMessage,ats,filled:filled.filled,resumeAttached:false,steps:step};
    }

    const submit=findSubmitButton(ats,scope);
    const next=submit?null:findNextButton(ats,scope);

    const invalid=[...scope.querySelectorAll('input,textarea,select')].filter(el=>!(el.type==='file'&&filled.resumeAttached&&resumeInputs().includes(el)) && isVisible(el) && !el.closest('[data-automation-id*="skill" i],[data-automation-id="multiSelectContainer"]') && ((el.willValidate && !el.checkValidity()) || (el.getAttribute('aria-required')==='true' && !String(el.value||'').trim() && el.type!=='checkbox' && el.type!=='radio')));
    if(invalid.length) {
      const labels=invalid.slice(0,6).map(el=>questionCandidates(el)[0]||labelFor(el)||el.name||el.id||el.type);
      return {status:'needs_review',stage:'validation',message:`${invalid.length} required field(s) need attention: ${labels.join(', ')}`,ats,filled:filled.filled,resumeAttached:filled.resumeAttached,steps:step};
    }

    if(ats==='Workday') {
      const requiredUnsetDropdowns=[...scope.querySelectorAll('button[aria-haspopup="listbox"][aria-required="true"],[data-automation-id*="formField"] button[aria-haspopup="listbox"]')].filter(btn=>{
        if(!isVisible(btn)) return false;
        const container=btn.closest('[data-automation-id*="formField"]');
        const isReq=btn.getAttribute('aria-required')==='true' || /\*/.test(container?.querySelector('label,[data-automation-id="formLabel"]')?.innerText||'');
        const val=norm(btn.innerText||'');
        return isReq && (!val || /^(select|select one|choose|please select|--)/.test(val));
      });
      if(requiredUnsetDropdowns.length) {
        const labels=requiredUnsetDropdowns.slice(0,5).map(b=>questionCandidates(b)[0]||labelFor(b)||'Required dropdown');
        return {status:'needs_review',stage:'validation',message:`${requiredUnsetDropdowns.length} required Workday dropdown(s) need selection: ${labels.join(', ')}`,ats,filled:filled.filled,resumeAttached:filled.resumeAttached,steps:step};
      }
    }

    if(questionReview.length && submit) {
      return {status:'needs_review',stage:'application_questions',message:`${questionReview.length} field(s) need candidate review: ${questionReview.map(x=>x.question).join(' | ').slice(0,220)}`,ats,filled:filled.filled,resumeAttached:filled.resumeAttached,steps:step};
    }

    if(submit) {
      if(options.autoSubmit===false) {
        return {status:'needs_review',stage:'review_before_submit',message:'Form autofilled and validated. Paused before submit (fill-only mode).',ats,filled:filled.filled,resumeAttached:filled.resumeAttached,steps:step};
      }
      if(submit.disabled || submit.getAttribute('aria-disabled')==='true')
        return {status:'needs_review',stage:'validation',message:'Submit button is disabled. Check for unfilled fields.',ats,filled:filled.filled,resumeAttached:filled.resumeAttached,steps:step};
      submit.scrollIntoView({block:'center',behavior:'instant'});
      await sleep(300);
      const ack=await chrome.runtime.sendMessage({type:'JOBPILOT_SUBMITTING',application_id:app.application_id,page_url:location.href});
      if(!ack?.ok) return {status:'needs_review',stage:'tracking',message:'Could not record submission attempt.'};
      robustClick(submit);
      const started=Date.now();
      while(Date.now()-started<24000) {
        await sleep(600);
        const confirmation=confirmationText();
        if(confirmation) return {status:'submitted',stage:'confirmation',message:'Submission confirmation detected.',confirmation_text:confirmation,ats,filled:filled.filled,resumeAttached:filled.resumeAttached,steps:step};
        const errEl=getPageErrorText();
        if(errEl && !hasWorkdaySpinner() && /unable|could not|error|failed|invalid|required/i.test(errEl)) {
          return {status:'failed',stage:'response',message:errEl,ats,filled:filled.filled,resumeAttached:filled.resumeAttached,steps:step};
        }
      }
      return {status:'submission_unknown',stage:'response',message:'Submit action was triggered, but confirmation was not detected within 24 seconds. Keep tab open or JobPilot will auto-update if confirmation appears.',ats,filled:filled.filled,resumeAttached:filled.resumeAttached,steps:step};
    }

    if(next) {
      const prevSignature=getPageSignature();
      robustClick(next);
      return {status:'next_step',stage:'step_'+step,prevSignature,prevUrl:location.href,ats,filled:filled.filled,resumeAttached:filled.resumeAttached,steps:step};
    }

    return {status:'needs_review',stage:'preflight',message:`${ats}: no unambiguous Submit or Next button found.`,ats,filled:filled.filled,resumeAttached:filled.resumeAttached,steps:step};
  }

  function renderBatchHud(hud) {
    if(!hud || window.top !== window.self) return;
    let host=document.getElementById('__jobpilot_hud_host');
    if(!host) {
      host=document.createElement('div');
      host.id='__jobpilot_hud_host';
      host.style.cssText='position:fixed;right:16px;bottom:16px;z-index:2147483647;font-family:Inter,system-ui,Arial,sans-serif;';
      document.documentElement.appendChild(host);
    }
    const shadow=host.shadowRoot || host.attachShadow({mode:'open'});
    const collapsed=sessionStorage.getItem('__jobpilotHudCollapsed')==='1';
    const doneTotal=(hud.submitted||0)+(hud.exceptions||0);
    const pct=hud.total?Math.min(100,Math.round((doneTotal/hud.total)*100)):0;
    const isComplete=!hud.running && hud.remaining===0 && hud.total>0;
    const isPaused=!hud.running && hud.remaining>0;
    const statusLabel=hud.running?'RUNNING':(isComplete?'COMPLETE':'PAUSED');
    const statusClass=hud.running?'run':(isComplete?'done':'pause');
    const dotColor=hud.running?'#e3bd72':(isComplete?'#5fd49f':'#ff6b78');
    const dotGlow=hud.running?'rgba(227,189,114,.22)':(isComplete?'rgba(95,212,159,.22)':'rgba(255,107,120,.22)');
    const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    const jobHeading=isComplete
      ? `All ${hud.total} job(s) processed`
      : `<b>#${hud.currentNum}</b> ${esc(hud.company?hud.company+' — ':'')}${esc(hud.jobTitle||'Preparing next job…')}`;
    shadow.innerHTML=`<style>
      .card{width:316px;background:linear-gradient(155deg,#0d233a,#071423);border:1px solid #2b4c6b;border-radius:12px;box-shadow:0 18px 44px rgba(0,0,0,.58);color:#edf2f8;padding:13px 14px;font-size:12px}
      .top{display:flex;align-items:center;gap:8px}
      .dot{width:8px;height:8px;border-radius:50%;background:${dotColor};box-shadow:0 0 0 3px ${dotGlow};flex-shrink:0}
      .brand{font-weight:800;font-size:13px;letter-spacing:-.3px}.brand span{color:#e3bd72}
      .pill{margin-left:auto;font:700 9px monospace;padding:3px 8px;border-radius:5px;letter-spacing:.6px;flex-shrink:0}
      .pill.run{background:#2d2614;color:#f2ce82;border:1px solid #7d612a}
      .pill.done{background:#123428;color:#8ee6bb;border:1px solid #266b51}
      .pill.pause{background:#47171f;color:#ff9ba3;border:1px solid #962f3e}
      .mini-btn{background:#15314d;border:1px solid #2c4c6b;color:#b8cade;border-radius:6px;width:24px;height:24px;cursor:pointer;font-weight:700;line-height:1;display:inline-flex;align-items:center;justify-content:center;transition:background .15s,border-color .15s}
      .mini-btn:hover{background:#1e4266;border-color:#537aa0;color:#fff}
      .job{margin:10px 0 5px;font-size:11.5px;line-height:1.4;color:#dbe6f2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      .stage{font:10px monospace;color:#9eb5cb;margin-bottom:10px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      .grid{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin-bottom:10px}
      .box{background:#0a1a2b;border:1px solid #223f5c;border-radius:8px;padding:7px 4px;text-align:center}
      .box b{display:block;font:700 14px monospace;color:#f2f6fa}
      .box span{display:block;font-size:9px;color:#8ca5bd;margin-top:2px}
      .box.done b{color:#7de6b3}
      .box.rem b{color:#f0ce82}
      .box.err{border-color:#a83240;background:#351118}.box.err b{color:#ff7b86}.box.err span{color:#ffb3ba}
      .track{height:5px;background:#193148;border-radius:99px;overflow:hidden;margin-bottom:10px}
      .fill{height:100%;width:${pct}%;background:linear-gradient(90deg,#c49440,#f0d08a);transition:width .25s}
      .foot{display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap}
      .msg{font-size:10px;color:#9eb5cb;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1;min-width:120px}
      .act{display:flex;gap:6px;margin-left:auto}
      .btn{border-radius:6px;padding:5px 10px;font-size:10px;font-weight:700;cursor:pointer;white-space:nowrap;transition:background .15s,border-color .15s}
      .btn.stop{border:1px solid #8f313c;background:#3a161c;color:#ffb4bc}.btn.stop:hover{background:#521d26;border-color:#b54451}
      .btn.retry{border:1px solid #d6ad59;background:linear-gradient(110deg,#b98a39,#e0bd72);color:#17283b}.btn.retry:hover{filter:brightness(1.06)}
      .btn.skip{border:1px solid #2c4c6b;background:#15314d;color:#dce6f0}.btn.skip:hover{background:#1e4266;border-color:#537aa0}
    </style>
    <div class="card">
      <div class="top">
        <i class="dot"></i>
        <div class="brand">jobpilot<span>.</span></div>
        <span class="pill ${statusClass}">${statusLabel}</span>
        <button class="mini-btn" id="jp-toggle" title="Minimize/Expand">${collapsed?'+':'–'}</button>
      </div>
      ${collapsed?`
        <div style="margin-top:8px;font:11px monospace;color:#dce6f2">Working ${hud.currentNum}/${hud.total} · Done ${hud.submitted} · Left ${hud.remaining}${hud.exceptions?` · <span style="color:#ff7b86">! ${hud.exceptions}</span>`:''}</div>
      `:`
        <div class="job" title="${esc(hud.company+' — '+hud.jobTitle)}">${jobHeading}</div>
        <div class="stage">${esc(hud.stage||'Active')}</div>
        <div class="grid">
          <div class="box"><b>${hud.currentNum}/${hud.total}</b><span>Working</span></div>
          <div class="box done"><b>${hud.submitted}</b><span>Done</span></div>
          <div class="box rem"><b>${hud.remaining}</b><span>Left</span></div>
          <div class="box ${hud.exceptions?'err':''}"><b>${hud.exceptions}</b><span>Attention</span></div>
        </div>
        <div class="track"><div class="fill"></div></div>
        <div class="foot">
          <span class="msg" title="${esc(hud.lastMessage)}">${esc(hud.lastMessage||'Live automation counter')}</span>
          <div class="act">
            ${hud.running?'<button class="btn stop" id="jp-stop">Stop ■</button>':''}
            ${isPaused?'<button class="btn retry" id="jp-retry">Continue ↻</button><button class="btn skip" id="jp-skip">Skip ↗</button>':''}
          </div>
        </div>
      `}
    </div>`;
    shadow.getElementById('jp-toggle').onclick=()=>{
      sessionStorage.setItem('__jobpilotHudCollapsed', collapsed?'0':'1');
      renderBatchHud(hud);
    };
    shadow.getElementById('jp-stop')?.addEventListener('click',()=>{
      chrome.runtime.sendMessage({type:'JOBPILOT_STOP_BATCH'}).catch(()=>{});
    });
    shadow.getElementById('jp-retry')?.addEventListener('click',()=>{
      chrome.runtime.sendMessage({type:'JOBPILOT_RETRY_CURRENT'}).catch(()=>{});
    });
    shadow.getElementById('jp-skip')?.addEventListener('click',()=>{
      chrome.runtime.sendMessage({type:'JOBPILOT_RESUME_BATCH'}).catch(()=>{});
    });
  }

  chrome.runtime.onMessage.addListener((message,sender,sendResponse)=>{
    if(message?.type==='JOBPILOT_HUD_UPDATE') {
      renderBatchHud(message.hud);
      sendResponse({ok:true});
      return;
    }
    if(message?.type==='JOBPILOT_ATTEMPT_LOGIN') {
      attemptWorkdayLogin(message).then(sendResponse).catch(e=>sendResponse({status:'needs_manual_login',message:e.message}));
      return true;
    }
    if(message?.type==='JOBPILOT_FILL_AUTH_ONLY') {
      setAuthFields(message.email,message.password).then(sendResponse).catch(()=>sendResponse({ok:false,message:'Password fill failed.'}));return true;
    }
    if(message?.type==='JOBPILOT_ATTACH_RESUME_ONLY') {
      attachResume(message.resume).then(sendResponse).catch(()=>sendResponse({attached:false,message:'Resume attachment failed.'}));return true;
    }
    if(message?.type==='JOBPILOT_AUTOFILL_CURRENT_PAGE') {
      startConfirmationObserver();
      fill(message.profile||{},message.resume||null).then(result=>{
        sendResponse({ok:true,...result,message:`Filled ${result.filled} field(s). ${result.skipped} matched need review; ${result.unmatched} unrecognized. ${result.resumeMessage}`});
      }).catch(e=>sendResponse({ok:false,message:e.message}));
      return true;
    }
    if(message?.type==='JOBPILOT_WATCH_CONFIRMATION') {
      startConfirmationObserver();
      sendResponse({ok:true});
      return;
    }
    if(message?.type==='JOBPILOT_CHECK_CONFIRMATION') {
      sendResponse({confirmation_text:confirmationText()});
      return;
    }
    if(message?.type==='JOBPILOT_DETECT_APPLY') {
      const apply=findApplyButton();
      sendResponse({hasForm:hasApplicationFields(),applyFound:!!apply,applyText:apply?(apply.innerText||apply.value||'Apply').trim():'',href:apply?.href||''});
      return;
    }
    if(message?.type==='JOBPILOT_CLICK_APPLY') {
      const apply=findApplyButton();
      if(!apply) { sendResponse({ok:false,message:'No clear Apply button was found.'}); return; }
      robustClick(apply);
      sendResponse({ok:true,message:'Clicked Apply action.'});
      return;
    }
    if(message?.type==='JOBPILOT_AUTOMATE_STEP') {
      automateStep(message.application||{},message.resume||null,message.options||{},message.step||1)
        .then(sendResponse).catch(e=>sendResponse({status:'failed',stage:'automation',message:e.message}));
      return true;
    }
  });
})();
