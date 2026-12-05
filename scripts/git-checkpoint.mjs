import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
const exec=promisify(execFile);
export const CHECKPOINT_PUSH_ATTEMPTS=3;
export async function gitCheckpoint({root,file,campaign,attempts=CHECKPOINT_PUSH_ATTEMPTS,branch='main'}) {
  const relative=path.relative(root,file);
  if(relative.startsWith('..') || path.isAbsolute(relative)) throw new Error('Checkpoint file is outside repository');
  const git=async(...args)=>(await exec('git',args,{cwd:root,env:{...process.env,GIT_TERMINAL_PROMPT:'0'}})).stdout.trim();
  await git('add','--',relative);
  const staged=await git('diff','--cached','--name-only','--',relative);
  if(staged) await git('commit','-m',`Checkpoint campaign ${campaign.id}`,'--',relative);
  // A successful push is required even for a no-op checkpoint: an earlier local
  // commit might not have reached the remote yet.
  for(let attempt=1;;attempt++) {
    try { await git('push','origin',`HEAD:refs/heads/${branch}`); return {attempts:attempt}; }
    catch(error) {
      if(attempt>=attempts) throw error;
      await git('fetch','--no-tags','origin',`refs/heads/${branch}`);
      const base=await git('merge-base','HEAD','FETCH_HEAD');
      if(base===await git('rev-parse','FETCH_HEAD')) throw error; // Not an edit race: auth or network.
      // The dispatcher keeps this campaign in memory and saves it again later, so a
      // concurrent change to the same file would be overwritten. Stop for reconciliation.
      if(await git('diff','--name-only',base,'FETCH_HEAD','--',relative)) throw new Error(`Campaign ${campaign.id} changed on ${branch} during dispatch`,{cause:error});
      try { await git('rebase','FETCH_HEAD'); }
      catch(rebaseError) { await git('rebase','--abort').catch(()=>{}); throw rebaseError; }
    }
  }
}
