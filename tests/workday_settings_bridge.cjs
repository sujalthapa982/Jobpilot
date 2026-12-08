// Tests actual service worker and popup credential helpers with mocked Chrome APIs.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const root=path.join(__dirname,'..');
const data=new Map(); const local=new Map(); let listener;
function area(m){return {async get(key){return {[key]:m.get(key)}},async set(obj){for(const [k,v] of Object.entries(obj))m.set(k,v)},async remove(key){m.delete(key)}}}
const noop={addListener(){}};
const chrome={storage:{session:area(data),local:area(local)},tabs:{onUpdated:noop},runtime:{onMessage:{addListener(fn){listener=fn}},onInstalled:noop,onStartup:noop},alarms:{onAlarm:noop}};
const ctx=vm.createContext({chrome,URL,console,setTimeout,clearTimeout});
vm.runInContext(fs.readFileSync(path.join(root,'extension/background.js'),'utf8'),ctx);
const sender={url:'http://127.0.0.1:8000/',frameId:0};
function call(action,candidateId,password,from=sender){return new Promise(resolve=>listener({type:'JOBPILOT_LOCAL_WD_SETTINGS',action,candidateId,password},from,resolve));}
(async()=>{
 const pw='FixtureOnly!234';
 assert.equal((await call('status','A')).hasPassword,false);
 let result=await call('save','A',pw);assert.equal(result.ok,true);assert.equal(result.hasPassword,true);assert.equal(Object.hasOwn(result,'password'),false);
 assert.equal(data.get('wdPassword:A'),pw);assert.equal(local.size,0);assert.equal((await call('status','B')).hasPassword,false);
 assert.equal((await call('save','A','different',{url:'https://example.com/',frameId:0})).ok,false);
 assert.equal((await call('clear','A',undefined,{url:sender.url,frameId:1})).ok,false);
 assert.equal((await call('save','A','')).ok,false);assert.equal(data.get('wdPassword:A'),pw);
 console.log('PASS candidate-specific session storage; no password in responses/local storage; rejects remote, iframe, blank saves');
 // Run the actual popup functions and simulate a stale popup with empty password input.
 const popup=fs.readFileSync(path.join(root,'extension/popup.js'),'utf8');const snippet=popup.slice(popup.indexOf('let passwordDirty=false;'),popup.indexOf("$('#save-wd-password').onclick="));
 const nodes={'#candidate':{value:'A'},'#opt-wd-password':{value:'',placeholder:''}};
 const pctx=vm.createContext({chrome,$:s=>nodes[s]});vm.runInContext(snippet,pctx);
 assert.equal(await vm.runInContext('saveCandidatePassword()',pctx),pw);assert.equal(data.get('wdPassword:A'),pw);
 await vm.runInContext('loadCandidatePassword()',pctx);assert.equal(nodes['#opt-wd-password'].value,'');
 await call('save','A','NewAppPassword!234');assert.equal(await vm.runInContext('saveCandidatePassword()',pctx),'NewAppPassword!234');
 nodes['#opt-wd-password'].value='NewPopupPassword!123';nodes['#opt-wd-password'].oninput();assert.equal(await vm.runInContext('saveCandidatePassword()',pctx),'NewPopupPassword!123');
 nodes['#candidate'].value='B';await vm.runInContext('loadCandidatePassword()',pctx);assert.equal(await vm.runInContext('saveCandidatePassword()',pctx),'');
 assert.equal((await call('clear','A')).hasPassword,false);assert.equal(data.has('wdPassword:A'),false);
 console.log('PASS popup blank/stale password cannot overwrite app settings; explicit edits and clear work; candidates isolated');
 // Test actual local dashboard content script bridge and secret-free response.
 let handle;let posted;const w={addEventListener:(type,fn)=>handle=fn,postMessage:(obj,origin)=>{posted={obj,origin}}};w.top=w;
 const location={pathname:'/',origin:'http://127.0.0.1:8000'};
 const bridgeChrome={runtime:{sendMessage:m=>new Promise(resolve=>listener(m,sender,resolve))}};
 vm.runInNewContext(fs.readFileSync(path.join(root,'extension/workday-settings-bridge.js'),'utf8'),{window:w,location,chrome:bridgeChrome});
 await handle({source:w,origin:location.origin,data:{type:'JP_WD_SETTINGS_REQUEST',requestId:'123',action:'save',candidateId:'C',password:pw}});
 assert.equal(posted.obj.ok,true);assert.equal(posted.obj.hasPassword,true);assert.equal(posted.obj.requestId,'123');assert.equal(Object.hasOwn(posted.obj,'password'),false);assert.equal(data.get('wdPassword:C'),pw);
 await handle({source:w,origin:'https://example.com',data:{type:'JP_WD_SETTINGS_REQUEST',requestId:'bad',action:'clear',candidateId:'C'}});assert.equal(data.get('wdPassword:C'),pw);
 console.log('PASS actual dashboard-to-worker bridge with mocked Chrome APIs and origin checks');
})().catch(e=>{console.error(e);process.exitCode=1});
