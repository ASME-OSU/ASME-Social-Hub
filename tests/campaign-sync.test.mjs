import test from 'node:test';
import assert from 'node:assert/strict';
import {createCampaignSync} from '../docs/campaign-sync.mjs';

function repository(files) {
  const reads=[];
  return {files,reads,read:async path=>{
    reads.push(path);
    if(path==='data/campaigns') return [...new Set(Object.keys(files).map(f=>f.split('/')[0]))].map(name=>({type:'dir',name})).concat({type:'file',name:'README.md'});
    const [year,file]=path.replace('data/campaigns/','').split('/');
    if(!file) return Object.entries(files).filter(([f])=>f.startsWith(year+'/')).map(([f,r])=>({type:'file',name:f.split('/')[1],path:'data/campaigns/'+f,sha:r.sha}));
    const record=files[`${year}/${file}`];if(record.error) throw Error('GitHub 500');
    return {sha:record.sha,data:record.data};
  }};
}

test('a refresh downloads only changed records and finds campaigns teammates just saved',async()=>{
  const repo=repository({'2025-26/old.json':{sha:'a',data:{id:'old'}},'2026-27/one.json':{sha:'b',data:{id:'one'}}}),sync=createCampaignSync(repo);
  assert.deepEqual((await sync.load()).map(c=>c.id),['old','one']);
  assert.equal(repo.reads.length,5);repo.reads.length=0;
  await sync.load();assert.deepEqual(repo.reads,['data/campaigns','data/campaigns/2025-26','data/campaigns/2026-27'],'nothing changed, so nothing is downloaded');
  repo.reads.length=0;repo.files['2026-27/one.json']={sha:'c',data:{id:'one',revision:2}};repo.files['2026-27/teammate.json']={sha:'d',data:{id:'teammate'}};
  const records=await sync.load();assert.equal(records.find(c=>c.id==='one').revision,2);assert.ok(records.some(c=>c.id==='teammate'));
  assert.deepEqual(repo.reads.slice(3).sort(),['data/campaigns/2026-27/one.json','data/campaigns/2026-27/teammate.json']);
});

test('a record that cannot be read fails the whole refresh instead of dropping the campaign',async()=>{
  const repo=repository({'2026-27/one.json':{sha:'a',data:{id:'one'}},'2026-27/two.json':{sha:'b',data:{id:'two'}}}),sync=createCampaignSync(repo);
  await sync.load();repo.files['2026-27/two.json']={sha:'c',error:true};
  await assert.rejects(sync.load());
  repo.files['2026-27/two.json']={sha:'c',data:{id:'two',revision:2}};
  assert.deepEqual((await sync.load()).map(c=>c.id),['one','two']);
  await assert.rejects(createCampaignSync({read:async()=>null}).load(),'a missing folder is an error, not an empty hub');
});
