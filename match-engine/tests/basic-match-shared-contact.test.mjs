import test from 'node:test';
import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-deterministic-compat';
import {createBasicMatchRefereeB05,resolveNativeSharedContactTeam,verifiedSharedContactTeam}
 from '../src/basic-match-referee-b05.mjs';
import {createModernSessionFromSelection} from '../src/canonical-scenario.mjs';

const empty={started:[],active:[]};
const rival=side=>side==='home'?'away':'home';

test('Shared contact names a team only when the physical starts leave no doubt',()=>{
 for(const side of ['home','away']){
  const id=side+'-10',mate=side+'-8',other=rival(side)+'-2',keeper=side+'-1',tick=7;
  const resolve=patch=>resolveNativeSharedContactTeam({tick,foot:empty,...patch});
  const mates=resolve({foot:{started:[id],active:[id,mate]}});
  assert.deepEqual({team:mates.team,basis:mates.basis,touching:mates.touchingIds},
   {team:side,basis:'one-team-on-ball',touching:[id,mate].sort()});
  const fresh=resolve({foot:{started:[id],active:[id,other]}});
  assert.deepEqual({team:fresh.team,basis:fresh.basis,started:fresh.startedIds},
   {team:side,basis:'single-team-new-contact',started:[id]});
  assert.equal(resolve({foot:{started:[],active:[id]},bodyStarts:[mate],bodyActive:[mate]}).team,side);
  // Nobody touches it anew: whatever was known before still holds.
  assert.equal(resolve({foot:{started:[],active:[id,other]}}),undefined);
  assert.equal(resolve({}),undefined);
  // The others have left the ball: whoever is still on it touches it last.
  const left=resolve({foot:{started:[],active:[id]}});
  assert.deepEqual({team:left.team,basis:left.basis,touching:left.touchingIds},{team:side,basis:'one-team-on-ball',touching:[id]});
  // Opponents beginning together, strangers and unclear keepers stay undecided.
  assert.equal(resolve({foot:{started:[id,other],active:[id,other]}}),null);
  assert.equal(resolve({foot:{started:[id],active:[id]},bodyStarts:[other],bodyActive:[other]}),null);
  assert.equal(resolve({foot:{started:[id],active:[id,mate]},keeperContactConflict:true}),null);
  assert.equal(resolve({foot:{started:[],active:[other]},keeperDive:{keeperId:keeper,contact:true,distribution:{}}}),null);
  assert.equal(resolve({foot:{started:['stranger-1'],active:['stranger-1',id]}}),null);
 }
});

test('Shared contact receipts are re-derived, never trusted by label',()=>{
 const foot={started:['home-10'],active:['home-10','away-2']};
 const receipt=resolveNativeSharedContactTeam({tick:7,foot});
 assert.equal(verifiedSharedContactTeam(receipt,9),'home');
 for(const patch of [{team:'away'},{basis:'one-team-on-ball'},{basis:'one-team-on-ball',touchingIds:[],startedIds:[]},{basis:'guess'},{startedIds:['away-2']},{startedIds:[]},
  {startedIds:['home-10','away-2']},{startedIds:['home-8']},{touchingIds:['home-10']},{touchingIds:['home-10','home-10']},
  {touchingIds:['home-10','stranger-1']},{tick:10},{tick:null}])
  assert.equal(verifiedSharedContactTeam({...receipt,...patch},9),null,JSON.stringify(patch));
 assert.equal(verifiedSharedContactTeam(undefined,9),null);
 assert.equal(verifiedSharedContactTeam(null,9),null);
});

test('Shared contact evidence is an explicit choice',()=>{
 for(const sharedContactEvidence of [null,1,'true'])
  assert.throws(()=>createBasicMatchRefereeB05({sharedContactEvidence}),TypeError);
 assert.doesNotThrow(()=>createBasicMatchRefereeB05({sharedContactEvidence:true}));
});

test('11v11 goes on after the ball leaves the pitch from a shared contact',async()=>{
 // This start used to stop at tick 6417, with the goal line left unresolved.
 await RAPIER.init();
 const session=createModernSessionFromSelection(RAPIER,'full-field-native',{side:'home',variantIndex:6});
 try{
  let x=session.snapshot();
  while(x.tick<6700){
   if(x.phase==='dead-ball-awaiting-native-restart'){
    assert.equal(x.pendingRestart.ready,true,'unresolved restart at tick '+x.tick);
    x=session.placeRestart();
   }else if(x.phase==='dead-ball-placed-awaiting-native-take')x=session.advanceRestart();
   else x=session.step();
  }
  assert.ok(x.tick>=6700);
 }finally{session.dispose();}
});
