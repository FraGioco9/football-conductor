# GEN-FORMATION-01 — Local one-time backfill preparation (#1051)

Source-only Draft/HOLD. The command creates a private plan and **never applies it**. It uses the verified Miniflare local state adapter, existing schema only (no migrations), and the canonical effective signed-contract read relation. It does not access Cloudflare, even if the default dev launcher would use shared DEV. It reads all existing persistent players, including retained/retired identities.

## Operator steps (Windows PowerShell, Node 22)

1. Stop every Worker/Miniflare process using the intended local state. Verify the state actually belongs to the local game you want to prepare. Do not copy a remote database. If the state is missing, stop; do not initialize an empty database or substitute Preview.
2. Check out the reviewed Draft branch locally and install pinned backend dependencies. From the repository root:

```powershell
npm --prefix backend ci
$state = (Resolve-Path .\backend\.wrangler\state).Path
$privateDir = Join-Path $env:LOCALAPPDATA 'FootballConductor\formation-backfill'
New-Item -ItemType Directory -Force $privateDir | Out-Null
$out = Join-Path $privateDir 'GEN-FORMATION-01.private.json'
node --experimental-strip-types backend/tools/prepare-formation-backfill-local.mts --persist-to $state --out $out --confirm-worker-stopped
```

The flag is an operator attestation, not automatic process detection. The command requires an existing absolute local state, refuses network/URL paths and output within the repository, and creates the output exclusively. A failed/interrupted command can leave an empty or incomplete file: treat it as invalid and preserve it separately for diagnosis. Never blindly retry or reroll a valid plan. Do not commit/share the private file: it contains internal player payloads.

## Output and review

Console: aggregate count, preserved, currentClub, random, withoutCurrentClub, source/other-fields preservation flags and SHA-256 of the completed private file. The plan includes world identity/revision, row identity metadata, current club as separate authoritative context, each original payload JSON string, proposed payload JSON string, and formationClubId. Only the formation field may differ. The exact original payload text is retained for already assigned players; other fields are compared via SQLite JSON removal. The plan is read-only and performs a second full snapshot comparison; stop the Worker and retain exclusive access throughout.

The 50/50 cohort is the unassigned players with an effective current club; half rounded down use that club, the rest use nationality fallback. Unassigned players without a current club use the fallback; existing valid assignments are preserved. No new fields such as currentClubKey are injected into the player payload. Missing/invalid state, identity or club, changed source, or empty population fail closed.

A reviewed plan is not a migration or a database update. Actual application, backup, transactional guards against stale payloads/receipts, and post-application checks require a separate explicit authorization and local-only implementation. Never apply during a frozen opening/progression operation. No automatic apply or remote commands are supplied.
