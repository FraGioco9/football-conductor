---
name: fc-dev-environment
description: Check, set up, and troubleshoot the reproducible Football Conductor local development environment (Node.js 22, tools/dev-env.mjs profiles, backend/match-engine dependencies, Playwright/Chromium, and isolated local Worker/D1). Use when preparing a fresh checkout, diagnosing setup/dependency errors, or starting the isolated local server. Do not use for running CI certification workflows (use fc-ci-certification).
---

# Football Conductor — Reproducible Dev Environment

## When to use
- Checking Node.js version, dependencies, or Playwright/Chromium status on a fresh checkout or new machine.
- Running idempotent environment setup with `tools/dev-env.mjs` for the right profile (`auto`, `docs`, `backend`, `engine`, `browser`, `full`).
- Starting the isolated local Worker/D1 server or diagnosing local setup issues on Windows 11/PowerShell, Linux, or cloud sandboxes.

## When NOT to use
- Diagnosing GitHub Actions CI failures or managing IMPACT/FULL/REUSE certification → use `fc-ci-certification`.
- Authoring Worker routes or D1 migrations → use `fc-backend-api` or `fc-d1-migrations`.

## Authoritative sources
- Local environment guide: `docs/local-environment.md`
- Environment check & setup script: `tools/dev-env.mjs`
- Cloud environment descriptor: `.agents/environment.json`, `.nvmrc`
- Local dev server launcher: `tools/dev.mjs`

## Procedure
1. **Check before installing:** always run `node tools/dev-env.mjs check` first (read-only) to inspect Node.js 22, installed packages, caches, and Chromium availability. Starting a new conversation or resuming a PR from another agent never requires reinstalling an already-valid environment.
2. **Run idempotent setup for the needed profile:**
   - Default for current changes: `node tools/dev-env.mjs setup --profile auto`
   - Full environment (when working across backend, match-engine, and browser): `node tools/dev-env.mjs setup --profile full`
3. **Resume cleanly across machines or sandboxes:**
   - When continuing a PR on a fresh machine/container, verify `node tools/dev-env.mjs check` and install only the profile required by the resumed branch's changed files (`--profile auto` or a single needed profile).
   - Check `git status` and compare the local checkout against the remote PR HEAD (`node tools/agent-resume.mjs --pr <N>` or `git rev-parse HEAD`); remember that uncommitted local edits from another machine/session are not recoverable from GitHub.
4. **Start only the isolated local server & local validators:**
   - AI agents must **always** use `node tools/dev.mjs --local` (isolated local Worker + local SQLite/D1) and `node tools/backend-check.mjs` (local-only preflight fails closed with `UNKNOWN`/`environment` on missing deps and refuses remote D1 flags/configs).
   - **Never** run bare `node tools/dev.mjs` (which connects to shared remote DEV D1 and R2) without explicit owner authorization.
5. **Verify cross-platform portability:** keep commands and paths compatible with both Linux/bash and Windows 11/PowerShell (avoid POSIX-only symlinks or admin-only OS tweaks).
6. **Sync cross-platform skills if modified:** if canonical skills under `.agents/skills/` changed, run `node tools/sync-agent-skills.mjs` (and verify with `--check`).

## Verification & commands
```bash
node -v
node tools/dev-env.mjs check
node tools/dev-env.mjs setup --profile auto
node tools/backend-check.mjs --plan
node tools/dev.mjs --local
```

## Done criteria
- `node tools/dev-env.mjs check` reports Node.js 22 and required dependencies ready without redundant reinstalls.
- Local server runs cleanly in isolated `--local` mode.

## Authorization boundaries
- **Never connect to shared remote DEV D1/R2 (`node tools/dev.mjs` without `--local`), expose `.dev.vars` or tokens, modify personal machine/platform settings, or incur paid cloud/API costs without explicit owner authorization.**
