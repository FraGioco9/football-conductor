import {test,expect} from 'vitest';
import {env} from 'cloudflare:workers';
import type {Database} from '../src/database.ts';
import {receiptPairReview,receiptPairMigrationChain,renewalCancelMigrationName} from './fixtures/receipt-pair.ts';
import {applyD1Migrations} from 'cloudflare:test';

// Native D1 probe on disposable reduced tables, not production schema or writer.
test('receipt reverse deferred FK guards native D1 batch commits',async()=>{
 const db=(env as unknown as {DB:Database}).DB,g='00000000-0000-4000-8000-000000000001';
 for(const reverse of [false,true]){
  const p=receiptPairReview(reverse);
  await db.batch([...p.sql.map(q=>db.prepare(q)),db.prepare(`INSERT INTO ${p.e} VALUES(?)`).bind(g)]);
  const counts=()=>Promise.all([p.o,p.b,p.f,p.c].map(async t=>(await db.prepare(`SELECT COUNT(*) n FROM ${t}`).first<{n:number}>())!.n));
  const write=(mode:string,order:number,key:string,value=1)=>db.prepare(`INSERT ${mode} INTO ${p.o} VALUES(?,?,?,?)`).bind(g,order,key,JSON.stringify({value}));
  await db.batch([write('',1,'valid')]);expect(await counts()).toEqual([1,1,1,1]);
  for(const mode of ['','OR FAIL','OR IGNORE','OR REPLACE']){
   await expect(db.batch([write(mode,2,'valid')])).rejects.toThrow();expect(await counts()).toEqual([1,1,1,1]);
   await expect(db.batch([write(mode,2,'invalid',0)])).rejects.toThrow();expect(await counts()).toEqual([1,1,1,1]);
  }
  await db.batch([db.prepare(p.fail)]);
  for(const mode of ['','OR FAIL','OR IGNORE','OR REPLACE']){
   await expect(db.batch([write(mode,2,'fail')])).rejects.toThrow();expect(await counts()).toEqual([1,1,1,1]);
  }
  // Writer skipped by a competing AFTER trigger. A bare INSERT may appear
  // successful despite no obligation; the proposed reverse FK must reject it.
  await db.batch([db.prepare(p.skip)]);
  if(reverse){for(const mode of ['','OR FAIL','OR IGNORE','OR REPLACE']){await expect(db.batch([write(mode,2,'skip')])).rejects.toThrow();expect(await counts()).toEqual([1,1,1,1])}}
  else{await db.batch([write('',2,'skip')]);expect(await counts()).toEqual([2,1,1,1])}
  await db.batch([db.prepare(p.dropSkip),db.prepare(p.dropWriter)]);
  if(reverse){for(const mode of ['','OR FAIL','OR IGNORE','OR REPLACE']){await expect(db.batch([write(mode,2,'absent')])).rejects.toThrow();expect(await counts()).toEqual([1,1,1,1])}}
  else{await db.batch([write('',3,'absent')]);expect(await counts()).toEqual([3,1,1,1])}
 }
});

 // Full-chain schema preservation probe, no activation or historical backfill.
 test('actual forward receipt pair migration preserves complete migrated D1 schema',async()=>{
  const bindings=env as unknown as {DB:Database;TEST_MIGRATIONS:Parameters<typeof applyD1Migrations>[1]};
  const db=bindings.DB;
  const chain=receiptPairMigrationChain(bindings.TEST_MIGRATIONS);
  await applyD1Migrations(db as Parameters<typeof applyD1Migrations>[0],chain.historical);
  const rows=async(sql:string)=>(await db.prepare(sql).all()).results;
  const snapshot=()=>rows("SELECT type,name,tbl_name,sql FROM sqlite_master ORDER BY type,name");
  const parent='player_contract_clock_operations';
  const dependents=['pc_clock_fact_completions','pc_clock_fact_obligations','player_contract_clock_renewal_overrides','pc_contract_term_events'];
  const deps=()=>Promise.all(dependents.map(t=>rows('PRAGMA foreign_key_list('+t+')')));
  // Fault probes use the exact parsed forward file, not a second hand copy.
  const plan=()=>chain.forward.queries.map(s=>db.prepare(s));
  const before=await snapshot(),fkBefore=await deps(),parentBefore=await rows('PRAGMA foreign_key_list('+parent+')'),indexes=await rows('PRAGMA index_list('+parent+')');
  const g=(await db.prepare('SELECT generation FROM world_state WHERE id=1').first<{generation:string}>())!.generation;
  const h='a'.repeat(64);
  const epoch=db.prepare("INSERT INTO player_contract_clock_epochs VALUES(?,0,1,?,1,'contract-clock-v2')").bind(g,h);
  const receipt=()=>db.prepare("INSERT INTO player_contract_clock_operations VALUES(?,1,'review',?,0,1,1,'renewal','{}',?)").bind(g,h,h);
  // A deliberately nonempty ordered epoch must abort the complete transaction,
  // restoring its original HOLD trigger as well as schema and data.
  await expect(db.batch([db.prepare('DROP TRIGGER player_contract_clock_epochs_hold_insert'),epoch,...plan()])).rejects.toThrow();
  expect(await snapshot()).toEqual(before);
  expect(await rows('SELECT * FROM player_contract_clock_epochs')).toEqual([]);
  // Failure at the very end must restore the original parent and all guards.
  await expect(db.batch([...plan(),receipt()])).rejects.toThrow();
  expect(await snapshot()).toEqual(before);
  expect(await deps()).toEqual(fkBefore);
  expect(await rows('PRAGMA foreign_key_list('+parent+')')).toEqual(parentBefore);
  await applyD1Migrations(db as Parameters<typeof applyD1Migrations>[0],chain.throughForward);
  const after=await snapshot();
  expect(after.filter(x=>x.name!==parent)).toEqual(before.filter(x=>x.name!==parent));
  expect(await deps()).toEqual(fkBefore);
  expect(await rows('PRAGMA index_list('+parent+')')).toEqual(indexes);
  const parentAfter=await rows('PRAGMA foreign_key_list('+parent+')');
  expect(parentAfter.filter(x=>x.table==='pc_clock_fact_obligations').map(x=>[x.from,x.to])).toEqual([['generation','generation'],['operation_order','operation_order']]);
  expect(parentAfter.filter(x=>x.table==='player_contract_clock_epochs').map(x=>[x.from,x.to,x.on_delete])).toEqual([['generation','generation','RESTRICT']]);
  expect(await rows('PRAGMA foreign_key_check')).toEqual([]);
  await expect(db.batch([receipt()])).rejects.toThrow('contract clock HOLD');
  // This is a one-shot, exact-old-schema proposal: second application fails.
  await expect(db.batch(plan())).rejects.toThrow();
  expect(await snapshot()).toEqual(after);

  // The actual 0069 forward file is a separate, owner-approved enum-only
  // evolution of the empty 0068 parent. Never alter historical migrations.
  const cancellation=receiptPairMigrationChain(bindings.TEST_MIGRATIONS,renewalCancelMigrationName);
  const cancelPlan=()=>cancellation.forward.queries.map(s=>db.prepare(s));
  const parentSql=async()=>(await db.prepare("SELECT sql FROM sqlite_master WHERE name=?").bind(parent).first<{sql:string}>())!.sql;
  const beforeCancel=await parentSql();
  expect(beforeCancel).not.toContain("'renewal_cancel'");
  await expect(db.batch([db.prepare('DROP TRIGGER player_contract_clock_epochs_hold_insert'),epoch,...cancelPlan()])).rejects.toThrow();
  expect(await snapshot()).toEqual(after);
  await expect(db.batch([...cancelPlan(),receipt()])).rejects.toThrow();
  expect(await snapshot()).toEqual(after);
  await applyD1Migrations(db as Parameters<typeof applyD1Migrations>[0],cancellation.throughForward);
  const afterCancel=await snapshot();
  expect(afterCancel.filter(x=>x.name!==parent)).toEqual(after.filter(x=>x.name!==parent));
  expect(await parentSql()).toBe(beforeCancel.replace("'renewal','transfer'","'renewal','renewal_cancel','transfer'"));
  expect(await deps()).toEqual(fkBefore);
  expect(await rows('PRAGMA foreign_key_list('+parent+')')).toEqual(parentAfter);
  expect(await rows('PRAGMA index_list('+parent+')')).toEqual(indexes);
  const cancel=(mode='')=>db.prepare("INSERT "+mode+" INTO player_contract_clock_operations VALUES(?,1,'cancel-review',?,0,1,1,'renewal_cancel','{}',?)").bind(g,h,h);
  for(const mode of ['','OR FAIL','OR IGNORE','OR REPLACE'])await expect(db.batch([cancel(mode)])).rejects.toThrow('contract clock HOLD');
  await expect(db.batch(cancelPlan())).rejects.toThrow();
  expect(await snapshot()).toEqual(afterCancel);
  // Only here, in this disposable database, remove the INSERT holds
  // to prove enum acceptance and reciprocal pairing; not a V3 writer.
  const unlock=['player_contract_clock_epochs_hold_insert','player_contract_clock_operations_hold_insert','pc_clock_fact_obligations_storage_hold_insert','pc_clock_fact_completions_storage_hold_insert'].map(name=>db.prepare('DROP TRIGGER '+name));
  await expect(db.batch([...unlock,epoch,cancel()])).rejects.toThrow();
  expect(await snapshot()).toEqual(afterCancel);
  await db.batch([...unlock,epoch,cancel(),db.prepare('INSERT INTO pc_clock_fact_completions VALUES(?,1)').bind(g),db.prepare('INSERT INTO pc_clock_fact_obligations VALUES(?,1)').bind(g)]);
  expect(await rows('SELECT kind FROM '+parent)).toEqual([{kind:'renewal_cancel'}]);
  expect(await rows('PRAGMA foreign_key_check')).toEqual([]);
 },90000);


 // Native D1 transaction probe using the exact 0070 migration and reduced
 // disposable parent tables. No production trigger is removed.
 test('ordered payroll source seal HOLD rolls back native D1 admission batch',async()=>{
  const bindings=env as unknown as {DB:Database;TEST_MIGRATIONS:Parameters<typeof applyD1Migrations>[1]};
  const db=bindings.DB;
  const migration=bindings.TEST_MIGRATIONS.find(m=>m.name==='0070_ordered_payroll_source_seals.sql');
  if(!migration)throw new Error('missing exact 0070 migration');
  // Use uniquely named reduced parents and seal table to avoid shared fixture state.
  const rename=(sql:string)=>sql.replace(/pc_payroll_source_seals/g,'review0070_source_seals').replace(/payroll_runs/g,'review0070_runs').replace(/economic_policy_versions/g,'review0070_policies');
  await db.batch([
   db.prepare('CREATE TABLE review0070_runs(id TEXT PRIMARY KEY NOT NULL)'),
   db.prepare('CREATE TABLE review0070_policies(version TEXT PRIMARY KEY NOT NULL)'),
   db.prepare("INSERT INTO review0070_policies VALUES('policy-v1')"),
   ...migration.queries.map(q=>db.prepare(rename(q)))
  ]);
  const generation='00000000-0000-4000-8000-000000000001',hash='a'.repeat(64);
  const snapshot=JSON.stringify({schema:'ordered-payroll-source-seal-v1',run:{id:'candidate',generation,season:1,day:28,worldRevision:28,policyVersion:'policy-v1'},watermark:0,sourceHash:hash,evidenceDigest:hash,claimDigest:hash});
  await expect(db.batch([
   db.prepare("INSERT INTO review0070_runs VALUES('candidate')"),
   db.prepare('INSERT INTO review0070_source_seals VALUES(?,?,?,?,?,?,?,?,?,?,?,?)').bind('candidate',generation,1,28,28,0,'policy-v1',hash,hash,hash,snapshot,hash)
  ])).rejects.toThrow('payroll source seal storage HOLD');
  expect((await db.prepare('SELECT * FROM review0070_runs').all()).results).toEqual([]);
  expect((await db.prepare('SELECT * FROM review0070_source_seals').all()).results).toEqual([]);
 });
