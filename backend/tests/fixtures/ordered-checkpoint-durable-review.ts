/** Disposable D1 persistence model, NOT a migration or production trust root.
 * The only authorized writer in this fixture is the full review producer.
 * SQLite cannot authenticate SHA-256 or protect against a privileged DB
 * operator; a real durable trust boundary requires independent approval. */
import type {Database,Statement} from '../../src/database.ts';
import {abortUnless} from '../../src/atomic-guard.ts';
import {canonicalHash} from '../../src/catalogue-snapshot.ts';
import type {ReviewCheckpointPublisher,ReviewCheckpointPublication,ReviewCheckpointRecovery} from '../../src/ordered-checkpoint-review.ts';
import {verifyOrderedPlayerIndexProof,type PlayerIndexProof} from '../../src/ordered-checkpoint-player-index.ts';
import {buildOrderedCheckpoint,type Checkpoint,type Header,type Seal} from '../../src/ordered-checkpoint-protocol.ts';
const invalid=():never=>{throw Error('ordered_checkpoint_durable_review_invalid')};
const schema=[
 `CREATE TABLE review_cp_artifact(generation TEXT NOT NULL, sequence INTEGER NOT NULL CHECK(sequence>0), digest TEXT NOT NULL CHECK(length(digest)=64), previous_digest TEXT NOT NULL CHECK(length(previous_digest)=64), anchor_digest TEXT NOT NULL CHECK(length(anchor_digest)=64), checkpoint_json TEXT NOT NULL CHECK(json_valid(checkpoint_json)), proof_count INTEGER NOT NULL CHECK(proof_count BETWEEN 1 AND 64), headers_json TEXT NOT NULL CHECK(json_valid(headers_json)), seals_json TEXT NOT NULL CHECK(json_valid(seals_json)), PRIMARY KEY(generation,sequence), UNIQUE(generation,digest))`,
 `CREATE TABLE review_cp_proof(generation TEXT NOT NULL, sequence INTEGER NOT NULL, player_id INTEGER NOT NULL CHECK(player_id>0), position INTEGER NOT NULL CHECK(position>=0), proof_json TEXT NOT NULL CHECK(json_valid(proof_json)), PRIMARY KEY(generation,sequence,player_id), UNIQUE(generation,sequence,position), FOREIGN KEY(generation,sequence) REFERENCES review_cp_artifact(generation,sequence))`,
 `CREATE TABLE review_cp_completion(generation TEXT NOT NULL, sequence INTEGER NOT NULL, digest TEXT NOT NULL, anchor_digest TEXT NOT NULL, PRIMARY KEY(generation,sequence), FOREIGN KEY(generation,sequence) REFERENCES review_cp_artifact(generation,sequence))`,
 `CREATE TABLE review_cp_head(generation TEXT PRIMARY KEY, sequence INTEGER NOT NULL, digest TEXT NOT NULL, anchor_digest TEXT NOT NULL, FOREIGN KEY(generation,sequence) REFERENCES review_cp_completion(generation,sequence))`,
 `CREATE TABLE review_cp_abandoned(generation TEXT NOT NULL, sequence INTEGER NOT NULL CHECK(sequence>0), digest TEXT NOT NULL CHECK(length(digest)=64), PRIMARY KEY(generation,sequence,digest))`,
 ...['UPDATE','DELETE'].map(op=>`CREATE TRIGGER review_cp_abandoned_no_${op.toLowerCase()} BEFORE ${op} ON review_cp_abandoned BEGIN SELECT RAISE(ABORT,'abandoned checkpoint immutable'); END`),
 `CREATE TRIGGER review_cp_proof_after_completion BEFORE INSERT ON review_cp_proof WHEN EXISTS(SELECT 1 FROM review_cp_completion c WHERE c.generation=NEW.generation AND c.sequence=NEW.sequence) BEGIN SELECT RAISE(ABORT,'checkpoint completed'); END`,
 `CREATE TRIGGER review_cp_complete BEFORE INSERT ON review_cp_completion BEGIN
 SELECT RAISE(ABORT,'checkpoint incomplete') WHERE NOT EXISTS(SELECT 1 FROM review_cp_artifact a WHERE a.generation=NEW.generation AND a.sequence=NEW.sequence AND a.digest=NEW.digest AND a.anchor_digest=NEW.anchor_digest AND a.proof_count=(SELECT COUNT(*) FROM review_cp_proof p WHERE p.generation=a.generation AND p.sequence=a.sequence) AND NOT EXISTS(SELECT 1 FROM review_cp_proof p WHERE p.generation=a.generation AND p.sequence=a.sequence AND p.position>=a.proof_count)); END`,
 `CREATE TRIGGER review_cp_head_insert BEFORE INSERT ON review_cp_head BEGIN
 SELECT RAISE(ABORT,'checkpoint genesis invalid') WHERE NEW.sequence<>1 OR NOT EXISTS(SELECT 1 FROM review_cp_completion c JOIN review_cp_artifact a USING(generation,sequence) JOIN player_contract_clock_epochs e ON e.generation=a.generation JOIN world_state w ON w.id=1 AND w.generation=e.generation WHERE c.generation=NEW.generation AND c.sequence=NEW.sequence AND c.digest=NEW.digest AND c.anchor_digest=NEW.anchor_digest AND a.previous_digest=e.baseline_digest); END`,
 `CREATE TRIGGER review_cp_head_update BEFORE UPDATE ON review_cp_head BEGIN
 SELECT RAISE(ABORT,'checkpoint CAS invalid') WHERE NEW.generation<>OLD.generation OR NEW.sequence<>OLD.sequence+1 OR NOT EXISTS(SELECT 1 FROM review_cp_completion c JOIN review_cp_artifact a USING(generation,sequence) JOIN world_state w ON w.id=1 AND w.generation=a.generation WHERE c.generation=NEW.generation AND c.sequence=NEW.sequence AND c.digest=NEW.digest AND c.anchor_digest=NEW.anchor_digest AND a.previous_digest=OLD.digest); END`,
 ...['artifact','proof','completion'].flatMap(table=>['UPDATE','DELETE'].map(op=>`CREATE TRIGGER review_cp_${table}_no_${op.toLowerCase()} BEFORE ${op} ON review_cp_${table} BEGIN SELECT RAISE(ABORT,'checkpoint immutable'); END`)),
 `CREATE TRIGGER review_cp_head_no_delete BEFORE DELETE ON review_cp_head BEGIN SELECT RAISE(ABORT,'checkpoint head immutable'); END`
];
type Head={sequence:number;digest:string;anchor_digest:string;checkpoint_json:string;proof_count:number};
const headSql=`SELECT h.sequence,h.digest,h.anchor_digest,a.checkpoint_json,a.proof_count FROM review_cp_head h JOIN review_cp_artifact a USING(generation,sequence) JOIN review_cp_completion c USING(generation,sequence) JOIN world_state w ON w.id=1 AND w.generation=h.generation WHERE h.generation=? AND h.digest=a.digest AND h.digest=c.digest AND h.anchor_digest=a.anchor_digest AND h.anchor_digest=c.anchor_digest AND a.proof_count=(SELECT COUNT(*) FROM review_cp_proof p WHERE p.generation=a.generation AND p.sequence=a.sequence)`;
export async function installDurableCheckpointReview(db:Database){
 await db.batch(schema.map(sql=>db.prepare(sql)));
 let fail=false;
 const publish:ReviewCheckpointPublisher=async(d,p)=>{
  const {artifact,previous,anchorDigest,proofs}=p,c=artifact.checkpoint,g=c.epoch.generation,n=c.sequence;
  if(await canonicalHash(c)!==artifact.digest||n!==(previous?.checkpoint.sequence??0)+1||c.previousDigest!==(previous?.digest??c.epoch.baselineDigest)||proofs.length<1||proofs.length>64)return invalid();
  const ids=new Set<number>(),positions=new Set<number>();
  for(const proof of proofs){
   const id=proof.evidence.playerId;
   await verifyOrderedPlayerIndexProof(c,artifact.digest,anchorDigest,id,proof);
   if(ids.has(id)||positions.has(proof.position)||proof.anchor.count!==proofs.length)return invalid();ids.add(id);positions.add(proof.position);
  }
  const statements:Statement[]=[previous?abortUnless(d,'SELECT 1 FROM review_cp_head WHERE generation=? AND sequence=? AND digest=?',[g,n-1,previous.digest]):abortUnless(d,'SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM review_cp_head WHERE generation=?)',[g])];
  statements.push(d.prepare('INSERT INTO review_cp_artifact VALUES(?,?,?,?,?,?,?,?,?)').bind(g,n,artifact.digest,c.previousDigest,anchorDigest,JSON.stringify(c),proofs.length,JSON.stringify(p.headers??[]),JSON.stringify(p.seals??[])));
  for(const proof of proofs)statements.push(d.prepare('INSERT INTO review_cp_proof VALUES(?,?,?,?,?)').bind(g,n,proof.evidence.playerId,proof.position,JSON.stringify(proof)));
  statements.push(d.prepare('INSERT INTO review_cp_completion VALUES(?,?,?,?)').bind(g,n,artifact.digest,anchorDigest));
  statements.push(previous?d.prepare('UPDATE review_cp_head SET sequence=?,digest=?,anchor_digest=? WHERE generation=? AND sequence=? AND digest=?').bind(n,artifact.digest,anchorDigest,g,n-1,previous.digest):d.prepare('INSERT INTO review_cp_head VALUES(?,?,?,?)').bind(g,n,artifact.digest,anchorDigest));
  statements.push(abortUnless(d,'SELECT 1 FROM ('+headSql+') WHERE sequence=? AND digest=? AND anchor_digest=?',[g,n,artifact.digest,anchorDigest]));
  if(fail)statements.push(abortUnless(d,'SELECT 1 WHERE 0',[]));
  return statements;
 };
 return {publish,injectFailure:(v:boolean)=>{fail=v}};
}
/** New reader instance, no session/cache or proof-supplied expected digest.
 * Read only the completed checkpoint referenced by the trusted fixture DB
 * head. Historical checkpoint membership is not current sporting state. */
export async function readDurableCheckpointPlayer(db:Database,g:string,id:number){
 const h=await db.prepare(headSql).bind(g).first<Head>();if(!h)return invalid();
 const c=JSON.parse(h.checkpoint_json) as Checkpoint;
 if(c.epoch.generation!==g||c.sequence!==h.sequence||await canonicalHash(c)!==h.digest)return invalid();
 const row=await db.prepare('SELECT proof_json FROM review_cp_proof WHERE generation=? AND sequence=? AND player_id=?').bind(g,h.sequence,id).first<{proof_json:string}>();if(!row)return invalid();
 const proof=JSON.parse(row.proof_json) as PlayerIndexProof;
 if(proof.anchor.count!==h.proof_count)return invalid();
 const evidence=await verifyOrderedPlayerIndexProof(c,h.digest,h.anchor_digest,id,proof);
 await db.batch([abortUnless(db,'SELECT 1 FROM ('+headSql+') WHERE sequence=? AND digest=? AND anchor_digest=? AND checkpoint_json=? AND proof_count=?',[g,h.sequence,h.digest,h.anchor_digest,h.checkpoint_json,h.proof_count]),abortUnless(db,'SELECT 1 FROM review_cp_proof WHERE generation=? AND sequence=? AND player_id=? AND proof_json=?',[g,h.sequence,id,row.proof_json])]);
 return {checkpoint:c,digest:h.digest,anchorDigest:h.anchor_digest,evidence};
}

/** Test authority separate from SQL data. A real external authenticated
 * monotonic registry is NOT implemented here. The expected tip is issued
 * only from a successfully accepted producer, not selected from the DB. */
export type ReviewTrustTip=Readonly<{generation:string;sequence:number;digest:string;anchorDigest:string}>;
type ChainRow={sequence:number;digest:string;previous_digest:string;anchor_digest:string;checkpoint_json:string;proof_count:number;headers_json:string;seals_json:string;completed_digest:string;completed_anchor:string};
const chainSql=`SELECT a.sequence,a.digest,a.previous_digest,a.anchor_digest,a.checkpoint_json,a.proof_count,a.headers_json,a.seals_json,c.digest AS completed_digest,c.anchor_digest AS completed_anchor FROM review_cp_artifact a LEFT JOIN review_cp_completion c USING(generation,sequence) WHERE a.generation=? ORDER BY a.sequence LIMIT 129`;
const proofSql=`SELECT player_id,position,proof_json FROM review_cp_proof WHERE generation=? AND sequence=? ORDER BY position LIMIT 65`;
type ProofRow={player_id:number;position:number;proof_json:string};
/** Independently pinned expected tip prevents accepting a self-consistent
 * rolled-back/forged database. Rebuild every stored segment against the
 * pinned epoch; verify all membership proofs and final exact SQL snapshots.
 * Earlier index anchors are checked against their proofs, but only the tip
 * anchor is externally authenticated. This does not certify old roots anew. */
export async function recoverDurableCheckpoint(db:Database,tipInput:ReviewTrustTip,authenticatedHistory?:readonly ReviewTrustTip[]):Promise<ReviewCheckpointRecovery>{
 const tip=structuredClone(tipInput),g=tip.generation,history=authenticatedHistory?structuredClone(authenticatedHistory):null;
 if(history&&(history.length!==tip.sequence||await canonicalHash(history[history.length-1])!==await canonicalHash(tip)))return invalid();
 if(!Number.isSafeInteger(tip.sequence)||tip.sequence<1||tip.sequence>128)return invalid();
 const h=await db.prepare(headSql).bind(g).first<Head>();
 if(!h||h.sequence!==tip.sequence||h.digest!==tip.digest||h.anchor_digest!==tip.anchorDigest)return invalid();
 const epoch=await db.prepare('SELECT first_tick,baseline_revision,baseline_digest FROM player_contract_clock_epochs WHERE generation=?').bind(g).first<{first_tick:number;baseline_revision:number;baseline_digest:string}>();
 if(!epoch)return invalid();
 const anchor={generation:g,firstTick:epoch.first_tick,baselineRevision:epoch.baseline_revision,baselineDigest:epoch.baseline_digest};
 const chain=(await db.prepare(chainSql).bind(g).all<ChainRow>()).results;
 if(chain.length!==tip.sequence)return invalid();
 const headers:Header[]=[],seals:Seal[]=[],guards:Statement[]=[];
 let previous:Checkpoint|null=null,digest=epoch.baseline_digest,proofs:PlayerIndexProof[]=[];
 for(let i=0;i<chain.length;i++){
  const r=chain[i],c=JSON.parse(r.checkpoint_json) as Checkpoint;
  if(history){const pin=history[i];if(pin.generation!==g||pin.sequence!==r.sequence||pin.digest!==r.digest||pin.anchorDigest!==r.anchor_digest)return invalid();}
  if(r.sequence!==i+1||c.sequence!==r.sequence||r.previous_digest!==digest||r.completed_digest!==r.digest||r.completed_anchor!==r.anchor_digest||await canonicalHash(c)!==r.digest)return invalid();
  const hs=JSON.parse(r.headers_json) as Header[],ss=JSON.parse(r.seals_json) as Seal[];
  const rebuilt=await buildOrderedCheckpoint(anchor,digest,previous,c.scope,hs,ss,c.roots);
  if(rebuilt.digest!==r.digest||await canonicalHash(rebuilt.checkpoint)!==await canonicalHash(c))return invalid();
  headers.push(...hs);seals.push(...ss);
  const rows=(await db.prepare(proofSql).bind(g,r.sequence).all<ProofRow>()).results;
  if(rows.length!==r.proof_count||rows.length<1||rows.length>64)return invalid();
  proofs=[];
  for(let j=0;j<rows.length;j++){
   const row=rows[j],p=JSON.parse(row.proof_json) as PlayerIndexProof;
   if(row.position!==j||p.position!==j||p.anchor.count!==rows.length||p.evidence.playerId!==row.player_id||(j>0&&row.player_id<=rows[j-1].player_id))return invalid();
   await verifyOrderedPlayerIndexProof(c,r.digest,r.anchor_digest,row.player_id,p);proofs.push(p);
   guards.push(abortUnless(db,'SELECT 1 FROM review_cp_proof WHERE generation=? AND sequence=? AND player_id=? AND position=? AND proof_json=?',[g,r.sequence,row.player_id,j,row.proof_json]));
  }
  guards.push(abortUnless(db,'SELECT 1 WHERE (SELECT COUNT(*) FROM review_cp_proof WHERE generation=? AND sequence=?)=?',[g,r.sequence,rows.length]));
  guards.push(abortUnless(db,'SELECT 1 FROM review_cp_artifact a JOIN review_cp_completion c USING(generation,sequence) WHERE a.generation=? AND a.sequence=? AND a.digest=? AND a.previous_digest=? AND a.anchor_digest=? AND a.checkpoint_json=? AND a.proof_count=? AND a.headers_json=? AND a.seals_json=? AND c.digest=? AND c.anchor_digest=?',[g,r.sequence,r.digest,r.previous_digest,r.anchor_digest,r.checkpoint_json,r.proof_count,r.headers_json,r.seals_json,r.completed_digest,r.completed_anchor]));
  previous=c;digest=r.digest;
 }
 if(!previous||digest!==tip.digest||chain[chain.length-1].anchor_digest!==tip.anchorDigest)return invalid();
 guards.push(abortUnless(db,'SELECT 1 FROM player_contract_clock_epochs WHERE generation=? AND first_tick=? AND baseline_revision=? AND baseline_digest=?',[g,epoch.first_tick,epoch.baseline_revision,epoch.baseline_digest]));
 guards.push(abortUnless(db,'SELECT 1 WHERE (SELECT COUNT(*) FROM review_cp_artifact WHERE generation=?)=? AND (SELECT COUNT(*) FROM review_cp_completion WHERE generation=?)=?',[g,tip.sequence,g,tip.sequence]));
 guards.push(abortUnless(db,'SELECT 1 FROM ('+headSql+') WHERE sequence=? AND digest=? AND anchor_digest=? AND checkpoint_json=? AND proof_count=?',[g,h.sequence,h.digest,h.anchor_digest,h.checkpoint_json,h.proof_count]));
 await db.batch(guards);
 return {artifact:{checkpoint:previous,digest},headers,seals,anchorDigest:tip.anchorDigest,proofs};
}
