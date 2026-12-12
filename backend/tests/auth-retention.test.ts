import {test as it} from 'node:test';
import assert from 'node:assert/strict';
import {pruneExpiredAuth} from '../src/auth-retention.ts';
import type {Database} from '../src/database.ts';
it('uses bounded, deterministic expiry predicates for all four tables',async()=>{
 const calls:{sql:string;args:unknown[]}[]=[];
 const db={prepare:(sql:string)=>({bind:(...args:unknown[])=>{const s={sql,args};calls.push(s);return s;}}),batch:async()=>[1,2,3,4].map(changes=>({meta:{changes}}))} as unknown as Database;
 const now=2000000000;
 assert.deepEqual(await pruneExpiredAuth(db,now),{adminSessions:1,playerSessions:2,adminThrottles:3,playerThrottles:4});
 assert.deepEqual(calls.map(c=>c.args),[[now,now-1800,now,now-1800,64],[now,now-604800,now,now-604800,64],[now,now,64],[now,now,64]]);
 assert.deepEqual(calls.map(c=>c.sql.match(/DELETE FROM (\w+)/)?.[1]),['admin_sessions','player_sessions','auth_throttles','player_auth_throttles']);
 for(const c of calls){assert.ok(c.sql.includes('LIMIT ?'));assert.ok(c.sql.includes('ORDER BY expires_at'));}
 for(const limit of [0,65,1.5])await assert.rejects(pruneExpiredAuth(db,now,limit),/invalid_auth_retention_bounds/);
 await assert.rejects(pruneExpiredAuth(db,NaN),/invalid_auth_retention_bounds/);
 assert.equal(calls.length,4);
});
