# Local environment and Preview

Requires Node.js **22** (pinned in `.nvmrc`).

## Reproducible environment setup

Use `tools/dev-env.mjs` on both Windows 11/PowerShell and Linux to verify or install only what the current task needs. It is idempotent, reads exact versions from `backend/package-lock.json`, `match-engine/package-lock.json`, and `.github/workflows/ci-general.yml`, and never touches remote D1, runs migrations, deploys, or stores credentials.

```bash
node tools/dev-env.mjs check                     # read-only check of all components (no installs)
node tools/dev-env.mjs check --profile backend   # read-only check for a single profile
node tools/dev-env.mjs setup --profile auto      # install only what current git changes need
node tools/dev-env.mjs setup --profile full      # install all components (skips already-matching ones)
```

### Task-proportional profiles

| Profile | Components | Use it for |
|---|---|---|
| `docs` | Node.js 22 only | Documentation edits and code review (zero npm installs) |
| `backend` | Node.js 22 + `backend/` lockfile deps (Wrangler, TypeScript, Vitest, Miniflare, argon2id) | Backend contracts, typecheck, isolated local Worker/D1 (`--local`) |
| `engine` | Node.js 22 + `match-engine/` lockfile deps | Match Engine and physics simulations |
| `browser` | Node.js 22 + pinned Playwright (`--no-bin-links`) + Chromium | Frontend and browser QA |
| `full` | All of the above | Complete validation across lanes |
| `auto` | Selected from current Git changes using `ci-general.yml` path rules | Minimal setup for the active branch |

### AI platforms, caching, and persistence

| Environment | Configuration mechanism | Persistence across sessions | Manual owner step required |
|---|---|---|---|
| **Google Antigravity Cloud** | Repo-tracked `.agents/environment.json` (`node tools/dev-env.mjs setup --profile full`) | Persists within a paused conversation; each new conversation starts a fresh VM and re-runs `.agents/environment.json` automatically | None |
| **Codex Cloud** | UI-managed environment (`Settings > Codex Cloud > Environments`) | **Persistent snapshot**: publishing captures the prepared filesystem and preserves dependency caches across new tasks | One-time: set Install script to `node tools/dev-env.mjs setup --profile full` (with Package managers network access, add `cdn.playwright.dev` under Additional allowed domains for Chromium, or use `--profile backend` + `--profile engine`), then click **Publish** |
| **Claude Code Cloud** | UI-managed environment (`claude.ai/code` → environment selector → New/Edit environment) | **Cached VM**: Anthropic caches the environment after the Setup script runs on first boot | One-time: set Network access to `Limited` (Package managers) + `cdn.playwright.dev` in Allowed domains, and set the Setup script to enter `/home/user/football-conductor` before running `node tools/dev-env.mjs setup --profile full` (see snippet below) |
| **Local (Windows 11 / Linux)** | `.nvmrc` + `node tools/dev-env.mjs setup --profile <name>` | **Persistent on disk**: repeat runs skip matching lockfile packages and Chromium in under 1 second | Run once per machine or after lockfile updates |
| **GitHub Actions** | Native `actions/setup-node` npm cache, `mcr.microsoft.com/playwright` container image, and `actions/cache` for `~/.cache/ms-playwright` | **Cached across workflow runs** | None |

Claude Code Cloud runs its setup script from `/home/user` rather than the repository root, so use:

```bash
set -euo pipefail
if [ -f /home/user/football-conductor/tools/dev-env.mjs ]; then
  cd /home/user/football-conductor
fi
node tools/dev-env.mjs setup --profile full
```

### Known limitations

- **Playwright root symlinks:** `tools/publication-guard.mjs` rejects any symlink inside the repository root. `tools/dev-env.mjs` installs root Playwright with `--no-bin-links` so root `node_modules/` stays symlink-free.
- **Linux `backend/node_modules/.bin` + publication tests:** on Linux, `npm --prefix backend ci` creates symlinks in `backend/node_modules/.bin/` (needed by `wrangler`, `tsc`, and `vitest`). Running `tests/publication-gate.test.mjs` or `match-engine/tests/lab-route.test.mjs` in the same checkout on Linux will fail on those symlinks; CI avoids this by running `site`, `engine`, and `backend` in separate clean jobs.
- **Cloud network allowlists:** both Claude Code Cloud (`Limited`) and Codex Cloud (`Package managers`) block `cdn.playwright.dev` by default; allow `cdn.playwright.dev` for `--profile full` / `--profile browser`, or run `--profile backend` and `--profile engine` instead.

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
