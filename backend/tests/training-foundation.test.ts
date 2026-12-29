import test from 'node:test';
import assert from 'node:assert/strict';
import {PROGRESSION_ATTRIBUTES,createProgressionRuleset,initializeProgression,applyAttributeXP} from '../src/domain/progression/attribute-xp.ts';
import {createPrivateProgressionContext,requirePrivateProgressionContext,progressionDigest} from '../src/domain/progression/private-progression-context.ts';
import type {StoredProgression} from '../src/domain/progression/private-progression-repository.ts';
import {createNaturalAllocationRules,allocateSpecificExperience} from '../src/domain/progression/position-allocation.ts';
import {createNaturalNumericalRules,prepareNaturalDevelopment} from '../src/domain/progression/natural-development.ts';
import {TRAINING_PROGRAMS,GENERAL_TRAINING,DEFAULT_TRAINING_GROUPS,defaultTrainingGroup,provisionalDrillWeights} from '../src/domain/progression/training-catalog.ts';
import {initializeTrainingConfiguration,validateTrainingConfiguration,prepareTrainingConfigurationSave,reconcileTrainingConfiguration,type TrainingRosterPlayer,type TrainingConfiguration} from '../src/domain/progression/training-configuration.ts';
import {parseTrainingSaveRequest,materializeTrainingSaveDraft} from '../src/domain/progression/training-save-request.ts';
import {isTrainingDay,prepareJointDailyDevelopment} from '../src/domain/progression/training-daily.ts';
const attrs=(n=60)=>Object.fromEntries(PROGRESSION_ATTRIBUTES.map(a=>[a,n]));
const rosterPlayer=(id:number,role='ST',episode='entry-'+id):TrainingRosterPlayer=>({playerId:id,affiliationEpisode:episode,primaryPosition:role,secondaryPositions:role==='ST'?['RW']:[],attributes:attrs()});
const roster=[rosterPlayer(1,'GK'),rosterPlayer(2,'CB'),rosterPlayer(3,'CM'),rosterPlayer(4)];
const allocation=createNaturalAllocationRules({essential:150,support:100,additional:40,other:40,outfieldKeeper:3},[0,1500,2500,3200,3600,3800]);
const n=createNaturalNumericalRules({version:'isolated-natural',mode:'isolated-test-only',baseDailyUnits:100000,allocation,aptitudeScale:40,youthDecay:.025,collapseRate:.55});
const t={version:'isolated-training',mode:'isolated-test-only' as const,baseDailyUnits:100001};
const boundary={generation:'00000000-0000-4000-8000-000000000001',season:1,day:8};
const sum=(a:Readonly<Record<string,number>>)=>Object.values(a).reduce((s,v)=>s+v,0);
async function fixture(a=attrs()){
 const core=createProgressionRuleset('isolated-core',Array.from({length:98},(_,i)=>100+(i+1)**2),0);
 const key=await crypto.subtle.importKey('raw',new Uint8Array(32).fill(17),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const context=await createPrivateProgressionContext(core,'test-key',key);
 const state=await initializeProgression(a,{originGeneration:boundary.generation,playerId:4},core,requirePrivateProgressionContext(context).draw);
 const stored:StoredProgression={state,drawKeyVersion:'test-key',timingQuantilePpb:500000000,initializedAtMs:1800000000000,baseline:{attributeHash:await progressionDigest(['fa-progression-baseline-v1',PROGRESSION_ATTRIBUTES.map(k=>[k,a[k]])]),generation:boundary.generation,revision:0,season:0,day:0}};
 return {context,stored,player:{playerId:4,age:19,careerStatus:'active',primaryPosition:'ST',secondaryPositions:['RW'],attributes:a,developmentAptitude:60}};
}
test('23 programs and all approved drill supports have positive normalized illustrative weights',()=>{
 assert.equal(TRAINING_PROGRAMS.length,23);assert.equal(new Set(TRAINING_PROGRAMS).size,23);
 for(const program of TRAINING_PROGRAMS)if(program!==GENERAL_TRAINING){
  const weights=provisionalDrillWeights(program,'isolated-test-only');
  assert.equal(sum(weights),100);assert.ok(Object.entries(weights).every(([a,v])=>PROGRESSION_ATTRIBUTES.includes(a)&&v>0));
 }
 assert.deepEqual(provisionalDrillWeights('Shot Stopping','isolated-test-only'),{gk_reflexes:55,gk_handling:30,agility:15});
});
test('four permanent department defaults cover every natural primary role',()=>{
 const c=initializeTrainingConfiguration('IT-1',roster);
 assert.deepEqual(c.groups,DEFAULT_TRAINING_GROUPS);
 assert.deepEqual(c.assignments.map(a=>a.groupId),['goalkeepers','defenders','midfielders','forwards']);
 for(const p of 'GK RB CB LB RWB LWB DM CM AM RM LM RW LW ST'.split(' '))assert.ok(c.groups.some(g=>g.id===defaultTrainingGroup(p)));
 assert.deepEqual(c.assignments.map(a=>a.individual),roster.map(p=>({mode:'Position',position:p.primaryPosition})));
});
test('whole save allows custom drills, moves and focus; rejects stale and invalid coverage',()=>{
 const c=initializeTrainingConfiguration('IT-1',roster);
 const draft:TrainingConfiguration={...c,groups:[...c.groups,{id:'custom-shot',name:'Extra',program:'Shot Stopping'}],assignments:c.assignments.map(a=>a.playerId===4?{...a,groupId:'goalkeepers',individual:{mode:'Focus',attribute:'gk_reflexes'}}:a)};
 const next=prepareTrainingConfigurationSave(c,draft,roster);
 assert.equal(next.revision,1);assert.equal(next.assignments[3].groupId,'goalkeepers');
 assert.equal(c.assignments[3].groupId,'forwards');
 assert.throws(()=>prepareTrainingConfigurationSave(next,draft,roster),/stale/);
 assert.throws(()=>validateTrainingConfiguration({...c,assignments:[...c.assignments,c.assignments[0]]},roster));
 assert.throws(()=>validateTrainingConfiguration({...c,assignments:c.assignments.slice(1)},roster));
 assert.throws(()=>validateTrainingConfiguration({...c,groups:c.groups.slice(1)},roster));
});
test('custom groups permit occupied rename, deletion with complete reassignment, maximum four',()=>{
 const c=initializeTrainingConfiguration('IT-1',roster);
 const custom={id:'custom-1',name:'Set Pieces',program:GENERAL_TRAINING};
 const created=prepareTrainingConfigurationSave(c,{...c,groups:[...c.groups,custom]},roster);
 const occupied=prepareTrainingConfigurationSave(created,{...created,assignments:created.assignments.map(a=>a.playerId===4?{...a,groupId:custom.id}:a)},roster);
 const renamed=prepareTrainingConfigurationSave(occupied,{...occupied,groups:occupied.groups.map(g=>g.id===custom.id?{...g,name:'Other'}:g)},roster);
 assert.equal(renamed.groups.at(-1)?.name,'Other');assert.deepEqual(renamed.assignments,occupied.assignments);
 assert.throws(()=>prepareTrainingConfigurationSave(occupied,{...occupied,groups:occupied.groups.filter(g=>g.id!==custom.id)},roster),/assignment/);
 const emptied=prepareTrainingConfigurationSave(occupied,{...occupied,assignments:occupied.assignments.map(a=>a.playerId===4?{...a,groupId:'forwards'}:a)},roster);
 assert.equal(prepareTrainingConfigurationSave(emptied,{...emptied,groups:emptied.groups.filter(g=>g.id!==custom.id)},roster).groups.length,4);
 const moved=occupied.assignments.map(a=>a.playerId===4?{...a,groupId:'forwards'}:a);
 assert.equal(prepareTrainingConfigurationSave(occupied,{...occupied,groups:occupied.groups.filter(g=>g.id!==custom.id),assignments:moved},roster).groups.length,4);
 assert.equal(prepareTrainingConfigurationSave(occupied,{...occupied,groups:occupied.groups.map(g=>g.id===custom.id?{...g,name:'Other'}:g),assignments:moved},roster).groups.at(-1)?.name,'Other');
 assert.equal(prepareTrainingConfigurationSave(c,{...c,groups:[...c.groups,{...custom,program:'Passing'}]},roster).groups.at(-1)?.program,'Passing');
 for(const fixed of c.groups){
  const groups=c.groups.map(g=>g.id===fixed.id?{...g,program:'Passing' as const}:g);
  assert.throws(()=>prepareTrainingConfigurationSave(c,{...c,groups},roster),/program is fixed/);
 }
 assert.deepEqual(prepareTrainingConfigurationSave(c,c,roster),c);
 assert.throws(()=>validateTrainingConfiguration({...c,groups:[...c.groups,{...custom,name:'defenders'}]},roster),/duplicate/);
 assert.throws(()=>validateTrainingConfiguration({...c,groups:[...c.groups,{...custom,name:'a'.repeat(33)}]},roster));
 assert.throws(()=>validateTrainingConfiguration({...c,groups:[...c.groups,...Array.from({length:5},(_,i)=>({...custom,id:'c'+i}))]},roster));
});
test('passive reconciliation preserves contiguous affiliation, resets new entry and completes Focus',()=>{
 const c=initializeTrainingConfiguration('IT-1',roster);
 const selected=prepareTrainingConfigurationSave(c,{...c,assignments:c.assignments.map(a=>a.playerId===4?{...a,groupId:'midfielders',individual:{mode:'Focus',attribute:'shooting'}}:a)},roster);
 assert.deepEqual(reconcileTrainingConfiguration(selected,roster),selected);
 const saturated=roster.map(p=>p.playerId===4?{...p,attributes:{...p.attributes,shooting:99}}:p);
 const completed=reconcileTrainingConfiguration(selected,saturated);
 assert.deepEqual(completed.assignments[3].individual,{mode:'Position',position:'ST'});
 assert.equal(completed.assignments[3].groupId,'midfielders');
 const reentered=roster.map(p=>p.playerId===4?{...p,affiliationEpisode:'new-entry'}:p);
 const reset=reconcileTrainingConfiguration(selected,reentered);
 assert.equal(reset.assignments[3].groupId,'forwards');assert.deepEqual(reset.assignments[3].individual,{mode:'Position',position:'ST'});
 assert.equal(reconcileTrainingConfiguration(selected,roster.slice(0,3)).assignments.length,3);
});
test('exactly 45 training days, excludes transition and no catch-up',()=>{
 assert.equal(Array.from({length:56},(_,i)=>i+1).filter(isTrainingDay).length,45);
 for(const d of [0,7,32,33,55,56,57])assert.equal(isTrainingDay(d),false);
 for(const d of [8,31,34,54])assert.equal(isTrainingDay(d),true);
});
test('specific drill saturation stays in original positive support',()=>{
 const a={...attrs(),shooting:99};
 const d=allocateSpecificExperience(1000,a,{shooting:50,technique:25,composure:25});
 assert.equal(d.recoveredUnits,250);assert.equal(d.allocated.shooting,0);assert.equal(sum(d.allocated),750);
 assert.equal(d.allocated.speed,0);
 assert.equal(allocateSpecificExperience(1000,attrs(99),{shooting:50,technique:25,composure:25}).discardedUnits,1000);
});
test('joint allocation splits conserved training budget and crosses thresholds only once',async()=>{
 const {player,stored,context}=await fixture();
 const p=await prepareJointDailyDevelopment(player,stored,boundary,context,n,t,{kind:'eligible',program:'Finishing',individual:{mode:'Focus',attribute:'shooting'}});
 assert.ok(p.groupAllocation&&p.individualAllocation);
 const group=p.groupAllocation!,individual=p.individualAllocation!;
 assert.ok(Math.abs(group.grossUnits-individual.grossUnits)<=1);
 assert.equal(sum(individual.allocated),individual.grossUnits);assert.equal(individual.allocated.shooting,individual.grossUnits);
 const totals=Object.fromEntries(PROGRESSION_ATTRIBUTES.map(a=>[a,p.naturalAllocation.allocated[a]+group.allocated[a]+individual.allocated[a]]));
 const bound=requirePrivateProgressionContext(context),expected=await applyAttributeXP(player.attributes,stored.state,totals,bound.rules,bound.draw);
 assert.deepEqual(p.attributes,expected.attributes);assert.deepEqual(p.state,expected.state);
 for(const c of p.changes){const sources=[['Natural Development',p.naturalAllocation.allocated],['Group Training',group.allocated],['Individual Training',individual.allocated]] as const;
  assert.deepEqual(c.sources,sources.filter(([,a])=>a[c.attribute]>0).map(([s])=>s));}
 assert.equal(p.eventId,(await prepareNaturalDevelopment(player,stored,boundary,context,n)).eventId);
});
test('free agent/nontraining days use Natural only, no extra progression',async()=>{
 const {player,stored,context}=await fixture();
 for(const [b,input] of [[boundary,{kind:'ineligible'}],[{...boundary,day:32},{kind:'eligible',program:'Finishing',individual:{mode:'Focus',attribute:'shooting'}}]] as const){
  const plan=await prepareJointDailyDevelopment(player,stored,b,context,n,t,input);
  const natural=await prepareNaturalDevelopment(player,stored,b,context,n);
  assert.equal(plan.groupAllocation,null);assert.equal(plan.individualAllocation,null);
  assert.deepEqual(plan.attributes,natural.attributes);assert.deepEqual(plan.state,natural.state);assert.deepEqual(plan.changes,natural.changes);
 }
});
test('completed Focus falls back before cutoff or after effective crossing, never transfers overflow',async()=>{
 const capped=await fixture({...attrs(),shooting:99});
 const a=await prepareJointDailyDevelopment(capped.player,capped.stored,boundary,capped.context,n,t,{kind:'eligible',program:'Finishing',individual:{mode:'Focus',attribute:'shooting'}});
 assert.deepEqual(a.nextIndividual,{mode:'Position',position:'ST'});assert.equal(a.individualAllocation!.allocated.shooting,0);
 const near=await fixture({...attrs(),shooting:98});
 const b=await prepareJointDailyDevelopment(near.player,near.stored,boundary,near.context,n,{...t,baseDailyUnits:1_000_000_000},{kind:'eligible',program:'Finishing',individual:{mode:'Focus',attribute:'shooting'}});
 assert.equal(b.attributes.shooting,99);assert.deepEqual(b.nextIndividual,{mode:'Position',position:'ST'});
 assert.equal(b.individualAllocation!.recoveredUnits,0);assert.equal(b.individualAllocation!.allocated.shooting,b.individualAllocation!.grossUnits);
 assert.ok(!Object.hasOwn(b.state.byAttribute,'shooting'));
});

test('D13 Save decoder allowlists fields, normalizes names, derives episodes and rejects invalid targets',()=>{
 const current=initializeTrainingConfiguration('IT-1',roster),key='00000000-0000-4000-8000-000000000001';
 const groups=[...current.groups,{id:'custom-1',name:' Cafe\u0301 ',program:'Passing'}];
 const assignments=current.assignments.map(a=>({playerId:a.playerId,groupId:a.groupId,individual:a.individual}));
 const wire={expectedVersion:'a'.repeat(64),configuration:{groups,assignments}};
 const parsed=parseTrainingSaveRequest(wire,key);
 assert.equal(parsed.configuration.groups.at(-1)?.name,'Café');
 const saved=materializeTrainingSaveDraft(parsed,current,roster);
 assert.equal(saved.revision,1);assert.equal(saved.assignments[0].affiliationEpisode,roster[0].affiliationEpisode);
 assert.throws(()=>parseTrainingSaveRequest({...wire,authority:true},key));
 assert.throws(()=>parseTrainingSaveRequest(wire,'bad'));
 assert.throws(()=>parseTrainingSaveRequest({...wire,configuration:{groups,assignments:[{...assignments[0],affiliationEpisode:'forged'}]}},key));
 assert.throws(()=>parseTrainingSaveRequest({...wire,configuration:{groups:[...current.groups,{id:'custom-1',name:'bad\nname',program:'Passing'}],assignments}},key));
 assert.throws(()=>materializeTrainingSaveDraft(parseTrainingSaveRequest({...wire,configuration:{groups,assignments:assignments.slice(1)}},key),current,roster));
 const capped=roster.map(p=>p.playerId===4?{...p,attributes:{...p.attributes,shooting:99}}:p);
 const focus=assignments.map(a=>a.playerId===4?{...a,individual:{mode:'Focus',attribute:'shooting'}}:a);
 assert.throws(()=>materializeTrainingSaveDraft(parseTrainingSaveRequest({...wire,configuration:{groups,assignments:focus}},key),current,capped));
});
