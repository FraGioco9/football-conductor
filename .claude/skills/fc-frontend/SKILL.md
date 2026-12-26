---
name: fc-frontend
description: Build and maintain Football Conductor static HTML page templates, Node.js page generators, vanilla JS views, custom CSS design tokens, dark/light themes, 5-language i18n (EN/DE/ES/FR/IT), skeletons, and accessibility. Use when editing templates, generators, assets/app.css, assets/app.js, competition/club pages, or translations. Do not use for Playwright visual QA or screenshot regression runs (use fc-browser-qa).
---

# Football Conductor — Frontend & Generated Pages

## When to use
- Editing `templates/app-page.html` or Node.js page generators (`tools/generate-app-pages.mjs`, `tools/generate-club-pages.mjs`, `tools/render-competition-page.mjs`).
- Updating vanilla JS views (`assets/app.js`, `assets/landing.js`, `assets/competition-page.js`, `assets/club-page.js`) or custom CSS (`assets/app.css`, `assets/landing.css`).
- Adding or fixing i18n keys (`data-app-i18n` across EN, DE, ES, FR, IT), dark/light theme tokens, loading skeletons, or accessibility attributes.

## When NOT to use
- Running Playwright browser checks, capturing visual screenshots, or profiling first paint → use `fc-browser-qa`.
- Editing portrait pixel pipelines or Kit Editor garment segmentation → use `fc-portraits-kits`.

## Authoritative sources
- Frontend architecture, components, and accessibility: `docs/architecture/frontend.md`
- Template and generators: `templates/app-page.html`, `tools/generate-app-pages.mjs`, `tools/generate-club-pages.mjs`, `tools/render-competition-page.mjs`
- Core CSS & JS: `assets/app.css`, `assets/landing.css`, `assets/app.js`, `assets/landing.js`, `assets/competition-page.js`, `assets/club-page.js`, `assets/routes-registry.js`

## Procedure
1. **Search sources, never hand-edit generated HTML or manifests:** scope initial searches to `templates/`, `assets/`, `tools/generate-*.mjs`, and `tools/render-*.mjs` (skip generated `clubs/`, `competitions/`, `*/index.html`, and manifests unless directly debugging output). Always regenerate with the Node.js generators.
2. **Reuse existing UI patterns and design tokens:** match the competition and club detail pages as the visual style model (dropdowns, tooltips, skeletons, buttons, spacing, dark/light CSS variables). Avoid copy-pasting logic (keep utilities DRY).
3. **Keep all 5 languages complete:** whenever adding or changing `data-app-i18n` keys, update all 5 inline translation maps (`EN` default, `DE`, `ES`, `FR`, `IT`).
4. **Maintain loading, navigation, and accessibility:** preserve skeleton states, keyboard navigation, semantic landmarks, and dark/light contrast across themes.
5. **Check generation consistency and frontend contracts:** run `--check` and targeted site tests while iterating, then full site checks before finalizing.

## Verification & commands
```bash
node tools/generate-app-pages.mjs --check
node --test --test-reporter=dot tests/<affected-test>.test.mjs
node tools/ci-general.mjs site
```
*(Run `node tools/diagnose-generated-drift.mjs` only if `generate-app-pages.mjs --check` fails.)*

## Done criteria
- `node tools/generate-app-pages.mjs --check` passes with zero drift.
- All 5 languages and both dark/light themes are consistent and free of broken UI states.
- Site tests and `node tools/ci-discovery.mjs` pass.

## Authorization boundaries
- Do not change unrelated page designs, brand identity/crests, or introduce unapproved UX/product flows without owner approval. Never deploy or publish the site (Cloudflare Preview/Production).
