import assert from 'node:assert/strict';
import test from 'node:test';
import {ATTRIBUTES} from '../../backend/src/players-generator-core.mjs';
import {prepareBilateralReview} from './runtime.mjs';
import {reviewBilateralAndApply,selectBilateralAlternative} from './policy.mjs';

const C=globalThis.ECOV2;
function fixture(){
 const at=C.instant(1,8,1),base={active:true,management:'HUMAN',cash:50000000n,held:0n,debt:0n,
  nextActive:true,status:4,division:2};
 const formation=C.config.formation;
 const players=[...formation,...formation,'ST'].map((role,i)=>({
  id:'p'+String(i).padStart(2,'0'),numericId:i+1,active:true,available:true,age:24,
  owner:'seller',sportingClub:'seller',registered:true,contract:{annual:55000n,startSeason:1,startDay:1,endSeason:2,term:2},
  loan:null,everContract:true,primaryRole:role,secondaryRoles:[],salaryFactor:'1',
  attributes:Object.fromEntries(ATTRIBUTES.map(key=>[key,52])),soldBy:[],rehireBan:{},
 }));
 return {clock:{at,order:1},state:{scope:'synthetic-CC-only',version:C.config.version,seed:12441,
  season:1,day:8,dayAccrued:false,revision:0,lastAt:C.instant(1,8),lastOrder:0,
  clubs:[{...base,id:'buyer'},{...base,id:'seller'}],players,pending:[],auctions:[],offers:[],negotiations:[],
  accrued:[],indemnities:[],claims:[],rights:[],results:[],fixtures:[],otherPaymentDeadlines:[],receipts:{}}};
}

test('H2H proxy confirms a lawful transfer with an independent seller check',async()=>{
 const {state,clock}=fixture();
 const result=await reviewBilateralAndApply(state,'buyer','seller',clock,'transfer');
 assert.equal(result.status,'APPLIED');
 assert.deepEqual(result.commands.map(command=>command.kind),
  ['TRANSFER_OFFER','ACCEPT_PRICE','OPEN_NEGOTIATION','CONFIRM_TRANSFER']);
 assert.equal(result.state.pending[0].price,55000n);
 assert.equal(state.pending.length,0);
 const shallow=structuredClone(state);shallow.players.pop();
 assert.equal((await reviewBilateralAndApply(shallow,'buyer','seller',clock,'transfer')).status,'NO_OP');
});

test('H2H proxy loan option fixes zero fee, half wage and one salary price',async()=>{
 const {state,clock}=fixture();
 const result=await reviewBilateralAndApply(state,'buyer','seller',clock,'loan-option');
 assert.equal(result.status,'APPLIED');
 assert.equal(result.state.pending[0].fee,0n);
 assert.equal(result.state.pending[0].share,10);
 assert.deepEqual(result.state.pending[0].option,{currency:'CC',price:55000n,exercised:false});
 assert.ok(result.state.players.every(p=>p.owner==='seller'));
});

test('private aptitude and progression perturbations leave equal guard inputs and policy decisions unchanged',()=>{
 const {state,clock}=fixture();
 const variant=structuredClone(state);
 for(const p of variant.players){p.developmentAptitude=99;p.privateProgression={hidden:'changed'};}
 const original=prepareBilateralReview(state,'buyer','seller',clock,'transfer');
 const changed=prepareBilateralReview(variant,'buyer','seller',clock,'transfer');
 for(const key of ['buyerView','sellerView','candidates'])assert.deepEqual(changed[key],original[key]);
 assert.deepEqual(selectBilateralAlternative(changed.buyerView,changed.sellerView,changed.candidates),
  selectBilateralAlternative(original.buyerView,original.sellerView,original.candidates));
 variant.clubs[1].management='AI';
 assert.throws(()=>prepareBilateralReview(variant,'buyer','seller',clock,'transfer'),/H2H proxy authority/);
});
