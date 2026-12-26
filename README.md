# Football Conductor

Football Conductor is an in-development football-world application with generated, multilingual pages and a Cloudflare Worker/D1 backend. Player account registration/verification/recovery and unified Admin authorization are **implemented in source**, but this is **not yet a complete playable football-management career**. Implemented code does not prove that a hosted Production service or email provider is live. Protected fictional DEV/Debug results must never be treated as approved historical results.

## Implemented world and interface

Eight countries, 16 domestic divisions, two international cups (Sovereign and Federation), 320 club identities (256 provisional active domestic participants and 64 others). Landing, Guide, Dashboard, Calendar, Settings, Competitions, Clubs, Account and authorized Admin pages. EN default plus DE, ES, FR and IT; dark/light themes; keyboard navigation and localized Skip to main content. Season 0 is unstarted, the sporting calendar spans 56 days and D1 owns verified world state. Player-generation trials and career features remain in development.

[Documentation index](docs/README.md) · [Architecture and source ownership](docs/architecture/overview.md)

## Local DEV startup

Use Node.js **22**. From the repository root:

```bash
npm --prefix backend ci
node tools/dev.mjs --local   # isolated local Worker/D1 (safe for experiments & AI agents)
node tools/dev.mjs           # local Worker + shared remote DEV D1 & R2 (requires Wrangler login)
```

The launcher starts the frontend through `node tools/dev-app-preview.mjs` internally (no need to run it by hand). Site: `http://localhost:2000/`; app: `http://app.localhost:2000/dashboard`; competitions: `http://app.localhost:2000/competitions`; Worker: `http://127.0.0.1:8787`.

The launcher never migrates, deploys or copies data. For `--shared`, `--lan` iPhone QA, cookie/session troubleshooting, and local Admin permissions, see [Local environment](docs/local-environment.md).

## Source and contracts

| Area | Authoritative source |
| --- | --- |
| Static shell and generation | `templates/app-page.html`, `tools/generate-app-pages.mjs` |
| Competition and club rendering | `tools/render-competition-page.mjs`, `tools/generate-club-pages.mjs` |
| Canonical routes and sporting rules | `assets/routes-registry.js`, `assets/sporting-contract.js`, `assets/rules-registry.js` |
| World and protected Debug | [Calendar and world](docs/calendar-and-world.md) and validated Worker/DEV provider coordination |
| Public API, Player and Admin | `backend/src/index.ts`, `backend/src/http-player.ts`, `backend/src/http-admin.ts` |
| D1 persistence | `backend/src/world-repository.ts`, `backend/migrations/` |
| Hosting/publication | `backend/src/preview.ts`, `tools/publication-guard.mjs` |

Never edit generated HTML/manifests by hand. Read-only consistency check:

```bash
node tools/generate-app-pages.mjs --check
```

Domestic competitions use `/competitions/<id>/<view>`; clubs `/clubs/<country>/<clubId>/<view>`. International cups have explicit supported views, not invented Overview pages. Do not restore removed `/app/` routes. Viewed `season`/round is presentation state, not D1 authority. [Architecture and addresses](docs/architecture/overview.md), [sporting rules](docs/competitions-and-clubs.md).

## Verification and operating rules

```bash
node tools/ci-discovery.mjs
node tools/generate-app-pages.mjs --check
node tools/ci-general.mjs site
npm --prefix backend run typecheck
npm --prefix backend run test:contracts
```

For full CI lanes, browser checks and Match Engine verification, see [CI/QA guide](docs/ci/README.md). Level 1 (draft targeted) and Level 2 (pre-merge gate) runs do not certify FULL Regression, and physical Safari/VoiceOver is not certified by emulation.

**Default shared DEV/Preview** runs the current Worker source locally with the **remote nonproduction D1** binding; hosted Preview independently runs its last published Worker against that same DB. **Isolated `--local`** Worker/D1/inbox remain loopback-specific. **Production** needs distinct Worker/D1/accounts, secrets, domain and owner approval. The manual Preview workflow and repository publication allowlist are not deployment authorization. [Access](docs/access-and-admin.md), [environments](docs/local-environment.md).

Authorized workflow: current `main` → one task branch / grouped commits → Draft PR in English → exact-head CI → review → **separately authorized squash merge** → verify post-merge. Deploy, remote DB, branch deletion and secret changes need independent approval. See [AGENTS.md](AGENTS.md) for the full agent policy. Remote integrations and physical accessibility are **UNKNOWN** until independently verified.
