import {readFile, writeFile} from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {readCampaigns} from './core.mjs';
import {refreshCandidates} from './ical.mjs';
import {assessTokenExpiry} from './refresh-token.mjs';
import {linkedinTokenWarning,writeLinkedInTokenWarning} from './linkedin-token-warning.mjs';
import {writeTokenWarning} from './token-warning.mjs';
import {alertProblems,reportProblems} from './alerts.mjs';
const exec = promisify(execFile);
const task = process.argv[2];
const config = JSON.parse(await readFile('config/chapter.json','utf8'));
if(task === 'calendar') {
  if(config.icalUrl) await refreshCandidates();
  else console.log('Calendar suggestions are disabled until icalUrl is configured.');
} else if(task === 'expiry') {
  const assessment = await writeTokenWarning();
  console.log(`Instagram token expiry: ${assessment.status}`);
  const linkedin=await writeLinkedInTokenWarning({enabled:config.integrations?.linkedin?.enabled===true});
  console.log(`LinkedIn token expiry: ${linkedin.status}`);
} else if(task === 'alert') {
  if(!process.env.GH_TOKEN || !process.env.GITHUB_REPOSITORY) throw new Error('GitHub workflow context required');
  const campaigns=await readCampaigns(process.cwd()),repository=process.env.GITHUB_REPOSITORY;
  const instagram=process.env.IG_ACCESS_TOKEN?assessTokenExpiry(process.env.IG_TOKEN_EXPIRES_AT):{warning:false};
  const linkedin=linkedinTokenWarning({enabled:config.integrations?.linkedin?.enabled===true});
  // The dispatcher finished and recorded a failed post: that post is the problem, not the job.
  const health=await readFile('data/dispatcher-health.json','utf8').then(JSON.parse).catch(()=>({}));
  const onlyPostsFailed=process.env.RESULTS_SAVED==='1'&&health.lastLiveRunStatus==='failed'&&String(health.runId)===process.env.GITHUB_RUN_ID;
  const result=await reportProblems({
    find:known=>alertProblems({campaigns,config,instagram,linkedin,known,task:process.env.CAMPAIGN_TASK||'automation',runFailed:process.env.RUN_FAILED==='1'&&!onlyPostsFailed}),
    gh:async args=>(await exec('gh',args)).stdout,
    repository,runUrl:`https://github.com/${repository}/actions/runs/${process.env.GITHUB_RUN_ID}`,siteUrl:`${String(config.siteUrl||'').replace(/\/$/,'')}/`
  });
  console.log(`Automation alert: ${result.action}`);
} else if(task === 'keepalive') {
  await writeFile('data/maintenance.json',JSON.stringify({checkedAt:new Date().toISOString(),message:'Scheduled maintenance checkpoint. Check Actions schedules at officer handoff.'},null,2)+'\n');
} else throw new Error('Unknown maintenance task');
