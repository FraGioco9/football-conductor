import path from 'node:path';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import { defineConfig } from 'vitest/config';
import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';

// Exact SQLite/Worker-D1 certified CHECK-only forward migration.
// The pinned generator emits one top-level statement at column zero;
// trigger body statements are indented. This is NOT a general SQL parser.
const coachFixture=readFileSync(path.resolve('migrations/0054_coach_ledger_purposes.sql'),'utf8');
if(createHash('sha256').update(coachFixture,'utf8').digest('hex')!=='30e71b4f6d1d6c77890e9b0950981a35f3cda6f026694fd38024d6b60fa16941')
 throw Error('Coach ledger fixture digest mismatch');
const coachStatements=coachFixture.split(/(?=^(?:PRAGMA|DROP|CREATE|INSERT|ALTER) )/m).slice(1);
if(coachStatements.length!==167||!coachStatements.every(s=>s.trimEnd().endsWith(';')))
 throw Error('Coach ledger fixture statement boundaries changed');

export default defineConfig({
  plugins: [cloudflareTest(async () => ({
    wrangler: { configPath: './wrangler.toml' },
    miniflare: {
      // Disposable D1 binding exists only in the local test runner.
      d1Databases: ['DB','SUPPORT_DB','SUPPORT_RECOVERY_DB'],
      // Never inherit a real local backend/.dev.vars photo key or hit CheapestImagen from automated tests.
      bindings: { CHEAPESTIMAGEN_API_KEY: '', TEST_MIGRATIONS: await readD1Migrations(path.resolve('migrations')), COACH_GRAPH_PROBE_SQL: coachStatements, SUPPORT_TEST_MIGRATIONS: await readD1Migrations(path.resolve('support-migrations')), SUPPORT_RECOVERY_TEST_MIGRATIONS: await readD1Migrations(path.resolve('support-recovery-migrations')) },
      outboundService(request) {
        const host = new URL(request.url).hostname.toLowerCase();
        if (host === 'cheapestimagen.com' || host.endsWith('.cheapestimagen.com')) {
          return new Response(JSON.stringify({ error: 'blocked_in_automated_tests' }), {
            status: 503,
            headers: { 'content-type': 'application/json', 'x-fc-test-blocked': 'cheapestimagen' },
          });
        }
        return fetch(request as unknown as Request);
      },
    },
  }))],
  test: { include: ['tests/*runtime.test.ts','tests/d1-integration.test.ts'] },
});
