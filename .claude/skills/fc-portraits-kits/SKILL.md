---
name: fc-portraits-kits
description: Maintain Football Conductor player portraits, WebP transparency/quality rules, garment pixel segmentation, dynamic club kit coloring, and the local Kit Editor. Use when working on portrait rendering, kit patterns, garment masks, or Kit Editor compatibility. Do not use for player attribute generation or name pools (use fc-player-generation) or general page templates (use fc-frontend).
---

# Football Conductor — Player Portraits & Kit Editor

## When to use
- Working on portrait display, WebP transparency, dimensions, or quality validation.
- Updating garment pixel segmentation, dynamic club kit color mapping, kit patterns, or local Kit Editor behavior.
- Auditing portrait/kit asset paths, compatibility across portrait versions, or visual regressions on portraits and kits.

## When NOT to use
- Modifying footballer attributes, names, nationalities, or progression logic → use `fc-player-generation`.
- Editing unrelated site templates, i18n, or navigation chrome → use `fc-frontend`.

## Authoritative sources
- Portrait workflow, format, and rules: `docs/portraits.md`
- Portrait & kit tools/tests: `tools/portrait-v4-pixels.mjs`, `tools/portrait-kit-garment.test.mjs`, `tools/portrait-kit-maker.test.mjs`, `tools/club-crest-assets.mjs`
- Related issues (check before changing rules): `#1119` (portrait pipeline, DEV only), `#1129` (local Kit Editor), `#1132` (kit patterns), `#1184` (hair/shorts edges), `#1135` (320 club kits), `#1140` (kits on club home)

## Procedure
1. **Check approved portrait & kit workflow:** read `docs/portraits.md` and relevant open kit/portrait issues before altering any pixel mask, pattern, or asset path.
2. **Preserve photographic identities and compatibility:**
   - Never overwrite, regenerate, or reassign existing player photographic identities.
   - Maintain compatibility with existing portrait versions (`v4.1`–`v4.4`) and WebP transparency/dimensions.
3. **Verify garment segmentation and dynamic kit colors:** ensure editable kit regions (shirt, shorts, patterns, collars, edges) cleanly apply dynamic club colors without bleeding into skin, hair, or background transparency.
4. **Run deterministic portrait/kit tests and visual QA:** execute the portrait/kit unit tests (automated tests block real CheapestImagen calls) and inspect rendered portraits/kits through `node tools/dev.mjs` when visual output changes.

## Verification & commands
```bash
node --test tools/portrait-kit-garment.test.mjs tools/portrait-kit-maker.test.mjs
node tools/ci-general.mjs site
```

## Done criteria
- Portrait and kit garment tests pass with clean transparency, segmentation, and dynamic color rendering.
- No existing player photographic identities altered and no broken asset paths introduced.

## Authorization boundaries
- **Hard stops:** never generate new AI images, call paid image/AI services, modify Cloudflare R2 buckets, approve player photographs, or change club crests/identities without explicit owner authorization.
