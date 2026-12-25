import assert from 'node:assert/strict';

/** Captions and Story designs that start from the event, stay editable, and survive a save. */
export async function checkCaptionIdeas(browser,base){
 const context=await browser.newContext({viewport:{width:1440,height:1000},reducedMotion:'reduce',serviceWorkers:'block'});
 const page=await context.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));let saved;
 const field=name=>page.locator(`#editor [name=${name}]`),value=name=>field(name).inputValue(),background=()=>page.locator('[name=storyBackground]:checked').inputValue();
 const state=async()=>({opening:await value('captionOpening'),closing:await value('captionClosing'),layout:await value('captionLayout'),tags:await value('hashtags'),background:await background(),tone:await value('storyTone')});
 const discard=async()=>{await page.locator('[data-close=editor]').first().click();await page.evaluate(()=>{const dialog=document.querySelector('#editor-discard-dialog');if(dialog.open)dialog.querySelector('[data-discard-edits]').click();});await page.waitForFunction(()=>!document.querySelector('#editor').open);};
 try{
  await page.clock.install({time:new Date('2026-12-28T16:00:00Z')});
  await page.route('**/data/archive-index.json',route=>route.fulfill({json:{campaigns:[]}}));
  await page.route('https://api.github.com/**',route=>{
   const request=route.request(),url=new URL(request.url());
   if(request.method()==='PUT'){saved=JSON.parse(Buffer.from(JSON.parse(request.postData()).content,'base64').toString());return route.fulfill({json:{commit:{sha:'caption-test'}}});}
   if(url.pathname.endsWith('/config/chapter.json'))return route.fulfill({json:{content:Buffer.from('{}').toString('base64')}});
   if(saved&&url.pathname.endsWith('/'+saved.id+'.json'))return route.fulfill({json:{sha:'caption-sha',content:Buffer.from(JSON.stringify(saved)).toString('base64')}});
   return route.fulfill({status:404,json:{message:'Not Found'}});
  });
  await page.goto(base);await page.locator('#new-campaign:not([disabled])').waitFor();
  await page.locator('[data-view=settings]').click();await page.locator('[name=token]').fill('mock-caption-credential');await page.locator('#connect-token').click();await page.waitForFunction(()=>document.querySelector('#connection-label').textContent==='Connected');
  await page.locator('[data-view=dashboard]').click();await page.locator('#new-campaign').click();

  // Nothing is written before there is a title, and closing needs no confirmation.
  assert.deepEqual(await state(),{opening:'',closing:'',layout:'classic',tags:'',background:'template',tone:''});
  assert.equal(await page.locator('#caption-shuffle').isDisabled(),true);
  await field('title').pressSequentially('ASME ice skating event');
  const first=await state();
  assert.match(first.opening,/ice skating[.?]$/);assert.ok(first.closing);assert.match(first.tags,/#IceSkating/);assert.notEqual(first.background,'template');assert.ok(first.tone);
  assert.equal(await value('type'),'social','the event type follows the title');assert.equal(await field('food').isChecked(),false,'food is not promised by default');
  // What to expect stands in until the officer writes a description.
  const about=page.locator('#caption-about-field'),expected=await value('captionAbout');assert.ok(expected.length>40);assert.equal(await about.isVisible(),true);
  await field('description').fill('Skates are included.');assert.equal(await about.isVisible(),false);assert.equal(await page.locator('#caption-about-note').isVisible(),true);
  await field('description').fill('Ice skating');assert.equal(await about.isVisible(),true,'a description that repeats the title is not one');await field('description').fill('');
  // A corrected title is followed; a different kind of event gets a new idea.
  await field('title').fill('ASME ice skating night');assert.equal((await state()).background,first.background);assert.match(await value('captionOpening'),/ice skating night[.?]$/);
  await field('title').fill('ASME poker night');assert.match(await value('captionOpening'),/poker night[.?]$/);assert.match(await value('hashtags'),/#PokerNight/);
  await field('title').fill('');assert.equal(await value('captionOpening'),'');assert.equal(await background(),'template');

  // Whatever the officer writes or picks stays when the title changes.
  await field('title').fill('ASME ice skating event');
  await field('captionOpening').fill('Skates on, engineers!');await page.locator('[name=storyBackground][value=waves]').check();await field('storyTone').selectOption('light');await field('hashtags').fill('#OurOwnTag');
  await field('title').fill('ASME poker night');await field('title').fill('ASME ice skating event');
  assert.equal(await value('captionOpening'),'Skates on, engineers!');assert.equal(await background(),'waves');assert.equal(await value('storyTone'),'light');assert.equal(await value('hashtags'),'#OurOwnTag');

  // Try another changes the wording and the design, and the preview shows both.
  for(const [name,text]of Object.entries({start:'2027-01-20T17:30',end:'2027-01-20T19:00',location:'Scott Laboratory E141',description:'Skates are included.'}))await field(name).fill(text);
  const before=await state();await page.locator('#caption-shuffle').click();const after=await state();
  assert.notEqual(after.opening,before.opening);assert.notEqual(after.closing,before.closing);assert.notEqual(after.layout,before.layout);assert.equal(after.tags,'#OurOwnTag');assert.equal(after.background,'waves');
  await page.waitForFunction(text=>document.querySelector('.inline-preview-canvas').textContent.includes(text),after.opening);
  await page.locator('#story-shuffle').click();const design=await state();assert.notEqual(design.background,'waves');assert.notEqual(design.tone,'light');assert.equal(design.opening,after.opening);
  await page.waitForFunction(name=>{const frame=document.querySelector('#artwork-preview-frame');return frame.style.visibility==='visible'&&frame.contentDocument?.querySelector('.page.'+name);},design.background);
  assert.equal(await page.locator('.story-sample[data-sample] svg').count(),8);
  await field('captionClosing').fill('Bring mittens!');

  // What was shown is what is saved and what opens again.
  await page.locator('#save-button').click();await page.waitForFunction(()=>!document.querySelector('#editor').open);
  assert.deepEqual(saved.caption,{opening:after.opening,closing:'Bring mittens!',layout:after.layout});assert.deepEqual(saved.hashtags,['OurOwnTag']);assert.equal(saved.storyDesign.background,design.background);assert.equal(saved.storyDesign.tone,design.tone);
  await page.locator(`#campaign-list [data-detail="${saved.id}"]`).click();await page.locator('[data-edit]').click();
  assert.deepEqual(await state(),{opening:after.opening,closing:'Bring mittens!',layout:after.layout,tags:'#OurOwnTag',background:design.background,tone:design.tone});
  await field('title').fill('ASME bowling event');assert.match(await value('captionOpening'),/bowling[.?]$/,'a saved opening follows a renamed event');assert.doesNotMatch(await value('captionOpening'),/⛸️|🧤|❄️/,'and loses the old theme');await discard();
  // Without a description, the what-to-expect line is shown, saved and restored.
  await page.locator(`#campaign-list [data-detail="${saved.id}"]`).click();await page.locator('[data-edit]').click();await field('description').fill('');await field('captionAbout').fill('Come skate with the chapter after class.');
  await page.waitForFunction(()=>document.querySelector('.inline-preview-canvas').textContent.includes('Come skate with the chapter after class.'));
  await page.locator('#save-button').click();await page.waitForFunction(()=>!document.querySelector('#editor').open);assert.equal(saved.caption.about,'Come skate with the chapter after class.');
  await page.locator(`#campaign-list [data-detail="${saved.id}"]`).click();await page.locator('[data-edit]').click();assert.equal(await value('captionAbout'),'Come skate with the chapter after class.');await page.locator('[data-close=editor]').first().click();
  // A duplicate keeps its look and hashtags but is worded afresh.
  await page.locator(`#campaign-list [data-detail="${saved.id}"]`).click();await page.locator('[data-duplicate]').click();
  const copy=await state();assert.equal(copy.background,design.background);assert.equal(copy.tags,'#OurOwnTag');assert.notEqual(copy.opening,after.opening);assert.notEqual(copy.closing,'Bring mittens!');
  await page.setViewportSize({width:390,height:844});assert.equal(await page.locator('#editor').evaluate(node=>node.scrollWidth<=node.clientWidth),true);
  for(const id of ['#caption-shuffle','#story-shuffle'])assert.ok((await page.locator(id).evaluate(node=>node.getBoundingClientRect().height))>=40,id);
  await discard();
  assert.deepEqual(errors,[]);console.log('Caption and Story idea checks passed: event match, officer edits kept, try another, save, rename, duplicate, and phone layout.');
 }finally{await context.close();}
}
