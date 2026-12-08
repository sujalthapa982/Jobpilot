"""Offline Chromium registration fixtures. No live account created."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os
ROOT=Path(__file__).resolve().parents[1]
SRC=(ROOT/'extension/content.js').read_text()
AUTH='''<main><h1>Create Account</h1>
<div data-automation-id="formField-sourcePrompt"><label id="source-label">Where did you hear about this opportunity?</label><button type="button" id="source" data-automation-id="sourcePrompt" aria-haspopup="listbox" aria-labelledby="source-label">Select One</button><div role="listbox" id="options" hidden></div></div>
<div role="radiogroup" aria-labelledby="former-label" data-automation-id="formField-previousWorker"><label id="former-label">Have you previously been employed by our company?</label><label><input name="worked" type="radio" value="Yes">Yes</label><label><input name="worked" type="radio" value="No">No</label></div>
<div data-automation-id="formField-country"><label for="country">Country of residence</label><select id="country"><option value="">Select one</option><option value="IN" selected>India</option><option value="US">United States of America</option></select></div>
<label for="e">Email Address</label><input id="e" type="email"><label for="p">Password</label><input id="p" type="password"><label for="v">Verify New Password</label><input id="v" type="password"><label><input type="checkbox" id="privacy">I agree to the privacy policy</label><button data-automation-id="createAccountSubmitButton">Create Account</button></main>
<script>
const box=document.querySelector('#source'),list=document.querySelector('#options');
function leaf(text){box.textContent=text;list.hidden=true;list.replaceChildren();window.selected=text;}
function add(text,disabled,cb){const opt=document.createElement('div');opt.setAttribute('role','option');opt.setAttribute('data-automation-id','promptOption');opt.textContent=text;if(disabled)opt.setAttribute('aria-disabled','true');opt.onclick=cb;list.append(opt);}
function nested(){list.replaceChildren();add('Back',false,()=>{});add('Unavailable',true,()=>{});add('LinkedIn',false,()=>leaf('LinkedIn'));add('Indeed',false,()=>leaf('Indeed'));}
box.onclick=()=>{list.replaceChildren();list.hidden=false;add('Select One',false,()=>{});add('Unavailable',true,()=>{});add('Social Media',false,nested);add('Company Website',false,()=>leaf('Company Website'));};
document.querySelector('[data-automation-id="createAccountSubmitButton"]').onclick=()=>{window.clicked=true;document.querySelector('main').innerHTML='<section data-automation-id="myInformationPage"><label>First Name<input></label></section>';};
</script>'''
MSG={'type':'JOBPILOT_ATTEMPT_LOGIN','email':'fixture@example.test','password':'FixtureOnly!234','answerBank':{'Previous Worker':'No','Country':'United States of America'},'firstReferral':True}
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox'],headless=True)
    def page_for(html):
        page=b.new_page();page.set_content(html)
        page.evaluate('''()=>{window.chrome={runtime:{onMessage:{addListener(fn){window.listener=fn}},sendMessage(){return Promise.resolve({})}}}}''')
        page.add_script_tag(content=SRC.replace('function trustedWorkdayOrigin() {','function trustedWorkdayOrigin() { return true; // local fixture only'))
        return page
    def send(page,msg=MSG):return page.evaluate('m=>new Promise(resolve=>window.listener(m,{},resolve))',msg)
    pg=page_for(AUTH);res=send(pg);assert res['status']=='needs_manual_login' and 'privacy' in res['message'],res
    assert pg.locator('#e').input_value()==MSG['email'] and pg.locator('#p').input_value()==MSG['password'] and pg.locator('#v').input_value()==MSG['password']
    assert pg.locator('#country').input_value()=='US' and pg.locator('input[value=No]').is_checked(), (pg.locator('#country').input_value(), pg.locator('input[value=No]').is_checked(),res)
    assert pg.evaluate('window.selected')=='LinkedIn' and not pg.evaluate('!!window.clicked')
    print('PASS full registration: first enabled nested leaf, wording variants, prior employment, correct country, email/password and manual consent',flush=True)
    pg.locator('#privacy').check();res=send(pg);assert res['status']=='account_created',res;pg.close();print('PASS retry after privacy approval advances to application',flush=True)
    native=AUTH.replace('<button type="button" id="source" data-automation-id="sourcePrompt" aria-haspopup="listbox" aria-labelledby="source-label">Select One</button>','<select id="source" aria-labelledby="source-label"><option value="">Select an option</option><option value="invalid" disabled>Unavailable</option><option value="first">First source</option><option value="second">Second source</option></select>')
    pg=page_for(native);res=send(pg);assert 'privacy' in res['message'] and pg.locator('#source').input_value()=='first',res;pg.close();print('PASS native referral select skips blank and disabled options',flush=True)
    pg=page_for(AUTH);res=send(pg,{**MSG,'firstReferral':False,'answerBank':{**MSG['answerBank'],'Referral Source':'Company Website'}});assert 'privacy' in res['message'] and pg.evaluate('window.selected')=='Company Website',res;pg.close();print('PASS saved-referral mode does not use first option',flush=True)
    pg=page_for(AUTH);res=send(pg,{**MSG,'answerBank':{'Country':'United States of America'}});assert 'Previous employment' in res['message'] and not pg.evaluate('!!window.clicked'),res;pg.close();print('PASS missing prior-employment answer does not invent or submit',flush=True)
    b.close()
