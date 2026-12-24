// OPENING-FLEX-01: read-only admission of the approved one-time P2 values.
// No generator, database access, signing, funding issuance or publication.
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {pathToFileURL} from 'node:url';
const sha=(bytes,algorithm='sha256')=>createHash(algorithm).update(bytes).digest('hex');
const gitBlob=bytes=>sha(Buffer.concat([Buffer.from('blob '+bytes.length+'\0'),bytes]),'sha1');
const requireThat=(ok,message)=>{if(!ok)throw Error(message)};
const baseline='1a727e1a0ffad320ecf555d864a9e27e9271b851';
const approvedCandidate='834fbf68605a3e645b2e7ed36ad8e9f789788ec1b153bfee2ace7c7562e820fb';
const configBlob='5e7a2526ea4a6f6565bb52438294b8ddddc4bc3e';
const coreBlob='1a50e69db874742b096b5b8e1c2a8d6e5b7bd90b';
const amount=v=>{requireThat(typeof v==='string'&&/^\d+$/.test(v),'invalid CC amount');return BigInt(v)};
export function admitOpeningC1(candidateBytes,configBytes,coreBytes){
 requireThat(sha(candidateBytes)===approvedCandidate,'candidate digest mismatch');
 requireThat(gitBlob(configBytes)===configBlob&&gitBlob(coreBytes)===coreBlob,'baseline source digest mismatch');
 const ctx={};runInNewContext(configBytes.toString('utf8'),ctx,{timeout:1000});runInNewContext(coreBytes.toString('utf8'),ctx,{timeout:1000});
 const C=ctx.ECOV2,x=JSON.parse(candidateBytes.toString('utf8'));
 requireThat(x.baseline.commit===baseline&&x.baseline.seed===52841542&&x.baseline.configBlob===configBlob,'baseline identity mismatch');
 const players=x.population.players,finance=x.finance.rows;
 const ids=new Set(),slots=new Set(),groups=new Map(),assets=new Set();let retained=0,total=0n;
 for(const p of players){
  const c=p.contract,v=p.portrait,s=v.snapshot,raw=p.playerPayload;
  requireThat(Number.isSafeInteger(p.playerId)&&p.playerId>0&&raw.id===p.playerId&&s.player_id===p.playerId&&!ids.has(p.playerId)&&!slots.has(p.slotId),'duplicate or invalid player identity');ids.add(p.playerId);slots.add(p.slotId);
  requireThat(p.slotId.startsWith(p.club+'/')&&c.startSeason===1&&c.startDay===1&&c.endSeason===c.term&&c.policy==='C1-genesis-provisional'&&c.agent===null&&c.loan===null,'invalid contract intent');
  const wage=C.salaryRequest({suitability:String(p.suitability),factor:c.salaryFactor,term:c.term,kind:'genesis'});
  requireThat(wage===amount(c.annual)&&wage>0n,'C1 salary mismatch');
  requireThat((s.schema_version==='player-portraits-v5'&&s.prompt_version==='player-portrait-v4.2')||(s.schema_version==='player-portraits-v6'&&s.prompt_version==='player-portrait-v4.3'),'invalid portrait schema');
  if(p.source==='retained-portrait'){
   requireThat(v.status==='approved'&&s.prompt_version==='player-portrait-v4.2'&&typeof v.assetKey==='string'&&v.assetKey.length>0&&/^[a-f0-9]{64}$/.test(v.assetSha256)&&!assets.has(v.assetKey)&&JSON.stringify(JSON.parse(v.visual.originalSnapshotJson))===JSON.stringify(s),'retained portrait changed');
   assets.add(v.assetKey);retained++;
  }else requireThat(p.source==='new'&&v.status==='pending'&&v.assetKey===null&&s.prompt_version==='player-portrait-v4.3','unexpected new portrait');
  const group=groups.get(p.club)??{count:0,O0:0n,O1:0n};group.count++;group.O0+=wage;if(c.term>=2)group.O1+=wage;groups.set(p.club,group);total+=wage;
 }
 requireThat(retained===266&&players.length===5888&&groups.size===256&&finance.length===groups.size,'approved population mismatch');
 const seen=new Set();let cash=0n,stress=0,forecastDeficit=0n;
 for(const f of finance){
  const g=groups.get(f.id);requireThat(g&&f.active===true&&!seen.has(f.id)&&g.count===23&&f.rosterCount===g.count&&amount(f.O0)===g.O0&&amount(f.O1)===g.O1,'club roster or obligations mismatch');seen.add(f.id);
  const input=Object.fromEntries(['C','H','debt','O0','O1','G0','G1'].map(k=>[k,amount(f[k])]));
  requireThat(input.G0===C.participation(f.division)&&input.G1===C.participation(2)&&input.H===0n&&input.debt===0n&&Array.isArray(f.prefixes)&&f.prefixes.length===0,'guaranteed rights mismatch');
  const proof=C.coverage({...input,prefixes:[]});
  requireThat(proof.status==='COVERED'&&proof.currentDeficit===0n&&proof.forecastDeficit===amount(f.forecastDeficit)&&proof.currentSpendable===amount(f.currentSpendable),'opening funding mismatch');
  cash+=input.C;if(proof.forecastDeficit>0n)stress++;forecastDeficit+=proof.forecastDeficit;
 }
 return {status:'ADMISSION_ARITHMETIC_OK',publication:'HOLD',candidateSha256:approvedCandidate,baseline,players:players.length,retained,contracts:players.length,clubs:groups.size,annualSalaryCC:String(total),openingCashCC:String(cash),forecastStressClubs:stress,forecastDeficitCC:String(forecastDeficit)};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 requireThat(process.argv.length===5,'usage: opening-c1-admission.mjs candidate.json pinned-config.js pinned-core.js');
 console.log(JSON.stringify(admitOpeningC1(...process.argv.slice(2).map(p=>readFileSync(p))),null,2));
}
