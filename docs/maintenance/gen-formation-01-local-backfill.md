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

A reviewed plan is not a migration or a database update. Actual application requires a separate explicit operator decision. Never apply during a frozen opening/progression operation. No automatic apply or remote commands are supplied.


## Transactional application (separate operator authorization)

Keep the local Worker stopped and retain exclusive access. Before running the command, make an independent full copy of the stopped local state directory to a private location outside the repository. The CLI additionally creates and verifies a logical backup of all affected player rows, containing their exact original payloads and metadata; this is not a full database image. Retain the reviewed plan SHA-256 printed by preparation, not a newly computed hash of an unreviewed file.

```powershell
$sha = '<reviewed SHA-256 from preparation>'
$backup = Join-Path $privateDir 'GEN-FORMATION-01.backup.private.json'
node --experimental-strip-types backend/tools/apply-formation-backfill-local.mts --persist-to $state --plan $out --sha256 $sha --backup $backup --confirm-worker-stopped --apply-local
```

The command requires the reviewed hash, existing local state, private plan/backup outside the repository, and explicit local apply flag. It syncs the logical backup, independently checks its SHA-256, rejects existing mismatching backup, and rechecks every source row, authoritative club, world coordinate, population, opening/progression fence inside one atomic D1 batch. It writes only the exact proposed payloads of previously unassigned players. All rows and the world are checked again inside the transaction before commit; a failed guard or trigger rolls back all updates. Same plan on exact post-state is a zero-update replay; mixed state, changed world or stale payload is rejected, never rerolled. No automatic restore, no migrations or remote routes. Keep backup and plan private. If interrupted after commit, repeat only with the same reviewed plan/hash/backup; if the world has since changed, stop and investigate. Do not restart the Worker until reviewing the aggregate result. The stopped-Worker flag is operator attestation, not automatic process detection.
