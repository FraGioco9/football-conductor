// Ledger-only fixture at S0 cardinality, shared by Node and desktop replay.
import assert from 'node:assert/strict';
import {auditGenesisFinance,bootstrapClubs,initializeOpeningCash,digest,openingSport} from './genesis.mjs';
import {openGenesis,dispatchSynthetic} from './runtime.mjs';

export async function makeReplayFixture(revision){
 const C=globalThis.ECOV2,E=globalThis.ECOV2_EXT;
 const scope='synthetic-CC-only',seed=52841542;
 const generation=C.config.version+':'+seed,clubs=bootstrapClubs();
 const plan=await E.planSlots(seed,clubs);
 // Ledger-only profiles exercise replay at canonical S0 cardinality. Player
 // generation and progression are outside this fixture.
 const players=plan.slots.map((slot,i)=>({
  id:'synthetic:'+generation+':'+(i+1),numericId:i+1,scope,owner:slot.club,sportingClub:slot.club,
  primaryRole:slot.role,originTier:slot.tier,age:slot.age,active:true,registered:i===0,available:true,
  loan:null,contract:{annual:400000n,startSeason:1,startDay:1,endSeason:slot.term,term:slot.term},
 }));
 const slots=plan.slots.map((slot,i)=>({
  id:slot.id,club:slot.club,role:slot.role,age:slot.age,plannedTier:slot.tier,originTier:slot.tier,
  source:'new',playerId:players[i].id,term:slot.term,annual:400000n,
 }));
 const rights=clubs.filter(club=>club.active).map(club=>({
  id:'S1:participation:'+club.id,club:club.id,season:1,kind:'participation',
  amount:club.division===1?7000000n:1000000n,irrevocable:true,credited:false,
 }));
 assert.equal(initializeOpeningCash(clubs,players).status,'FUNDED');
 const body={
  scope,version:C.config.version,status:'SYNTHETIC_ADMISSION_ARITHMETIC_OK',fixtureKind:'ledger-only',seed,generation,
  clubs,players,slots,rights,...await openingSport(seed),sourcePins:C.config.pins,
  admission:auditGenesisFinance({clubs,players,rights}),
  registrationDigest:await digest({scope,slotIds:[slots[0].id]}),
 };
 const sealed=async body=>({...body,manifestDigest:await digest(body)});
 const genesis=await sealed(body);
 const initial=await openGenesis(genesis);
 const right=rights.find(right=>right.amount===7000000n);
 const command={scope,seed,id:'participation-fixture',actor:'SYSTEM',kind:'CREDIT_RIGHT',
  right:right.id,at:C.instant(1,1),order:1,expectedRevision:0};
 const applied=await dispatchSynthetic(initial,command);
 assert.equal(applied.status,'APPLIED');
 const cash=state=>state.clubs.find(club=>club.id===right.club).cash;
 assert.equal(cash(applied.state)-cash(initial),7000000n);
 const c=applied.state.clubs.find(c=>c.id===right.club);
 assert.equal(globalThis.ECOV2_WORLD.coverage(applied.state,c.id).spendable,BigInt(C.config.economy.freeBudgetByStatus[c.status]));
 const input={schema:'ecov2-offline-replay-v1',scope,revision,genesis,
  commands:[command,command],expectedDigest:await digest(applied.state)};
 return {body,sealed,input};
}
