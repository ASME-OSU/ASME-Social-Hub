import http from 'node:http';
import {pathToFileURL} from 'node:url';
import {SIGN_IN} from '../docs/sign-in-config.mjs';
// Registers the "Sign in with GitHub" app from a page on this computer. The helper has
// the same page, but Google refuses to open it in a browser signed in to two accounts.
// usage: npm run setup:sign-in -- <the setup key that startSetup logged>
export const OWNER='ASME-OSU',REPOSITORY='ASME-Social-Hub',PORT=4397;
export const manifest=returnTo=>({
  name:'ASME Social Hub',description:'Lets ASME at Ohio State officers sign in to the Social Hub and save campaigns.',
  url:SIGN_IN.returnPages[0],hook_attributes:{url:SIGN_IN.returnPages[0],active:false},redirect_url:returnTo,callback_urls:SIGN_IN.returnPages,
  public:true,default_permissions:{contents:'write',actions:'write'},default_events:[],
});
const esc=value=>String(value).replace(/[&<>"']/g,c=>`&#${c.charCodeAt(0)};`);
const page=(title,body)=>`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>${esc(title)}</title><style>body{font:17px/1.6 system-ui,sans-serif;max-width:600px;margin:56px auto;padding:0 20px;color:#102840;background:#fff}h1{font-size:28px;line-height:1.25}button,.button{display:inline-block;padding:14px 22px;border:0;border-radius:8px;background:#ba0c2f;color:#fff;font:600 17px system-ui,sans-serif;text-decoration:none;cursor:pointer}li{margin:8px 0}</style><h1>${esc(title)}</h1>${body}</html>`;
/** The helper answers with a Google page whose text is escaped inside a script. */
export function readAnswer(html) {
  const text=html.replace(/\\x([0-9a-f]{2})/gi,(_,hex)=>String.fromCharCode(parseInt(hex,16))).replace(/\\+\//g,'/');
  const slug=text.match(/settings\/apps\/([\w-]+)\/installations/)?.[1];
  if(slug)return {ok:true,slug};
  return {ok:false,problem:/setup link has expired/.test(text)?'The setup key has expired. Run startSetup in the script editor for a new one.':/different account/.test(text)?`The app was created under a different account. Delete it, then create it while signed in as an owner of ${OWNER}.`:'The helper did not finish. If the app was created on GitHub, delete it there before trying again.'};
}
export function createSetup({key,port=PORT,helperUrl=SIGN_IN.helperUrl,fetchImpl=fetch}) {
  const home=`http://localhost:${port}/`;
  return http.createServer(async(req,res)=>{
    const url=new URL(req.url,home),send=(status,html)=>{res.writeHead(status,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});res.end(html);};
    if(req.headers.host!==`localhost:${port}`)return send(403,page('Open this page as localhost',''));
    if(url.pathname==='/')return send(200,page('Set up Social Hub sign-in',`<ol><li>In this browser, sign in to GitHub as an <b>owner of ${OWNER}</b>.</li><li>Click the button, then <b>Create GitHub App</b>.</li></ol><form method="post" action="https://github.com/organizations/${OWNER}/settings/apps/new?state=${encodeURIComponent(key)}"><input type="hidden" name="manifest" value="${esc(JSON.stringify(manifest(home+'done')))}"><button>Continue to GitHub</button></form><p>If GitHub shows “404”, this browser is signed in to an account that is not an owner. <a href="https://github.com/login" target="_blank" rel="noreferrer">Check your GitHub sign-in</a>.</p>`));
    if(url.pathname!=='/done')return send(404,page('Not found',''));
    const code=url.searchParams.get('code')||'';
    if(url.searchParams.get('state')!==key||!/^[\w-]{8,200}$/.test(code))return send(400,page('That answer did not come from this setup','<p><a href="/">Start again</a></p>'));
    // Only the one-time code passes through here. The helper trades it for the private key itself.
    const answer=await fetchImpl(`${helperUrl}?${new URLSearchParams({code,state:key})}`).then(async response=>readAnswer(await response.text())).catch(()=>({ok:false,problem:'The helper could not be reached. Reload this page to try again.'}));
    if(!answer.ok)return send(502,page('Setup did not finish',`<p>${esc(answer.problem)}</p>`));
    console.log(`Created ${answer.slug}`);
    return send(200,page('One step left',`<p>The app exists, and its private key went straight to the helper.</p><ol><li>Click the button, then <b>Install</b> next to ${OWNER}.</li><li>Choose <b>Only select repositories</b>, pick <b>${REPOSITORY}</b>, and finish.</li></ol><p><a class="button" href="https://github.com/organizations/${OWNER}/settings/apps/${encodeURIComponent(answer.slug)}/installations">Install on ${REPOSITORY}</a></p>`));
  });
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const key=(process.argv[2]||'').replace(/^.*setup=/,'');
  if(!/^[0-9a-f]{64}$/.test(key)){console.error('Add the setup key that startSetup logged: npm run setup:sign-in -- <key>');process.exit(1);}
  createSetup({key}).listen(PORT,'127.0.0.1',()=>console.log(`Open http://localhost:${PORT} in the browser where the GitHub owner is signed in.`));
}
