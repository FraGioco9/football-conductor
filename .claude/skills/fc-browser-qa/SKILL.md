---
name: fc-browser-qa
description: Run Playwright and Chromium visual QA, layout and navigation checks, dark/light theme inspection, first-paint performance checks, and reproducible screenshot evidence against the isolated local server. Use when verifying visual regressions, browser rendering, or responsive layout. Do not use for authoring templates/CSS/i18n code (use fc-frontend) or diagnosing general CI manifests (use fc-ci-certification).
---

# Football Conductor — Visual & Browser QA

## When to use
- Verifying visual rendering, layout spacing, loading/skeleton transitions, or navigation flows in a real browser.
- Inspecting dark/light theme regressions, responsive breakpoints, or first-paint performance.
- Producing reproducible Playwright/Chromium evidence and screenshots against the isolated local server.

## When NOT to use
- Editing HTML templates, page generators, CSS tokens, or translations → use `fc-frontend`.
- Debugging non-browser backend contracts, CI path filters, or test ownership manifests → use `fc-ci-certification`.

## Authoritative sources
- CI browser lanes & evidence rules: `docs/ci/README.md`, `docs/ci/evidence-checklist.md`
- Local environment & Playwright setup: `docs/local-environment.md`, `tools/dev-env.mjs`
- Browser test runners & perf tools: `tools/ci-general-browser.mjs`, `tools/fe-03-browser-profile.mjs`, `tools/benchmark-standings-first-paint.mjs`

## Procedure
1. **Verify Playwright & Chromium availability first:** run `node tools/dev-env.mjs check` before launching browser tests; install only if missing via `node tools/dev-env.mjs setup --profile auto`.
2. **Use the standard dev server or disposable CI runner:** run read-only visual QA against `node tools/dev.mjs` (never run destructive or mutating QA tests against Cloudflare Preview D1 or production hosts; mutating browser tests run strictly through isolated runners such as `tools/ci-general-browser.mjs`).
3. **Prioritize Chromium desktop for ordinary QA:** use desktop Chromium as the default fast check, while still respecting any mandatory WebKit/responsive checks required by CI.
4. **Capture concrete, reproducible evidence:**
   - Test both dark and light themes when UI styling changes.
   - Check console errors, failed network requests, layout overflow, skeleton-to-content transitions, and navigation persistence.
   - Record exact tested routes, viewport sizes, browser engine, and pass/fail counts truthfully.
5. **Be honest about device coverage:** distinguish clearly between emulated/headless Chromium and physical devices. **Never claim physical Safari, iOS, Android, or owner desktop QA was run unless actually executed on that device.**

## Verification & commands
```bash
node tools/dev-env.mjs check
node tools/ci-general-browser.mjs
node tools/ci-general.mjs site
```

## Done criteria
- Affected pages verified in Chromium with zero unexpected console/page errors or visual regressions.
- Evidence states exact browser engine, routes, themes, and any untested physical devices honestly.

## Authorization boundaries
- Never connect to remote DEV/Production URLs for QA mutations, deploy previews, or skip mandatory CI browser checks without explicit owner approval.
