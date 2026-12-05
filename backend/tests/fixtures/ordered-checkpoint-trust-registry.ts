/** Disposable independent authority model. No production key, service,
 * persistence or cross-resource transaction. A trusted test coordinator
 * advances only after successful full D1 certification; disagreement HOLD. */
import {canonicalHash,canonicalJson} from '../../src/catalogue-snapshot.ts';
import type {ReviewTrustTip} from './ordered-checkpoint-durable-review.ts';
type RecordBody=Readonly<{schema:'contract-checkpoint-trust-record-v1';tip:ReviewTrustTip;previousCheckpointDigest:string;previousRecordDigest:string}>;
export type SignedReviewTrustRecord=Readonly<{body:RecordBody;signature:string}>;
const invalid=():never=>{throw Error('ordered_checkpoint_trust_registry_invalid')};
const hex=(s:unknown):s is string=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const bytes=(body:RecordBody)=>new TextEncoder().encode(canonicalJson(body));
const encode=(b:ArrayBuffer)=>Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,'0')).join('');
const decode=(s:string)=>Uint8Array.from(s.match(/../g)??[],v=>parseInt(v,16));
export async function createReviewTrustRegistry(generation:string,baselineDigest:string){
 if(!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(generation)||!hex(baselineDigest))return invalid();
 const key=await crypto.subtle.generateKey({name:'HMAC',hash:'SHA-256',length:256},false,['sign','verify']);
 const records:SignedReviewTrustRecord[]=[];let busy=false;
 const read=()=>structuredClone(records);
 const advance=async(expectedRecordDigest:string,tipInput:ReviewTrustTip,previousCheckpointDigest:string)=>{
  if(busy)return invalid();busy=true;
  try{
   const tip=structuredClone(tipInput),prior=records[records.length-1],expected=prior?await canonicalHash(prior):baselineDigest;
   if(expectedRecordDigest!==expected||tip.generation!==generation||tip.sequence!==records.length+1||tip.sequence>128||!hex(tip.digest)||!hex(tip.anchorDigest)||previousCheckpointDigest!==(prior?.body.tip.digest??baselineDigest))return invalid();
   const body:RecordBody={schema:'contract-checkpoint-trust-record-v1',tip,previousCheckpointDigest,previousRecordDigest:expected};
   const signature=encode(await crypto.subtle.sign('HMAC',key,bytes(body)));
   const signed={body,signature};records.push(signed);return structuredClone(signed);
  }finally{busy=false;}
 };
 // Signature alone is not freshness. Match the private monotonic registry
 // head, then validate every signed predecessor and checkpoint linkage.
 const verifyCurrent=async(input:readonly SignedReviewTrustRecord[])=>{
  const snapshot=structuredClone(input),tipRecord=records[records.length-1];
  if(!tipRecord||snapshot.length!==records.length||await canonicalHash(snapshot[snapshot.length-1])!==await canonicalHash(tipRecord))return invalid();
  let prevRecord=baselineDigest,prevCheckpoint=baselineDigest;
  const tips:ReviewTrustTip[]=[];
  for(const record of snapshot){
   const b=record.body,t=b.tip;
   if(b.schema!=='contract-checkpoint-trust-record-v1'||t.generation!==generation||t.sequence!==tips.length+1||!hex(t.digest)||!hex(t.anchorDigest)||b.previousRecordDigest!==prevRecord||b.previousCheckpointDigest!==prevCheckpoint||!hex(record.signature)||!await crypto.subtle.verify('HMAC',key,decode(record.signature),bytes(b)))return invalid();
   tips.push(structuredClone(t));prevRecord=await canonicalHash(record);prevCheckpoint=t.digest;
  }
  if(records[records.length-1]!==tipRecord)return invalid();
  return tips;
 };
 return {read,advance,verifyCurrent};
}
