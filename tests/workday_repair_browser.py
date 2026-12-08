"""Browser fixture tests, no network, no real accounts. Run: python tests/workday_repair_browser.py"""
from pathlib import Path
import base64, os
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]
SRC=(ROOT/'extension/content.js').read_text()
AUTH='''<main><h1>Create Account</h1><label for="e">Email Address</label><input id="e" type="email"><label for="p">Password</label><input id="p" type="password"><label for="v">Verify New Password</label><input id="v" type="password"><label><input type="checkbox" id="privacy">I agree to privacy terms</label><button data-automation-id="createAccountSubmitButton">Create Account</button></main><script>document.querySelector('button').onclick=()=>{window.clicked=true;document.querySelector('main').innerHTML='<section data-automation-id="myInformationPage"><label>First Name<input></label></section>'}; for(const x of document.querySelectorAll('input'))x.addEventListener('input',()=>{window.inputEvents=(window.inputEvents||0)+1});</script>'''
FILE='''<section data-automation-id="myExperiencePage"><div data-automation-id="file-upload-drop-zone"><label for="r">Resume / CV</label><input id="r" type="file" data-automation-id="file-upload-input-ref" required style="display:none"><button>Select file</button><div id="status">No file</div></div><div><label for="c">Cover letter</label><input type="file" id="c"></div><button data-automation-id="bottom-navigation-next-button">Save and Continue</button></section><script>document.querySelector('#r').addEventListener('change',e=>{const f=e.target.files[0];window.uploads=(window.uploads||0)+1;window.fileType=f.type;window.fileSize=f.size;setTimeout(()=>{e.target.value='';const s=document.querySelector('#status');s.setAttribute('data-automation-id','file-upload-successful');s.textContent='Uploaded: '+f.name},250)});</script>'''
PASSWORD={'type':'JOBPILOT_FILL_AUTH_ONLY','email':'fixture@example.test','password':'FixtureOnly!234'}
RESUME={'name':'candidate resume.pdf','type':'application/octet-stream','base64':base64.b64encode(b'%PDF-fixture-only').decode()}
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox'],headless=True)
    def page_for(html,host='test.wd1.myworkdayjobs.com'):
        page=b.new_page()
        page.set_content(html)
        page.evaluate('''()=>{window.chrome={runtime:{onMessage:{addListener(fn){window.listener=fn}},sendMessage(){return Promise.resolve({})}}}}''')
        # Only the fixture source copy overrides the origin check; production code remains unchanged.
        fixture=SRC.replace('function trustedWorkdayOrigin() {','function trustedWorkdayOrigin() { return true; // local fixture only') if host=='test.wd1.myworkdayjobs.com' else SRC
        page.add_script_tag(content=fixture)
        return page
    def send(page,msg):return page.evaluate('m=>new Promise(resolve=>window.listener(m,{},resolve))',msg)
    page=page_for(AUTH);probe=page.evaluate('window.__jobpilotProbe()');assert probe['isLoginWall'] and not probe['hasForm'],probe
    result=send(page,PASSWORD);assert result['ok'] and result['pwCount']==2,result
    assert page.locator('#e').input_value()==PASSWORD['email'] and page.locator('#p').input_value()==PASSWORD['password'] and page.locator('#v').input_value()==PASSWORD['password']
    assert page.evaluate('window.inputEvents')==3 and not page.locator('#privacy').is_checked() and not page.evaluate('!!window.clicked')
    print('PASS password-only fill, both password fields, input events, no submit',flush=True)
    result=send(page,{**PASSWORD,'type':'JOBPILOT_ATTEMPT_LOGIN'});assert result['status']=='needs_manual_login' and 'privacy' in result['message'],result
    page.locator('#privacy').check();result=send(page,{**PASSWORD,'type':'JOBPILOT_ATTEMPT_LOGIN'});assert result['status']=='account_created',result
    print('PASS batch auth uses same handler and waits for manual consent',flush=True)
    page.close()
    page=page_for(AUTH,'not-workday.example.test');result=send(page,PASSWORD);assert not result['ok'] and not page.locator('#p').input_value();page.close();print('PASS non-Workday origin refusal',flush=True)
    page=page_for(FILE);result=send(page,{'type':'JOBPILOT_ATTACH_RESUME_ONLY','resume':RESUME});assert result['attached'] and result['status']=='confirmed',result
    assert page.evaluate('window.fileType')=='application/pdf' and page.evaluate('window.fileSize')==len(b'%PDF-fixture-only') and not page.locator('#r').input_value() and not page.locator('#c').input_value()
    result=send(page,{'type':'JOBPILOT_ATTACH_RESUME_ONLY','resume':RESUME});assert result['attached'] and page.evaluate('window.uploads')==1
    result=send(page,{'type':'JOBPILOT_AUTOMATE_STEP','resume':RESUME,'application':{},'options':{'autoSubmit':False,'useAiAnswers':False}});assert result['status']=='next_step',result
    page.close();print('PASS PDF transfer, reset-after-upload, no duplicate, batch validation accepts confirmed upload',flush=True)
    page=page_for(FILE);result=send(page,{'type':'JOBPILOT_ATTACH_RESUME_ONLY','resume':None});assert result['status']=='missing_file';page.close();print('PASS missing resume diagnostics',flush=True)
    page=page_for(FILE.replace('data-automation-id="myExperiencePage"','data-automation-id="myExperiencePage" style="display:none"'));result=send(page,{'type':'JOBPILOT_ATTACH_RESUME_ONLY','resume':RESUME});assert result['status']=='not_needed',result;page.close();print('PASS hidden other-step resume ignored',flush=True)
    page=page_for(FILE.replace("s.setAttribute('data-automation-id','file-upload-successful');s.textContent='Uploaded: '+f.name", "s.setAttribute('role','alert');s.textContent='Invalid file'"));result=send(page,{'type':'JOBPILOT_ATTACH_RESUME_ONLY','resume':RESUME});assert result['status']=='rejected',result;page.close();print('PASS portal upload error detected',flush=True)
    b.close()
