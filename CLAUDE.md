# CLAUDE.md — Football Conductor

The full agent policy, hard stops and safety boundaries are imported from `AGENTS.md`:

@AGENTS.md

## What is this

An online football management game where players handle both the presidential and managerial side of running a club. Alternative football universe with real countries, fictional clubs and divisions. Season 0, not yet playable. Solo project; the owner has limited coding experience — keep explanations simple, show next steps clearly, and avoid unnecessary jargon.

## Tech stack

- **Frontend:** static HTML generated from `templates/app-page.html` by Node.js generators (`tools/generate-app-pages.mjs`, `tools/generate-club-pages.mjs`, `tools/render-competition-page.mjs`). Vanilla JS, custom CSS — no frameworks.
- **Backend:** Cloudflare Worker + D1 (SQLite). Source in `backend/src/`.
- **i18n:** inline translation objects in JS files, keyed by `data-app-i18n` attributes. Five languages: EN (default), DE, ES, FR, IT.
- **Themes:** dark/light via CSS, toggled in settings.
- **Hosting:** Vercel (frontend), Cloudflare (Worker/D1).
- **Publishing:** by the owner's choice, Vercel does **not** publish the site automatically when a PR is merged into `main`. Merging and publishing are separate steps: publishing always needs explicit owner approval. Authorizing a merge never authorizes publishing.

## Essential commands (Node.js 22)

```bash
npm --prefix backend ci                        # install backend deps
node tools/dev.mjs                             # local Worker + shared remote DEV D1
node tools/dev.mjs --local                     # fully isolated local Worker/D1
node tools/generate-app-pages.mjs --check      # read-only generation consistency check
npm --prefix backend run typecheck             # TypeScript check
npm --prefix backend run test:contracts        # backend contract tests
node tools/ci-discovery.mjs                    # CI discovery
```

## Key source files

| Area | Files |
|------|-------|
| Page template + generators | `templates/app-page.html`, `tools/generate-*.mjs`, `tools/render-competition-page.mjs` |
| Registries (routes, rules, sport) | `assets/routes-registry.js`, `assets/sporting-contract.js`, `assets/rules-registry.js` |
| Core CSS | `assets/app.css`, `assets/landing.css` |
| Core JS | `assets/app.js`, `assets/landing.js` |
| Backend API | `backend/src/index.ts`, `backend/src/http-player.ts`, `backend/src/http-admin.ts` |
| D1 persistence + migrations | `backend/src/world-repository.ts`, `backend/migrations/` |
| Match Engine (DEV-only lab) | `match-engine/src/`, `match-engine/README.md` |
| World data | `data/clubs.json`, `data/divisions-registry.csv` |
| Competition/club page JS | `assets/competition-page.js`, `assets/club-page.js` |

## Working rules

1. **Never hand-edit generated HTML or manifests.** Always use the generators.
2. **Visual consistency is mandatory.** New pages must reuse existing UI components (dropdowns, tooltips, skeletons, buttons, layout patterns). Reference competition and club detail pages as the style model.
3. **DRY code.** Generalize logic to avoid repetition; extract shared utilities rather than copy-pasting.
4. **Plan first.** Always propose a plan and wait for approval before implementing.
5. **Language:** GitHub (commits, PRs, code comments) in English. Chat in Italian.
6. **Keep it simple.** The owner is not a developer — summaries over technical deep-dives, always show the next step.
7. **Roadmap:** track progress against [Roadmap issue #681](https://github.com/FraGioco9/football-conductor/issues/681). Check off items on each merged PR. Always use GitHub checklists (`- [ ]` / `- [x]`) for roadmaps and progress tracking — no tables for status.
8. **Economy calibration:** see [issue #1068](https://github.com/FraGioco9/football-conductor/issues/1068) for current parameters and decisions.
9. **Keep docs current:** when a PR changes a rule or behavior described in `docs/`, update that page in the same PR. One page per topic, listed in `docs/README.md`: edit the existing page instead of adding a new file, and keep progress and status in issues.

## Branch naming

Format: `type/issue-short-description` — English, lowercase, hyphens, 2-5 descriptive words. Omit the number when there is no issue.

- `feat` new functionality · `fix` bug fix · `refactor` same behavior, cleaner code · `perf` speed
- `assets` crests, photos, images · `ci` automated checks and tests · `docs` documentation · `chore` other maintenance

Examples: `fix/1147-tied-records`, `ci/842-impact-planner`, `docs/branch-naming`.

- **One branch per task.** Do not reuse a branch for unrelated work.
- **Replace auto-assigned random names** (e.g. `claude/epic-ride-xgfyjq`). Once the task is clear and before the first push, create a correctly named branch from the latest `main` and push only that one. The owner explicitly authorizes pushing to branches that follow this convention, even when the session was assigned a different branch.
- Do not rename or delete existing branches because of this rule.

## Issue and PR titles

English, short, no trailing period. Existing titles are not renamed.

| | Format | Example |
|---|---|---|
| Issue | `AREA-NN — Short summary` | `KITS-05 — Show club kits on the club home page` |
| PR | `type(issue): short summary` | `fix(1119): serve archived player photos` |
| PR without issue | `type: short summary` | `docs: add title conventions` |

- **Issue:** reuse an existing area when one fits, with its next free number (check open and closed issues).
- **PR:** use the same types as branch names. The PR title becomes the commit title on `main`.
- **No status in titles** (`[HOLD]`, `[Draft]`): use GitHub's Draft state for PRs and the body for issues.

## Issue and PR bodies

- **Keep them short and simple:** what, why, current status. No long logs or technical deep-dives; link to them instead.
- **Every issue has a checklist** (`- [ ]` / `- [x]`) that tracks progress, one line per step.
- **Update the body after every significant step** (scope change, completed step, blocker, new decision), in the issue, the PR or both. Edit the existing text so it always shows the current state; do not append a history.
- Tick an item only when it is really done.

## World facts (do not invent)

- 8 countries, 16 domestic divisions (2 per country), 320 club identities.
- 2 international cups (Sovereign Cup, Federation Cup), 56 sporting days.
- Season 0 is unstarted. D1 is the source of truth for verified world state.
- **The world is unique and shared** — there are no save files, multiple careers or parallel universes. Every player shares the same persistent world.
- Canonical sporting data comes from registries and D1 — never fabricate results, scores or historical data.
