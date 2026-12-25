import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {contentSecurityPolicy,INDEX_INLINE_SCRIPT_HASH} from '../docs/csp.mjs';
import {renderEventPage,renderUnavailablePage} from '../docs/event-page.mjs';

const read=name=>readFile(new URL(`../docs/${name}`,import.meta.url),'utf8');
const policyOf=html=>html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)">/)?.[1];
const config=JSON.parse(await readFile(new URL('../config/chapter.json',import.meta.url),'utf8'));

test('every static page carries the shared policy',async()=>{
  assert.equal(policyOf(await read('index.html')),contentSecurityPolicy({scriptHashes:[INDEX_INLINE_SCRIPT_HASH],signIn:true}));
  for(const name of ['event.html','privacy.html']) assert.equal(policyOf(await read(name)),contentSecurityPolicy(),name);
  assert.equal(policyOf(await read('404.html')),contentSecurityPolicy({origins:['https://asme-osu.github.io']}));
});

test('the dashboard inline script hash matches its only inline script',async()=>{
  const inline=[...(await read('index.html')).matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
  assert.equal(inline.length,1);
  assert.equal(`'sha256-${createHash('sha256').update(inline[0]).digest('base64')}'`,INDEX_INLINE_SCRIPT_HASH,'update INDEX_INLINE_SCRIPT_HASH after editing the inline script');
});

test('generated member pages carry the policy and allow only their own site origin',()=>{
  const campaign={id:'csp-check',year:config.activeYear,title:'Check',start:'2026-12-10T18:00:00-05:00',end:'2026-12-10T19:00:00-05:00',food:false,location:{name:'Lab'},campaign:{},status:{},results:{}};
  const origin=new URL(config.siteUrl).origin;
  for(const html of [renderEventPage(campaign,config),renderUnavailablePage(config)]) assert.equal(policyOf(html),contentSecurityPolicy({origins:[origin]}));
});

test('the policy never allows inline or evaluated script',()=>{
  for(const policy of [contentSecurityPolicy(),contentSecurityPolicy({scriptHashes:[INDEX_INLINE_SCRIPT_HASH]})]) {
    const script=policy.split('; ').find(d=>d.startsWith('script-src'));
    assert.doesNotMatch(script,/unsafe-inline|unsafe-eval|\*|https:(?!\/\/)/);
    assert.match(policy,/object-src 'none'/);
    assert.match(policy,/base-uri 'self'/);
  }
});
