---
name: fc-backend-api
description: Develop and maintain Cloudflare Worker HTTP handlers, Player and Admin API endpoints, authorization guards, error handling, and route inventory in backend/src/. Use when adding, modifying, or debugging Worker endpoints, request/response contracts, or auth permissions. Do not use for SQLite/D1 schema migrations or SQL table changes (use fc-d1-migrations).
---

# Football Conductor — Backend API (Cloudflare Worker)

## When to use
- Adding, modifying, or debugging HTTP routes in `backend/src/`.
- Checking Player, Club, or Admin authorization rules, CSRF protections, or error responses.
- Keeping `backend/src/api-route-inventory.mjs` aligned with Worker handlers.
- Running backend TypeScript, contract, and isolated local Worker runtime tests.

## When NOT to use
- Writing or modifying SQLite/D1 schema migrations, tables, indexes, or foreign keys → use `fc-d1-migrations`.
- Rebalancing Economy V2 formulas or parameters → use `fc-economy`.

## Authoritative sources
- Worker entry and HTTP routers: `backend/src/index.ts`, `backend/src/http-player.ts`, `backend/src/http-admin.ts`
- Route inventory: `backend/src/api-route-inventory.mjs`
- Access & admin architecture: `docs/access-and-admin.md`, `docs/architecture/overview.md`
- Public player projection allowlist: `backend/src/footballer-public-projection.ts`
- Persistence layer: `backend/src/world-repository.ts`

## Procedure
1. **Locate handlers progressively:** search `backend/src/api-route-inventory.mjs` and grep for the target route/symbol (`rg`/`git grep` under `backend/src/` and `backend/tests/`) instead of reading `index.ts`, `http-player.ts`, and `http-admin.ts` in full.
2. **Preserve API compatibility and boundaries:**
   - Keep existing public API shapes, persistent IDs, and error conventions intact unless a change is explicitly approved.
   - Enforce Player, Club role, and Admin permissions explicitly; never expose private fields (such as player aptitude, generation seed, or retirement age) outside `backend/src/footballer-public-projection.ts`.
   - Keep DEV-only routes (such as `/dev/match-engine`) blocked on non-local hosts.
3. **Sync the route inventory:** whenever routes are added, renamed, or removed, update `backend/src/api-route-inventory.mjs` so contract checks stay aligned.
4. **Use isolated local runtime only:** start local servers only with `node tools/dev.mjs --local` (never connect to shared remote DEV D1/R2 without explicit owner authorization).
5. **Add or update tests:** add focused contract or runtime tests in `backend/tests/` and register any new test file in `tools/ci-test-ownership.json` and `tools/ci-general-tests.json` (see `fc-ci-certification`).

## Verification & commands
```bash
npm --prefix backend run typecheck
node backend/tools/run-contracts.mjs general-backend   # fast contracts while iterating
npm --prefix backend run test:contracts                # full contracts before finalizing
node tools/ci-general.mjs runtime
node tools/ci-discovery.mjs --summary
```

## Done criteria
- Typecheck, backend contracts, import-graph, and isolated Worker runtime tests pass.
- `backend/src/api-route-inventory.mjs` matches all Worker handlers.
- No secrets, tokens, CSRF values, or admin privileges leaked in logs, responses, or code.

## Authorization boundaries
- Never deploy the Worker, touch remote DEV/Production D1 or R2, create secrets, or alter unapproved public API contracts without explicit owner approval.
