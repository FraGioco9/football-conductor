import test from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync,readFileSync} from 'node:fs';
import {join,relative,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {resolveClubAuthority,capabilitiesFor,COACH_IDLE_SECONDS,type ClubRoleEvidence} from '../src/club-role-policy.ts';
import type {WorldV1} from '../src/types.ts';

const generation='00000000-0000-4000-8000-000000000001';
const world:WorldV1={schemaVersion:1,generation,revision:1,seasonNumber:1,day:1,phase:'active'};
const now=1000000;
const vacant:ClubRoleEvidence={license_account:null,license_version:null,president_eligible:0,
 coach_account:null,contract_id:null,contract_version:null,contract_generation:null,start_season:null,
 start_day:null,end_season:null,coach_eligible:0,coach_last_access:null};
const president={license_account:'p',license_version:1,president_eligible:1};
const coach={coach_account:'c',contract_id:'term',contract_version:1,contract_generation:generation,
 start_season:1,start_day:1,end_season:2,coach_eligible:1,coach_last_access:now};
const resolve=(patch:Partial<ClubRoleEvidence>={})=>resolveClubAuthority({...vacant,...patch},world,now);

test('AI, President fallback and distinct Coach preserve approved capability separation',()=>{
 const empty=resolve();
 assert.equal(empty.presidentAccount,null);assert.equal(empty.coachAccount,null);
 assert.deepEqual(capabilitiesFor(empty,'p'),[]);
 const sole=resolve(president);
 assert.equal(sole.formalCoach,null);assert.equal(sole.coachAccount,'p');
 assert.deepEqual(capabilitiesFor(sole,'p'),['license','finances','club-contracts','academy','coach-appointment','roster','lineup','tactics','training']);
 const both=resolve({...president,...coach});
 assert.equal(both.coachAccount,'c');assert.equal(both.formalCoach,'c');
 assert.deepEqual(capabilitiesFor(both,'p'),['license','finances','club-contracts','academy','coach-appointment','roster']);
 assert.deepEqual(capabilitiesFor(both,'c'),['lineup','tactics','training','roster']);
 assert.deepEqual(capabilitiesFor(both,'other'),[]);
 const coachOnly=resolve(coach);
 assert.equal(coachOnly.presidentAccount,null);assert.equal(coachOnly.coachAccount,'c');
});
test('inactivity exact cutoff reserves Coach job and gives AI sport, not President',()=>{
 const active=resolve({...president,...coach,coach_last_access:now-COACH_IDLE_SECONDS+1});
 assert.equal(active.coachStatus,'active');
 const inactive=resolve({...president,...coach,coach_last_access:now-COACH_IDLE_SECONDS});
 assert.equal(inactive.formalCoach,'c');assert.equal(inactive.coachStatus,'inactive');
 assert.equal(inactive.coachAccount,null);
 assert.deepEqual(capabilitiesFor(inactive,'c'),[]);
 assert.ok(!capabilitiesFor(inactive,'p').includes('tactics'));
});
test('disabled accounts cannot act and missing or impossible evidence fails closed',()=>{
 const disabled=resolve({...president,president_eligible:0});
 assert.equal(disabled.formalPresident,'p');assert.equal(disabled.coachAccount,null);
 const ineligible=resolve({...president,...coach,coach_eligible:0});
 assert.equal(ineligible.formalCoach,'c');assert.equal(ineligible.coachAccount,null);
 for(const patch of [{coach_last_access:null},{coach_last_access:now+1},{contract_generation:'stale'},
  {contract_version:0},{start_season:2},{start_day:2},{end_season:0},{coach_account:'p'}]){
  assert.throws(()=>resolve({...president,...coach,...patch}),{code:'club_role_authority_unavailable'});
 }
});

test('verified negotiated successor reserves the job but cannot act before next season',()=>{
 const next={...vacant,...president,...coach,start_season:2,end_season:3,successor_ready:1};
 const boundary={...world,day:56};
 assert.equal(resolveClubAuthority(next,boundary,now).formalCoach,'c');
 assert.equal(resolveClubAuthority(next,boundary,now).coachAccount,null);
 assert.throws(()=>resolveClubAuthority({...next,successor_ready:0},boundary,now));
 assert.equal(resolveClubAuthority(next,{...world,seasonNumber:2},now).coachAccount,'c');
});


// CRA-05: reproducible source inventory on the exact CI checkout. This
// is a lexical discovery aid, not a proof of semantic completeness or an
// allowlist that future domain owners must bypass. No environment data,
// account values, DB contents, network calls or source text are emitted.
test('CRA-05 exact checkout role consumer and writer inventory',()=>{
 const root=fileURLToPath(new URL('../../',import.meta.url));
 const scopes=['backend/src','backend/migrations','backend/tools','assets','tools','match-engine/src'];
 const source=/\.(?:ts|mts|js|mjs|cjs|sql)$/i;
 const tables='club_license_state|club_license_events|club_coach_[a-z_]+|account_game_activity|player_agent_mandates';
 const refs=new RegExp('\\b(?:'+tables+'|prepareClubCapabilityGuard|readClubAuthority|readAccountClubAuthority|sessionClubAuthority|clubSessionGuard|exactEvidenceGuard|prepareActiveClubProof|prepareActiveClubSetProof|prepareExistingCoachCommitments|verifyOpeningCoachCommitments|clubAuthority|effectivePresident|effectiveCoach)\\b','g');
 const writes=new RegExp('\\b(?:INSERT(?:\\s+OR\\s+\\w+)?\\s+INTO|REPLACE\\s+INTO|UPDATE|DELETE\\s+FROM)\\s+(?:main\\.)?('+tables+')\\b','gi');
 const seen=new Map<string,{refs:string[],writes:string[]}>();
 let scanned=0;
 function walk(dir:string){
  for(const entry of readdirSync(dir,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name))){
   const path=join(dir,entry.name);
   if(entry.isDirectory()){walk(path);continue}
   if(!entry.isFile()||!source.test(entry.name)||/\.d\.(?:ts|mts)$/.test(entry.name))continue;
   scanned++;
   const code=readFileSync(path,'utf8');
   const references=[...new Set(code.match(refs)??[])].sort();
   const mutations=[...new Set([...code.matchAll(writes)].map(m=>m[1].toLowerCase()))].sort();
   if(references.length||mutations.length)seen.set(relative(root,path).split(sep).join('/'),{refs:references,writes:mutations});
  }
 }
 for(const scope of scopes)walk(join(root,scope));
 // Positive controls: fail rather than report an empty or wrong checkout.
 for(const path of ['backend/src/club-role-authority.ts','backend/src/http-player.ts','backend/src/domain/progression/training-authority.ts','backend/src/economic-ledger.ts','backend/src/club-role-account-read.ts','backend/src/inbox.ts']){
  assert.ok(seen.has(path),'missing role inventory positive control: '+path);
 }
 for(const [path,table] of [['backend/src/club-licenses.ts','club_license_state'],['backend/src/club-coach-invitation-plans.ts','club_coach_contracts'],['backend/src/club-coach-activity-plans.ts','account_game_activity']]){
  assert.ok(seen.get(path)?.writes.includes(table),'missing role writer positive control: '+path+' '+table);
 }
 assert.ok(scanned>0);
 console.log('CRA05_INVENTORY_SUMMARY '+JSON.stringify({scopes,scanned,matchingFiles:seen.size}));
 for(const [path,evidence] of [...seen].sort(([a],[b])=>a.localeCompare(b))){
  console.log('CRA05_INVENTORY '+JSON.stringify({path,...evidence}));
 }
});
