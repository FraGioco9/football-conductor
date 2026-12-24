# Canonical HTTP API inventory — API-CLEANUP-01

Draft/HOLD. Source-derived inventory, not production publication or successful runtime evidence. 93 route templates (22 public, 28 Account, 40 Admin, 3 DEV exceptions). A GET|POST resource counts once. Machine-readable examples: `backend/src/api-route-inventory.mjs`. Static Admin and Account methods are shared with the DEV bridge; dynamic examples are checked by existing Site and Worker runtime suites.

Public GET: anonymous and optionally LAN, credential stripping, default DEV response bound 512 KiB. Account and Admin: protected fixed upstream, no LAN; Account app.localhost, shared Preview private app.localhost; Worker owns auth, origin, CSRF, authority and idempotency as applicable. Ordinary request bound 4 KiB, protected response 64 KiB; Admin players/preview/draft 2 MiB and club licenses 256 KiB. Do not treat query labels as proof of strict unknown-key rejection. Some Worker/DEV differences in malformed parameters or unsupported-method status are intentional fail-closed boundaries.

## Public

| Method | Path | Query |
|---|---|---|
| GET | `/api/world` | none |
| GET | `/api/world/history` | none |
| GET | `/api/profiles/:username` | none |
| GET | `/api/matches` | season, day (required) |
| GET | `/api/matches/seasons/:season/competitions/:competition` | none |
| GET | `/api/matches/:id` | none |
| GET | `/api/matches/:id/stats` | none |
| GET | `/api/matches/:id/events` | none |
| GET | `/api/matches/:id/context` | season, competition (required) |
| GET | `/api/players` | offset, sort/order, contractSummary and approved filters |
| GET | `/api/players/:id` | none |
| GET | `/api/players/:id/stats` | none |
| GET | `/api/players/:id/contracts` | none |
| GET | `/api/players/:id/portrait.webp` | none |
| GET | `/api/players/:id/progression` | view, period, season (conditional) |
| GET | `/api/players/:id/matches` | season, competition, cursor, limit |
| GET | `/api/clubs/:clubId/roster` | none |
| GET | `/api/clubs/:clubId/roster/contracts` | none |
| GET | `/api/clubs/:clubId/roster/stats` | season (optional) |
| GET | `/api/clubs/:clubId/history` | none |
| GET | `/api/clubs/:clubId/seasons/:season/fixtures` | none |
| GET | `/api/competitions/:competition/seasons/:season` | none |
| GET | `/api/calendar/seasons/:season/days/:day` | none |

## Account

| Method | Path | Query |
|---|---|---|
| POST | `/api/account/change-email` | none |
| POST | `/api/account/change-password` | none |
| POST | `/api/account/delete` | none |
| POST | `/api/account/login` | none |
| POST | `/api/account/logout` | none |
| POST | `/api/account/password-reset/complete` | none |
| POST | `/api/account/password-reset/request` | none |
| GET | `/api/account/permissions` | none |
| POST | `/api/account/profile` | none |
| POST | `/api/account/register` | none |
| POST | `/api/account/revoke-other-sessions` | none |
| GET | `/api/account/session` | none |
| GET | `/api/account/sessions` | none |
| POST | `/api/account/verify-email` | none |
| GET | `/api/account/inbox` | filter, limit, cursor |
| GET | `/api/account/inbox/:id` | none |
| POST | `/api/account/inbox/:id/read` | none |
| GET\|POST | `/api/clubs/:clubId/training` | none |
| GET | `/api/account/club-roles` | none |
| POST | `/api/account/club-roles/activity` | none |
| POST | `/api/account/club-roles/invitations` | none |
| GET | `/api/account/club-roles/invitations/:id` | none |
| POST | `/api/account/club-roles/invitations/:id/accept` | none |
| POST | `/api/account/club-roles/invitations/:id/decline` | none |
| POST | `/api/account/club-roles/invitations/:id/cancel` | none |
| POST | `/api/account/club-roles/contracts/:id/disable-renewal` | none |
| POST | `/api/account/club-roles/contracts/:id/resign` | none |
| POST | `/api/account/club-roles/contracts/:id/dismiss` | none |

## Admin

| Method | Path | Query |
|---|---|---|
| GET | `/api/admin/audit` | category, operation, from, to, id, cursor, outcome |
| GET / POST | `/api/admin/club-licenses` | none |
| GET | `/api/admin/club-licenses/accounts` | q (required) |
| GET | `/api/admin/contracts` | page or playerId |
| POST | `/api/admin/contracts/preview` | none |
| POST | `/api/admin/contracts/sign` | none |
| GET | `/api/admin/economy/clubs` | page, checkpoint, country, club, status |
| GET | `/api/admin/economy/ledger` | cursor, checkpoint, season, day, purpose, accountKind, reversal, from, to |
| GET | `/api/admin/economy/reconciliation` | none |
| GET | `/api/admin/economy/summary` | season, view |
| GET | `/api/admin/inspection/access` | none |
| GET | `/api/admin/matches` | season, competition, status, cursor |
| GET | `/api/admin/monitoring` | none |
| GET | `/api/admin/players` | none |
| POST | `/api/admin/players/commit` | none |
| POST | `/api/admin/players/draft` | none |
| POST | `/api/admin/players/preview` | none |
| GET | `/api/admin/reset/options` | none |
| POST | `/api/admin/reset/preview` | none |
| POST | `/api/admin/seasons/advance` | none |
| POST | `/api/admin/seasons/archive` | none |
| GET | `/api/admin/seasons/archives` | none |
| POST | `/api/admin/seasons/close` | none |
| GET | `/api/admin/seasons/events` | none |
| POST | `/api/admin/seasons/events/advance` | none |
| POST | `/api/admin/seasons/events/confirm` | none |
| POST | `/api/admin/seasons/events/domestic-calendar` | none |
| POST | `/api/admin/seasons/events/initialize` | none |
| POST | `/api/admin/seasons/events/international-calendar` | none |
| POST | `/api/admin/seasons/events/international-draw` | none |
| POST | `/api/admin/seasons/events/reschedule` | none |
| POST | `/api/admin/seasons/events/start` | none |
| POST | `/api/admin/seasons/next-approve` | none |
| GET | `/api/admin/seasons/next-candidate` | none |
| POST | `/api/admin/seasons/next-prepare` | none |
| POST | `/api/admin/seasons/prepare` | none |
| POST | `/api/admin/seasons/season-zero/confirm` | none |
| GET | `/api/admin/session` | none |
| GET | `/api/admin/world` | none |
| POST | `/api/admin/world/reset` | none |

## DEV exceptions

| Method | Path | Policy |
|---|---|---|
| GET | `/api/dev/environment` | upstream Preview handshake only |
| GET | `/api/dev/inbox` | explicit local mode only; not a shared Preview browser route |
| GET / POST | `/api/dev/club-kits` | local Kit Editor or verified DEV/Preview bridge; Admin permissions and write CSRF required; never Production or LAN clients |
| GET, POST | `/api/dev/player-photo` | local Photo Review or verified DEV/Preview bridge; Admin permissions and write CSRF required; POST saves one approved photo; never Production or LAN clients |
| GET / POST | `/api/dev/operator` | special local shared-D1 operator source only; never LAN/shared proxy |

`/api/dev/operator` has its isolated 8 MiB request/response envelope and long timeout. Training in #974 uses GET/POST /api/clubs/:clubId/training, protected account dispatch, 256 KiB DEV request and response caps, no anonymous/LAN forwarding. This is branch integration, not deployment evidence. Root namespace dispatch is not an endpoint. Retired routes have no aliases. The inventory is a starting point for full tracked caller and open PR reconciliation, not proof of exhaustive dynamic pattern coverage or response-size measurements.

## Query encoding policy

Canonical browser/DEV requests use the documented keys and values only. Static Account routes and previously unchecked static Admin routes now reject unsupported nonempty query strings; routes with specialized error contracts continue to validate them in the existing handler after the appropriate authorization checks. Inbox and other filter-bearing routes retain their explicit parsers. DEV intentionally rejects ambiguous paths, encoded path segments and noncanonical query encodings before contacting the fixed upstream; Worker URLSearchParams-based semantic parsing may accept equivalent encodings on filter-bearing routes, and retains world/receipt/cursor and finance checks. This is a conservative transport boundary, not a second authority or an API alias. The tracked source guard checks literal selectors on query-less endpoints; constructed selectors still require runtime coverage.
