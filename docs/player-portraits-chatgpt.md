# Player portraits — canonical, reusable workflow

This repository contains the **generic rendering, QA and publication pipeline**, not a catalogue of prompts, approval reports or SQL commands for individual footballers. Approved photographs are **not** in source control: they live in the private photo archive (Cloudflare R2), one per player, under the key `assets/players/portraits/<positive-player-id>.webp`. Historical migration files remain in repository history for migration-order integrity, but are not supported portrait versions.

## Identity and input authority

- Each player is identified by its numeric `generated_players.id`; personal identity data and initial attributes come from the corresponding committed `player_generation_drafts.candidates_json` entry or another independently verified immutable source.
- Do **not** derive an immutable face/body identity from changing gameplay attributes, a current roster, the player's name, ethnicity assumptions or another picture.
- A portrait profile is stored in `player_portrait_profiles`: `schema_version`, `prompt_version`, immutable `snapshot_json`, `status`, `asset_key`, `created_at`. **Only** `player-portraits-v5` / `player-portrait-v4.2` is valid after the authorised cutover. Older stored portrait versions are not supported.
- Active modules: `backend/src/player-portrait-family-v42.mjs`, `backend/src/player-portrait-name-origins.mjs`, `backend/src/player-portrait-chatgpt.mjs`, and `tools/export-player-image-prompts.mjs`. V4.2 may internally reuse V4.1 sampling utilities but never supports its stored snapshots.
- The V4.2 contract contains an immutable seed, frozen traits/fingerprint, fictional family-context cue and frozen physique. All new portraits, including single-nationality players, use V4.2.

## Generate one candidate (no automatic publication)

1. Select **one** player ID. Retrieve the current profile and verify the initial physical attributes against the committed generation batch. Use only the requested environment; never assume a DEV player ID refers to the same person in Production.
2. For the image-only ChatGPT flow, supply the verified entry to `tools/export-player-image-prompts.mjs` (local/offline). Usage: `node tools/export-player-image-prompts.mjs --input verified-initial-players.json --out ./private-image-prompts`. Keep exports out of Git.
3. Generate a **new original 768 × 1024 px transparent RGBA PNG from text**. The requested pixel size is mandatory, not merely a 3:4 aspect ratio. Both the canonical handoff and image-only prompt include the same visual framing guidance taken from the QA constants: 9–22 px top margin (max 33 px), at least 48 px transparent side clearance (min 39 px), horizontal centering within 19 px (max 24 px), no hair or arm cropping and no upscaling. The first ImageGen message must contain only canonical visual information. Do not use an old portrait as an image-edit target or feed the image back as a facial reference.
4. Review the actual PNG pixels and the **same player-specific immutable identity** using `docs/portrait-image-only-qa.md`, `docs/player-portraits-v4-qa.md` and `tools/portrait-png-preflight.mjs`/`tools/portrait-v4-qa.mjs`. An inaccessible original means technical QA is NOT VERIFIED. PASS WITH NOTE is PASS; a materially wrong identity/anatomy/physique fails.
5. After separate owner approval for the image workstream, create a lossless alpha-preserving **768 × 1024 WebP** directly from the native source: `node tools/convert-player-portrait.mjs candidate.png candidate.webp`. The converter refuses undersized sources, dimension changes, visible pixel/alpha changes and existing output files. Measure framing and inspect on light/dark backgrounds. Photo Review sends the approved photo to the archive; never commit it. The public player API must report a V4.2-approved row and the exact canonical asset key **before** the browser loads an image; a missing, pending or old-version portrait displays the silhouette even if the archive holds a photo for that player.
6. Record generation ID, real hashes, version, identity/physique, QA and owner approval in the relevant GitHub issue or release record **outside per-player repository files**. Git object history tracks the precise published asset bytes. Do not confuse technical acceptance with publication consent.

## Database cutover — V4.2 only, no old identity storage

- Existing migration files `0026` and `0031` stay immutable to preserve migration order for new local databases; they do not establish continuing compatibility.
- Migration `backend/migrations/0033_portrait_v42_replacement.sql` removes **all** previous portrait rows and deletes the old portrait-backup table. After it is applied, only `player-portraits-v5` / `player-portrait-v4.2` can be stored.
- No old identity backups, compatibility mode or historical-portrait restoration paths are created. The migration is **destructive**: old portrait descriptions, statuses and asset associations cannot be recovered from D1 afterward.
- In a populated world, this migration **fails closed** until every permanent player has a verified V4.2 replacement identity staged. A complete staged identity cutover creates **pending, NULL-asset** V4.2 profiles without waiting for any new images. Old portrait identities are removed, while `generated_players` records are preserved. Image generation and per-player QA/publication are a separate post-merge task (#722). Applying 0033 without complete candidate staging is rejected before older profiles are dropped.
- Remote D1 writes/deletions, WebP publication, deployment and PR merge each require separate authorisation.

## Existing approved portraits and source recovery

The 261 owner-approved DEV WebPs from #1136 were originally 320 × 362 derivatives. The owner supplied 210 native 768 × 1024 WebPs and 51 native 768 × 1024 PNGs for #1138; the 51 PNGs were encoded losslessly and four isolated corner alpha residues were cleared. The same 261 IDs and release boundaries are retained. The excluded player 4831 remains excluded. The candidate requires hosted CI and visual QA before release. Never enlarge the low-resolution derivative or claim recovered detail. If an independently verified original is larger than 768 × 1024, preserve that archival original and prepare a correctly framed 3:4 downsampled native candidate for QA; never use the old 320 × 362 derivative as the source. No AI regeneration is implied by source recovery.

On 2026-12-24 all 266 repository photos were copied to the archive, compared with the originals, and then removed from the repository.

## One waiting photo per player

Admin → Players refuses a new request while a photo of that player waits in Photo Review (`portrait_pending_review`), and a batch continues with the other players. If the waiting photos cannot be read, nothing is requested. Only "Discard and regenerate" in Photo Review may ask again, by naming the exact waiting photo it replaces.

## Public assets and first paint

- `assets/player-detail.js` constructs the canonical portrait URL only for a loaded, confirmed numeric player ID, **never** for protected Admin draft preview.
- Photos keep the address `/assets/players/portraits/<id>.webp`, but it is answered by the server from the archive, and only for an approved player. The hosted DEV package connects the same private archive (`PORTRAITS`); it only reads photos there, because the key needed to request or approve one stays on the owner's PC. `tools/publication-guard.mjs` refuses any photo file, PNG, QA export or per-player SQL in the public package.
- Image/error handlers keep the portrait and fallback mutually exclusive; layout dimensions remain reserved during loading. The public package is checked against the source files by the publication guard.

## V4.2 — only supported portrait workflow (rollout staged)

The image-only exporter now defaults to V4.2, and attempts to select V4.1 or V3 are rejected. Use independently verified, **frozen initial player data** to build `player-portraits-v5` / `player-portrait-v4.2` descriptions. The two nationality catalogues and the given/surname membership inform fictional casting without assuming real ancestry. See [V4.2 family-context design and cutover](player-portraits-v42-family-context.md) and [150-player rollout checklist](player-portraits-v42-rollout.md). No images or remote D1 records have been changed by this preparation.
