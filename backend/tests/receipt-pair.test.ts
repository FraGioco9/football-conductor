import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {receiptPairReview,emptyReceiptParentReview,receiptPairMigrationName,renewalCancelMigrationName} from './fixtures/receipt-pair.ts';
test('approved forward receipt migration is byte-identical to reviewed statements',()=>{
 const ddl=readFileSync(new URL('../migrations/'+receiptPairMigrationName,import.meta.url),'utf8');
 assert.equal(emptyReceiptParentReview.length,8);
 assert.equal(ddl,emptyReceiptParentReview.join(';\n\n')+';\n');
});
for(const recursive of [0,1])for(const mode of ['','OR FAIL','OR IGNORE','OR REPLACE'])for(const reverse of [false,true])test(`receipt pairing review: recursive=${recursive} mode=${mode||'plain'} reverse=${reverse}`,()=>{
 const p=receiptPairReview(reverse),g='00000000-0000-4000-8000-000000000001';
 const setup=()=>{const s=new DatabaseSync(':memory:');s.exec('PRAGMA foreign_keys=ON;PRAGMA recursive_triggers='+recursive);for(const q of p.sql)s.exec(q);s.prepare(`INSERT INTO ${p.e} VALUES(?)`).run(g);return s};
 const counts=(s:DatabaseSync)=>[p.o,p.b,p.f,p.c].map(t=>s.prepare(`SELECT COUNT(*) n FROM ${t}`).get()!.n);
 const write=(s:DatabaseSync,order=1,key='key',value=1)=>s.prepare(`INSERT ${mode} INTO ${p.o} VALUES(?,?,?,?)`).run(g,order,key,JSON.stringify({value}));
 let s=setup();try{
  write(s);assert.deepEqual(counts(s),[1,1,1,1]);
  assert.throws(()=>write(s,2,'key'),/duplicate receipt/);assert.deepEqual(counts(s),[1,1,1,1]);
  assert.throws(()=>write(s,2,'key2',0));assert.deepEqual(counts(s),[1,1,1,1]);
 }finally{s.close()}
 for(const fault of [p.skip,p.dropWriter]){s=setup();try{s.exec(fault);
  if(reverse){assert.throws(()=>write(s),/FOREIGN KEY/);assert.deepEqual(counts(s),[0,0,0,0])}
  else{write(s);assert.deepEqual(counts(s),[1,0,0,0])}
 }finally{s.close()}}
 s=setup();try{s.exec(p.fail);s.exec('BEGIN');assert.throws(()=>write(s),/injected fact failure/);assert.deepEqual(counts(s),[1,1,0,0]);assert.throws(()=>s.exec('COMMIT'),/FOREIGN KEY/);s.exec('ROLLBACK');assert.deepEqual(counts(s),[0,0,0,0])}finally{s.close()}
 s=setup();try{s.exec(p.dropWriter);s.exec('BEGIN');write(s);assert.deepEqual(counts(s),[1,0,0,0]);if(reverse)assert.throws(()=>s.exec('COMMIT'),/FOREIGN KEY/);s.exec('ROLLBACK');assert.deepEqual(counts(s),[0,0,0,0])}finally{s.close()}
});

test('approved cancellation enum migration matches exact reviewed Git blob and only widens the pinned parent',()=>{
 const ddl=readFileSync(new URL('../migrations/'+renewalCancelMigrationName,import.meta.url));
 assert.equal(ddl.length,5535);
 assert.equal(createHash('sha1').update('blob '+ddl.length+'\0').update(ddl).digest('hex'),'e640cb39b9e88642518345dd0615e71445dba0ba');
 const previous=emptyReceiptParentReview[4];
 const oldPin=emptyReceiptParentReview[1].match(/name='player_contract_clock_operations' AND sql=('CREATE TABLE player_contract_clock_operations [\s\S]*?')\) AND EXISTS/);
 assert.ok(oldPin);
 const guard=emptyReceiptParentReview[1].replace(oldPin[1],"'"+previous.replaceAll("'","''")+"'");
 const next=previous.replace("'renewal','transfer'","'renewal','renewal_cancel','transfer'");
 assert.notEqual(next,previous);
 assert.equal(ddl.toString('utf8'),[emptyReceiptParentReview[0],guard,...emptyReceiptParentReview.slice(2,4),next,...emptyReceiptParentReview.slice(5)].join(';\n\n')+';\n');
});
