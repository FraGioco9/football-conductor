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
| `backend` | Node.js 22 + `backend/` lockfile deps (Wrangler, TypeScript, Vitest, Miniflare, argon2id) | Backend contracts, typecheck, local Worker tooling, and isolated automated runtime tests |
| `engine` | Node.js 22 + `match-engine/` lockfile deps | Match Engine and physics simulations |
| `browser` | Node.js 22 + pinned Playwright (`--no-bin-links`) + Chromium | Frontend and browser QA |
| `full` | All of the above | Complete validation across lanes |
| `auto` | Selected from current Git changes using `ci-general.yml` path rules | Minimal setup for the active branch |

### AI platforms, caching, and persistence

| Environment | Configuration mechanism | Persistence across sessions | Manual owner step required |
|---|---|---|---|
| **Google Antigravity Cloud** | Repo-tracked `.agents/environment.json` (`node tools/dev-env.mjs setup --profile auto`; installs `browser`/`engine`/`full` on demand) | Persists within a paused conversation; each new conversation starts a fresh VM and re-runs `.agents/environment.json` automatically | None |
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

## AI context, sessions, models, and caching

Shared rules for dynamic context depth (`LIGHT` / `STANDARD` / `DEEP`), progressive repository search, and contextual noise exclusions live in [AGENTS.md](../AGENTS.md). This section documents platform-specific session hygiene, model profiles, native caching, and usage metrics for OpenAI Codex, Claude Code, and Google Antigravity.

### Conversation lifecycle and environment reuse

- **Stay in the same conversation** when continuing the same issue or PR, fixing regressions within the same scope, completing an active verification, or while prior context remains relevant.
- **Start a new conversation** when beginning an independent issue or new phase, when prior context is mostly irrelevant or polluted by failed attempts, or when recovering authoritative state from GitHub is cleaner.
- **New conversation != new environment:** starting a fresh chat does not require reinstalling `backend/`, `match-engine/`, or Playwright dependencies if `node tools/dev-env.mjs check` already passes.
- **Compact or use side chats** when the same task grows long: `/compact` (all three platforms), `/clear` and `/rewind` (Claude Code), `/new` and `/side` (Codex), `/btw` (Antigravity).

### Safe compaction checklist

Before compacting or switching sessions, preserve: active issue and PR, goal, acceptance criteria, explicit owner authorizations, forbidden operations (hard stops), approved decisions, active branch and HEAD SHA, uncommitted edits, touched files, tests executed, exact-head CI evidence, open issues, and the next concrete action. Condense verbose tool logs, superseded attempts, temporary reasoning, stale reads, and overridden details.

After compaction, re-verify live repository state (`git status`, `git rev-parse HEAD`), applicable authorizations, and critical evidence — never treat an AI-generated summary as authoritative on its own, and do not create permanent checkpoint files (for structured cross-agent resumption, see [Cross-agent handoff, quota visibility, and lifecycle limits](#cross-agent-handoff-quota-visibility-and-lifecycle-limits)).

### Cross-agent handoff, quota visibility, and lifecycle limits

Cross-agent handoff between OpenAI Codex, Claude Code, and Google Antigravity relies solely on GitHub (issues, PRs, branches/commits, exact-head Actions runs) plus the shared rules in `AGENTS.md` and `fc-github-workflow` / `fc-ci-certification` / `fc-dev-environment`.

#### Context window vs subscription quota vs lifecycle hooks

Do not confuse **context window exhaustion** (handled by `/compact` or a fresh chat) with **subscription quota exhaustion** (rolling 5-hour/weekly/plan limits). Verified platform visibility:

| Platform | Context window visibility | Subscription quota & reset visibility | Lifecycle hooks / events | Reliable pre-quota-cutoff signal to the agent? |
|---|---|---|---|---|
| **OpenAI Codex** | CLI prompt shows `% context left`; `/status` shows active model and token usage | User checks `/status` (CLI) or ChatGPT/Codex usage UI | Local CLI/app `hooks.json` (`SessionStart`, `PreCompact`, `PostCompact`, `Stop`, `Interrupt`, `SessionEnd` 1–3s timeout on normal close/archive/30m idle; not run in cloud-only sandboxes without local access) | **No** — no guaranteed mid-turn warning before a hard quota stop |
| **Claude Code** | `/context` and status line (`used_percentage`) show context window usage | User checks `/usage` (plan limits and attribution breakdown) | `PreCompact`, `PostCompact`, `Stop`, `StopFailure` (fires *after* API/rate-limit error), `SessionEnd` (`clear`/`logout`/`prompt_input_exit`/`other`); local hooks may not run in cloud sessions | **No** — `StopFailure` fires after failure, not before cutoff |
| **Google Antigravity** | Opt-in App/IDE `Context and quota indicator` (`Settings > Appearance > Advanced Settings > Chat Layout`) and CLI `/context` | User checks `Settings > Usage` (5-hour/weekly limits on personal/Team plans; unavailable on Enterprise/GCP ToS) or CLI `/usage` (`/quota`) | Workspace/user `hooks.json` (`SessionStart`, `PreToolUse`, `PostToolUse`, `PreInvocation`, `PostInvocation`, `Stop`, fail-open, local-only) | **No** — agent does not receive live remaining quota or reset timestamps |

- **Honest limit:** never claim an agent can always intercept subscription quota exhaustion, and never scrape UIs, call private APIs, or run external quota monitors.
- **Primary protection:** progressive GitHub checkpointing (`### Implementation status` in issue/PR body) and coherent Draft-branch commits at natural milestones during normal work.
- **When an imminent interruption IS known** (user announces pause/handoff, visible quota/context warning, or planned compaction): (1) do not start new broad tasks, (2) consolidate finished work, (3) verify `git status` and `git diff`, (4) push safe authorized commits, (5) update the issue/PR checkpoint in place, (6) record tests, blockers, and next concrete action, (7) tell the owner how to resume in one Italian line (e.g., `"Il lavoro è recuperabile dalla PR #N. Per continuare con un'altra AI scrivi: Continua la PR #N."`) and explicitly declare any local-only unpublished edits.

#### Optional read-only resume helper and clean environments

When local `gh` and `git` are available (Linux or Windows 11/PowerShell), any agent may optionally run:

```bash
node tools/agent-resume.mjs --pr <N>      # read-only resume snapshot for a PR
node tools/agent-resume.mjs --issue <N>   # read-only resume snapshot for an issue
node tools/agent-resume.mjs --pr <N> --json
```

This helper is strictly read-only, never executes GitHub text, never modifies Git or CI, and is **not mandatory** for agents using native GitHub connectors. When resuming on a new machine or cloud container, run `node tools/dev-env.mjs check` first and install only missing profiles (`node tools/dev-env.mjs setup --profile auto`); never reinstall dependencies that already pass.

### Model and reasoning effort profiles

Practical starting guidelines (not empirical benchmarks). Different models and reasoning levels do not consume subscription quota equally; agents never switch models automatically or modify personal account settings.

| Task type | OpenAI Codex | Claude Code | Google Antigravity |
|---|---|---|---|
| Documentation | `GPT-6.1 Terra` or `GPT-6.2 Sol` (`Light`/`Medium`) | `haiku` or `sonnet` (low/medium effort) | `Gemini Helium` (`Low`/`Medium`) |
| Small fixes | `GPT-6.2 Sol` (`Light`/`Medium`) | `sonnet` (or `haiku` for trivial copy) | `Gemini Helium` (`Medium`) |
| Ordinary backend | `GPT-6.2 Sol` (`Medium`) | `sonnet` (medium effort) | `Gemini Neon` (`Medium`) |
| Complex backend | `GPT-6.3 Astra` (`High`) | `opus` (high effort) | `Gemini Neon` (`High`) |
| Database & integrity | `GPT-6.3 Astra` (`High`) | `opus` (high effort) | `Gemini Neon` (`High`) |
| Economy V2 | `GPT-6.3 Astra` (`High`/`Extra High`) | `opus` (high effort) | `Gemini Neon` (`High`/`Extra`) |
| Match Engine | `GPT-6.3 Astra` (`High`/`Extra High`) | `opus` (high effort) | `Gemini Neon` (`High`/`Extra`) |
| CI diagnosis | `GPT-6.2 Sol` (`Medium`; `High` if cross-lane) | `sonnet` (`opus` for complex failures) | `Gemini Helium` (`High`) or `Gemini Neon` (`Medium`) |
| Frontend & QA | `GPT-6.2 Sol` (`Medium`) | `sonnet` (medium effort) | `Gemini Helium` (`High`) or `Gemini Neon` (`Medium`) |

- **Codex:** use `Medium` by default for routine work, `High` for complex tasks, and `Extra High` only when justified; `Max`/`Ultra` are optional and never required.
- **Claude Code:** use `sonnet` for ordinary tasks and `opus` for complex/high-risk tasks; avoid `fable` unless explicitly requested (may draw on usage credits rather than included plan limits).
- **Antigravity:** use `Gemini Helium` for simple/focused tasks and `Gemini Neon` for ordinary/complex work with proportional thinking effort (`Low`/`Medium`/`High`/`Extra`); subagent/tool selectors may display corresponding tier labels (`flash_lite`/`flash`/`pro`). `Orchestrator` and subagents are optional and not required (advanced Antigravity integrations are deferred to `AI-HARNESS-08`).

### Native prompt caching and MCP

All three platforms work best with a stable `AGENTS.md` prefix, progressive `.agents/skills/` (`.claude/skills/`) loading, and on-demand MCP tool loading:

- **Claude Code:** caches the prefix across System Prompt → Project Context (`CLAUDE.md`/`@AGENTS.md`) → Conversation. MCP tool definitions are deferred by default via Tool Search. Switching models mid-session (including `opusplan` toggles) invalidates the cache; inspect hits with `/usage`.
- **OpenAI Codex:** automatically caches unchanged prompt prefixes across turns and discovers skills progressively; check context and limits with `/status` and keep prefix instructions stable.
- **Google Antigravity:** injects only skill names/descriptions at startup (loading full `SKILL.md` on demand) and lazy-loads MCP tool schemas. Disabling unused personal/workspace plugins and MCP servers in Antigravity's Plugins settings (for example unused hosting or Workspace plugins) reduces fixed per-turn system-prompt overhead without affecting project rules or safety.

Do not assume cached tokens map 1:1 to subscription quota savings. Never add custom prompt caches, API proxies, vector databases, external RAG, indexing services, extra MCP servers, or paid infrastructure, and never modify personal MCP/plugin settings automatically.

### Usage and quota metrics

Keep these metrics strictly distinct when evaluating efficiency: context size, tokens processed (when exposed), cached tokens (when exposed), reasoning effort, tool call count, retry count, wall-clock execution time, and actual subscription quota consumption (when measurable). Never fabricate savings percentages, never call paid APIs just to collect metrics, and never enable paid overages or automatic credit spending.

## Which command to use

| Command | Data | Use it for |
|---|---|---|
| `node tools/dev.mjs` | **Cloudflare Preview D1 & R2**: the same accounts, world, kits, and photos as Preview | Everyday development (frontend, local Worker, Kit Editor, Photo Review, Match Engine LAB). Writes are visible on Preview |
| `node tools/dev.mjs --lan <private IPv4>` | **Cloudflare Preview D1 & R2** over an explicitly selected owned RFC1918 LAN IP (`http://<IP>:2000`) | Testing full app flows — including `/api/*`, sign-in, authenticated player pages, Admin pages, Debug Settings, Kit Editor, Photo Review and Match Engine — from a phone or another device on the same private LAN. Writes are visible on Preview |

The site opens at `http://localhost:2000` and the app at `http://app.localhost:2000`. The Worker always listens on `127.0.0.1:8787` (never directly exposed on LAN).

- Ordinary development needs a Cloudflare login through Wrangler. It uses the shared Preview D1 database `football-conductor-dev` and private EU R2 bucket `fc-player-portraits-dev` (`backend/wrangler.shared-dev.toml`).
- Do not create local development databases. Automated tests (Vitest/Miniflare, SQLite integrity, migration checks, browser CI) remain strictly on ephemeral isolated databases and never mutate Preview D1 or call CheapestImagen.
- The launcher never migrates, deploys or copies a database.
- Sign in separately on localhost, on a LAN IP, and on Preview: cookies are host-only and never shared across hosts.
- In `--lan` mode, only the explicitly selected RFC1918 interface assigned to this PC is accepted (`PLAYER_LAN_ORIGIN=http://<IP>:2000`, `PLAYER_MODE=local` only), and everything else works as on localhost, including the DEV tools and their sidebar links. Only `/api/dev/operator` and `/api/dev/inbox` stay closed to other devices; `--lan` does not switch them off on this PC.
- Kit Editor, Photo Review and Match Engine need an Admin session, both on localhost and on LAN.
- LAN pages use plain HTTP, so browsers hide secure-context APIs. `assets/theme.js` supplies `crypto.randomUUID` there for every page; clipboard buttons fall back to their manual-copy message.

## Troubleshooting

- **401 from `/api/player/permissions` before signing in** is expected.
- **Session problems after changing database:** clear the `app.localhost` cookies.
- **429:** too many attempts; wait for the limit to expire.
- **The launcher does not start:** check that ports 2000 and 8787 are free.

## Safety boundaries

- Nonproduction Workers run with `PLAYER_MODE=preview` and only accept a database marked `dev-preview`. A mismatch stops the request.
- Production has its own Worker, database and accounts. Nothing here can reach it.
- Preview uses the cookie `__Host-fc_player`; local development (loopback and `--lan`) uses the host-only cookie `fc_player_local` (`HttpOnly; SameSite=Strict; Path=/`) with strict `Origin` and `X-CSRF-Token` checks.

## Publishing to Preview

Preview is at `https://preview.footballconductor.com` (site) and `https://app.preview.footballconductor.com` (app and API).

The only release path is the manual GitHub workflow `manual-cloudflare-dev-preview.yml`, started by the owner from `main` with the exact commit in `expected_sha`. It requires a successful General CI run on that commit, runs no migration, never touches Production and checks the published pages and API at the end. Merging a PR does not publish anything.

An hourly job removes uncommitted player previews (`backend/src/player-preview-retention.ts`).

## Shared world operator (#791)

`tools/dev-operator.ps1` prepares the shared DEV world in separate phases: `start`, `status`, `fit-preview`, `rebase`, `prepare`, `fund-preview`, `fund`, `populate`, `sign`, `publish`, `settle`, `reserve-next`, `refresh-values`, `execute-loan`, `cancel-loan`, `roster-check`.

- **Every phase that writes needs its own owner approval** and a fresh backup.
- It is off unless `FC_DEV_OPERATOR_SOURCE` holds the exact 40-character commit, and it only answers on loopback against the `dev-preview` database. It can be used while `--lan` is on, but only from this PC.
- New opening funding uses `rewardVersion: "economy-v2-v1"`. Provide the funding policy version, free reserve and issuance limit. The server calculates the club funding amounts.
- `status` shows the next due loan and whether it can still start. `execute-loan` starts every loan due today; `cancel-loan` closes only that next loan, and only when it can no longer start. See [loan execution](players-and-contracts.md#loan-execution).
- After a timeout run `status` and resume. Never run two operations together.
- Rules for the resulting world are in [players and contracts](players-and-contracts.md).
