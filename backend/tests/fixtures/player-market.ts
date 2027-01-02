import {expect} from 'vitest';
import {env} from 'cloudflare:workers';
import {applyD1Migrations,type D1Migration} from 'cloudflare:test';
import {loadApprovedSnapshot} from '../../src/approved-season-one.ts';
import type {Database} from '../../src/database.ts';
import {readWorld} from '../../src/world-repository.ts';
import {setupDailyProgressionFixture} from './daily-progression.ts';

/** Isolated season one world upgraded through the market migration. */
export async function setupPlayerMarketFixture(){
 const bindings=env as any,db=bindings.DB as Database;
 const migrations=bindings.TEST_MIGRATIONS as D1Migration[];
 const marketMigration=migrations.findIndex(m=>m.name==='0085_player_market.sql');
 expect(marketMigration).toBeGreaterThan(0);
 await applyD1Migrations(db,migrations.slice(0,marketMigration));
 const {world,club:sellerClub}=await setupDailyProgressionFixture(db);
 const active=(await loadApprovedSnapshot()).bindings.filter(b=>!b.competitionId.startsWith('int-')).flatMap(b=>b.clubIds);
 const buyerClub=active.find(c=>c!==sellerClub)!;
 const readTerms=()=>db.prepare('SELECT * FROM player_signed_contracts ORDER BY id').all();
 const terms=await readTerms();
 await applyD1Migrations(db,migrations);
 expect((await readTerms()).results).toEqual(terms.results);
 expect(await readWorld(db)).toEqual(world);
 return {db,sellerClub,buyerClub,generation:world.generation};
}
