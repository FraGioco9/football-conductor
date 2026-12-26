# Architecture overview

## Parts

| Part | Where | Notes |
|---|---|---|
| Site and app pages | Generated HTML, `assets/`, `templates/app-page.html` | Vanilla JS and CSS, served via Cloudflare Worker static assets |
| API | `backend/src/` | Cloudflare Worker |
| Database | `backend/migrations/` | Cloudflare D1. See [database](../database.md) |
| Portrait files | Private R2 bucket | See [portraits](../portraits.md) |
| Match Engine | `match-engine/` | DEV-only lab, not connected to the game |

## Who owns what

| Information | Single source |
|---|---|
| World state, results, rosters, accounts | D1, read through the API |
| Page addresses | `assets/routes-registry.js` |
| Competition and season identifiers | `assets/sporting-contract.js` |
| Competition rules | `data/divisions.json`, `data/international-competitions.json`, `assets/rules-registry.js` |
| Club identities and allocation | `data/clubs.json`, `data/divisions-registry.csv` |
| Calendar model | `assets/world-calendar-model.js` |

Pages never build their own copy of these lists. If the API is unavailable, a page says so; it never fills the gap with invented data. The fictional data in `tools/dev-*` exists only for local development.

## Generated files

HTML pages and manifests are generated: never edit them by hand. Change the template or the generator, regenerate, then run `node tools/generate-app-pages.mjs --check`.

## Page addresses

- Competition: `/competitions/<id>/<view>`, with view `standings`, `postseason`, `fixtures`, `stats`, `history`, `rules` or `awards`.
- Club: `/clubs/<country>/<1-40>/<view>`, with view `overview`, `roster`, `fixtures`, `records` or `history`.
- Match `/matches/<id>`, player `/players/<id>`, public profile `/profile/<name>`.
- The Cloudflare Worker (`backend/src/preview.ts`) and `assets/routes-registry.js` own redirects and rewrites. The competition `overview` and `teams` views and the old `/app/` addresses are retired and return 404.
- Only Fixtures puts the matchday in the address. History and Rules ignore the time filter.

## Sporting identifiers

There are 18 competitions: 16 domestic divisions and 2 cups. Three rule versions exist: `domestic-top-v1`, `domestic-second-v1` and `international-int24-v1`. A published rule version is never changed: create a new one.

`assets/world-calendar-model.js` is checked byte by byte by the season catalogue (`backend/tools/season-one-candidate.mts`), so even a formatting change breaks the check.

## API

- The full list of endpoints, with access level and method, is in `backend/src/api-route-inventory.mjs`; a test keeps it aligned with the Worker.
- Errors, request format and limits: [access and administration](../access-and-admin.md).
- Data provider contract used by competition pages: [provider contract](provider-contract.md).

See also [frontend](frontend.md).
