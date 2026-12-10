# Football Conductor — staged identity and migration

> **Historical approved kit and activation record.** #606/#864 completed the public and DEV rebrand. The staged SVGs and the original evidence below remain unchanged as the approved historical snapshot. Active assets are in `assets/brand/`; #895 may rename internal glyph identifiers there without altering artwork.

Owner-approved product name (issue #606). The kit was approved and activated in the Draft/HOLD rebrand branch; main, deployed pages, infrastructure and the economic denomination remain unchanged. The owner approved a new baton, conducting sweeps and football pitch symbol. The new mark is manually reconstructed as editable SVG groups (fc-sweeps, fc-baton, fc-pitch, fc-field-markings). The original palette, FOOTBALL outlines, layout and wordmark SVG dimensions are preserved for review; CONDUCTOR is set in outlined Inter Regular, matching the previous second-line weight. No webfont, raster, script or new runtime dependency.

| Layout | Dark | Light | Mono graphite | Mono white |
| --- | --- | --- | --- | --- |
| Horizontal | [SVG](horizontal-dark.svg) | [SVG](horizontal-light.svg) | [SVG](horizontal-mono-graphite.svg) | [SVG](horizontal-mono-white.svg) |
| Vertical | [SVG](vertical-dark.svg) | [SVG](vertical-light.svg) | [SVG](vertical-mono-graphite.svg) | [SVG](vertical-mono-white.svg) |

| Symbol | [SVG](symbol-dark.svg) | [SVG](symbol-light.svg) | [SVG](symbol-mono-graphite.svg) | [SVG](symbol-mono-white.svg) |

Favicons: [SVG](favicon.svg), [32px PNG](favicon-32.png), [ICO](favicon.ico) (16/24/32/48/64px). The compact icon intentionally uses a graphite rounded tile and thicker simplified pitch markings, for contrast on both browser themes. At 16px details are reduced; the recognizable silhouette is the priority. Monochrome field markings are transparent knockouts via an SVG luminance mask (white/black mask values are not artwork colors). SVG variants use only the existing brand color values. Owner approved the full vector kit on 2026-11-30. Domain and commercial trademark clearance are still open.

## Original activation procedure (historical)

> Superseded for current source by the merged #1036 and its exact-main certification in #1017. The historical instructions below document the original display-name-only activation, not the current browser storage, currency, cookie or protocol contract. For present release/rollback authority use #1017 and [Manual Cloudflare DEV Preview](../../manual-cloudflare-dev-preview.md).

1. Review the eight staged wordmarks against the active variants at actual desktop and mobile sizes, dark/light and mono. Review the approved baton/pitch concept in its reconstructed symbol, wordmarks and compact favicon.
2. Search the exact checkout for case-insensitive display-name occurrences, including `Football Architect`, `FOOTBALL ARCHITECT`, localized accessible names, metadata, title suffixes, email subjects and tests. Classify technical identifiers, historical evidence, economy references and user-facing strings before replacement. Preserve ARC/$ARC, existing persistent IDs, storage keys, cookies, API routes and resource names; any credit rename needs a distinct decision.
3. Change canonical sources including `templates/app-page.html`, `tools/generate-app-pages.mjs`, `tools/generate-club-pages.mjs`, applicable competition renderers, landing and guide, i18n/branding and relevant backend mail copy, docs and tests. Swap all active wordmarks together, replace symbol and favicon assets together with the staged new SVG/PNG/ICO files. Do not hand-edit generated HTML/manifests.
4. Run the existing generators on Node.js 22, then `node tools/generate-app-pages.mjs --check` and the relevant club/competition generator consistency checks; inspect resulting diff for unintended changes. Run branding, title, landing, guide, accessibility/localization, navigation and relevant Site/backend/browser suites from the CI guide. Check English, German, Spanish, French and Italian, desktop and iPhone Safari, refresh/first-paint geometry and mail copy where affected. Group mandatory CI at exact stable head; no economic or engine bypass.
5. After approval of the Draft/HOLD integration PR and separate release approval, plan GitHub repository name, domain registration/redirects, OAuth callbacks, allowed origins, email and Cloudflare Preview/Production changes. No D1 rename or migration is required for the display-name change. Keep DEV data and historical evidence intact.

## Evidence and limitations

Base reviewed: `6508db31681f51f886635ac3ddcb869d73fa903e`. Active horizontal and vertical SVG source, symbol, branding test, app template and generator inspected. Phase 1 retained the old compass; phase 2 replaces it with the owner-approved concept. Manual reconstruction uses smooth native paths and named groups. Standalone symbol variants were rasterized and visually inspected at 190px in Inkscape (including monochrome knockouts); compact favicon was rendered in CairoSVG at 16/24/32/48/64px and inspected at actual and enlarged sizes. SVG colors are exact; raster antialiasing/quantization introduces intermediate colors. At 16px the field details are necessarily limited. Wordmarks reuse the previous outlined lettering and original outer layout; full lockup browser visual QA remains pending. These checks are not a repository CI PASS. The initial local checkout was blocked by DNS. A separate read-only GitHub Actions runner recovered the generation; see the verified integration checkpoint below. Final exact-head CI and browser review remain required. No deployment, database, domain purchase or repository rename authorized by this preview.


## Integration checkpoint — 2026-11-30

- Owner-approved logo/favicon blobs (15) are active on the draft branch and byte-identical to the staged kit.
- Fixed the Rewards renderer title anchor and the canonical migration of the preserved neutral competition shell, alongside residual runtime title strings and test expectations.
- [Read-only generation run 46452007795](https://github.com/FraGioco9/football-conductor/actions/runs/46452007795) checked out immutable source `142a8ae48daf34699e71f366eae857d5f9afde76`. Node 22 canonical generation, `--check`, `git diff --check` and 158 targeted tests passed (0 failures).
- Imported all 47 generated HTML outputs from that run, independently matching each Git blob SHA to the generator's exported manifest. No generated manifests, sporting data or non-HTML generator outputs changed. The temporary workflow is confined to the separate recovery branch and is not part of this PR.
- Tracked text inventory after generation found no legacy brand in rendered HTML or live user-facing scripts. Retained old name only in historical documents, existing CI workflow name, crest metadata, source comments, negative assertion and the explicit compatibility-shell migration. Existing routes, storage keys, service names, hostnames and ARC/$ARC remain unchanged.
- Required final exact-head Site/backend/engine/Browser CI and visual QA remain pending; this run is narrow evidence, not FULL certification. Draft/HOLD; no merge or deploy authorized.
