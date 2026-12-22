# Competition identity catalogue — #955 / #981 / #1113 (Draft/HOLD)

The canonical catalogue consists of 18 identities and exactly 72 runtime SVG files. The Light `primary.svg` is the canonical editable artwork for each identity; the other three variants derive deterministically from it. Redundant `source.svg` and `master.svg` copies are removed for all 18 identities; prior source evidence remains in Git history. Do not distribute the font. See [pilot lettering reconstruction](pilot-lettering-reconstruction.md) for the four updated candidates and [catalogue review](catalogue-review.html) for the offline visual comparison.

- Runtime paths: `assets/competitions/<ID>/{primary,compact,primary-dark,compact-dark}.svg`.
- Canonical identity palette: `data/competition-identities.json`; domestic source and generated projections use the same Light primary.
- All 18 canonical Light Primary metadata records identify Cinzel 2.000 with the same verified variable font SHA-256. The earlier reconstructed pilot wordmarks and symbol-preservation evidence remain historical; the #1113 approved redesigns reuse the outlined glyphs and supersede the former symbol geometry.
- The generator uses one strict geometry validator and one deterministic Compact Light/Dark and Primary Dark derivation for all 18 pinned Light Primaries. Exact blob and SHA-256 checks remain mandatory. Runtime SVG validation is restricted; semantic IDs and approved classes are stripped only in isolated inline projections.
- First-paint inline competition logos contain two explicit-fill Compact SVGs per identity; persistent navigation must validate and restore the same pair without a full-document fallback.
- The domestic scoreboard palette allowlist is synchronized. International scoreboard branding remains tracked in #956; it is not included in this change.

## Release gate

- [x] 18 supplied identities; 72 canonical assets; no legacy runtime variants.
- [x] Four pilot wordmarks rebuilt from authentic Cinzel outlines; former artwork retained in Git history.
- [x] Unify deterministic generator and source provenance pins.
- [x] Correct unclassified site test and align branch to main at `248415e41a5098c814718a7a544957e0ffbb9c4f`.
- [x] Update persistent navigation validation for theme pairs and align domestic scoreboard allowlist.
- [x] Owner design selection for all 18 #1113 identities, including the outlined Cinzel typography approach.
- [ ] Native desktop comparison, small-size and overall visual mass QA; verify the final #1113 artwork in application contexts.
- [ ] Full generator, publication, site, browser and exact-head CI PASS; verify live main compatibility.
- [ ] Explicit owner release authorization. No merge/deploy/database change.

Historical per-identity evidence and prior approved exceptions are retained in the PR and prior README revision at commit `edd0e4b18da44314a30dce1d3d46a25a25563944`.

## #1113 — approved redesign integration (Draft/HOLD)

All eighteen identities are replaced in place, including all four runtime variants: IT-1 A1, ENG-1 C1, ENG-2 B1, ES-1 D2, ES-2 A3, DE-1 B2, DE-2 C1, FR-1 A2, FR-2 H1-B, PT-1 G2, PT-2 D2, NL-1 A1, NL-2 G2, BR-1 F2, INT-1 C1, INT-2 C1, IT-2 N2-2 and BR-2 N2-2. All eighteen designs have owner approval. No superseded artwork is kept as a separate asset; earlier versions remain in Git history only.

The new Compact canvas is 100 × 100 and the Primary patch is 100 × 150. The patch has a transparent symbol area, primary-colour outline and lower panel, 8-unit corner radius on the outline centreline, and original outlined Cinzel glyphs with the approved 20% enlargement of the first and last glyph of the dominant row. Dark artwork uses its canonical dark palette. The existing original source SHA-256 in metadata identifies the reused wordmark provenance; the canonical Light Primary and all runtime files are separately pinned by their exact bytes. The patch format is restricted to all eighteen approved IDs. Owner release authorization and CI remain pending.
