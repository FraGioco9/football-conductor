import {it,expect} from 'vitest';
import {pruneExpiredAuth} from '../src/auth-retention.ts';
import type {Database} from '../src/database.ts';
it('uses bounded, deterministic expiry predicates for all four tables',async()=>{
 const calls:{sql:string;args:unknown[]}[]=[];
 const db={prepare:(sql:string)=>({bind:(...args:unknown[])=>{const s={sql,args};calls.push(s);return s;}}),batch:async()=>[1,2,3,4].map(changes=>({meta:{changes}}))} as unknown as Database;
 const now=2000000000;
 expect(await pruneExpiredAuth(db,now)).toEqual({adminSessions:1,playerSessions:2,adminThrottles:3,playerThrottles:4});
 expect(calls.map(c=>c.args)).toEqual([[now,now-1800,now,now-1800,64],[now,now-604800,now,now-604800,64],[now,now,64],[now,now,64]]);
 expect(calls.map(c=>c.sql.match(/DELETE FROM (\w+)/)?.[1])).toEqual(['admin_sessions','player_sessions','auth_throttles','player_auth_throttles']);
 for(const c of calls){expect(c.sql).toContain('LIMIT ?');expect(c.sql).toContain('ORDER BY expires_at');}
 for(const limit of [0,65,1.5])await expect(pruneExpiredAuth(db,now,limit)).rejects.toThrow('invalid_auth_retention_bounds');
 await expect(pruneExpiredAuth(db,NaN)).rejects.toThrow('invalid_auth_retention_bounds');
 expect(calls).toHaveLength(4);
});
