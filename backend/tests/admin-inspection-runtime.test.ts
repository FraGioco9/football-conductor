import {beforeAll,expect,it} from 'vitest';
import {env} from 'cloudflare:workers';
import {applyD1Migrations} from 'cloudflare:test';
import type {Database} from '../src/database.ts';
import {economicAssert,provisionClubAccounts} from '../src/economic-ledger.ts';
import {projectCcEconomySummary,projectCcEconomyPeriods,projectCcEconomyReconciliation,projectCcEconomyClubs,projectCcEconomyLedger} from '../src/cc-read-projection.mjs';
import {parseResetScopes,previewAdminReset,readAdminEconomySummary,readAdminEconomyReconciliation,readAdminEconomyPeriods,parseEconomySummaryQuery,selectNextEconomyPayday,parseEconomyMonitoringSeason,parseEconomyPage,readAdminEconomyClubs,readAdminEconomyLedger} from '../src/admin-inspection.ts';
const binding=env as any,db=binding.DB as Database;
const access=()=>[economicAssert(db,'SELECT 1')]; // trusted isolated fixture only
beforeAll(async()=>{await applyD1Migrations(db,binding.TEST_MIGRATIONS)});
it('validates exact reset scope and never executes a reset',async()=>{
 expect(parseResetScopes({scopes:['economy','sporting']})).toEqual(['sporting','economy']);
 for(const input of [{scopes:[]},{scopes:['sporting','sporting']},{scopes:['unknown']},{scopes:['sporting'],execute:true}])expect(()=>parseResetScopes(input)).toThrow();
 const before=await db.prepare('SELECT * FROM world_state').first();
 const preview=await previewAdminReset(db,access(),['sporting','players','contracts','economy']);
 expect(preview.executable).toBe(false);
 // #777: this inventory is contract-only even before 0041 is applied.
 // The same test runs on the full migration set after synchronization with #800.
 expect(preview.counts).not.toHaveProperty('player_club_affiliations');
 expect(preview.counts).toMatchObject({generated_players:0,player_signed_contracts:0});
 expect(preview.blockers).toContain('preview_only');
 expect(preview.blockers).toContain('economic_history_protected');
 expect(await db.prepare('SELECT * FROM world_state').first()).toEqual(before);
 await expect(previewAdminReset(db,[],['sporting'])).rejects.toMatchObject({status:403});
});
it('distinguishes missing accounts from provisioned zero and never activates finance',async()=>{
 const empty=await readAdminEconomySummary(db,access());
 expect(empty.status).toBe('uninitialized');
 expect(empty.nextPayday).toBeNull();
 expect(empty.genesis).toMatchObject({status:'uninitialized',fundedClubs:null,issuedBaseCc:null});
 expect(empty.rewards.rows).toHaveLength(4);
 expect(empty.rewards.rows.every(x=>x.creditedBaseCc===null&&x.status==='uninitialized')).toBe(true);
 expect(empty.rewards.rows.reduce((sum,x)=>sum+Number(x.forecastBaseCc),0)).toBe(4800000);
 expect(empty.payroll.rows.every(x=>x.earnedBaseCc===null&&x.paidBaseCc===null&&x.humanPaidBaseCc===null&&x.aiPaidBaseCc===null&&x.arrearsBaseCc===null)).toBe(true);
 expect(empty.checkpoint).toMatch(/^[a-f0-9]{64}$/);
 expect(empty.domainCheckpoint).toMatch(/^[a-f0-9]{64}$/);
 expect(empty.accounts.find(a=>a.kind==='CLUB_TREASURY')?.balanceBaseCc).toBeNull();
 const missing=await readAdminEconomyClubs(db,access(),parseEconomyPage(new URLSearchParams('country=IT&status=uninitialized'),'clubs'));
 expect(missing.total).toBe(40);
 expect(missing.rows.every(r=>r.status==='uninitialized'&&r.balanceBaseCc===null)).toBe(true);
 const noReady=await readAdminEconomyClubs(db,access(),parseEconomyPage(new URLSearchParams('status=ready'),'clubs'));
 expect(noReady).toMatchObject({total:0,pages:1,rows:[]});
 await provisionClubAccounts(db,1770000000,access());
 const provisioned=await readAdminEconomySummary(db,access());
 expect(provisioned.accounts.find(a=>a.kind==='CLUB_TREASURY')).toMatchObject({count:320,balanceBaseCc:'0'});
 expect(provisioned.status).toBe('uninitialized');
 expect(provisioned.checkpoint).not.toBe(empty.checkpoint);
 const check=await readAdminEconomyReconciliation(db,access());
 expect(check.status).toBe('uninitialized');
 expect(check.checkpoint).toBe(provisioned.checkpoint);
 expect(check.domainCheckpoint).toBe(provisioned.domainCheckpoint);
 expect(check.report.ok).toBe(true);
 expect(await db.prepare('SELECT * FROM economic_control').first()).toBeNull();
 await expect(readAdminEconomySummary(db,[])).rejects.toMatchObject({status:403});
});
it('reports the real 0039 generation blocker even when posting is frozen',async()=>{
 await db.prepare('INSERT INTO economic_policy_versions VALUES(?,?,?,?,?,?,?)').bind('synthetic-inspection',1770000000,'fixture',2400000,3000000,'{}','{}').run();
 await db.prepare('INSERT INTO economic_control VALUES(1,?,0)').bind('synthetic-inspection').run();
 const before=await db.prepare('SELECT * FROM economic_control').first();
 expect((await previewAdminReset(db,access(),['sporting'])).blockers).toContain('economic_generation_guard');
 const summary=await readAdminEconomySummary(db,access());
 expect(summary.status).toBe('frozen');
 expect(summary.payroll.rows.every(x=>x.status==='not_scheduled'&&x.sealedClubs===null&&x.completedClubs===null)).toBe(true);
 expect(summary.genesis.status).toBe('unavailable');
 expect(summary.rewards.rows.every(x=>x.creditedBaseCc===null)).toBe(true);
 await readAdminEconomyReconciliation(db,access());
 expect(await db.prepare('SELECT * FROM economic_control').first()).toEqual(before);
});

it('paginates the canonical club catalogue and redacted ledger, rejects unsafe or stale pagination',async()=>{
 const first=await readAdminEconomyClubs(db,access(),parseEconomyPage(new URLSearchParams(),'clubs'));
 expect(first.rows).toHaveLength(50);expect(first.pages).toBe(7);
 expect(first.checkpoint).toBe((await readAdminEconomySummary(db,access())).checkpoint);
 const last=await readAdminEconomyClubs(db,access(),parseEconomyPage(new URLSearchParams({page:'7',checkpoint:first.checkpoint}),'clubs'));
 expect(last.rows).toHaveLength(20);
 const ready=await readAdminEconomyClubs(db,access(),parseEconomyPage(new URLSearchParams({country:'IT',status:'ready',checkpoint:first.checkpoint}),'clubs'));
 expect(ready.total).toBe(40);
 expect(ready.rows.every(r=>r.clubKey.startsWith('IT-')&&r.status==='ready')).toBe(true);
 const single=await readAdminEconomyClubs(db,access(),parseEconomyPage(new URLSearchParams('club=IT-1'),'clubs'));
 expect(single.rows.map(r=>r.clubKey)).toEqual(['IT-1']);
 for(const q of ['country=XX','club=IT-999','status=unknown','club=IT-1&club=IT-2','page=0'])expect(()=>parseEconomyPage(new URLSearchParams(q),'clubs')).toThrow();
 for(const q of ['season=-1','day=57','purpose=unknown','accountKind=private','reversal=unknown','from=2026-02-30','from=2026-03-01&to=2026-02-28','day=1&day=2'])expect(()=>parseEconomyPage(new URLSearchParams(q),'ledger')).toThrow();
 expect(()=>parseEconomyPage(new URLSearchParams({page:'2'}),'clubs')).toThrow();
 await expect(readAdminEconomyClubs(db,access(),parseEconomyPage(new URLSearchParams({page:'2',checkpoint:'0'.repeat(64)}),'clubs'))).rejects.toMatchObject({status:409});
 const ledger=await readAdminEconomyLedger(db,access(),parseEconomyPage(new URLSearchParams(),'ledger'));
 expect(ledger.rows).toEqual([]);expect(ledger.nextCursor).toBeNull();
 expect(ledger.checkpoint).toBe(first.checkpoint);
});


it('scales canonical accounting projections to CC, retaining proof and null semantics',async()=>{
 const original=await readAdminEconomySummary(db,access()),before=JSON.stringify(original);
 const modern=projectCcEconomySummary(original) as any;
 expect(modern.ccDenomination).toBe('cc-denomination-v2');
 expect(modern.world).toEqual(original.world);
 expect(modern.transactionCount).toBe(original.transactionCount);
 expect(modern.policyVersion).toBe(original.policyVersion);
 expect(modern.rewards.version).toBe(original.rewards.version);
 expect(modern.rewards.rows.map((x:any)=>x.forecastCc)).toEqual(['676800000','1723200000','676800000','1723200000']);
 expect(modern.rewards.rows.every((x:any)=>x.creditedCc===null)).toBe(true);
 expect(modern.payroll.rows.every((x:any)=>x.earnedCc===null&&x.paidCc===null&&x.humanPaidCc===null&&x.aiPaidCc===null&&x.arrearsCc===null)).toBe(true);
 expect(modern.checkpoint).toBe(original.checkpoint);
 expect(modern.domainCheckpoint).toBe(original.domainCheckpoint);
 expect(modern.accounts.find((a:any)=>a.kind==='CLUB_TREASURY')).toMatchObject({count:320,balanceCc:'0'});
 expect(JSON.stringify(original)).toBe(before);
 const reconciliation=await readAdminEconomyReconciliation(db,access());
 expect(reconciliation.checkpoint).toBe(original.checkpoint);
 expect(reconciliation.domainCheckpoint).toBe(original.domainCheckpoint);
 const decimal=(value:string|null)=>value===null?null:String(Number(value)*1000);
 const {stockBaseCc,netIssuedBaseCc,...proof}=reconciliation.report;
 expect(projectCcEconomyReconciliation(reconciliation)).toEqual({...reconciliation,ccDenomination:'cc-denomination-v2',report:{...proof,stockCc:decimal(stockBaseCc),netIssuedCc:decimal(netIssuedBaseCc)}});
 const clubs=await readAdminEconomyClubs(db,access(),parseEconomyPage(new URLSearchParams(),'clubs'));
 expect(projectCcEconomyClubs(clubs)).toEqual({...clubs,ccDenomination:'cc-denomination-v2',rows:clubs.rows.map(({balanceBaseCc,heldBaseCc,availableBaseCc,...x})=>({...x,balanceCc:decimal(balanceBaseCc),heldCc:decimal(heldBaseCc),availableCc:decimal(availableBaseCc)}))});
 const ledger=await readAdminEconomyLedger(db,access(),parseEconomyPage(new URLSearchParams(),'ledger'));
 expect(projectCcEconomyLedger(ledger)).toEqual({...ledger,ccDenomination:'cc-denomination-v2'});
 const projected=projectCcEconomySummary({...original,accounts:[{kind:'ISSUANCE_CONTROL',count:1,balanceBaseCc:'-4320000',heldBaseCc:'0',availableBaseCc:'-4320000'}],
  genesis:{...original.genesis,plannedBaseCc:'4320000',issuedBaseCc:'2400000',clubCapitalBaseCc:'1920000',plannedFreeReserveBaseCc:'0'},
  payroll:{...original.payroll,rows:original.payroll.rows.map(x=>({...x,earnedBaseCc:'374604',paidBaseCc:'374604',humanPaidBaseCc:'100000',aiPaidBaseCc:'274604',outstandingBaseCc:'0',pendingBaseCc:'0',arrearsBaseCc:'0'}))}}) as any;
 expect(projected.accounts[0].balanceCc).toBe('-4320000000');
 expect(projected.genesis).toMatchObject({plannedCc:'4320000000',issuedCc:'2400000000',clubCapitalCc:'1920000000',plannedFreeReserveCc:'0'});
 expect(projected.payroll.rows[0]).toMatchObject({earnedCc:'374604000',paidCc:'374604000',humanPaidCc:'100000000',aiPaidCc:'274604000',outstandingCc:'0'});
 expect(BigInt(projected.payroll.rows[0].humanPaidCc)+BigInt(projected.payroll.rows[0].aiPaidCc)).toBe(BigInt(projected.payroll.rows[0].paidCc));
 expect(projected.payroll.rows[0]).not.toHaveProperty('humanPaidBaseCc');
 expect(projected.payroll.rows[0]).not.toHaveProperty('aiPaidBaseCc');
 expect(projectCcEconomyLedger({rows:[{amountBaseCc:'1000000000000'}]})).toEqual({rows:[{amountCc:'1000000000000000'}],ccDenomination:'cc-denomination-v2'});
 for(const invalid of ['NaN','1.5','01','-0','9007199254740991','1e3','Infinity'])expect(()=>projectCcEconomyLedger({rows:[{amountBaseCc:invalid}]})).toThrow();
 expect(projectCcEconomyLedger({rows:[{amountBaseCc:null}]})).toEqual({rows:[{amountCc:null}],ccDenomination:'cc-denomination-v2'});
 expect(await readAdminEconomySummary(db,access())).toEqual(original);
});

it('future monitoring is a bounded window, with explicit historical navigation and no future reads',async()=>{
 const before=await db.prepare('SELECT * FROM world_state').first();
 // Synthetic read-only monitor fixture; no actual Season 50 activation.
 await db.prepare("UPDATE world_state SET season_number=50,day=28,phase='active' WHERE id=1").run();
 const latest=await readAdminEconomySummary(db,access());
 expect(latest.rewards.rows.map(r=>[r.season,r.day])).toEqual([[49,28],[49,56],[50,28],[50,56]]);
 expect(latest.payroll.rows.map(r=>r.season)).toEqual([49,49,50,50]);
 const earlier=await readAdminEconomySummary(db,access(),parseEconomyMonitoringSeason(new URLSearchParams('season=3')));
 expect(earlier.rewards.rows.map(r=>r.season)).toEqual([3,3,4,4]);
 expect(earlier.rewards.rows.every(r=>r.creditedBaseCc===null)).toBe(true);
 const slice=await readAdminEconomyPeriods(db,access(),3);
 expect(slice).toEqual({world:earlier.world,checkpoint:earlier.checkpoint,domainCheckpoint:earlier.domainCheckpoint,rewards:earlier.rewards,payroll:earlier.payroll});
 const projected=projectCcEconomyPeriods(slice) as any;
 expect(projected).not.toHaveProperty('accounts');
 expect(projected).not.toHaveProperty('genesis');
 expect(projected.payroll).toEqual((projectCcEconomySummary(earlier) as any).payroll);
 expect(parseEconomySummaryQuery(new URLSearchParams('view=periods&season=3'))).toEqual({season:3,periodsOnly:true});
 for(const q of ['view=periods','view=bad&season=3','view=periods&view=periods&season=3'])expect(()=>parseEconomySummaryQuery(new URLSearchParams(q))).toThrow();
 await expect(readAdminEconomyPeriods(db,[],3)).rejects.toMatchObject({status:403});
 await expect(readAdminEconomyPeriods(db,access(),50)).rejects.toMatchObject({code:'invalid_economy_query'});
 await expect(readAdminEconomySummary(db,access(),50)).rejects.toMatchObject({code:'invalid_economy_query'});
 for(const q of ['season=0','season=1&season=2','season=1e2','other=1'])expect(()=>parseEconomyMonitoringSeason(new URLSearchParams(q))).toThrow();
 expect(await db.prepare('SELECT COUNT(*) AS n FROM economic_transactions').first()).toEqual({n:0});
 expect(before).not.toBeNull();
});

it('uses only persisted canonical reward enrollment for the next payday',async()=>{
 const world=(await readAdminEconomySummary(db,access())).world;
 const active={...world,seasonNumber:1,day:10,phase:'active' as const};
 const events=[28,56].map(day=>({season:1,day,event_id:'rewards:'+day,scope:'rewards-'+day,event_order:7000,status:'scheduled',completed_clubs:0}));
 expect(selectNextEconomyPayday(active,[])).toBeNull();
 expect(selectNextEconomyPayday(active,events.slice(0,1))).toBeNull();
 expect(selectNextEconomyPayday(active,events)).toEqual({season:1,day:28,status:'scheduled'});
 expect(selectNextEconomyPayday({...active,day:28},events)).toMatchObject({status:'settlement_pending'});
 const paid=[{...events[0],status:'completed',completed_clubs:319},events[1]];
 expect(selectNextEconomyPayday({...active,day:28},paid)).toMatchObject({day:28,status:'payroll_pending'});
 expect(selectNextEconomyPayday({...active,day:29},paid)).toMatchObject({day:28,status:'overdue'});
 expect(selectNextEconomyPayday({...active,day:29},[{...paid[0],completed_clubs:320},paid[1]])).toMatchObject({day:56,status:'scheduled'});
 expect(selectNextEconomyPayday({...active,seasonNumber:0,day:0,phase:'unstarted'},events)).toBeNull();
 expect(selectNextEconomyPayday({...active,day:56,phase:'closed'},events)).toBeNull();
});
