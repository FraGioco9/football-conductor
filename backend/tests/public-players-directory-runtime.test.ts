import assert from 'node:assert/strict';
import {test} from 'vitest';
import worker from '../src/index.ts';
import type {Env} from '../src/index.ts';
import {env} from 'cloudflare:workers';
import {applyD1Migrations} from 'cloudflare:test';
import {marketValueIndexVersion,refreshMarketValueIndexBatch,marketValueIndexReadiness,marketValueIndexWrite,marketValueIndexUpdate} from '../src/player-market-value-index.ts';
import {readPublicPlayer,readPublicPlayers} from '../src/public-players-read.ts';
import {projectCcPlayers} from '../src/cc-read-projection.mjs';
import {readPublicClubRoster} from '../src/public-club-roster-read.ts';
import {calculatePlayerMarketValueBaseCc,MARKET_VALUE_CONFIG} from '../src/player-market-value.mjs';
import {FORECAST_EXPOSURES} from '../src/player-market-value-forecast-data.mjs';
import {parsePublicPlayerQuery,isAllowedPublicPlayersPath} from '../src/public-players-filters.mjs';
import {PUBLIC_FOOTBALLER_ATTRIBUTE_KEYS} from '../src/footballer-public-projection.ts';
import type {Database} from '../src/database.ts';
import {seedUnifiedAdminHttp} from './fixtures/unified-admin-http.ts';
import {measureApiResponse} from './fixtures/api-response-evidence.ts';

const generation='550e8400-e29b-41d4-a716-446655440000';
const attrs=Object.fromEntries(PUBLIC_FOOTBALLER_ATTRIBUTE_KEYS.map((key,i)=>[key,i+1]));
const stored={first_name:'Andrea',last_name:'Rossi',nationality:'ITA',secondary_nationality:'FRA',
 age:18,initial_age:16,career_status:'active',height_cm:180,preferred_foot:'right',primary_position:'CM',
 secondary_positions:['DM'],attributes:attrs,development_aptitude:99,seed:'never-expose'};
function mockDb(clubKey:string|null=null,summary:Record<string,unknown>={}){
 const calls:{sql:string;params:unknown[]}[]=[];
 let batches=0;
 const db={prepare(sql:string){
  const statement=(params:unknown[])=>({
   bind(...values:unknown[]){return statement(values)},
   async first(){
    calls.push({sql,params});
    if(sql.includes('FROM world_state'))return {schema_version:1,generation,revision:0,season_number:0,day:0,phase:'unstarted'};
    if(sql.includes('COUNT(*)'))return {n:1};
    return null;
   },
   async all(){
    calls.push({sql,params});
    if(sql.includes('COUNT(*)'))return {results:[{n:1}],meta:{changes:0}};
    return {results:[{id:42,payload_json:JSON.stringify(stored),club_key:clubKey,...summary}],meta:{changes:0}};
   },
   async run(){return {results:[],meta:{changes:0}}}
  });
  return statement([]);
 },async batch(statements:Array<{all:()=>Promise<unknown>}>){
  batches++;return Promise.all(statements.map(statement=>statement.all()));
 }} as unknown as Database;
 return {db,calls,batches:()=>batches};
}
test('public page uses persisted numeric IDs, includes approved JSON and excludes internals',async()=>{
 const {db}=mockDb();
 const result=await readPublicPlayers(db,1);
 assert.equal(result.count,1);
 assert.equal(result.pageSize,50);
 assert.equal(result.players.length,1);
 const player=result.players[0];
 assert.equal(player.id,42);
 assert.equal(player.first_name,'Andrea');
 assert.equal(player.last_name,'Rossi');
 assert.equal(player.secondary_nationality,'FRA');
 assert.deepEqual(player.attributes,attrs);
 assert.deepEqual(Object.keys(player.attributes),PUBLIC_FOOTBALLER_ATTRIBUTE_KEYS);
 assert.doesNotMatch(JSON.stringify(player),/initial_age|development_aptitude|seed|preview_id|known_as/);
});

test('public directory exposes verified current club identity on the same paginated query',async()=>{
 const free=await readPublicPlayers(mockDb(null).db,1);
 assert.equal(free.players[0].clubKey,null);
 assert.equal(free.players[0].clubName,null);
 const {db,calls}=mockDb('IT-1');
 const assigned=await readPublicPlayers(db,1);
 assert.equal(assigned.players[0].clubKey,'IT-1');
 assert.ok(typeof assigned.players[0].clubName==='string'&&assigned.players[0].clubName.length>0);
 assert.doesNotMatch(JSON.stringify(assigned.players[0]),/salary|expiry|contract_id|development_aptitude/);
 const page=calls.find(c=>c.sql.includes('LIMIT ? OFFSET ?'))!;
 assert.match(page.sql,/SELECT p\.id,p\.payload_json,a\.club_key FROM generated_players p LEFT JOIN \(\s*SELECT c\.player_id,c\.club_key,c\.id AS contract_id\s+FROM player_signed_contracts/);
 assert.doesNotMatch(page.sql,/player_club_affiliations/);
 assert.deepEqual(page.params,[50,0]);
 await assert.rejects(readPublicPlayers(mockDb('BAD-99').db,1),/players_unavailable/);
});

test('public directory count and pagination include persisted players independent of world generation',async()=>{
 const {db,calls}=mockDb();
 await readPublicPlayers(db,1);
 const count=calls.find(x=>x.sql.includes('COUNT(*)'))!;
 const page=calls.find(x=>x.sql.includes('ORDER BY id DESC'))!;
 assert.doesNotMatch(count.sql,/world_generation|WHERE/);
 // Only the derived contract relation is generation/active-status filtered, not the persisted player page.
 assert.match(page.sql,/w\.generation=c\.world_generation/);
 assert.match(page.sql,/json_extract\(g\.payload_json,'\$\.career_status'\)='active'/);
 assert.match(page.sql,/\) a ON a\.player_id=p\.id ORDER BY id DESC LIMIT \? OFFSET \?/);
 assert.doesNotMatch(count.sql,/json_extract/);
 assert.deepEqual(count.params,[]);
 assert.deepEqual(page.params,[50,0]);
});
test('public directory rejects invalid page numbers before database reads',async()=>{
 const {db,calls}=mockDb();
 for(const page of [0,-1,1.5,10000,Number.NaN]){
  await assert.rejects(readPublicPlayers(db,page),/invalid_public_request/);
 }
 assert.equal(calls.length,0);
});

test('shared filter parser rejects duplicates, unknown inputs, encoded values and inverted ages',()=>{
 const valid=parsePublicPlayerQuery('?position=ST&nationality=ITA&ageMin=18&ageMax=24&foot=left&offset=50');
 assert.deepEqual(valid,{page:2,filters:{nationality:['ITA'],position:['ST'],ageMin:18,ageMax:24,foot:'left'}});
 assert.deepEqual(parsePublicPlayerQuery('?nationality=ITA%2CFRA&nationalityScope=any&position=ST%2CRW&positionScope=any&heightMin=175&heightMax=195').filters,
  {nationality:['ITA','FRA'],nationalityScope:'any',position:['ST','RW'],positionScope:'any',heightMin:175,heightMax:195});
 assert.deepEqual(parsePublicPlayerQuery(''),{page:1,filters:{}});
 assert.deepEqual(parsePublicPlayerQuery('?name=Andrea').filters,{name:'Andrea'});
 for(const raw of ['?page=1','?page=2','?page=0','?page=01','?page=10000','?nationality=ZZZ','?nationality=ita','?position=CF',
  '?foot=ambidextrous','?ageMin=121','?ageMin=-1','?ageMin=01','?ageMin=22&ageMax=21','?ageMin=10&ageMin=20',
  '?view=overview','?page=1&page=2','?name=%25','?nationality=%49TA','?page=1&','?page=1#x',
  '?ageMax=21.5','?foot=right&foo=bar']){
  assert.throws(()=>parsePublicPlayerQuery(raw),/invalid_public_request/,raw);
  assert.equal(isAllowedPublicPlayersPath('/api/players'+raw),false,raw);
 }
 assert.deepEqual(parsePublicPlayerQuery('?sort=age&order=desc').filters,{sort:'age',order:'desc'});
 assert.deepEqual(parsePublicPlayerQuery('?sort=passing').filters,{sort:'passing',order:'desc'});
 for(const bad of ['?sort=unknown','?sort=name&order=down','?order=asc','?sort=name&sort=age','?sort=name%20']){
  assert.throws(()=>parsePublicPlayerQuery(bad),/invalid_public_request/,bad);
  assert.equal(isAllowedPublicPlayersPath('/api/players'+bad),false,bad);
 }
 assert.equal(isAllowedPublicPlayersPath('/api/players?foot=right&ageMin=0'),true);
 assert.deepEqual(parsePublicPlayerQuery('?foot=both').filters,{foot:'both'});
 assert.equal(isAllowedPublicPlayersPath('/api/players?foot=both'),true);
 assert.equal(isAllowedPublicPlayersPath('/api/players?offset=0'),true);
 assert.equal(isAllowedPublicPlayersPath('/api/players?page=1'),false);
 assert.equal(isAllowedPublicPlayersPath('/api/players/page/1'),false);
});
test('all filters are bound into COUNT and page queries before pagination, without leaking any private data',async()=>{
 const {db,calls}=mockDb();
 const filters=parsePublicPlayerQuery('?nationality=ITA&position=CM&ageMin=18&ageMax=30&foot=right').filters;
 const result=await readPublicPlayers(db,1,filters);
 assert.equal(result.count,1);
 const count=calls.find(x=>x.sql.includes('COUNT(*)'))!;
 const page=calls.find(x=>x.sql.includes('ORDER BY id DESC'))!;
 for(const token of ["'$.nationality'","'$.primary_position'","'$.age'","'$.preferred_foot'"]){
  assert.ok(count.sql.includes(token),token);assert.ok(page.sql.includes(token),token);
 }
 assert.deepEqual(count.params,['ITA','CM',18,30,'right']);
 assert.deepEqual(page.params,['ITA','CM',18,30,'right',50,0]);
 assert.match(page.sql,/ORDER BY id DESC LIMIT \? OFFSET \?/);
 assert.doesNotMatch(JSON.stringify(result.players),/initial_age|development_aptitude|seed/);
});


test('validated name search and sparse public attributes keep COUNT and page SQL parameterized',async()=>{
 const query=parsePublicPlayerQuery('?name=Andrea+Rossi&attributes=passing_70_x%2Cvision_x_90&ageMin=18');
 assert.deepEqual(query,{page:1,filters:{name:'Andrea Rossi',attributes:[{key:'passing',min:70},{key:'vision',max:90}],ageMin:18}});
 const {db,calls}=mockDb();
 await readPublicPlayers(db,1,query.filters);
 const count=calls.find(x=>x.sql.includes('COUNT(*)'))!;
 const page=calls.find(x=>x.sql.includes('ORDER BY id DESC'))!;
 for(const stmt of [count,page]){
  assert.match(stmt.sql,/json_extract\(payload_json,'\$\.attributes\.passing'\)>=\?/);
  assert.match(stmt.sql,/json_extract\(payload_json,'\$\.attributes\.vision'\)<=\?/);
  assert.match(stmt.sql,/LIKE \? ESCAPE/);
  assert.doesNotMatch(stmt.sql,/Andrea Rossi|passing_70_x/,'never interpolate player-supplied filters');
 }
 assert.deepEqual(count.params,['%Andrea Rossi%',70,90,18]);
 assert.deepEqual(page.params,['%Andrea Rossi%',70,90,18,50,0]);
 for(const bad of [
  '?name=%25','?name=%5F','?name=Andrea%20Rossi','?name=%20Andrea',
  '?attributes=passing_x_x','?attributes=passing_0_99','?attributes=passing_70_100',
  '?attributes=passing_90_70','?attributes=vision_20_x%2Cvision_80_x',
  '?attributes=unknown_20_x','?attributes=vision_x_50%2cpassing_50_x'
 ])assert.throws(()=>parsePublicPlayerQuery(bad),/invalid_public_request/,bad);
});


test('Players server-side sorting uses an allowlisted SQL expression with stable id tie breaks',async()=>{
 for(const [sort,order,path] of [
  ['age','desc',"'$.age'"],['name','asc',"'$.display_name'"],['positions','asc',"'$.primary_position'"],
  ['height','asc',"'$.height_cm'"],['foot','asc',"'$.preferred_foot'"],
  ['nationality','asc',"'$.nationality'"],['gk_positioning','desc',"'$.attributes.gk_positioning'"]
 ]){
  const {db,calls}=mockDb();
  const parsed=parsePublicPlayerQuery('?sort='+sort+'&order='+order);
  await readPublicPlayers(db,1,parsed.filters);
  const page=calls.find(c=>c.sql.includes('ORDER BY'))!;
  const count=calls.find(c=>c.sql.includes('COUNT(*)'))!;
  assert.ok(page.sql.includes(path),sort);
  assert.ok(page.sql.includes(' '+order.toUpperCase()+', id ASC LIMIT ? OFFSET ?'),sort);
  assert.doesNotMatch(page.sql,/ORDER BY \?/,'cannot parameterize SQL column identifiers');
  assert.deepEqual(count.params,[],sort+' does not change the number of records');
  assert.deepEqual(page.params,[50,0]);
 }
});


/** #532 acceptance: run the real public read against a deterministic, read-only
 * DB adapter. Vary the result cardinality without relying on remote D1 state.
 */
function mockSizedDirectory(size:number,changeGeneration=false){
 const calls:{sql:string;params:unknown[]}[]=[];
 let worldReads=0,batches=0;
 const statement=(sql:string,params:unknown[])=>({
  bind(...next:unknown[]){return statement(sql,next)},
  async first(){
   calls.push({sql,params});
   if(sql.includes('FROM world_state')){
    worldReads++;
    return {schema_version:1,
     generation:changeGeneration&&worldReads>1?'550e8400-e29b-41d4-a716-446655440001':generation,
     revision:0,season_number:0,day:0,phase:'unstarted'};
   }
   if(sql.includes('COUNT(*)'))return {n:size};
   return null;
  },
  async all(){
   calls.push({sql,params});
   if(sql.includes('COUNT(*)'))return {results:[{n:size}],meta:{changes:0}};
   const limit=Number(params[params.length-2]),offset=Number(params[params.length-1]);
   return {results:Array.from({length:Math.max(0,Math.min(limit,size-offset))},(_,i)=>({
    id:size-offset-i,payload_json:JSON.stringify(stored),club_key:null
   })),meta:{changes:0}};
  },
  async run(){return {results:[],meta:{changes:0}}}
 });
 const db={prepare(sql:string){return statement(sql,[])},
  async batch(statements:Array<{all:()=>Promise<unknown>}>){
   batches++;return Promise.all(statements.map(s=>s.all()));
  }} as unknown as Database;
 return {db,calls,batches:()=>batches};
}

test('#532 directory returns correct 0/1/50/51 cardinalities and page boundaries',async()=>{
 for(const count of [0,1,50,51]){
  const {db,calls,batches}=mockSizedDirectory(count);
  const first=await readPublicPlayers(db,1);
  const second=await readPublicPlayers(db,2);
  assert.equal(batches(),1,'first page count and data share one D1 batch; later pages stay sequential');
  assert.equal(first.count,count);
  assert.equal(first.page,1);
  assert.equal(first.pageSize,50);
  assert.equal(first.totalPages,Math.max(1,Math.ceil(count/50)));
  assert.equal(first.players.length,Math.min(50,count));
  assert.equal(second.page,2);
  assert.equal(second.players.length,Math.max(0,count-50));
  assert.equal(new Set(first.players.concat(second.players).map(p=>p.id)).size,count);
  assert.equal(first.players[0]?.id,count||undefined);
  const pageReads=calls.filter(call=>call.sql.includes('LIMIT ? OFFSET ?'));
  assert.equal(pageReads.length,count===51?2:1,'avoid fetching beyond the final page');
  assert.equal(Number(pageReads[0].params.at(-1)),0);
  if(count===51)assert.equal(Number(pageReads[1].params.at(-1)),50);
  assert.equal(calls.filter(call=>call.sql.includes('COUNT(*)')).length,2,
   'each request currently recomputes COUNT(*); profile this before optimizing');
 }
});

test('#532 directory rejects a world-generation transition between count and read',async()=>{
 const {db,calls}=mockSizedDirectory(51,true);
 await assert.rejects(readPublicPlayers(db,1),/stale_world/);
 assert.equal(calls.filter(call=>call.sql.includes('FROM world_state')).length,2);
});


test('#734 Players first page batches COUNT and rows while preserving before/after world reads',async()=>{
 const {db,calls,batches}=mockDb('IT-1');
 const result=await readPublicPlayers(db,1);
 assert.equal(batches(),1);
 assert.equal(result.count,1);assert.equal(result.players.length,1);
 assert.equal(result.players[0].clubKey,'IT-1');
 assert.deepEqual(calls.map(x=>x.sql.includes('FROM world_state')?'world':
  x.sql.includes('FROM sqlite_schema')?'publication-schema':x.sql.includes('COUNT(*)')?'count':'page'),['world','publication-schema','count','page','publication-schema','world']);
});

test('#734 Players paginated reads still recount and skip expired pages',async()=>{
 const {db,calls,batches}=mockSizedDirectory(51);
 const second=await readPublicPlayers(db,2);
 assert.equal(batches(),0);
 assert.equal(second.count,51);assert.deepEqual(second.players.map(p=>p.id),[1]);
 const expired=await readPublicPlayers(db,3);
 assert.equal(expired.count,51);assert.deepEqual(expired.players,[]);
 assert.equal(calls.filter(x=>x.sql.includes('COUNT(*)')).length,2);
 assert.equal(calls.filter(x=>x.sql.includes('LIMIT ? OFFSET ?')).length,1);
});

test('#734 Players malformed D1 batch results never publish a false empty directory',async()=>{
 const {db}=mockDb();
 db.batch=async()=>[{results:[],meta:{changes:0}},{results:[],meta:{changes:0}}];
 await assert.rejects(readPublicPlayers(db,1),/players_unavailable/);
});

test('market value query allows inclusive integer bounds and global sort',()=>{
 assert.deepEqual(parsePublicPlayerQuery('?valueMin=0&valueMax=1200&sort=market_value_cc&offset=50'),{page:2,filters:{sort:'market_value_cc',order:'desc',valueMin:0,valueMax:1200}});
 for(const raw of ['?valueMin=-1','?valueMin=1.2','?valueMin=01','?valueMax=9007199254740992','?valueMin=2&valueMax=1'])assert.throws(()=>parsePublicPlayerQuery(raw),/invalid_public_request/);
});
test('#763 indexed valuation: actual local D1 global ordering, range, parity and invalidation',async()=>{
 const bindings=env as unknown as {DB:Database;TEST_MIGRATIONS:Parameters<typeof applyD1Migrations>[1]};
 const db=bindings.DB;
 await applyD1Migrations(db as Parameters<typeof applyD1Migrations>[0],bindings.TEST_MIGRATIONS);
 const world=(await db.prepare('SELECT generation FROM world_state WHERE id=1').first<{generation:string}>())!;
 const batch=crypto.randomUUID(),now=1800000000,version=await marketValueIndexVersion();
 const input=Array.from({length:103},(_,i)=>({...stored,age:i===101?40:24,career_status:i===102?'retired':'active',
  attributes:Object.fromEntries(PUBLIC_FOOTBALLER_ATTRIBUTE_KEYS.map(k=>[k,30+(i%9)*7]))}));
 await db.prepare("INSERT INTO player_generation_drafts(id,world_generation,season_number,account_id,options_json,candidates_json,count,seed,status,created_at,expires_at,committed_at) VALUES(?,?,0,'fixture','{}','[]',?,'fixture','committed',?,?,?)").bind(batch,world.generation,input.length,now,now+3600,now).run();
 try{
  await db.prepare('INSERT INTO generated_players(batch_id,world_generation,entry_season,payload_json,created_at) SELECT ?,?,0,j.value,? FROM json_each(?) j').bind(batch,world.generation,now,JSON.stringify(input)).run();
  const rows=(await db.prepare('SELECT id,payload_json FROM generated_players WHERE batch_id=? ORDER BY id').bind(batch).all<{id:number;payload_json:string}>()).results;
  const expected=rows.map(row=>({id:row.id,value:calculatePlayerMarketValueBaseCc(JSON.parse(row.payload_json))}));
  const id=rows[0].id;
  await assert.rejects(readPublicPlayers(db,1,{sort:'market_value_cc'}),/players_unavailable/);
  assert.equal((await refreshMarketValueIndexBatch(db)).updated,103);
  assert.equal((await refreshMarketValueIndexBatch(db)).ready,true);
  const sorted=(order:string)=>[...expected].sort((a,b)=>a.value===null||b.value===null?a.value===b.value?a.id-b.id:a.value===null?1:-1:(order==='asc'?a.value-b.value:b.value-a.value)||a.id-b.id);
  for(const order of ['desc','asc'] as const){
   const pages=await Promise.all([1,2,3].map(page=>readPublicPlayers(db,page,{sort:'market_value_cc',order})));
   assert.deepEqual(pages.map(p=>p.players.length),[50,50,3]);
   assert.deepEqual(pages.flatMap(p=>p.players.map(x=>x.id)),sorted(order).map(x=>x.id));
   assert.ok(pages.every(p=>p.count===103&&p.totalPages===3));
   assert.equal(pages[2].players.at(-1)?.marketValueBaseCc,null);
  }
  const zero=await readPublicPlayers(db,1,{valueMin:0,valueMax:0});
  assert.deepEqual(zero.players.map(p=>p.id),[rows[102].id]);
  const bound=expected[10].value!;
  const exact=await readPublicPlayers(db,1,{valueMin:bound,valueMax:bound,position:['CM'],sort:'market_value_cc'});
  assert.equal(exact.count,expected.filter(p=>p.value===bound).length);
  assert.ok(exact.players.every(p=>p.marketValueBaseCc===bound));
  const call=async(path:string)=>{
   const response=await worker.fetch(new Request('https://example.invalid'+path),{DB:db} as Env);
   assert.equal(response.status,200,path);
   return await response.json() as {count:number;players:{id:number;market_value_cc:number|null}[];ccDenomination:string};
  };
  for(const order of ['desc','asc'] as const){
   for(const offset of [0,50,100]){
    const canonical=await readPublicPlayers(db,offset/50+1,{sort:'market_value_cc',order});
    const cc=await call('/api/players?sort=market_value_cc&order='+order+'&offset='+offset);
    assert.equal(cc.ccDenomination,'cc-denomination-v2');
    assert.equal(cc.count,canonical.count);
    assert.deepEqual(cc.players,canonical.players.map(({marketValueBaseCc,...rest})=>({...rest,market_value_cc:marketValueBaseCc===null?null:marketValueBaseCc*1000})));
   }
  }
  for(const query of ['?denomination=cc2','?denomination=arc2','?sort=market_value_arc','?denomination=cc2&denomination=arc2']){
   assert.equal((await worker.fetch(new Request('https://example.invalid/api/players'+query),{DB:db} as Env)).status,422);
  }
  const converted=await call('/api/players?valueMin='+bound*1000+'&valueMax='+bound*1000+'&position=CM&sort=market_value_cc');
  assert.equal(converted.count,exact.count);
  assert.deepEqual(converted.players,exact.players.map(({marketValueBaseCc,...x})=>({...x,market_value_cc:bound*1000})));
  const gap=await call('/api/players?valueMin=1&valueMax=999');
  assert.equal(gap.count,0);assert.deepEqual(gap.players,[]);
  const detailResponse=await worker.fetch(new Request('https://example.invalid/api/players/'+id),{DB:db} as Env);
  assert.equal(detailResponse.status,200);
  assert.equal(detailResponse.headers.get('X-FC-CC-Denomination'),'cc-denomination-v2');
  assert.equal(detailResponse.headers.get('X-FA-CC-Denomination'),null);
  assert.equal(detailResponse.headers.get('X-FA-ARC-Denomination'),null);
  const httpDetail=await detailResponse.json() as {player:{market_value_cc:number}};
  assert.deepEqual(Object.keys(httpDetail).sort(),['contract','player']);
  assert.equal(httpDetail.player.market_value_cc,expected[0].value!*1000);
  assert.equal(Object.hasOwn(httpDetail.player,'marketValueBaseCc'),false);
  assert.equal(Object.hasOwn(httpDetail.player,'market_value_arc'),false);
  const explicit=await worker.fetch(new Request('https://example.invalid/api/players/'+id+'?denomination=cc2'),{DB:db} as Env);
  assert.equal(explicit.status,422);
  assert.equal((await worker.fetch(new Request('https://example.invalid/api/players/'+id+'?denomination=arc2'),{DB:db} as Env)).status,422);
  const empty=await readPublicPlayers(db,4,{sort:'market_value_cc'});
  assert.deepEqual(empty.players,[]);
  const detail=await readPublicPlayer(db,id),roster=await readPublicClubRoster(db,'IT-1');
  assert.equal(detail.player.clubKey,null,'unsigned player has no club');
  assert.equal(roster.count,0,'unsigned player is not a roster member');
  assert.equal(detail.player.marketValueBaseCc,expected[0].value);
  assert.equal((await marketValueIndexReadiness(db,version).first<{ready:number}>())?.ready,1,'contract-free reads do not invalidate value');
  await db.prepare("UPDATE generated_players SET payload_json=json_set(payload_json,'$.retirement_seed','private','$.retirement_age',37,'$.development_aptitude',42) WHERE id=?").bind(id).run();
  assert.equal((await marketValueIndexReadiness(db,version).first<{ready:number}>())?.ready,1,'hidden fields do not invalidate value');
  const fingerprint=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([MARKET_VALUE_CONFIG,FORECAST_EXPOSURES])));
 assert.equal(version,'market-value-index-v1:'+Array.from(new Uint8Array(fingerprint),n=>n.toString(16).padStart(2,'0')).join(''));
 const prior=marketValueIndexUpdate(id,0,version,JSON.parse(rows[0].payload_json));
  await db.prepare("UPDATE generated_players SET payload_json=json_set(payload_json,'$.age',33) WHERE id=?").bind(id).run();
  assert.equal((await marketValueIndexWrite(db,version,[prior]).run()).meta.changes,0,'stale revision cannot resurrect a value');
  await assert.rejects(readPublicPlayers(db,1,{valueMin:0}),/players_unavailable/);
  assert.equal((await refreshMarketValueIndexBatch(db)).updated,1);
  assert.equal((await refreshMarketValueIndexBatch(db)).ready,true);
  // Each public sporting input must independently invalidate the cache.
  for(const [path,value] of [['career_status','"retired"'],['primary_position','"RW"'],['secondary_positions','["LW"]'],['attributes.passing','99']]){
   const old=(await db.prepare('SELECT input_revision FROM player_market_values WHERE player_id=?').bind(id).first<{input_revision:number}>())!;
   await db.prepare('UPDATE generated_players SET payload_json=json_set(payload_json,?,json(?)) WHERE id=?').bind('$.'+path,value,id).run();
   const pending=await db.prepare('SELECT input_revision,config_version,market_value_cc FROM player_market_values WHERE player_id=?').bind(id).first();
   assert.deepEqual(pending,{input_revision:old.input_revision+1,config_version:null,market_value_cc:null});
   await assert.rejects(readPublicPlayers(db,1,{sort:'market_value_cc'}),/players_unavailable/);
   assert.equal((await refreshMarketValueIndexBatch(db)).updated,1);
   assert.equal((await refreshMarketValueIndexBatch(db)).ready,true);
   const fresh=await readPublicPlayer(db,id);
   assert.equal(fresh.player.marketValueBaseCc,0,'retired remains true zero');
  }
  await db.prepare("UPDATE player_market_values SET config_version='old-config' WHERE player_id=?").bind(id).run();
  await assert.rejects(readPublicPlayers(db,1,{sort:'market_value_cc'}),/players_unavailable/);
  assert.equal((await refreshMarketValueIndexBatch(db)).updated,1);
  assert.equal((await refreshMarketValueIndexBatch(db)).ready,true);
  for(const [order,index] of [['ASC','asc'],['DESC','desc']]){
   const plan=(await db.prepare('EXPLAIN QUERY PLAN SELECT player_id FROM player_market_values WHERE config_version=? ORDER BY market_value_cc IS NULL ASC,market_value_cc '+order+',player_id ASC LIMIT 50').bind(version).all<{detail:string}>()).results;
   assert.ok(plan.some(p=>p.detail.includes('player_market_values_'+index)),JSON.stringify(plan));
   assert.ok(!plan.some(p=>p.detail.includes('TEMP B-TREE')),JSON.stringify(plan));
  }
 }finally{
  await db.prepare('DELETE FROM generated_players WHERE batch_id=?').bind(batch).run();
  await db.prepare('DELETE FROM player_generation_drafts WHERE id=?').bind(batch).run();
 }
});

test('#763 large-world local Worker/D1 valuation benchmark (synthetic, no remote access)',async()=>{
 const bindings=env as unknown as {DB:Database;TEST_MIGRATIONS:Parameters<typeof applyD1Migrations>[1]};
 const db=bindings.DB;
 await applyD1Migrations(db as Parameters<typeof applyD1Migrations>[0],bindings.TEST_MIGRATIONS);
 const world=(await db.prepare('SELECT generation FROM world_state WHERE id=1').first<{generation:string}>())!;
 const batch=crypto.randomUUID(),now=1800000000,version=await marketValueIndexVersion();
 const start=(await db.prepare("SELECT COALESCE((SELECT seq FROM sqlite_sequence WHERE name='generated_players'),0) AS n").first<{n:number}>())!.n;
 // Repeating canonical synthetic profiles keeps fixture construction cheap;
 // query timing includes actual local D1 and the real Worker read/projection.
 const profiles=Array.from({length:120},(_,i)=>({...stored,age:i===119?40:16+i%24,
  career_status:i%23===0?'retired':'active',primary_position:['CM','ST','CB','RW'][i%4],
  secondary_positions:i%4===0?['DM']:[],attributes:Object.fromEntries(PUBLIC_FOOTBALLER_ATTRIBUTE_KEYS.map((k,j)=>[k,35+(i*7+j*3)%51]))}));
 const profileJson=JSON.stringify(profiles),expected=profiles.map(p=>calculatePlayerMarketValueBaseCc(p)),valueJson=JSON.stringify(expected);
 // The draft is fixture provenance only; no production generation endpoint is exercised.
 await db.prepare("INSERT INTO player_generation_drafts(id,world_generation,season_number,account_id,options_json,candidates_json,count,seed,status,created_at,expires_at,committed_at) VALUES(?,?,0,'fixture','{}','[]',103,'fixture','committed',?,?,?)").bind(batch,world.generation,now,now+3600,now).run();
 let populated=0;
 const timings:unknown[]=[];
 const adminOrigin='http://app.localhost:2000',adminId='api-bounds-'+batch,adminEmail=adminId+'@example.invalid';
 const adminToken='a'.repeat(32)+'b'.repeat(32),adminNow=Math.floor(Date.now()/1000);
 let adminFixture:Awaited<ReturnType<typeof seedUnifiedAdminHttp>>|null=null;
 try{
  for(const population of [6400,8001,10000,30000]){
   for(let offset=populated;offset<population;offset+=1000){
    const size=Math.min(1000,population-offset),first=start+offset+1;
    await db.batch([
     db.prepare("WITH RECURSIVE seq(i) AS (SELECT 0 UNION ALL SELECT i+1 FROM seq WHERE i+1<?) INSERT INTO generated_players(id,batch_id,world_generation,entry_season,payload_json,created_at) SELECT ?+i,?,?,0,json_extract(?,'$['||CAST((?+i)%120 AS INTEGER)||']'),? FROM seq").bind(size,first,batch,world.generation,profileJson,offset,now),
     db.prepare("UPDATE player_market_values SET config_version=?,market_value_cc=json_extract(?,'$['||CAST((player_id-?-1)%120 AS INTEGER)||']') WHERE player_id>=? AND player_id<?").bind(version,valueJson,start,first,first+size)
    ]);
   }
   populated=population;
   assert.equal((await marketValueIndexReadiness(db,version).first<{ready:number}>())?.ready,1);
   if(population===6400){
    // The Admin catalogue has an explicit 100-row recent-list contract,
    // not an unbounded 6,400-player payload. Measure the actual authenticated HTTP response.
    await db.prepare('INSERT INTO admin_accounts(id,email_normalized,password_verifier,created_at) VALUES(?,?,?,?)').bind(adminId,adminEmail,'fixture-no-login',adminNow-100).run();
    adminFixture=await seedUnifiedAdminHttp(db,adminId,adminEmail,adminNow,adminToken);
   }
   if(population===6400||population===30000){
    assert.ok(adminFixture);
    const path='/api/admin/players',local={DB:db,PLAYER_MODE:'local',PLAYER_ORIGIN:adminOrigin} as Env;
    const response=await worker.fetch(new Request(adminOrigin+path,{headers:{Cookie:adminFixture.cookie}}),local);
    assert.equal(response.status,200);
    await measureApiResponse(response,path,false,'local-D1-admin-catalogue-'+population,true);
    const listing=await response.json() as {count:number;players:Array<Record<string,unknown>>;worldGeneration:string};
    assert.equal(listing.count,population);
    assert.equal(listing.players.length,100);
    assert.equal(listing.worldGeneration,world.generation);
    assert.ok(listing.players.every(row=>!Object.hasOwn(row,'retirement_seed')&&!Object.hasOwn(row,'retirement_age')));
    assert.equal((await worker.fetch(new Request(adminOrigin+path),local)).status,401);
    assert.equal((await worker.fetch(new Request(adminOrigin+path+'?offset=0',{headers:{Cookie:adminFixture.cookie}}),local)).status,422);
   }
   if(population===6400){
    // Paired public HTTP reads on the same synthetic population. Compare actual
    // serialized CC payload bytes and warm elapsed time without flaky timing gates.
    for(const query of ['?offset=0','?offset=50','?offset=0&sort=market_value_cc&order=desc']){
     const sample=async(summary:boolean)=>{
      const url='https://example.invalid/api/players'+query+(summary?'&contractSummary=1':'');
      const started=performance.now(),response=await worker.fetch(new Request(url),{DB:db} as Env);
      assert.equal(response.status,200,url);
      const body=await response.text(),ms=performance.now()-started;
      return {data:JSON.parse(body) as {count:number;players:Array<Record<string,unknown>>},bytes:new TextEncoder().encode(body).length,ms};
     };
     const pairs=[];
     for(let iteration=0;iteration<3;iteration++){
      const first=iteration%2===0?await sample(false):await sample(true);
      const second=iteration%2===0?await sample(true):await sample(false);
      const base=iteration%2===0?first:second,summary=iteration%2===0?second:first;
      assert.equal(base.data.count,population);
      assert.equal(summary.data.players.length,50);
      assert.ok(summary.data.players.every(row=>Object.hasOwn(row,'contract')));
      assert.ok(base.data.players.every(row=>!Object.hasOwn(row,'contract')));
      assert.deepEqual({...summary.data,players:summary.data.players.map(({contract,...row})=>row)},base.data);
      assert.ok(summary.bytes>base.bytes);
      pairs.push({baseMs:base.ms,summaryMs:summary.ms,baseBytes:base.bytes,summaryBytes:summary.bytes});
     }
     console.log('DIRECTORY_CONTRACT_SUMMARY_LOCAL_D1 '+JSON.stringify({population,query,pairs}));
    }
   }
   const scenarios=['?sort=market_value_cc&order=desc','?sort=market_value_cc&order=asc','?sort=market_value_cc&order=asc&valueMin=100000&valueMax=5000000','?position=CM&sort=market_value_cc&order=asc&valueMin=100000&valueMax=5000000','?valueMin=100000&valueMax=5000000&sort=age&order=asc'];
   for(const query of scenarios){
    const filters=parsePublicPlayerQuery(query).filters;
    const samples:number[]=[];let responseBytes=0;
    const expectedRows=Array.from({length:population},(_,i)=>({id:start+i+1,p:profiles[i%120],value:expected[i%120]})).filter(x=>
     (!filters.position||filters.position.includes(x.p.primary_position as never))&&
     (filters.valueMin===undefined||(x.value!==null&&x.value*1000>=filters.valueMin))&&
     (filters.valueMax===undefined||(x.value!==null&&x.value*1000<=filters.valueMax)));
    expectedRows.sort((a,b)=>{
     if(filters.sort==='age')return a.p.age-b.p.age||a.id-b.id;
     if(a.value===null||b.value===null)return a.value===b.value?a.id-b.id:a.value===null?1:-1;
     return (filters.order==='asc'?a.value-b.value:b.value-a.value)||a.id-b.id;
    });
    const sample=async(page:number)=>{
     const t=performance.now(),result=await readPublicPlayers(db,page,filters,'cc2');
     responseBytes=new TextEncoder().encode(JSON.stringify(result)).length;
     const elapsed=performance.now()-t;
     assert.equal(result.count,expectedRows.length);
     assert.deepEqual(result.players.map(p=>p.id),expectedRows.slice((page-1)*50,page*50).map(p=>p.id));
     return elapsed;
    };
    const first=await sample(1);
    for(const page of [1,2,1,2,1,2,1,2,1])samples.push(await sample(page));
    samples.sort((a,b)=>a-b);
    const concurrentStart=performance.now();
    await Promise.all([1,2,3,4].map(sample));
    timings.push({population,query,firstMs:first,warmP50Ms:samples[4],warmP95Ms:samples[8],fourConcurrentMs:performance.now()-concurrentStart,responseBytes});
   }
  }
  console.log('MARKET_VALUE_LOCAL_D1_BENCHMARK '+JSON.stringify(timings));
 }finally{
  await db.prepare('DELETE FROM generated_players WHERE batch_id=?').bind(batch).run();
  await db.prepare('DELETE FROM player_generation_drafts WHERE id=?').bind(batch).run();
  if(adminFixture){
   await db.batch([
    db.prepare('DELETE FROM player_sessions WHERE account_id=?').bind(adminFixture.playerId),
    db.prepare('DELETE FROM account_permissions WHERE account_id=?').bind(adminFixture.playerId),
    db.prepare('DELETE FROM player_admin_operator_links WHERE player_account_id=?').bind(adminFixture.playerId),
    db.prepare('DELETE FROM player_accounts WHERE id=?').bind(adminFixture.playerId),
    db.prepare('DELETE FROM admin_accounts WHERE id=?').bind(adminId)
   ]);
  }
 }
},120000);

test('#931 contract summary is explicit, globally sortable and does not change legacy query behavior',async()=>{
 const query=parsePublicPlayerQuery('?contractSummary=1&sort=currentSeasonalSalaryCc&order=desc');
 assert.deepEqual(query.filters,{contractSummary:true,sort:'currentSeasonalSalaryCc',order:'desc'});
 for(const raw of ['?contractSummary=0','?contractSummary=1&contractSummary=1','?sort=agent','?sort=expiresSeason','?sort=currentSeasonalSalaryCc']){
  assert.throws(()=>parsePublicPlayerQuery(raw),/invalid_public_request/,raw);
  assert.equal(isAllowedPublicPlayersPath('/api/players'+raw),false);
 }
 const row={summary_player_id:42,summary_term_id:9,summary_start_tick:0,summary_end_tick:112,summary_salary_raw:85,summary_policy_version:null,summary_pending:1};
 const {db,calls}=mockDb('IT-1',row);
 const data=await readPublicPlayers(db,1,query.filters);
 assert.deepEqual(data.players[0].contract,{status:'signed_pending',expiresSeason:2,currentSeasonalSalaryBaseCc:85});
 const page=calls.find(c=>c.sql.includes('LIMIT ? OFFSET ?'))!;
 assert.match(page.sql,/summary\.salary_cc IS NULL ASC,summary\.salary_cc COLLATE NOCASE DESC, id ASC LIMIT/);
 assert.deepEqual(page.params,[50,0]);
 assert.doesNotMatch(JSON.stringify(data.players[0]),/summary_term_id|representation|paid_cc|account_id/);
 const base=mockDb('IT-1',row),legacy=await readPublicPlayers(base.db,1);
 assert.equal(Object.hasOwn(legacy.players[0],'contract'),false);
 const basePage=base.calls.find(c=>c.sql.includes('LIMIT ? OFFSET ?'))!;
 assert.doesNotMatch(basePage.sql,/summary_player_id|player_agent_mandates/);
 assert.match(page.sql,/summary_player_id/);assert.doesNotMatch(page.sql,/player_agent_mandates/);
 assert.deepEqual(base.calls.find(c=>c.sql.includes('COUNT(*)'))?.sql,calls.find(c=>c.sql.includes('COUNT(*)'))?.sql);
 // #1159: only the exact provisional policy is already whole public CC, remainder 500 included.
 assert.match(page.sql,/\*CASE c\.policy_version WHEN 'C1-genesis-provisional' THEN 1 ELSE 1000 END AS salary_cc/);
 for(const [policy,expected] of [['C1-genesis-provisional',20500],['contract-draft-v1',20500000]] as const){
  const read=await readPublicPlayers(mockDb('IT-1',{...row,summary_salary_raw:20500,summary_policy_version:policy}).db,1,query.filters);
  const wire=projectCcPlayers(read) as {players:{contract:unknown}[]};
  assert.deepEqual(wire.players[0].contract,{status:'signed_pending',expiresSeason:2,currentSeasonalSalaryCc:expected});
 }
 const free={...row,summary_term_id:null,summary_start_tick:null,summary_end_tick:null,summary_salary_raw:null,summary_policy_version:null,summary_pending:null};
 const unassigned=await readPublicPlayers(mockDb(null,free).db,1,{contractSummary:true});
 assert.deepEqual(unassigned.players[0].contract,{status:'free_agent',expiresSeason:null,currentSeasonalSalaryBaseCc:null});
 assert.equal(unassigned.players[0].clubKey,null);
 await assert.rejects(readPublicPlayers(mockDb(null).db,1,{contractSummary:true}),/players_unavailable/);
});

test('#1252 PLAYERS-FILTERS-02 club, clubCountry, contractStatus, expires and salary filters work end-to-end in Worker/D1',async()=>{
 const bindings=env as unknown as {DB:Database;TEST_MIGRATIONS:Parameters<typeof applyD1Migrations>[1]};
 const db=bindings.DB;
 await applyD1Migrations(db as Parameters<typeof applyD1Migrations>[0],bindings.TEST_MIGRATIONS);
 const world=(await db.prepare('SELECT generation FROM world_state WHERE id=1').first<{generation:string}>())!;
 const batch=crypto.randomUUID(),now=1800000000;
 await db.prepare("INSERT INTO player_generation_drafts(id,world_generation,season_number,account_id,options_json,candidates_json,count,seed,status,created_at,expires_at,committed_at) VALUES(?,?,0,'fixture','{}','[]',4,'fixture','committed',?,?,?)").bind(batch,world.generation,now,now+3600,now).run();
 const fixtures=[
  {name:'Filter Alpha',club:'IT-1',endTick:56,salary:125,ref:100,policy:'contract-draft-v1',status:'active'},
  {name:'Filter Beta',club:'ENG-2',endTick:168,salary:250000,ref:250000,policy:'C1-genesis-provisional',status:'active'},
  {name:'Filter Gamma',club:null,endTick:null,salary:null,ref:null,policy:null,status:'active'},
  {name:'Filter Delta',club:null,endTick:null,salary:null,ref:null,policy:null,status:'retired'}
 ];
 const ids:number[]=[];
 for(let i=0;i<fixtures.length;i++){
   const f=fixtures[i],payload={...stored,first_name:f.name.split(' ')[0],last_name:f.name.split(' ')[1],display_name:f.name,career_status:f.status,preferred_foot:i===0?'both':'right'};
   const inserted=await db.prepare("INSERT INTO generated_players(world_generation,batch_id,entry_season,payload_json,created_at) VALUES(?,?,0,?,?) RETURNING id").bind(world.generation,batch,JSON.stringify(payload),now+i).first<{id:number}>();
   const id=inserted!.id;ids.push(id);
   if(f.club){
    await db.prepare("INSERT INTO player_signed_contracts(player_id,world_generation,club_key,signed_at_ms,start_tick,duration_seasons,scheduled_end_tick,annual_salary_cc,minimum_cc,reference_cc,maximum_cc,policy_version,ai_demand_cc,signing_key) VALUES(?,?,?,?,0,?,?,?,40,?,?,?,?,?)").bind(id,world.generation,f.club,now*1000,f.endTick!/56,f.endTick,f.salary,f.ref,f.ref!*2,f.policy,f.salary,'filter-fixture:'+id).run();
   }
  }
  await refreshMarketValueIndexBatch(db);
  const call=async(q:string)=>{
   const res=await worker.fetch(new Request('https://example.invalid/api/players'+q),{DB:db} as Env);
   assert.equal(res.status,200,q);
   return await res.json() as {count:number;players:{id:number;display_name:string;clubKey:string|null;preferred_foot:string;contract?:{expiresSeason:number|null;currentSeasonalSalaryCc:number|null}}[]};
  };
  const names=await worker.fetch(new Request('https://example.invalid/api/player-names'),{DB:db} as Env);
  assert.equal(names.status,200);
  assert.deepEqual(await names.json(),{players:fixtures.map((f,i)=>({
   id:ids[i],display_name:f.name,position:stored.primary_position,nationality:stored.nationality,age:stored.age,club_key:f.club,portrait_approved:0
  }))});
  const invalid=await worker.fetch(new Request('https://example.invalid/api/player-names?admin=true'),{DB:db} as Env);
  assert.equal(invalid.status,422);
  const contracted=await call('?name=Filter&contractStatus=under_contract&contractSummary=1');
  assert.deepEqual(contracted.players.map(p=>p.id).sort((a,b)=>a-b),[ids[0],ids[1]]);
  assert.equal(contracted.count,2);
  const freeAgents=await call('?name=Filter&contractStatus=free_agent');
  assert.deepEqual(freeAgents.players.map(p=>p.id),[ids[2]],'retired players are excluded from free_agent');
  assert.equal(freeAgents.count,1);
  const byClub=await call('?name=Filter&club=IT-1');
  assert.deepEqual(byClub.players.map(p=>p.id),[ids[0]]);
  assert.equal(byClub.players[0].preferred_foot,'both');
  const byCountry=await call('?name=Filter&clubCountry=ENG');
  assert.deepEqual(byCountry.players.map(p=>p.id),[ids[1]]);
  const byExpires=await call('?name=Filter&expiresMin=2&expiresMax=3&contractSummary=1');
  assert.deepEqual(byExpires.players.map(p=>p.id),[ids[1]]);
  const bySalary=await call('?name=Filter&salaryMin=120000&salaryMax=130000&contractSummary=1');
  assert.deepEqual(bySalary.players.map(p=>p.id),[ids[0]],'regular policy 125 base = 125,000 public CC');
  const bySalaryProvisional=await call('?name=Filter&salaryMin=200000&salaryMax=300000&contractSummary=1');
  assert.deepEqual(bySalaryProvisional.players.map(p=>p.id),[ids[1]],'provisional policy 250,000 = 250,000 public CC');
  // Exercise the ranked market_value_cc CTE path with both affiliation and summary filters.
  const rankedCombined=await call('?name=Filter&clubCountry=IT&expiresMin=1&expiresMax=1&salaryMin=50000&valueMin=0&sort=market_value_cc&order=desc&contractSummary=1');
  assert.equal(rankedCombined.count,1);
  assert.deepEqual(rankedCombined.players.map(p=>p.id),[ids[0]]);
 for(const bad of ['?club=IT-41','?clubCountry=ITA','?contractStatus=unknown','?expiresMin=3&expiresMax=1','?salaryMin=500&salaryMax=100']){
  assert.equal((await worker.fetch(new Request('https://example.invalid/api/players'+bad),{DB:db} as Env)).status,422,bad);
 }
});
