import {progressionPreimage} from './progression-domains.ts';
import type {DeterministicDomainVersion} from '../../deterministic-generation-domains.mjs';
// PLAN-01 TC-01–05: isolated private arithmetic. No database or event authority.
// Caller must supply the authoritative attributes and a committed private state.
// A later transactional adapter owns initialization receipts, CAS and event replay.
import {ATTRIBUTES} from '../../players-generator-core.mjs';

export const XP_UNITS_PER_XP=1_000_000;
export const PROGRESSION_ATTRIBUTES=Object.freeze([...ATTRIBUTES]);
const WORD_RANGE=2**32;
const MAX=BigInt(Number.MAX_SAFE_INTEGER);
const FRACTION_SCALE=1_000_000_000;
type Attributes=Readonly<Record<string,number>>;
export type Identity=Readonly<{originGeneration:string;playerId:number}>;
export type AttributeXP=Readonly<{residualUnits:number;thresholdUnits:number;sequence:number}>;
export type PrivateProgression=Readonly<{
 identity:Identity; rulesetVersion:string; byAttribute:Readonly<Record<string,AttributeXP>>;
}>;
export type Ruleset=Readonly<{
 version:string; referenceThresholds:readonly number[]; variationBps:number;
}>;
export type DrawRequest=Readonly<{
 identity:Identity; rulesetVersion:string; attribute:string;
 kind:'initial-fraction'|'threshold'|'development-timing'; sequence:number; attempt:number; lane:number;
}>;
export type DrawWord=(request:DrawRequest)=>Promise<number>;
export type AttributeChange=Readonly<{attribute:string;before:number;after:number}>;
export type ProgressionResult=Readonly<{
 attributes:Attributes; state:PrivateProgression; changes:readonly AttributeChange[];
}>;
const insist=(condition:unknown,message:string):void=>{if(!condition)throw Error(message);};
const whole=(v:number,min=0,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const known=(key:string)=>PROGRESSION_ATTRIBUTES.includes(key);
const own=(o:object,key:string)=>Object.prototype.hasOwnProperty.call(o,key);
function assertIdentity(identity:Identity){
 insist(typeof identity.originGeneration==='string'&&identity.originGeneration.length>0&&identity.originGeneration.length<=128&&whole(identity.playerId,1),'invalid immutable progression identity');
}
function assertAttributes(attributes:Attributes){
 insist(Object.keys(attributes).length===PROGRESSION_ATTRIBUTES.length&&PROGRESSION_ATTRIBUTES.every(a=>own(attributes,a)&&whole(attributes[a],1,99)),'invalid canonical attributes');
}
function assertRuleset(rules:Ruleset){
 insist(typeof rules.version==='string'&&rules.version.length>0&&rules.version.length<=128&&whole(rules.variationBps,0,9999),'invalid progression ruleset');
 insist(rules.referenceThresholds.length===98,'expected reference thresholds for attributes 1–98');
 let previous=0,previousStep=0;
 for(const [i,t] of rules.referenceThresholds.entries()){
  insist(whole(t,1)&&t>previous,'non-increasing reference threshold');
  const step=t-previous;
  if(i>=2)insist(step>=previousStep,'reference threshold increments must not decrease');
  const low=BigInt(t)*BigInt(10000-rules.variationBps)/10000n;
  const high=BigInt(t)*BigInt(10000+rules.variationBps)/10000n;
  insist(low>=1n&&high<=MAX,'threshold variation exceeds safe integer range');
  previous=t;previousStep=step;
 }
}
// Numerical coefficients are supplied explicitly. No production defaults.
export function createProgressionRuleset(version:string,referenceThresholds:readonly number[],variationBps:number):Ruleset{
 const rules=Object.freeze({version,referenceThresholds:Object.freeze([...referenceThresholds]),variationBps});
 assertRuleset(rules);
 return rules;
}
// The key is private and supplied by the eventual persistence adapter.
// Do not derive a key from public player IDs or expose it in projections.
export function createPrivateDraw(key:CryptoKey,domainVersion:DeterministicDomainVersion=1):DrawWord{
 return async request=>{
  const message=JSON.stringify(progressionPreimage('draw',domainVersion,[request.identity.originGeneration,request.identity.playerId,request.rulesetVersion,request.attribute,request.kind,request.sequence,request.attempt,request.lane]));
  const digest=await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(message));
  return new DataView(digest).getUint32(0,false);
 };
}
async function word(draw:DrawWord,request:DrawRequest){
 const n=await draw(request);
 insist(whole(n,0,WORD_RANGE-1),'invalid private random word');
 return n;
}
async function threshold(draw:DrawWord,identity:Identity,rules:Ruleset,attribute:string,value:number,sequence:number){
 const n=await word(draw,{identity,rulesetVersion:rules.version,attribute,kind:'threshold',sequence,attempt:0,lane:0});
 // Symmetric bounded threshold variation, exact integer arithmetic with floor.
 const range=BigInt(WORD_RANGE);
 const denom=10000n*range;
 const factor=denom+BigInt(rules.variationBps)*(2n*BigInt(n)+1n-range);
 const units=BigInt(rules.referenceThresholds[value-1])*factor/denom;
 insist(units>=1n&&units<=MAX,'unsafe threshold');
 return Number(units);
}
async function initialFraction(draw:DrawWord,identity:Identity,rules:Ruleset,attribute:string){
 // Approved underlying Gaussian mu=.5, sigma=.1, truncated [0,1).
 // Domain-separated draws avoid coupling with threshold variability.
 for(let attempt=0;attempt<128;attempt++){
  const request={identity,rulesetVersion:rules.version,attribute,kind:'initial-fraction' as const,sequence:0,attempt};
  const u=(await word(draw,{...request,lane:0})+.5)/WORD_RANGE;
  const v=(await word(draw,{...request,lane:1})+.5)/WORD_RANGE;
  const fraction=.5+.1*Math.sqrt(-2*Math.log(u))*Math.cos(2*Math.PI*v);
  if(fraction>=0&&fraction<1)return Math.min(FRACTION_SCALE-1,Math.floor(fraction*FRACTION_SCALE));
 }
 throw Error('truncated Gaussian draw exhausted');
}
function assertState(attributes:Attributes,state:PrivateProgression,identity:Identity,rules:Ruleset){
 assertIdentity(state.identity);
 insist(state.identity.originGeneration===identity.originGeneration&&state.identity.playerId===identity.playerId&&state.rulesetVersion===rules.version,'progression identity/ruleset conflict');
 const expected=PROGRESSION_ATTRIBUTES.filter(a=>attributes[a]<99);
 insist(Object.keys(state.byAttribute).length===expected.length&&expected.every(a=>own(state.byAttribute,a)),'private state coverage conflict');
 for(const a of expected){
  const s=state.byAttribute[a];
  insist(whole(s.thresholdUnits,1)&&whole(s.residualUnits,0,s.thresholdUnits-1)&&whole(s.sequence,0,attributes[a]-1),'invalid private XP state');
 }
}
export async function initializeProgression(attributes:Attributes,identity:Identity,rules:Ruleset,draw:DrawWord,existing?:PrivateProgression):Promise<PrivateProgression>{
 assertIdentity(identity);assertAttributes(attributes);assertRuleset(rules);
 if(existing!==undefined){assertState(attributes,existing,identity,rules);return existing;}
 const byAttribute:Record<string,AttributeXP>={};
 for(const a of PROGRESSION_ATTRIBUTES){
  if(attributes[a]===99)continue;
  const t=await threshold(draw,identity,rules,a,attributes[a],0);
  const fraction=await initialFraction(draw,identity,rules,a);
  const residual=Number(BigInt(t)*BigInt(fraction)/BigInt(FRACTION_SCALE));
  byAttribute[a]={residualUnits:residual,thresholdUnits:t,sequence:0};
 }
 return {identity:{...identity},rulesetVersion:rules.version,byAttribute};
}
// Input allocations are already integer XP units, after source allocation and
// saturation handling. This core never grants XP on its own or mutates inputs.
export async function applyAttributeXP(attributes:Attributes,state:PrivateProgression,allocations:Readonly<Record<string,number>>,rules:Ruleset,draw:DrawWord):Promise<ProgressionResult>{
 assertAttributes(attributes);assertRuleset(rules);assertState(attributes,state,state.identity,rules);
 for(const [a,amount] of Object.entries(allocations))insist(known(a)&&whole(amount),'invalid XP allocation');
 const nextAttributes={...attributes};
 const byAttribute:Record<string,AttributeXP>={};
 const changes:AttributeChange[]=[];
 for(const a of PROGRESSION_ATTRIBUTES){
  let value=attributes[a];
  if(value===99)continue;
  const current=state.byAttribute[a];
  let residual=BigInt(current.residualUnits)+BigInt(allocations[a]??0);
  let t=current.thresholdUnits,sequence=current.sequence;
  while(residual>=BigInt(t)){
   residual-=BigInt(t);
   value++;
   if(value===99)break; // no subsequent threshold and no overflow redistribution
   sequence++;
   t=await threshold(draw,state.identity,rules,a,value,sequence);
  }
  if(value<99)byAttribute[a]={residualUnits:Number(residual),thresholdUnits:t,sequence};
  if(value!==attributes[a]){
   nextAttributes[a]=value;changes.push({attribute:a,before:attributes[a],after:value});
  }
 }
 return {attributes:nextAttributes,state:{identity:{...state.identity},rulesetVersion:state.rulesetVersion,byAttribute},changes};
}
