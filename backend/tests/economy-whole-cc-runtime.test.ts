import {expect,it} from 'vitest';
import {env} from 'cloudflare:workers';
import {applyD1Migrations} from 'cloudflare:test';
import type {Database} from '../src/database.ts';
import {economicAssert,postEconomicOperation,provisionClubAccounts,readEconomicBalance,
 reconcileEconomy,type LedgerIntent} from '../src/economic-ledger.ts';

it('migrates existing D1 entries and retries in whole CC before posting a one-CC transfer',async()=>{
 const bindings=env as unknown as {DB:Database;TEST_MIGRATIONS:Parameters<typeof applyD1Migrations>[1]};
 const db=bindings.DB;
 const cutover='0080_economy_whole_cc.sql';
 const migrations=bindings.TEST_MIGRATIONS;
 expect(migrations.some(migration=>migration.name===cutover)).toBe(true);
 await applyD1Migrations(db as Parameters<typeof applyD1Migrations>[0],migrations.filter(migration=>migration.name<cutover));
 const now=1770000000,version='whole-cc-upgrade-fixture';
 const access=()=>[economicAssert(db,'SELECT 1')];
 await provisionClubAccounts(db,now,access());
 await db.prepare('INSERT INTO economic_policy_versions VALUES(?,?,?,?,?,?,?)')
  .bind(version,now,'fixture',100,200,'{"IT-1":20}','{}').run();
 await db.prepare('INSERT INTO economic_control VALUES(1,?,1)').bind(version).run();
 const legacy=async(id:string,key:string,purpose:string,source:string,lines:unknown)=>{
  await db.prepare(`INSERT INTO economic_transactions
   (id,business_key,request_key,request_hash,purpose,actor_kind,actor_id,config_version,source_id,occurred_at,lines_json)
   VALUES(?,?,?,?,?,'system','fixture',?,?,?,?)`)
   .bind(id,key,key,'a'.repeat(64),purpose,version,source,now,JSON.stringify(lines)).run();
 };
 await legacy('00000000-0000-4000-8000-000000000001','reserve','GENESIS_RESERVE','reserve',[
  {accountId:'issuance',amountArc:-100},{accountId:'reserve',amountArc:100},
 ]);
 const openingId='00000000-0000-4000-8000-000000000002';
 await legacy(openingId,'opening','CLUB_OPENING','IT-1',[
  {accountId:'club:IT-1',amountArc:20},{accountId:'reserve',amountArc:-20},
 ]);
 await applyD1Migrations(db as Parameters<typeof applyD1Migrations>[0],migrations);
 const opening:LedgerIntent={businessKey:'opening',requestKey:'opening',purpose:'CLUB_OPENING',actorKind:'system',
  actorId:'fixture',configVersion:version,sourceId:'IT-1',lines:[
   {accountId:'reserve',amountCc:-20000},{accountId:'club:IT-1',amountCc:20000},
  ]};
 const post=(intent:LedgerIntent)=>postEconomicOperation(db,intent,{access:access()},now);
 await expect(post(opening)).resolves.toMatchObject({id:openingId});
 await expect(post({...opening,sourceId:'IT-2'})).rejects.toMatchObject({code:'economic_idempotency_conflict'});
 const transfer:LedgerIntent={...opening,businessKey:'transfer',requestKey:'transfer',purpose:'SPORTING_TRANSFER',sourceId:'transfer',
  lines:[{accountId:'club:IT-1',amountCc:-1},{accountId:'club:IT-2',amountCc:1}]};
 const receipt=await post(transfer);
 await expect(post(transfer)).resolves.toMatchObject({id:receipt.id});
 expect(JSON.parse(receipt.lines_json)).toEqual(transfer.lines);
 expect(await readEconomicBalance(db,'club:IT-1',access())).toMatchObject({balance_cc:19999});
 expect(await readEconomicBalance(db,'club:IT-2',access())).toMatchObject({balance_cc:1});
 expect(await reconcileEconomy(db,access())).toMatchObject({ok:true,stockBaseCc:'100000',netIssuedBaseCc:'100000'});
});
