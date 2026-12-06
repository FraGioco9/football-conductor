// Read-only gate. Only the canonical owner-dispatched Draft branch, exact
// latest successful PR General CI and exact artifact may reach the upload job.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {appendFileSync} from 'node:fs';
const e=process.env,r='FraGioco9/football-conductor',branch='support-inbox-1021',sha=e.EXPECTED_SHA;
assert.equal(e.GITHUB_EVENT_NAME,'workflow_dispatch');assert.equal(e.GITHUB_REPOSITORY,r);assert.equal(e.GITHUB_REPOSITORY_ID,'1405554413');
assert.equal(e.GITHUB_ACTOR,'FraGioco9');assert.equal(e.GITHUB_TRIGGERING_ACTOR,'FraGioco9');
assert.equal(e.GITHUB_REF,'refs/heads/'+branch);assert.match(sha??'',/^[a-f0-9]{40}$/);assert.equal(e.GITHUB_SHA,sha);
const api=path=>JSON.parse(execFileSync('gh',['api','repos/'+r+'/'+path],{encoding:'utf8',maxBuffer:32*1024*1024}));
const pr=api('pulls/1025'),main=api('branches/main').commit.sha;
assert.equal(pr.state,'open');assert.equal(pr.draft,true);assert.equal(pr.merged,false);assert.equal(pr.head.sha,sha);assert.equal(pr.head.ref,branch);assert.equal(pr.head.repo.id,1405554413);assert.equal(pr.base.ref,'main');assert.equal(pr.base.sha,main);
assert.equal(api('branches/'+branch).commit.sha,sha);
const cmp=api('compare/'+main+'...'+sha);assert.equal(cmp.behind_by,0);
const names=['General source and site','General backend contracts and migrations','General local Worker and data integrity','General match engine','General desktop browser','CI Result'];
const exact=run=>run?.head_sha===sha&&run.event==='pull_request'&&run.head_branch===branch&&run.path==='.github/workflows/ci-general.yml'&&run.repository?.id===1405554413&&run.head_repository?.id===1405554413;
const good=run=>run.status==='completed'&&run.conclusion==='success';
const rank=(a,b)=>a.run_number-b.run_number||a.id-b.id||a.run_attempt-b.run_attempt;
const indexed=api('actions/workflows/ci-general.yml/runs?head_sha='+sha+'&event=pull_request&per_page=100').workflow_runs;
const recent=[];let exhausted=false;
for(let page=1;page<=3;page++){const rows=api('actions/runs?per_page=100&page='+page).workflow_runs;recent.push(...rows);if(rows.length<100){exhausted=true;break}}
const candidates=[...indexed,...recent].filter(exact).sort(rank),selected=candidates.at(-1);
assert.ok(selected&&(exhausted||recent.some(x=>exact(x)&&rank(x,selected)===0)),'Missing bounded exact CI evidence');
assert.ok(candidates.filter(x=>rank(x,selected)===0).every(good));
const run=api('actions/runs/'+selected.id);
assert.ok(exact(run)&&good(run)&&rank(run,selected)===0);
const jobs=api('actions/runs/'+run.id+'/attempts/'+run.run_attempt+'/jobs?per_page=100');
assert.equal(jobs.total_count,6);assert.equal(jobs.jobs.length,6);
for(const name of names){const j=jobs.jobs.filter(x=>x.name===name);assert.equal(j.length,1);assert.ok(good(j[0]));assert.equal(j[0].head_sha,sha);assert.equal(j[0].run_attempt,run.run_attempt);assert.equal(j[0].run_id,run.id)}
const artifacts=api('actions/runs/'+run.id+'/artifacts?per_page=100').artifacts.filter(x=>x.name==='support-app-preview-offline-package'&&!x.expired);
assert.equal(artifacts.length,1);
const a=artifacts[0];assert.equal(a.workflow_run?.head_sha,sha);assert.equal(a.workflow_run?.repository_id,1405554413);assert.equal(a.workflow_run?.head_repository_id,1405554413);assert.equal(a.workflow_run?.id,run.id);
const confirmed=api('actions/runs/'+run.id);assert.ok(exact(confirmed)&&good(confirmed)&&rank(confirmed,run)===0);
assert.equal(api('pulls/1025').head.sha,sha);assert.equal(api('branches/main').commit.sha,main);
const tree=api('git/commits/'+sha).tree.sha;assert.match(tree,/^[a-f0-9]{40}$/);
appendFileSync(e.GITHUB_OUTPUT,'run_id='+run.id+'\nsource_tree='+tree+'\n');
console.log('Exact Support Draft CI PASS '+run.id+'; immutable artifact '+a.id);
