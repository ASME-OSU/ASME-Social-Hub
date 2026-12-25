import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

export async function checkPostingStatus(browser,base){
 await mkdir('test-results/posting-status',{recursive:true});
 for(const width of [1440,390])for(const theme of ['light','dark']){
  const context=await browser.newContext({serviceWorkers:'block',viewport:{width,height:width===390?844:1000},colorScheme:theme,reducedMotion:'reduce'});
  try{
   const page=await context.newPage(),errors=[],writes=[];page.on('pageerror',error=>errors.push(error.message));
   const now=Date.parse('2026-10-21T16:00:00Z');await page.clock.install({time:new Date(now)});
   let record={lastSuccessfulLiveRunAt:new Date(now-300000).toISOString()};
   await page.route('**/data/dispatcher-health.json',route=>route.fulfill({json:record}));
   await page.route('**/data/archive-index.json',route=>route.fulfill({json:{campaigns:[]}}));
   await page.route('**/data/candidates.json',route=>route.fulfill({json:{events:[],changes:[]}}));
   await page.route('https://api.github.com/**',route=>{writes.push(route.request().method());return route.abort();});
   await page.goto(base);await page.locator('#new-campaign:not([disabled])').waitFor();
   const panel=page.locator('.dispatcher-health'),details=page.locator('#dispatcher-controls');
   for(const state of ['healthy','delayed','failed','stale','unknown']){
    const current=await page.evaluate(()=>Date.now());
    record=state==='unknown'?{}:{lastSuccessfulLiveRunAt:new Date(current-(state==='stale'?13*3600000:state==='delayed'?2*3600000:300000)).toISOString(),...(state==='failed'?{lastLiveRunAt:new Date(current-60000).toISOString(),lastLiveRunStatus:'failed'}:{})};
    await page.clock.fastForward(60000);await page.waitForFunction(state=>document.querySelector('.dispatcher-health').dataset.state===state,state);
    const attention=state==='failed'||state==='stale';
    assert.equal(await panel.evaluate(el=>el.parentElement.matches('.dashboard-status')&&el.parentElement.previousElementSibling.id),'next-up','Status sits under the next event');
    assert.equal(await page.locator('#dispatcher-warning').isVisible(),attention);
    assert.equal(await details.evaluate(el=>el.open),false);
    assert.equal(await page.locator('#dispatcher-preview').isVisible(),false);
    if(!attention){const box=await panel.boundingBox();assert.ok(box.height<=(width===390?76:56),'Routine status stays compact');}
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    await panel.screenshot({path:`test-results/posting-status/${width}-${theme}-${state}.png`});
   }
   // One quiet line: the sync time is visible on a desktop, spoken on a phone, and problems show on both.
   const sync=page.locator('#campaign-sync-status'),refresh=page.getByRole('button',{name:'Refresh campaigns'});
   assert.match(await sync.textContent(),/^Synced \d+:\d\d [AP]M$/);assert.equal((await sync.boundingBox()).width>2,width===1440);
   const target=await refresh.boundingBox();assert.ok(target.width>=44&&target.height>=44,'Refresh stays easy to tap');
   await page.unroute('**/data/archive-index.json');await page.route('**/data/archive-index.json',route=>route.abort());await refresh.click();
   await page.waitForFunction(()=>!document.querySelector('#campaign-sync-status').textContent.startsWith('Synced')&&!document.querySelector('#refresh-campaigns').disabled);
   assert.ok((await sync.boundingBox()).width>40,'A failed refresh is shown in full');
   const [status,message]=[await page.locator('#dispatcher-health-title').boundingBox(),await sync.boundingBox()];assert.ok(status.width>80&&status.height<40,'Posting status keeps its width beside a message');
   assert.ok(status.x+status.width<=message.x||status.y+status.height<=message.y,'The message does not cover the status');await page.locator('.dashboard-status').screenshot({path:`test-results/posting-status/${width}-${theme}-refresh-failed.png`});
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
   // The connection button leads to the form that explains it.
   await page.locator('#header-connection-pill').click();assert.match(await page.locator('#settings-connection-state').textContent(),/look around, but saving changes needs your own GitHub token/);
   assert.ok(await page.locator('#settings-form h2').evaluate(node=>{const box=node.getBoundingClientRect();return box.top>=0&&box.bottom<=innerHeight;}),'The connection form is on screen');
   assert.equal(await page.locator('#timezone-label').isVisible(),true);await page.locator('nav [data-view=dashboard]').click();
   await details.locator('summary').focus();await page.keyboard.press('Enter');
   assert.equal(await page.locator('#dispatcher-preview').isVisible(),true);
   assert.equal(await page.locator('#dispatcher-actions-link').isVisible(),true);
   await page.keyboard.press('Enter');assert.equal(await details.evaluate(el=>el.open),false);
   assert.deepEqual(errors,[]);assert.deepEqual(writes,[]);
  }finally{await context.close();}
 }
 console.log('Posting status checks passed: compact routine states, prominent actionable states, correct placement, keyboard disclosure, both themes, mobile, and no workflow requests.');
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const {chromium}=await import('playwright'),port=4304,base=`http://127.0.0.1:${port}`,server=spawn(process.execPath,['scripts/serve.mjs'],{env:{...process.env,PORT:String(port)},stdio:'pipe'});let browser;
 try{for(let i=0;i<50;i++){try{if((await fetch(base)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}browser=await chromium.launch();await checkPostingStatus(browser,base);}finally{await browser?.close();server.kill();}
}
