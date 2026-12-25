# Local environment and Preview

Requires Node.js 22. Run `npm --prefix backend ci` once.

## Which command to use

| Command | Data | Use it for |
|---|---|---|
| `node tools/dev.mjs` | **Shared remote DEV D1**: the same accounts and world as Preview | Everyday work. Writes are visible to everyone on Preview |
| `node tools/dev.mjs --local` | Isolated Worker and D1 on this computer | Experiments, registration tests, anything disposable |
| `node tools/dev.mjs --shared https://app.preview.footballconductor.com` | The Worker already published on Preview | Trying local pages against the published backend |
| `node tools/dev.mjs --lan <private IPv4>` | None: `/api/*` is refused | Checking the layout on a phone |

The site opens at `http://localhost:2000` and the app at `http://app.localhost:2000`. The Worker listens on `127.0.0.1:8787`.

- The default mode needs a Cloudflare login through Wrangler. It uses the D1 database `football-conductor-dev` and the private EU bucket `fc-player-portraits-dev` (`backend/wrangler.shared-dev.toml`).
- The launcher never migrates, deploys or copies a database.
- Sign in separately on localhost and on Preview: cookies are not shared.
- In `--local` mode, register at `/account/register` and read the verification email at `/api/dev/inbox` (loopback only). The shared Worker has no local inbox.

## Local admin permissions

Stop the local Worker first, then:

```bash
node tools/dev-auth-admin.mjs status <email>
node tools/dev-auth-admin.mjs grant <email>
node tools/dev-auth-admin.mjs revoke <email>
```

Run `node tools/dev-auth-admin.mjs init` once if the local database has never been prepared. This wrapper applies changes immediately (`--apply`) via `backend/tools/admin-permissions.mts`; for dry-run inspection or finance grants (`economy-grant`/`economy-revoke`), see [Access and administration](access-and-admin.md).

## Troubleshooting

- **401 from `/api/player/permissions` before signing in** is expected.
- **Session problems after changing database:** clear the `app.localhost` cookies.
- **429:** too many attempts; wait for the limit to expire.
- **The launcher does not start:** check that ports 2000 and 8787 are free.

## Safety boundaries

- Nonproduction Workers run with `PLAYER_MODE=preview` and only accept a database marked `dev-preview`. A mismatch stops the request.
- Production has its own Worker, database and accounts. Nothing here can reach it.
- Preview uses the cookie `__Host-fc_player`; local development uses `fc_player_local`.

## Publishing to Preview

Preview is at `https://preview.footballconductor.com` (site) and `https://app.preview.footballconductor.com` (app and API).

The only release path is the manual GitHub workflow `manual-cloudflare-dev-preview.yml`, started by the owner from `main` with the exact commit in `expected_sha`. It requires a successful General CI run on that commit, runs no migration, never touches Production and checks the published pages and API at the end. Merging a PR does not publish anything.

An hourly job removes uncommitted player previews (`backend/src/player-preview-retention.ts`).

## Shared world operator (#791)

`tools/dev-operator.ps1` prepares the shared DEV world in separate phases: `start`, `status`, `fit-preview`, `rebase`, `prepare`, `fund-preview`, `fund`, `populate`, `sign`, `publish`, `settle`, `reserve-next`, `refresh-values`, `roster-check`.

- **Every phase that writes needs its own owner approval** and a fresh backup.
- It is off unless `FC_DEV_OPERATOR_SOURCE` holds the exact 40-character commit, and it only answers on loopback against the `dev-preview` database.
- After a timeout run `status` and resume. Never run two operations together.
- Rules for the resulting world are in [players and contracts](players-and-contracts.md).
