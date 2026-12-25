import test from 'node:test';
import assert from 'node:assert/strict';
import {accountAccess,createSignIn} from '../docs/sign-in.mjs';

const PAGE='https://hub.example/app/',settings={clientId:'Iv23fixture',helperUrl:'https://helper.example/exec',returnPages:[PAGE]};
const store=(seed={})=>{const m=new Map(Object.entries(seed));return {m,getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)};};
function setup({url=PAGE,answers=[],local=store(),session=store(),time={now:1e12},...rest}={}) {
  const asked=[],went=[],replaced=[],place=new URL(url);
  const location={origin:place.origin,pathname:place.pathname,search:place.search,hash:place.hash,assign:u=>went.push(new URL(u))};
  const fetchImpl=async(u,options)=>{asked.push(JSON.parse(options.body));const next=answers.shift();if(next instanceof Error)throw next;return {json:async()=>next};};
  return {local,session,asked,went,replaced,time,signIn:createSignIn({settings,location,history:{state:null,replaceState:(_s,_t,u)=>replaced.push(u)},local,session,fetchImpl,now:()=>time.now,locks:null,...rest})};
}
const good=(n,extra={})=>({ok:true,token:`ghu_token${n}`,expiresIn:28800,renewal:`ghr_renewal${n}`,renewalExpiresIn:15897600,...extra});
async function signedIn({stay=false,answers=[good(1)]}={}) {
  const first=setup();await first.signIn.begin(stay);const state=first.went[0].searchParams.get('state');
  const back=setup({url:`${PAGE}?code=abc12345&state=${state}`,local:first.local,session:first.session,answers});
  await back.signIn.complete(back.signIn.returned());return back;
}

test('the button is offered only on registered pages once both values are set',()=>{
  assert.equal(setup().signIn.available,true);assert.equal(setup({url:PAGE+'index.html'}).signIn.available,true);assert.equal(setup({url:'https://other.example/app/'}).signIn.available,false);
  for(const missing of ['clientId','helperUrl'])assert.equal(createSignIn({settings:{...settings,[missing]:''},location:{origin:'https://hub.example',pathname:'/app/'},local:store(),session:store()}).available,false);
});
test('starting sends only the public half of the request to GitHub',async()=>{
  const s=setup();await s.signIn.begin(true);const url=s.went[0],pending=JSON.parse(s.session.getItem('social-hub-sign-in'));
  assert.equal(url.origin+url.pathname,'https://github.com/login/oauth/authorize');assert.equal(url.searchParams.get('redirect_uri'),PAGE);assert.equal(url.searchParams.get('code_challenge_method'),'S256');
  assert.match(url.searchParams.get('code_challenge'),/^[\w-]{43}$/);assert.ok(!url.href.includes(pending.verifier));assert.equal(url.searchParams.get('state'),pending.state);assert.equal(s.signIn.stay,true);
});
test('returning clears the code from the address and keeps access for this tab only by default',async()=>{
  const s=await signedIn();assert.deepEqual(s.replaced,['/app/']);assert.equal(s.asked[0].action,'sign-in');assert.equal(s.asked[0].returnPage,PAGE);assert.match(s.asked[0].verifier,/^[\w-]{43}$/);
  assert.equal(s.local.getItem('social-hub-session'),null);assert.match(s.session.getItem('social-hub-session'),/ghu_token1/);assert.equal(s.session.getItem('social-hub-sign-in'),null);
  const stayed=await signedIn({stay:true});assert.match(stayed.local.getItem('social-hub-session'),/ghu_token1/);assert.equal(stayed.session.getItem('social-hub-session'),null);
});
test('a sign-in that this tab did not start is refused without asking the helper',async()=>{
  const s=setup({url:`${PAGE}?code=abc12345&state=stranger&keep=1`});const returned=s.signIn.returned();
  await assert.rejects(s.signIn.complete(returned),/did not start in this tab/);assert.equal(s.asked.length,0);assert.deepEqual(s.replaced,['/app/?keep=1']);
  assert.equal(setup({url:PAGE+'?code=only'}).signIn.returned(),null);
  const first=setup();await first.signIn.begin(false);const back=setup({url:`${PAGE}?error=access_denied&state=${first.went[0].searchParams.get('state')}`,session:first.session});
  await assert.rejects(back.signIn.complete(back.signIn.returned()),/cancelled/);
});
test('access renews once for everyone waiting, shortly before it runs out',async()=>{
  const s=await signedIn({stay:true,answers:[good(1),good(2)]});assert.equal(await s.signIn.fresh(),'ghu_token1');assert.equal(s.asked.length,1);
  s.time.now+=(8*60-4)*60000;assert.deepEqual(await Promise.all([s.signIn.fresh(),s.signIn.fresh(),s.signIn.fresh()]),Array(3).fill('ghu_token2'));assert.equal(s.asked.length,2);assert.equal(s.asked[1].renewal,'ghr_renewal1');
  assert.match(s.local.getItem('social-hub-session'),/ghu_token2/);
});
test('another tab’s renewal is picked up instead of renewing twice',async()=>{
  const s=await signedIn({stay:true});s.local.setItem('social-hub-session',JSON.stringify({token:'ghu_other',expiresAt:s.time.now+9e6,renewal:'ghr_other'}));
  assert.equal(await s.signIn.fresh('ghu_token1'),'ghu_other');assert.equal(s.asked.length,1);
});
test('an outage keeps the sign-in, and an ended one is forgotten',async()=>{
  const s=await signedIn({stay:true,answers:[good(1),Error('offline'),Error('offline'),{ok:false,reason:'expired'}]});
  s.time.now+=(8*60-4)*60000;assert.equal(await s.signIn.fresh(),'ghu_token1','still valid for a few minutes');
  s.time.now+=10*60000;await assert.rejects(s.signIn.fresh(),/could not be reached/);assert.ok(s.signIn.current);
  await assert.rejects(s.signIn.fresh(),/has ended/);assert.equal(s.signIn.current,null);assert.equal(s.local.getItem('social-hub-session'),null);
});
test('signing out forgets both stores and asks GitHub to end the access',async()=>{
  const s=await signedIn({stay:true,answers:[good(1),{ok:true}]});s.signIn.end();await Promise.resolve();
  assert.equal(s.signIn.current,null);assert.equal(s.local.getItem('social-hub-session'),null);assert.deepEqual(s.asked[1],{action:'sign-out',token:'ghu_token1'});
});
test('a sign-out or renewal in another tab is followed',async()=>{
  const seen=[],local=store({'social-hub-session':JSON.stringify({token:'ghu_a'})}),s=setup({local,onChange:record=>seen.push(record?.token||null)});
  local.setItem('social-hub-session',JSON.stringify({token:'ghu_b'}));s.signIn.follow({key:'social-hub-session',newValue:local.getItem('social-hub-session')});await new Promise(r=>setTimeout(r,80));
  local.removeItem('social-hub-session');s.signIn.follow({key:'social-hub-session',newValue:null});await new Promise(r=>setTimeout(r,80));assert.deepEqual(seen,['ghu_b',null]);
});
test('damaged saved data and blocked storage do not stop the page',()=>{
  assert.equal(setup({local:store({'social-hub-session':'{oops'})}).signIn.current,null);assert.equal(setup({local:store({'social-hub-session':'{"token":5}'})}).signIn.current,null);
});
test('a readable repository is not mistaken for permission to save',async()=>{
  const reply=push=>async url=>({ok:true,json:async()=>url.endsWith('/user')?{login:'officer'}:{permissions:{push}}});
  assert.deepEqual(await accountAccess('t',{owner:'o',name:'r'},reply(false)),{login:'officer',canSave:false});assert.equal((await accountAccess('t',{owner:'o',name:'r'},reply(true))).canSave,true);
});
