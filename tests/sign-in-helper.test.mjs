import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
import http from 'node:http';
import {createSetup,manifest as localManifest,readAnswer} from '../scripts/setup-sign-in.mjs';

const source=await readFile(new URL('../integrations/sign-in-helper/Code.gs',import.meta.url),'utf8');
const EXEC='https://script.google.com/macros/s/TEST/exec',SECRET='fixture-client-secret-value',KEY='fixture-signing-key';
const TOKEN='ghu_'+'a'.repeat(36),RENEWAL='ghr_'+'b'.repeat(76),VERIFIER='v'.repeat(43);
function helper({properties={},reply=()=>({status:500,body:''})}={}) {
  const saved=new Map(Object.entries(properties)),calls=[],logs=[];
  const store={getProperty:k=>saved.get(k)??null,setProperties:o=>Object.entries(o).forEach(([k,v])=>saved.set(k,v)),deleteProperty:k=>saved.delete(k),deleteAllProperties:()=>saved.clear()};
  const context=vm.createContext({
    console:{log:text=>logs.push(text)},
    PropertiesService:{getScriptProperties:()=>store},
    ScriptApp:{getService:()=>({getUrl:()=>EXEC.replace('/exec','/dev')})},
    Utilities:{getUuid:()=>crypto.randomUUID(),base64Encode:text=>Buffer.from(text).toString('base64')},
    ContentService:{MimeType:{JSON:'json'},createTextOutput:text=>({setMimeType:()=>JSON.parse(text)})},
    HtmlService:{createHtmlOutput:text=>({setTitle:()=>text})},
    UrlFetchApp:{fetch:(url,options)=>{calls.push({url,options});const {status,body}=reply(url,options);return {getResponseCode:()=>status,getContentText:()=>typeof body==='string'?body:JSON.stringify(body)};}},
  });
  vm.runInContext(source,context);
  return {saved,calls,logs,get:parameter=>context.doGet({parameter}),post:data=>context.doPost({postData:{contents:typeof data==='string'?data:JSON.stringify(data)}}),run:name=>vm.runInContext(name+'()',context)};
}
const ready={clientId:'Iv23fixture',clientSecret:SECRET};
const signIn={action:'sign-in',code:'abcdef1234567890',verifier:VERIFIER,returnPage:'https://asme-osu.github.io/ASME-Social-Hub/'};

test('setup keeps only what sign-in needs and never shows the private key',()=>{
  const conversion={status:201,body:{slug:'asme-social-hub',client_id:'Iv23fixture',client_secret:SECRET,pem:KEY,webhook_secret:'hook',owner:{login:'ASME-OSU'}}};
  const h=helper({reply:()=>conversion});
  h.run('startSetup');const link=EXEC+h.logs[0].split('\n')[1];assert.match(link,/\?setup=[0-9a-f]{64}$/);
  const key=new URL(link).searchParams.get('setup'),page=h.get({setup:key});
  assert.match(page,/action="https:\/\/github\.com\/organizations\/ASME-OSU\/settings\/apps\/new\?state=/);
  const manifest=JSON.parse(page.match(/name="manifest" value="([^"]+)"/)[1].replace(/&#(\d+);/g,(_,n)=>String.fromCharCode(n)));
  assert.equal(manifest.public,true);assert.deepEqual(manifest.default_permissions,{contents:'write',actions:'write'});assert.equal(manifest.redirect_url,EXEC);assert.equal(manifest.hook_attributes.active,false);
  const done=h.get({code:'manifestcode123',state:key});
  assert.deepEqual([...h.saved.keys()].sort(),['clientId','clientSecret']);assert.equal(h.saved.get('clientSecret'),SECRET);
  assert.ok(done.includes('Iv23fixture'));for(const secret of [SECRET,KEY,'hook"'])assert.ok(!done.includes(secret));
  assert.match(h.get({setup:key}),/expired/);assert.throws(()=>h.run('startSetup'),/already set up/);
});
test('setup refuses strangers, old links and apps owned by someone else',()=>{
  const open=helper();assert.match(open.get({setup:'guess'}),/expired/);assert.match(open.get({code:'manifestcode123',state:'guess'}),/expired/);assert.equal(open.calls.length,0);
  const old=helper({properties:{setupKey:'k',setupUntil:String(Date.now()-1)}});assert.match(old.get({setup:'k'}),/expired/);
  const other=helper({properties:{setupKey:'k',setupUntil:String(Date.now()+60000)},reply:()=>({status:201,body:{client_id:'x',client_secret:SECRET,owner:{login:'someone-else'}}})});
  assert.match(other.get({code:'manifestcode123',state:'k'}),/different account/);assert.equal(other.saved.has('clientSecret'),false);
  const done=helper({properties:{...ready,setupKey:'k',setupUntil:String(Date.now()+60000)}});assert.match(done.get({code:'manifestcode123',state:'k'}),/expired/);
});
test('sign-in trades the one-time code and limits access to the Social Hub',()=>{
  const h=helper({properties:ready,reply:()=>({status:200,body:{access_token:TOKEN,expires_in:28800,refresh_token:RENEWAL,refresh_token_expires_in:15897600}})});
  assert.deepEqual({...h.post(signIn)},{ok:true,token:TOKEN,expiresIn:28800,renewal:RENEWAL,renewalExpiresIn:15897600});
  const sent=JSON.parse(h.calls[0].options.payload);assert.equal(h.calls[0].url,'https://github.com/login/oauth/access_token');
  assert.equal(sent.code_verifier,VERIFIER);assert.equal(sent.repository_id,'1421383829');assert.equal(sent.client_secret,SECRET);assert.deepEqual(h.logs,[]);
});
test('bad requests never reach GitHub and answers never include the private key',()=>{
  const h=helper({properties:ready,reply:()=>({status:200,body:{error:'bad_verification_code',error_description:SECRET}})});
  for(const bad of ['not json',{},{action:'other'},{...signIn,returnPage:'https://evil.example/'},{...signIn,code:'x'},{...signIn,verifier:'short'},{action:'renew',renewal:'nope'},{action:'sign-out',token:{}}])assert.deepEqual({...h.post(bad)},{ok:false,reason:'bad-request'});
  assert.equal(h.calls.length,0);
  assert.deepEqual({...h.post(signIn)},{ok:false,reason:'expired'});
  assert.deepEqual({...helper().post(signIn)},{ok:false,reason:'not-set-up'});
  assert.deepEqual({...helper({properties:ready,reply:()=>{throw Error(SECRET);}}).post(signIn)},{ok:false,reason:'unavailable'});
  assert.deepEqual({...helper({properties:ready,reply:()=>({status:502,body:SECRET})}).post(signIn)},{ok:false,reason:'unavailable'});
});
test('renewing and signing out use the matching GitHub steps',()=>{
  const h=helper({properties:ready,reply:url=>url.endsWith('/token')&&url.includes('/applications/')?{status:204,body:''}:{status:200,body:{error:'bad_refresh_token'}}});
  assert.deepEqual({...h.post({action:'renew',renewal:RENEWAL})},{ok:false,reason:'expired'});assert.equal(JSON.parse(h.calls[0].options.payload).grant_type,'refresh_token');
  assert.deepEqual({...h.post({action:'sign-out',token:TOKEN})},{ok:true});assert.equal(h.calls[1].options.method,'delete');assert.match(h.calls[1].url,/\/applications\/Iv23fixture\/token$/);
});

test('the local setup page asks for the same app and passes on only the one-time code',async()=>{
  const key='a'.repeat(64),port=4398,asked=[],h=helper({reply:()=>({status:201,body:{slug:'asme-social-hub',client_id:'Iv23fixture',client_secret:SECRET,owner:{login:'ASME-OSU'}}}),properties:{setupKey:key,setupUntil:String(Date.now()+60000)}});
  const decode=page=>JSON.parse(page.match(/name="manifest" value="([^"]+)"/)[1].replace(/&#(\d+);/g,(_,n)=>String.fromCharCode(n)));
  assert.deepEqual(localManifest(EXEC),decode(h.get({setup:key})));
  // Google returns the helper's page escaped inside a script.
  const escaped=text=>text.replace(/[<>"'=&]/g,c=>'\\x'+c.charCodeAt(0).toString(16)).replaceAll('/','\\\\/');
  const server=createSetup({key,port,helperUrl:EXEC,fetchImpl:async url=>{const q=new URL(url).searchParams;asked.push(Object.fromEntries(q));return {text:async()=>escaped(h.get(Object.fromEntries(q)))};}});
  await new Promise(done=>server.listen(port,'127.0.0.1',done));
  const get=(path,host='localhost:'+port)=>new Promise((done,fail)=>http.get({port,host:'127.0.0.1',path,headers:{host}},res=>{let body='';res.on('data',d=>body+=d).on('end',()=>done({status:res.statusCode,body}));}).on('error',fail));
  try{
    const first=await get('/');assert.equal(decode(first.body).redirect_url,`http://localhost:${port}/done`);assert.ok(first.body.includes('organizations/ASME-OSU/settings/apps/new?state='+key));
    assert.equal((await get('/done?code=manifestcode123&state=wrong')).status,400);assert.equal((await get('/','evil.example')).status,403);assert.equal(asked.length,0);
    const done=await get('/done?code=manifestcode123&state='+key);assert.equal(done.status,200);assert.match(done.body,/settings\/apps\/asme-social-hub\/installations/);assert.ok(!done.body.includes(SECRET));
    assert.deepEqual(asked,[{code:'manifestcode123',state:key}]);assert.equal(h.saved.get('clientSecret'),SECRET);
  }finally{server.close();}
  assert.match(readAnswer(escaped(h.get({code:'manifestcode123',state:key}))).problem,/expired/);
});
