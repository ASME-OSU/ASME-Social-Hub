// Sign in with GitHub. The page starts the sign-in and GitHub returns a one-time code;
// a small helper that holds the app's private key trades it for access. That access
// lasts eight hours and is renewed quietly while the officer stays signed in.
import {SIGN_IN} from './sign-in-config.mjs';
const SESSION='social-hub-session',PENDING='social-hub-sign-in',CHOICE='social-hub-stay-signed-in';
const RENEW_EARLY_MS=5*60*1000,PENDING_MS=15*60*1000,HELPER_TIMEOUT_MS=30000;
const MESSAGES={
  cancelled:'Sign-in was cancelled. Nothing changed.',
  mismatch:'That sign-in did not start in this tab. Try again.',
  expired:'That sign-in expired. Try again.',
  'not-set-up':'Sign-in is not finished being set up. Use a token for now.',
  unavailable:'The sign-in helper could not be reached. Try again in a minute, or use a token.',
  ended:'Your sign-in has ended. Sign in again in Settings.',
};
export function signInError(reason){return Object.assign(Error(MESSAGES[reason]||'GitHub did not complete the sign-in. Try again.'),{reason});}
const base64url=bytes=>btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const random=()=>base64url(crypto.getRandomValues(new Uint8Array(32)));
const pageOf=location=>location.origin+location.pathname.replace(/index\.html$/,'');
const parse=text=>{try{return JSON.parse(text);}catch{return null;}};

/** Who signed in, and whether their account may save. A public repository is readable by anyone, so reading proves nothing. */
export async function accountAccess(token,repo,fetchImpl=fetch) {
  const get=async path=>{const response=await fetchImpl('https://api.github.com/'+path,{cache:'no-store',headers:{Accept:'application/vnd.github+json',Authorization:`Bearer ${token}`,'X-GitHub-Api-Version':'2022-11-28'}});if(!response.ok)throw signInError(response.status===401?'expired':'unavailable');return response.json();};
  const [user,repository]=await Promise.all([get('user'),get(`repos/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.name)}`)]);
  return {login:String(user.login||''),canSave:repository.permissions?.push!==false};
}

export function createSignIn({settings=SIGN_IN,location=globalThis.location,history=globalThis.history,local=storage('localStorage'),session=storage('sessionStorage'),fetchImpl=(...args)=>fetch(...args),now=Date.now,locks=globalThis.navigator?.locks,onChange=()=>{}}={}) {
  const available=!!(settings.clientId&&settings.helperUrl&&settings.returnPages.includes(pageOf(location)));
  let record=available?read():null,renewing=null;
  function read(){for(const store of [local,session]){const saved=parse(store.getItem(SESSION));if(saved&&typeof saved.token==='string'&&saved.token)return {...saved,stay:store===local};}return null;}
  function forget(){record=null;session.removeItem(SESSION);local.removeItem(SESSION);}
  function keep(next){
    const store=(next||record)?.stay?local:session;record=next;
    if(next)store.setItem(SESSION,JSON.stringify(next));else store.removeItem(SESSION);
  }
  async function ask(body){
    let answer;
    try{
      // A plain-text body keeps this a simple request, which is all the helper's host accepts.
      const response=await fetchImpl(settings.helperUrl,{method:'POST',body:JSON.stringify(body),credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(HELPER_TIMEOUT_MS)});
      answer=await response.json();
    }catch{throw signInError('unavailable');}
    if(!answer?.ok)throw signInError(answer?.reason);
    return answer;
  }
  const fromAnswer=(answer,previous={})=>({...previous,token:answer.token,expiresAt:answer.expiresIn?now()+answer.expiresIn*1000:null,renewal:answer.renewal||null,renewalExpiresAt:answer.renewalExpiresIn?now()+answer.renewalExpiresIn*1000:null});
  const due=(margin=RENEW_EARLY_MS)=>!!record?.expiresAt&&record.expiresAt-now()<margin;
  async function renewNow(rejected){
    const work=async()=>{
      // Renewing ends the old access everywhere, so another tab may already hold the new one.
      const saved=record?.stay?parse(local.getItem(SESSION)):null;
      if(saved?.token&&saved.token!==(rejected||record.token)){record={...saved,stay:true};if(!due())return record;}
      if(!record?.renewal){keep(null);throw signInError('ended');}
      try{keep(fromAnswer(await ask({action:'renew',renewal:record.renewal}),record));}
      catch(error){if(['expired','refused','bad-request'].includes(error.reason)){keep(null);throw signInError('ended');}throw error;}
      return record;
    };
    return record?.stay&&locks?locks.request('social-hub-renew',work):work();
  }
  return {
    available,
    get current(){return record;},
    get stay(){return local.getItem(CHOICE)==='yes';},
    /** True when the access is about to run out, or already has. */
    due,
    /** Leaves for GitHub. The secret half of the request stays in this tab. */
    async begin(stay){
      const state=random(),verifier=random();
      local.setItem(CHOICE,stay?'yes':'no');session.setItem(PENDING,JSON.stringify({state,verifier,stay:!!stay,at:now()}));
      const challenge=base64url(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))));
      const url=new URL('https://github.com/login/oauth/authorize');
      for(const [key,value]of Object.entries({client_id:settings.clientId,redirect_uri:pageOf(location),state,code_challenge:challenge,code_challenge_method:'S256'}))url.searchParams.set(key,value);
      location.assign(url.href);
    },
    /** Reads GitHub's answer once and takes it out of the address bar and history. */
    returned(){
      const query=new URLSearchParams(location.search);
      if(!available||!query.has('state')||!(query.has('code')||query.has('error')))return null;
      const answer={code:query.get('code'),error:query.get('error'),state:query.get('state')},pending=parse(session.getItem(PENDING));
      session.removeItem(PENDING);
      for(const key of ['code','state','error','error_description','error_uri','iss'])query.delete(key);
      const rest=query.toString();history.replaceState(history.state,'',location.pathname+(rest?'?'+rest:'')+location.hash);
      return {...answer,pending};
    },
    async complete({code,error,state,pending}){
      if(!pending||pending.state!==state)throw signInError('mismatch');
      if(error||!code)throw signInError(error==='access_denied'?'cancelled':'refused');
      if(now()-pending.at>PENDING_MS)throw signInError('expired');
      const answer=await ask({action:'sign-in',code,verifier:pending.verifier,returnPage:pageOf(location)});
      forget();keep(fromAnswer(answer,{stay:pending.stay}));return record;
    },
    name(login){if(record)keep({...record,login});},
    /** Current access, renewed when needed. `rejected` is a token GitHub just turned down. */
    async fresh(rejected){
      if(!record)return null;
      if(!rejected&&!due())return record.token;
      renewing||=renewNow(rejected).finally(()=>{renewing=null;});
      try{return (await renewing).token;}
      catch(error){if(error.reason!=='ended'&&!rejected&&!due(0))return record.token;throw error;}
    },
    /** Forgets this browser's sign-in, and asks GitHub to end it too. */
    end(){const token=record?.token;forget();if(token)void ask({action:'sign-out',token}).catch(()=>{});},
    /** Follows another tab that renewed or signed out. */
    follow(event){
      if(!available||event.key!==SESSION||(record&&!record.stay))return;
      const next=parse(event.newValue);if(!next?.token&&!record)return;
      // A renewal rewrites the entry, so wait a moment before treating its removal as a sign-out.
      setTimeout(()=>{const saved=parse(local.getItem(SESSION));if((saved?.token||'')===(record?.token||''))return;record=saved?.token?{...saved,stay:true}:null;onChange(record);},50);
    },
  };
}
function storage(name){
  const memory=new Map(),fallback={getItem:key=>memory.get(key)??null,setItem:(key,value)=>memory.set(key,value),removeItem:key=>memory.delete(key)};
  try{const real=globalThis[name];real.getItem('');return {getItem:key=>real.getItem(key),setItem:(key,value)=>{try{real.setItem(key,value);}catch{memory.set(key,value);}},removeItem:key=>real.removeItem(key)};}catch{return fallback;}
}
