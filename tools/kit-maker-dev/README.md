# KIT-02 — isolated editor (I03)

From the repository root with Node 22: `node tools/kit-maker-dev/server.mjs`. Open http://127.0.0.1:2100/. Separate loopback-only process, not the normal app, shared DEV or Preview. No Worker, database, account, deployment, browser storage or remote service. Reads canonical IT-1 identity and published crest assets at startup. PLAYER 10 is solely an editor example. Save session is an in-memory checkpoint; refreshing restores demo defaults. Third absent until created. Theme/locale switches and slot changes preserve draft state. Warnings are same-color diagnostics, not the final contrast policy. Final fonts, all-club defaults, normal app styling/navigation, effective President authority, persistence, browser QA and publication remain later gates.

Focused tests: `node --test tests/kit-geometry.test.mjs tests/kit-renderer.test.mjs tests/kit-dev-editor.test.mjs`.

Owner visual follow-up: the standalone preview loads the canonical site landing.css and app.css directly, reuses app-panel, app-link, app-competition-tab, app-theme-choice and language-trigger, and adds only scoped layout/control adaptations. Native select/checkbox/range behavior is retained; browser popup rendering and final app-shell integration remain unverified. No world defaults generated.

Visual follow-up: all dropdowns (including language) use canonical site trigger/menu/option/chevron styles and local accessible combobox behavior; the palette is now direct swatch buttons with a check, localized accessible names and hex in tooltips. No free color input. Native HTTP and physical browser QA remain pending.
