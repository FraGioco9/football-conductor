/** Canonical HTTP route inventory. Static protected methods are shared at runtime;
 * dynamic examples are executable regression evidence, not an authorization grant.
 * Query labels describe supported parameters, not a claim that every Worker rejects extras. */
export const ADMIN_ROUTE_METHODS=Object.freeze({
  "/api/admin/audit": "GET",
  "/api/admin/matches": "GET",
  "/api/admin/monitoring": "GET",
  "/api/admin/inspection/access": "GET",
  "/api/admin/economy/clubs": "GET",
  "/api/admin/economy/ledger": "GET",
  "/api/admin/reset/options": "GET",
  "/api/admin/reset/preview": "POST",
  "/api/admin/players/reset": "POST",
  "/api/admin/contracts/reset": "POST",
  "/api/admin/economy/summary": "GET",
  "/api/admin/economy/reconciliation": "GET",
  "/api/admin/session": "GET",
  "/api/admin/support": "POST",
  "/api/admin/players": "GET",
  "/api/admin/players/preview": "POST",
  "/api/admin/players/draft": "POST",
  "/api/admin/players/commit": "POST",
  "/api/admin/players/photo": "POST",
  "/api/admin/contracts": "GET",
  "/api/admin/contracts/preview": "POST",
  "/api/admin/contracts/sign": "POST",
  "/api/admin/club-licenses": "GET|POST",
  "/api/admin/club-licenses/accounts": "GET",
  "/api/admin/world": "GET",
  "/api/admin/seasons/events": "GET",
  "/api/admin/seasons/season-zero/confirm": "POST",
  "/api/admin/seasons/archives": "GET",
  "/api/admin/seasons/next-candidate": "GET",
  "/api/admin/seasons/next-approve": "POST",
  "/api/admin/seasons/next-prepare": "POST",
  "/api/admin/seasons/prepare": "POST",
  "/api/admin/seasons/advance": "POST",
  "/api/admin/seasons/events/reschedule": "POST",
  "/api/admin/seasons/events/initialize": "POST",
  "/api/admin/seasons/events/confirm": "POST",
  "/api/admin/seasons/events/start": "POST",
  "/api/admin/seasons/events/advance": "POST",
  "/api/admin/seasons/events/domestic-calendar": "POST",
  "/api/admin/seasons/events/international-draw": "POST",
  "/api/admin/seasons/events/international-calendar": "POST",
  "/api/admin/seasons/archive": "POST",
  "/api/admin/seasons/close": "POST",
  "/api/admin/world/reset": "POST"
});
export const ACCOUNT_ROUTE_METHODS=Object.freeze({
  "/api/account/password-reset/request": "POST",
  "/api/account/password-reset/complete": "POST",
  "/api/account/register": "POST",
  "/api/account/verify-email": "POST",
  "/api/account/change-password": "POST",
  "/api/account/change-email": "POST",
  "/api/account/profile": "POST",
  "/api/account/revoke-other-sessions": "POST",
  "/api/account/delete": "POST",
  "/api/account/login": "POST",
  "/api/account/logout": "POST",
  "/api/account/session": "GET",
  "/api/account/sessions": "GET",
  "/api/account/permissions": "GET",
  "/api/account/player-market/preview": "POST",
  "/api/account/player-market/loan/propose": "POST",
  "/api/account/player-market/loan/accept": "POST",
  "/api/account/player-market/loan/confirm": "POST",
  "/api/account/player-renewals/preview": "POST",
  "/api/account/player-renewals/sign": "POST",
  "/api/account/recent-searches": "GET",
  "/api/account/recent-searches/record": "POST",
  "/api/account/recent-searches/remove": "POST"
});
export function staticRouteMethod(routes,path){return Object.hasOwn(routes,path)?routes[path]:undefined}
export function trainingRoute(path){return /^\/api\/clubs\/([^/]+)\/training$/.exec(path)}
export function isTrainingTransportPath(path){return /^\/api\/clubs\/(?:IT|ENG|ES|DE|FR|PT|NL|BR)-(?:[1-9]|[1-3][0-9]|40)\/training$/.test(path)}
export const API_ROUTE_INVENTORY=Object.freeze([
  {
    "path": "/api/world",
    "example": "/api/world",
    "method": "GET",
    "access": "public",
    "query": "none"
  },
  {
    "path": "/api/world/history",
    "example": "/api/world/history",
    "method": "GET",
    "access": "public",
    "query": "none"
  },
  {
    "path": "/api/profiles/:username",
    "example": "/api/profiles/Agent01",
    "method": "GET",
    "access": "public",
    "query": "none"
  },
  {
    "path": "/api/matches",
    "example": "/api/matches?season=1&day=1",
    "method": "GET",
    "access": "public",
    "query": "season, day (required)"
  },
  {
    "path": "/api/matches/seasons/:season/competitions/:competition",
    "example": "/api/matches/seasons/1/competitions/IT-1",
    "method": "GET",
    "access": "public",
    "query": "none"
  },
  {
    "path": "/api/matches/:id",
    "example": "/api/matches/42",
    "method": "GET",
    "access": "public",
    "query": "none"
  },
  {
    "path": "/api/matches/:id/stats",
    "example": "/api/matches/42/stats",
    "method": "GET",
    "access": "public",
    "query": "none"
  },
  {
    "path": "/api/matches/:id/events",
    "example": "/api/matches/42/events",
    "method": "GET",
    "access": "public",
    "query": "none"
  },
  {
    "path": "/api/matches/:id/context",
    "example": "/api/matches/42/context?season=1&competition=IT-1",
    "method": "GET",
    "access": "public",
    "query": "season, competition (required)"
  },
  {
    "path": "/api/player-names",
    "example": "/api/player-names",
    "method": "GET",
    "access": "public",
    "query": "none"
  },
  {
    "path": "/api/players",
    "example": "/api/players?offset=0&contractSummary=1",
    "method": "GET",
    "access": "public",
    "query": "offset, sort/order, contractSummary and approved filters"
  },
  {
    "path": "/api/players/:id",
    "example": "/api/players/42",
    "method": "GET",
    "access": "public",
    "query": "none"
  },
  {
    "path": "/api/players/:id/stats",
    "example": "/api/players/42/stats",
    "method": "GET",
    "access": "public",
    "query": "none"
  },
  {
    "path": "/api/players/:id/contracts",
    "example": "/api/players/42/contracts",
    "method": "GET",
    "access": "public",
    "query": "none"
  },
  {
    "path": "/api/players/:id/portrait.webp",
    "example": "/api/players/42/portrait.webp",
    "method": "GET",
    "access": "public",
    "query": "none"
  },
  {
    "path": "/api/players/:id/progression",
    "example": "/api/players/42/progression?view=chart&period=season&season=1",
    "method": "GET",
    "access": "public",
    "query": "view, period, season (conditional)"
  },
  {
    "path": "/api/players/:id/matches",
    "example": "/api/players/42/matches?season=all&limit=20",
    "method": "GET",
    "access": "public",
    "query": "season, competition, cursor, limit"
  },
  {
    "path": "/api/clubs/:clubId/roster",
    "example": "/api/clubs/IT-1/roster",
    "method": "GET",
    "access": "public",
    "query": "none"
  },
  {
    "path": "/api/clubs/:clubId/roster/contracts",
    "example": "/api/clubs/IT-1/roster/contracts",
    "method": "GET",
    "access": "public",
    "query": "none"
  },
  {
    "path": "/api/clubs/:clubId/kits",
    "example": "/api/clubs/IT-1/kits",
    "method": "GET",
    "access": "public",
    "query": "none"
  },
  {
    "path": "/api/clubs/:clubId/roster/stats",
    "example": "/api/clubs/IT-1/roster/stats?season=1",
    "method": "GET",
    "access": "public",
    "query": "season (optional)"
  },
  {
    "path": "/api/clubs/:clubId/history",
    "example": "/api/clubs/IT-1/history",
    "method": "GET",
    "access": "public",
    "query": "none"
  },
  {
    "path": "/api/clubs/:clubId/seasons/:season/fixtures",
    "example": "/api/clubs/IT-1/seasons/1/fixtures",
    "method": "GET",
    "access": "public",
    "query": "none"
  },
  {
    "path": "/api/competitions/coefficients",
    "example": "/api/competitions/coefficients",
    "method": "GET",
    "access": "public",
    "query": "mode, scope, club (optional)"
  },
  {
    "path": "/api/competitions/:competition/seasons/:season",
    "example": "/api/competitions/IT-1/seasons/1",
    "method": "GET",
    "access": "public",
    "query": "none"
  },
  {
    "path": "/api/calendar/seasons/:season/days/:day",
    "example": "/api/calendar/seasons/1/days/1",
    "method": "GET",
    "access": "public",
    "query": "none"
  },
  {
    "path": "/api/account/change-email",
    "example": "/api/account/change-email",
    "method": "POST",
    "access": "account",
    "query": "none"
  },
  {
    "path": "/api/account/change-password",
    "example": "/api/account/change-password",
    "method": "POST",
    "access": "account",
    "query": "none"
  },
  {
    "path": "/api/account/delete",
    "example": "/api/account/delete",
    "method": "POST",
    "access": "account",
    "query": "none"
  },
  {
    "path": "/api/account/login",
    "example": "/api/account/login",
    "method": "POST",
    "access": "account",
    "query": "none"
  },
  {
    "path": "/api/account/logout",
    "example": "/api/account/logout",
    "method": "POST",
    "access": "account",
    "query": "none"
  },
  {
    "path": "/api/account/password-reset/complete",
    "example": "/api/account/password-reset/complete",
    "method": "POST",
    "access": "account",
    "query": "none"
  },
  {
    "path": "/api/account/password-reset/request",
    "example": "/api/account/password-reset/request",
    "method": "POST",
    "access": "account",
    "query": "none"
  },
  {
    "path": "/api/account/player-market/preview",
    "example": "/api/account/player-market/preview",
    "method": "POST",
    "access": "account",
    "query": "none"
  },
  {
    "path": "/api/account/player-market/loan/propose",
    "example": "/api/account/player-market/loan/propose",
    "method": "POST",
    "access": "account",
    "query": "none"
  },
  {
    "path": "/api/account/player-market/loan/accept",
    "example": "/api/account/player-market/loan/accept",
    "method": "POST",
    "access": "account",
    "query": "none"
  },
  {
    "path": "/api/account/player-market/loan/confirm",
    "example": "/api/account/player-market/loan/confirm",
    "method": "POST",
    "access": "account",
    "query": "none"
  },
  {
    "path": "/api/account/player-renewals/preview",
    "example": "/api/account/player-renewals/preview",
    "method": "POST",
    "access": "account",
    "query": "none"
  },
  {
    "path": "/api/account/player-renewals/sign",
    "example": "/api/account/player-renewals/sign",
    "method": "POST",
    "access": "account",
    "query": "none"
  },
  {
    "path": "/api/account/permissions",
    "example": "/api/account/permissions",
    "method": "GET",
    "access": "account",
    "query": "none"
  },
  {
    "path": "/api/account/profile",
    "example": "/api/account/profile",
    "method": "POST",
    "access": "account",
    "query": "none"
  },
  {
    "path": "/api/account/recent-searches",
    "example": "/api/account/recent-searches",
    "method": "GET",
    "access": "account",
    "query": "none"
  },
  {
    "path": "/api/account/recent-searches/record",
    "example": "/api/account/recent-searches/record",
    "method": "POST",
    "access": "account",
    "query": "none"
  },
  {
    "path": "/api/account/recent-searches/remove",
    "example": "/api/account/recent-searches/remove",
    "method": "POST",
    "access": "account",
    "query": "none"
  },
  {
    "path": "/api/account/register",
    "example": "/api/account/register",
    "method": "POST",
    "access": "account",
    "query": "none"
  },
  {
    "path": "/api/account/revoke-other-sessions",
    "example": "/api/account/revoke-other-sessions",
    "method": "POST",
    "access": "account",
    "query": "none"
  },
  {
    "path": "/api/account/session",
    "example": "/api/account/session",
    "method": "GET",
    "access": "account",
    "query": "none"
  },
  {
    "path": "/api/account/sessions",
    "example": "/api/account/sessions",
    "method": "GET",
    "access": "account",
    "query": "none"
  },
  {
    "path": "/api/account/verify-email",
    "example": "/api/account/verify-email",
    "method": "POST",
    "access": "account",
    "query": "none"
  },
  {
    "path": "/api/account/inbox",
    "example": "/api/account/inbox?filter=unread&limit=20",
    "method": "GET",
    "access": "account",
    "query": "filter, limit, cursor"
  },
  {
    "path": "/api/account/inbox/:id",
    "example": "/api/account/inbox/12345678-1234-4234-8234-123456789abc",
    "method": "GET",
    "access": "account",
    "query": "none"
  },
  {
    "path": "/api/account/inbox/:id/read",
    "example": "/api/account/inbox/12345678-1234-4234-8234-123456789abc/read",
    "method": "POST",
    "access": "account",
    "query": "none"
  },
  {
    "path": "/api/clubs/:clubId/training",
    "example": "/api/clubs/IT-1/training",
    "method": "GET|POST",
    "access": "account",
    "query": "none"
  },
  {
    "path": "/api/account/club-roles",
    "example": "/api/account/club-roles",
    "method": "GET",
    "access": "account",
    "query": "none"
  },
  {
    "path": "/api/account/club-roles/activity",
    "example": "/api/account/club-roles/activity",
    "method": "POST",
    "access": "account",
    "query": "none"
  },
  {
    "path": "/api/account/club-roles/invitations",
    "example": "/api/account/club-roles/invitations",
    "method": "POST",
    "access": "account",
    "query": "none"
  },
  {
    "path": "/api/account/club-roles/invitations/:id",
    "example": "/api/account/club-roles/invitations/12345678-1234-4234-8234-123456789abc",
    "method": "GET",
    "access": "account",
    "query": "none"
  },
  {
    "path": "/api/account/club-roles/invitations/:id/accept",
    "example": "/api/account/club-roles/invitations/12345678-1234-4234-8234-123456789abc/accept",
    "method": "POST",
    "access": "account",
    "query": "none"
  },
  {
    "path": "/api/account/club-roles/invitations/:id/decline",
    "example": "/api/account/club-roles/invitations/12345678-1234-4234-8234-123456789abc/decline",
    "method": "POST",
    "access": "account",
    "query": "none"
  },
  {
    "path": "/api/account/club-roles/invitations/:id/cancel",
    "example": "/api/account/club-roles/invitations/12345678-1234-4234-8234-123456789abc/cancel",
    "method": "POST",
    "access": "account",
    "query": "none"
  },
  {
    "path": "/api/account/club-roles/contracts/:id/disable-renewal",
    "example": "/api/account/club-roles/contracts/12345678-1234-4234-8234-123456789abc/disable-renewal",
    "method": "POST",
    "access": "account",
    "query": "none"
  },
  {
    "path": "/api/account/club-roles/contracts/:id/resign",
    "example": "/api/account/club-roles/contracts/12345678-1234-4234-8234-123456789abc/resign",
    "method": "POST",
    "access": "account",
    "query": "none"
  },
  {
    "path": "/api/account/club-roles/contracts/:id/dismiss",
    "example": "/api/account/club-roles/contracts/12345678-1234-4234-8234-123456789abc/dismiss",
    "method": "POST",
    "access": "account",
    "query": "none"
  },
  {
    "path": "/api/admin/audit",
    "example": "/api/admin/audit",
    "method": "GET",
    "access": "admin",
    "query": "category, operation, from, to, id, cursor, outcome"
  },
  {
    "path": "/api/admin/club-licenses",
    "example": "/api/admin/club-licenses",
    "method": "GET|POST",
    "access": "admin",
    "query": "none"
  },
  {
    "path": "/api/admin/club-licenses/accounts",
    "example": "/api/admin/club-licenses/accounts?q=Agent",
    "method": "GET",
    "access": "admin",
    "query": "q (required)"
  },
  {
    "path": "/api/admin/contracts",
    "example": "/api/admin/contracts",
    "method": "GET",
    "access": "admin",
    "query": "page or playerId"
  },
  {
    "path": "/api/admin/contracts/preview",
    "example": "/api/admin/contracts/preview",
    "method": "POST",
    "access": "admin",
    "query": "none"
  },
  {
    "path": "/api/admin/contracts/sign",
    "example": "/api/admin/contracts/sign",
    "method": "POST",
    "access": "admin",
    "query": "none"
  },
  {
    "path": "/api/admin/economy/clubs",
    "example": "/api/admin/economy/clubs",
    "method": "GET",
    "access": "admin",
    "query": "page, checkpoint, country, club, status"
  },
  {
    "path": "/api/admin/economy/ledger",
    "example": "/api/admin/economy/ledger",
    "method": "GET",
    "access": "admin",
    "query": "cursor, checkpoint, season, day, purpose, accountKind, reversal, from, to"
  },
  {
    "path": "/api/admin/economy/reconciliation",
    "example": "/api/admin/economy/reconciliation",
    "method": "GET",
    "access": "admin",
    "query": "none"
  },
  {
    "path": "/api/admin/economy/summary",
    "example": "/api/admin/economy/summary",
    "method": "GET",
    "access": "admin",
    "query": "season, view"
  },
  {
    "path": "/api/admin/inspection/access",
    "example": "/api/admin/inspection/access",
    "method": "GET",
    "access": "admin",
    "query": "none"
  },
  {
    "path": "/api/admin/matches",
    "example": "/api/admin/matches",
    "method": "GET",
    "access": "admin",
    "query": "season, competition, status, cursor"
  },
  {
    "path": "/api/admin/monitoring",
    "example": "/api/admin/monitoring",
    "method": "GET",
    "access": "admin",
    "query": "none"
  },
  {
    "path": "/api/admin/players",
    "example": "/api/admin/players",
    "method": "GET",
    "access": "admin",
    "query": "none"
  },
  {
    "path": "/api/admin/players/commit",
    "example": "/api/admin/players/commit",
    "method": "POST",
    "access": "admin",
    "query": "none"
  },
  {
    "path": "/api/admin/players/draft",
    "example": "/api/admin/players/draft",
    "method": "POST",
    "access": "admin",
    "query": "none"
  },
  {
    "path": "/api/admin/players/photo",
    "example": "/api/admin/players/photo",
    "method": "POST",
    "access": "admin",
    "query": "none"
  },
  {
    "path": "/api/admin/players/preview",
    "example": "/api/admin/players/preview",
    "method": "POST",
    "access": "admin",
    "query": "none"
  },
  {
    "path": "/api/admin/reset/options",
    "example": "/api/admin/reset/options",
    "method": "GET",
    "access": "admin",
    "query": "none"
  },
  {
    "path": "/api/admin/reset/preview",
    "example": "/api/admin/reset/preview",
    "method": "POST",
    "access": "admin",
    "query": "none"
  },
  {
    "path": "/api/admin/seasons/advance",
    "example": "/api/admin/seasons/advance",
    "method": "POST",
    "access": "admin",
    "query": "none"
  },
  {
    "path": "/api/admin/seasons/archive",
    "example": "/api/admin/seasons/archive",
    "method": "POST",
    "access": "admin",
    "query": "none"
  },
  {
    "path": "/api/admin/seasons/archives",
    "example": "/api/admin/seasons/archives",
    "method": "GET",
    "access": "admin",
    "query": "none"
  },
  {
    "path": "/api/admin/seasons/close",
    "example": "/api/admin/seasons/close",
    "method": "POST",
    "access": "admin",
    "query": "none"
  },
  {
    "path": "/api/admin/seasons/events",
    "example": "/api/admin/seasons/events",
    "method": "GET",
    "access": "admin",
    "query": "none"
  },
  {
    "path": "/api/admin/seasons/events/advance",
    "example": "/api/admin/seasons/events/advance",
    "method": "POST",
    "access": "admin",
    "query": "none"
  },
  {
    "path": "/api/admin/seasons/events/confirm",
    "example": "/api/admin/seasons/events/confirm",
    "method": "POST",
    "access": "admin",
    "query": "none"
  },
  {
    "path": "/api/admin/seasons/events/domestic-calendar",
    "example": "/api/admin/seasons/events/domestic-calendar",
    "method": "POST",
    "access": "admin",
    "query": "none"
  },
  {
    "path": "/api/admin/seasons/events/initialize",
    "example": "/api/admin/seasons/events/initialize",
    "method": "POST",
    "access": "admin",
    "query": "none"
  },
  {
    "path": "/api/admin/seasons/events/international-calendar",
    "example": "/api/admin/seasons/events/international-calendar",
    "method": "POST",
    "access": "admin",
    "query": "none"
  },
  {
    "path": "/api/admin/seasons/events/international-draw",
    "example": "/api/admin/seasons/events/international-draw",
    "method": "POST",
    "access": "admin",
    "query": "none"
  },
  {
    "path": "/api/admin/seasons/events/reschedule",
    "example": "/api/admin/seasons/events/reschedule",
    "method": "POST",
    "access": "admin",
    "query": "none"
  },
  {
    "path": "/api/admin/seasons/events/start",
    "example": "/api/admin/seasons/events/start",
    "method": "POST",
    "access": "admin",
    "query": "none"
  },
  {
    "path": "/api/admin/seasons/next-approve",
    "example": "/api/admin/seasons/next-approve",
    "method": "POST",
    "access": "admin",
    "query": "none"
  },
  {
    "path": "/api/admin/seasons/next-candidate",
    "example": "/api/admin/seasons/next-candidate",
    "method": "GET",
    "access": "admin",
    "query": "none"
  },
  {
    "path": "/api/admin/seasons/next-prepare",
    "example": "/api/admin/seasons/next-prepare",
    "method": "POST",
    "access": "admin",
    "query": "none"
  },
  {
    "path": "/api/admin/seasons/prepare",
    "example": "/api/admin/seasons/prepare",
    "method": "POST",
    "access": "admin",
    "query": "none"
  },
  {
    "path": "/api/admin/seasons/season-zero/confirm",
    "example": "/api/admin/seasons/season-zero/confirm",
    "method": "POST",
    "access": "admin",
    "query": "none"
  },
  {
    "path": "/api/admin/session",
    "example": "/api/admin/session",
    "method": "GET",
    "access": "admin",
    "query": "none"
  },
  {
    "path": "/api/admin/support",
    "example": "/api/admin/support",
    "method": "POST",
    "access": "admin",
    "query": "none"
  },
  {
    "path": "/api/admin/world",
    "example": "/api/admin/world",
    "method": "GET",
    "access": "admin",
    "query": "none"
  },
  {
    "path": "/api/admin/players/reset",
    "example": "/api/admin/players/reset",
    "method": "POST",
    "access": "admin",
    "query": "none"
  },
  {
    "path": "/api/admin/contracts/reset",
    "example": "/api/admin/contracts/reset",
    "method": "POST",
    "access": "admin",
    "query": "none"
  },
  {
    "path": "/api/admin/world/reset",
    "example": "/api/admin/world/reset",
    "method": "POST",
    "access": "admin",
    "query": "none"
  }
].map(Object.freeze));
export const DEV_ROUTE_EXCEPTIONS=Object.freeze([
  {
    "path": "/api/dev/club-kits",
    "method": "GET|POST",
    "policy": "local (loopback or opted-in LAN) or hosted DEV Preview; Admin permissions and write CSRF required; never Production"
  },
  {
    "path": "/api/dev/player-photo",
    "method": "GET|POST",
    "policy": "local (loopback or opted-in LAN) or hosted DEV Preview; Admin permissions and write CSRF required; never Production"
  },
  {
    "path": "/api/dev/environment",
    "method": "GET",
    "policy": "upstream Preview handshake only"
  },
  {
    "path": "/api/dev/inbox",
    "method": "GET",
    "policy": "explicit local mode only; not a shared Preview browser route"
  },
  {
    "path": "/api/dev/match-players",
    "method": "GET",
    "policy": "read-only player XI identity snapshot; local (loopback or opted-in LAN) or Admin-authenticated DEV Preview only; never Production"
  },
  {
    "path": "/api/dev/operator",
    "method": "GET|POST",
    "policy": "special local shared-D1 operator source only; never LAN/shared proxy"
  }
].map(Object.freeze));

// Route-specific handlers retain their current query errors and authorization order.
const ADMIN_QUERY_HANDLED=new Set([
  "/api/admin/audit",
  "/api/admin/matches",
  "/api/admin/monitoring",
  "/api/admin/inspection/access",
  "/api/admin/reset/options",
  "/api/admin/reset/preview",
  "/api/admin/economy/clubs",
  "/api/admin/economy/ledger",
  "/api/admin/economy/summary",
  "/api/admin/economy/reconciliation",
  "/api/admin/contracts",
  "/api/admin/contracts/preview",
  "/api/admin/contracts/sign",
  "/api/admin/club-licenses",
  "/api/admin/club-licenses/accounts",
  "/api/admin/players/draft",
  "/api/admin/world/reset"
]);
export function requiresGenericAdminQueryGuard(path){return Object.hasOwn(ADMIN_ROUTE_METHODS,path)&&!ADMIN_QUERY_HANDLED.has(path)}
const PUBLIC_ACCOUNT_COMMANDS=new Set(['/api/account/password-reset/request','/api/account/password-reset/complete','/api/account/register','/api/account/verify-email','/api/account/login']);
export function isPublicAccountCommand(path){return PUBLIC_ACCOUNT_COMMANDS.has(path)}
