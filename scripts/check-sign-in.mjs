import assert from 'node:assert/strict';
import {mkdir,readFile} from 'node:fs/promises';
// The whole sign-in journey against stand-ins for GitHub and the helper. Nothing real is contacted.
const HELPER='https://script.google.com/macros/s/FIXTURE/exec';
export async function checkSignIn(browser,base){
 await mkdir('test-results/sign-in',{recursive:true});
 const home=new URL('/',base).href,config=JSON.parse(await readFile('config/chapter.json','utf8'));
 for(const [width,height,colorScheme]of [[1440,900,'light'],[390,844,'dark']]){
  const context=await browser.newContext({serviceWorkers:'block',viewport:{width,height},colorScheme,reducedMotion:'reduce'});
  context.setDefaultTimeout(8000);
  try{
   const world={count:0,push:true,helper:'ok',rejected:new Set(),asked:[],writes:[],lifetime:28800,github:'approve'},errors=[],blocked=[];
   await context.route('**/sign-in-config.mjs',route=>route.fulfill({contentType:'text/javascript',body:`export const SIGN_IN=${JSON.stringify({clientId:'Iv23fixture',helperUrl:HELPER,returnPages:[home]})};`}));
   await context.route('**/config/chapter.json',route=>route.fulfill({json:config}));
   await context.route('**/data/archive-index.json',route=>route.fulfill({json:{campaigns:[]}}));
   await context.route('**/data/candidates.json',route=>route.fulfill({json:{events:[],changes:[]}}));
   await context.route('https://github.com/login/oauth/authorize**',route=>{
    const asked=new URL(route.request().url()).searchParams,back=new URL(asked.get('redirect_uri'));back.searchParams.set('state',world.github==='stranger'?'someone-else':asked.get('state'));
    if(world.github==='cancel')back.searchParams.set('error','access_denied');else back.searchParams.set('code','fixturecode123');
    return route.fulfill({status:302,headers:{location:back.href}});
   });
   await context.route(HELPER,route=>{
    const asked=JSON.parse(route.request().postData());world.asked.push(asked);assert.equal(route.request().headers()['content-type'].startsWith('text/plain'),true);
    if(world.helper==='down')return route.abort();
    const reply=asked.action==='sign-out'?{ok:true}:world.helper==='ended'?{ok:false,reason:'expired'}:{ok:true,token:`ghu_fixture${++world.count}`,expiresIn:world.lifetime,renewal:`ghr_fixture${world.count}`,renewalExpiresIn:15897600};
    return route.fulfill({status:200,headers:{'access-control-allow-origin':'*'},contentType:'application/json',body:JSON.stringify(reply)});
   });
   await context.route('https://api.github.com/**',route=>{
    const request=route.request(),url=new URL(request.url()),token=(request.headers().authorization||'').replace('Bearer ','');
    if(world.rejected.has(token))return route.fulfill({status:401,json:{message:'Bad credentials'}});
    if(url.pathname==='/user')return route.fulfill({json:{login:'officer-fixture'}});
    if(/^\/repos\/[^/]+\/[^/]+$/.test(url.pathname))return route.fulfill({json:{permissions:{push:world.push}}});
    if(request.method()!=='GET'){world.writes.push({token,path:url.pathname});return route.fulfill({status:204});}
    if(url.pathname.endsWith('/contents/data/campaigns'))return route.fulfill({json:[]});
    if(url.pathname.endsWith('chapter.json'))return route.fulfill({json:{sha:'c',content:Buffer.from(JSON.stringify(config)).toString('base64')}});
    return route.fulfill({status:404,json:{}});
   });
   const watch=page=>{page.on('pageerror',error=>errors.push(error.message));page.on('console',message=>{if(/Content Security Policy/i.test(message.text()))blocked.push(message.text());});return page;};
   const page=watch(await context.newPage()),state=page.locator('#settings-connection-state'),pill=page.locator('#header-connection-text'),notice=page.locator('#notice');
   const shot=name=>page.screenshot({path:`test-results/sign-in/${width}-${colorScheme}-${name}.png`});
   const start=async()=>{await page.locator('#header-connection-pill').click();await page.locator('#sign-in-button').click();};
   const stored=()=>page.evaluate(()=>({tab:sessionStorage.getItem('social-hub-session'),browser:localStorage.getItem('social-hub-session')}));
   await page.goto(base);await page.locator('#new-campaign:not([disabled])').waitFor();
   assert.equal(await pill.textContent(),'Sign in');await page.locator('#header-connection-pill').click();
   assert.match(await state.textContent(),/look around without signing in/);assert.equal(await page.locator('#token-connection').evaluate(e=>e.open),false,'The token form is out of the way');
   const button=page.getByRole('button',{name:'Sign in with GitHub'});assert.ok((await button.boundingBox()).height>=44);assert.equal(await page.locator('#stay-signed-in').isChecked(),false,'Staying signed in is a choice');
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);await shot('signed-out');
   await page.locator('#token-connection>summary').click();assert.equal(await page.locator('[name=token]').isVisible(),true,'The token form is still there');await page.locator('#token-connection>summary').click();
   // Cancelling, an answer this tab did not ask for, an outage, and an account that cannot edit.
   world.github='cancel';await button.click();await page.waitForFunction(()=>/cancelled/.test(document.querySelector('#settings-connection-state').textContent));assert.equal(await state.isVisible(),true);assert.equal(page.url(),home);
   world.github='stranger';await start();await page.waitForFunction(()=>/did not start in this tab/.test(document.querySelector('#settings-connection-state').textContent));assert.equal(world.asked.length,0,'Neither reached the helper');
   world.github='approve';world.helper='down';await start();await page.waitForFunction(()=>/could not be reached/.test(document.querySelector('#settings-connection-state').textContent));
   world.helper='ok';world.push=false;await start();await page.waitForFunction(()=>/can’t edit the Social Hub yet/.test(document.querySelector('#settings-connection-state').textContent));await shot('no-access');
   assert.deepEqual(await stored(),{tab:null,browser:null});assert.equal(await pill.textContent(),'Sign in');assert.equal(world.asked.at(-1).action,'sign-out');
   // Signing in for this tab only.
   world.push=true;await start();await page.waitForFunction(()=>document.querySelector('#header-connection-text').textContent==='Connected');
   assert.equal(page.url(),home,'The code is gone from the address');assert.match(await notice.textContent(),/Signed in as @officer-fixture/);assert.equal(await page.locator('#view-dashboard').isVisible(),true,'Officers land on their campaigns');
   let kept=await stored();assert.equal(kept.browser,null);assert.match(kept.tab,/ghu_fixture/);
   await page.locator('#header-connection-pill').click();assert.match(await state.textContent(),/Signed in as @officer-fixture\. You can save/);assert.equal(await page.locator('#sign-in-start').isVisible(),false);await shot('signed-in');
   assert.equal(await page.locator('[name=token]').inputValue(),'','The access is not placed in the token box');
   await page.reload();await page.waitForFunction(()=>document.querySelector('#header-connection-text').textContent==='Connected');
   // GitHub turns the access down in the middle of a request: renew once and carry on.
   world.rejected.add(`ghu_fixture${world.count}`);const before=world.count;await page.locator('.posting-details-label').click();await page.locator('#dispatcher-preview').click();
   await page.waitForFunction(()=>/dispatcher requested/.test(document.querySelector('#dispatcher-control-status').textContent));assert.ok(world.count>before);assert.equal(world.writes.length,1);assert.equal(world.writes[0].token,`ghu_fixture${world.count}`);
   await page.locator('#header-connection-pill').click();await page.getByRole('button',{name:'Sign out'}).click();assert.equal(await pill.textContent(),'Sign in');assert.deepEqual(await stored(),{tab:null,browser:null});assert.equal(world.asked.at(-1).action,'sign-out');
   // Staying signed in: a second tab shares it, renews when due, and follows a sign-out.
   await page.locator('#stay-signed-in').check();await page.locator('#sign-in-button').click();await page.waitForFunction(()=>document.querySelector('#header-connection-text').textContent==='Connected');
   kept=await stored();assert.equal(kept.tab,null);assert.match(kept.browser,/ghu_fixture/);
   await page.evaluate(()=>{const saved=JSON.parse(localStorage.getItem('social-hub-session'));localStorage.setItem('social-hub-session',JSON.stringify({...saved,expiresAt:Date.now()-1000}));});
   const count=world.count,second=watch(await context.newPage());await second.goto(base);await second.waitForFunction(()=>document.querySelector('#header-connection-text').textContent==='Connected');assert.equal(world.count,count+1);assert.equal(world.asked.at(-1).action,'renew');
   await second.locator('#header-connection-pill').click();await second.getByRole('button',{name:'Sign out'}).click();await page.waitForFunction(()=>document.querySelector('#header-connection-text').textContent==='Sign in');await second.close();
   // An ended sign-in says so and leaves the page usable.
   await page.locator('#header-connection-pill').click();assert.equal(await page.locator('#stay-signed-in').isChecked(),true,'The last choice is remembered');await page.locator('#sign-in-button').click();await page.waitForFunction(()=>document.querySelector('#header-connection-text').textContent==='Connected');
   world.helper='ended';await page.evaluate(()=>{const saved=JSON.parse(localStorage.getItem('social-hub-session'));localStorage.setItem('social-hub-session',JSON.stringify({...saved,expiresAt:Date.now()-1000}));});
   await page.reload();await page.waitForFunction(()=>/sign-in has ended/.test(document.querySelector('#notice').textContent));assert.equal(await pill.textContent(),'Sign in');assert.equal(await page.locator('#view-dashboard').isVisible(),true);
   // Help follows the same path.
   await page.getByRole('button',{name:'First-time guide and help'}).click();await page.locator('[data-guide-tab=connect]').click();assert.match(await page.locator('#guide-connect').innerText(),/Sign in with GitHub/);assert.equal(await page.locator('#guide-connect').evaluate(e=>e.scrollWidth<=e.clientWidth),true);await shot('guide');
   await page.locator('#guide-tab-access').click();assert.doesNotMatch(await page.locator('#guide-access').innerText(),/PAT/);
   // A saved token hides the sign-in button, so only one rule is left between the status and the token form.
   const spacing=()=>page.evaluate(()=>{
    const box=selector=>document.querySelector(selector).getBoundingClientRect(),form=document.querySelector('#token-connection');
    return {rule:parseFloat(getComputedStyle(form).borderTopWidth),toForm:box('#token-connection>summary').top-box('#settings-connection-state').bottom,betweenYears:box('[data-year-activate]').top-box('[data-year-add] button').bottom,yearHelp:box('[data-year-connection]').top-box('[data-year-activate]').bottom,ownerLabel:box('#token-connection>.subtle+label').top-box('#token-connection>.subtle').bottom};
   });
   await page.keyboard.press('Escape');await page.locator('#header-connection-pill').click();const apart=await spacing();
   assert.equal(apart.rule,1,'The sign-in button and the token form are separated');assert.ok(apart.betweenYears>=24,`Year forms are ${apart.betweenYears}px apart`);assert.ok(apart.yearHelp>=12,`Year help is ${apart.yearHelp}px below its buttons`);
   await page.locator('.academic-years-panel').screenshot({path:`test-results/sign-in/${width}-${colorScheme}-years.png`});
   await page.locator('#token-connection>summary').click();await page.locator('[name=token]').fill('mock-fixture-token-not-a-credential');await page.locator('#connect-token').click();
   await page.waitForFunction(()=>/Token connected/.test(document.querySelector('#settings-connection-state').textContent));assert.equal(await page.locator('#sign-in-panel').isVisible(),false);
   const joined=await spacing();assert.equal(joined.rule,0,'One rule, not two with an empty gap');assert.ok(joined.toForm<=16,`The token form is ${joined.toForm}px below the status`);assert.ok(joined.ownerLabel>=20,`Repository owner is ${joined.ownerLabel}px below the help text`);
   await page.locator('#settings-form').screenshot({path:`test-results/sign-in/${width}-${colorScheme}-token.png`});
   assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);
  }finally{await context.close();}
 }
 // Without the two values nothing changes: the token form is all there is.
 const plain=await browser.newContext({serviceWorkers:'block'});
 try{
  const page=await plain.newPage();await page.route('**/sign-in-config.mjs',route=>route.fulfill({contentType:'text/javascript',body:"export const SIGN_IN={clientId:'',helperUrl:'',returnPages:[]};"}));
  await page.goto(base);await page.locator('#new-campaign:not([disabled])').waitFor();assert.equal(await page.locator('#header-connection-text').textContent(),'Not connected');await page.locator('#header-connection-pill').click();
  assert.equal(await page.locator('#sign-in-panel').isVisible(),false);assert.equal(await page.locator('[name=token]').isVisible(),true);
 }finally{await plain.close();}
}
