/** REVIEW ONLY: portable, position-bound player evidence commitment.
 * This module does not authenticate a caller-provided digest. Expected
 * anchor must come from an independently trusted accepted checkpoint head.
 * The index is supplemental to contract-checkpoint-v1, not a new clock.
 */
import {canonicalHash} from './catalogue-snapshot.ts';
import type {Checkpoint} from './ordered-checkpoint-protocol.ts';
type Context=Readonly<{generation:string;checkpointDigest:string;watermark:number;sequence:number}>;
export type PlayerEvidence=Readonly<{playerId:number;identity:readonly [number,number,string,number];careerStatus:unknown;termRows:unknown;mandateRows:unknown;history:unknown}>;
export type PlayerIndexAnchor=Readonly<{schema:'contract-checkpoint-player-index-v1';context:Context;count:number;root:string}>;
export type PlayerIndexProof=Readonly<{anchor:PlayerIndexAnchor;position:number;evidence:PlayerEvidence;siblings:readonly string[]}>;
const invalid=():never=>{throw Error('ordered_checkpoint_player_index_invalid')};
const whole=(v:unknown,min=0):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=min;
const hex=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const MAX=20000;
const keys=(v:unknown,k:string)=>!!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===k;
function contextOf(c:Context):Context{
 if(!keys(c,'checkpointDigest,generation,sequence,watermark')||typeof c.generation!=='string'||!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(c.generation)||!hex(c.checkpointDigest)||!whole(c.sequence,1)||!whole(c.watermark))return invalid();
 return {...c};
}
async function checkpointContext(checkpoint:Checkpoint,digest:string):Promise<Context>{
 if(!checkpoint||checkpoint.schema!=='contract-checkpoint-v1'||!hex(digest)||await canonicalHash(checkpoint)!==digest)return invalid();
 return contextOf({generation:checkpoint.epoch.generation,checkpointDigest:digest,watermark:checkpoint.scope.watermark,sequence:checkpoint.sequence});
}
function evidenceOf(e:PlayerEvidence):PlayerEvidence{
 if(!keys(e,'careerStatus,history,identity,mandateRows,playerId,termRows')||!whole(e.playerId,1)||!Array.isArray(e.identity)||e.identity.length!==4||e.identity[0]!==e.playerId||!whole(e.identity[1])||typeof e.identity[2]!=='string'||!e.identity[2]||!whole(e.identity[3],1)||!['active','retired'].includes(e.careerStatus as string)||!Array.isArray(e.termRows)||e.termRows.length>256||!Array.isArray(e.mandateRows)||e.mandateRows.length>256||!e.history||typeof e.history!=='object'||Array.isArray(e.history))return invalid();
 return structuredClone(e);
}
const leaf=(c:Context,p:number,e:PlayerEvidence)=>canonicalHash(['contract-player-index-leaf-v1',c,p,e]);
const node=(l:string,r:string)=>canonicalHash(['contract-player-index-node-v1',l,r]);
const pad=(c:Context,p:number)=>canonicalHash(['contract-player-index-padding-v1',c,p]);
const widthOf=(n:number)=>{let w=1;while(w<n)w*=2;return w};
/** Producer requires complete certified cohort evidence from its caller.
 * It authenticates neither receipt facts nor cohort completeness itself. */
export async function buildOrderedPlayerIndex(checkpoint:Checkpoint,digest:string,input:readonly PlayerEvidence[]){
 const c=await checkpointContext(checkpoint,digest);
 if(!Array.isArray(input)||input.length<1||input.length>MAX)return invalid();
 const rows=input.map(evidenceOf);
 if(rows.some((e,i)=>i>0&&e.playerId<=rows[i-1].playerId))return invalid();
 const count=rows.length,width=widthOf(count);
 const levels:string[][]=[await Promise.all(Array.from({length:width},(_,i)=>i<count?leaf(c,i,rows[i]):pad(c,i)))];
 while(levels[levels.length-1].length>1){
  const level=levels[levels.length-1];levels.push(await Promise.all(Array.from({length:level.length/2},(_,i)=>node(level[i*2],level[i*2+1]))));
 }
 const anchor:PlayerIndexAnchor={schema:'contract-checkpoint-player-index-v1',context:c,count,root:levels[levels.length-1][0]};
 const anchorDigest=await canonicalHash(anchor);
 const positions=new Map(rows.map((e,i)=>[e.playerId,i]));
 const proof=(id:number):PlayerIndexProof=>{
  const position=positions.get(id);if(position===undefined)return invalid();
  let at=position;const siblings:string[]=[];
  for(let i=0;i<levels.length-1;i++){siblings.push(levels[i][at^1]);at=Math.floor(at/2);}
  return structuredClone({anchor,position,evidence:rows[position],siblings});
 };
 return {anchor:structuredClone(anchor),anchorDigest,proof};
}
/** Verify membership only against separately trusted checkpoint AND index
 * anchor digests. A self-consistent supplied proof is never authority.
 * Return a defensive copy; no claim about current live scope or settlement. */
export async function verifyOrderedPlayerIndexProof(checkpoint:Checkpoint,expectedCheckpointDigest:string,expectedAnchorDigest:string,playerId:number,input:PlayerIndexProof){
 const c=await checkpointContext(checkpoint,expectedCheckpointDigest);
 if(!hex(expectedAnchorDigest)||!whole(playerId,1)||!keys(input,'anchor,evidence,position,siblings'))return invalid();
 const p=structuredClone(input),a=p.anchor;
 if(!keys(a,'context,count,root,schema')||a.schema!=='contract-checkpoint-player-index-v1'||!whole(a.count,1)||a.count>MAX||!hex(a.root)||await canonicalHash(contextOf(a.context))!==await canonicalHash(c)||await canonicalHash(a)!==expectedAnchorDigest)return invalid();
 if(!whole(p.position)||p.position>=a.count||!Array.isArray(p.siblings)||p.siblings.length!==Math.log2(widthOf(a.count))||!p.siblings.every(hex))return invalid();
 const e=evidenceOf(p.evidence);if(e.playerId!==playerId)return invalid();
 let current=await leaf(c,p.position,e),at=p.position;
 for(const sibling of p.siblings){current=at%2?await node(sibling,current):await node(current,sibling);at=Math.floor(at/2);}
 if(current!==a.root)return invalid();
 return e;
}
