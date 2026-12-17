# Player portraits V4.2 — versioned deterministic identity contract

> Historical V1 portrait evidence below remains exact. New identities use the explicit V2 identity marker; existing snapshots retain their original domain. See [LEG-02 source contracts](leg-02-source-contracts.md).

## Name provenance and casting

- Citizenship is not ethnicity. Country name catalogues record **name-bank membership**, not ancestry or population genetics. The V4.2 algorithm is used only for fictional footballer casting and never infers a real person's race.
- The current dual-national name generator chooses name-bank sources for given names and surnames, but does not persist the original source draw. The V4.2 read-only exporter instead checks whether each name occurs uniquely in one of the player's two country catalogues. Both/neither = `unknown`; unknown names are never assigned an invented source.
- A surname uniquely in the secondary catalogue makes the secondary fictional background anchor 85% likely; when both given name and surname are uniquely secondary, the fictional family anchor is secondary with certainty (but visual traits remain diverse). A primary surname makes it 15% likely (35% if the given name is uniquely secondary). Other cases use balanced intermediate probabilities. The chosen anchor is fixed once the snapshot is created.
- Four broad artificial artistic priors — complexion, hair texture, hair colour and eye colour — use the chosen family anchor, with 15% influence from the other nationality. All available options have positive probabilities. **These are not real-world demographic frequencies, not obligatory looks, and not labels for real people.** All other facial details retain V4.1's individual variation.
- Example: fictional ITA/NGA player Matthew Tiamiyu has a surname in NGA's catalogue and not ITA's. The model therefore prefers an NGA family-background cue, while allowing individual variation.

## Frozen snapshot contract

- Schema `player-portraits-v5`, prompt `player-portrait-v4.2`, historical V1 seed `football-architect:portrait-identity:v4.2`. New permanent identities use explicit `identity_version: 2` and `football-conductor:portrait-identity:v4.2:domain-v2`. A missing marker selects exact V1; explicit unsupported versions fail closed.
- Snapshot records the two nationalities, `name_origins` (first/last), one frozen `family_background` cue, version-pinned appearance traits/fingerprint and athletic body profile/variation. Never store a raw name or game age in the portrait snapshot.
- Renderer recomputes the seed, background cue, all face traits, fingerprint and frozen body variation. Any tampered or extra snapshot fields fail closed.
- Existing committed snapshots retain their original domain and immutable fingerprint. The historical offline cutover builders and historical compatibility verifiers remain pinned to their original behavior. [Original cutover-only contract](archive/legacy-brand/docs/player-portraits-v42-family-context.md.historical-cutover-contract.txt) is historical, not permission to delete or regenerate any existing identity.

## Historical read-only V4.2 candidate workflow

The following offline cutover tooling is retained for historical verification; it is not the new-identity writer or an authorization to run an activation. See LEG-02 for the current domain dispatch.

Use an initial-data export already verified for the correct environment. Supply each ID, `name` or `first_name`/`last_name`, `nationality`, `secondary_nationality`, frozen initial physical attributes, and `initial_verified:true`. The strict offline 150-player exporter is `tools/prepare-player-portrait-v42.mjs` with the read-only source query `tools/prepare-player-portrait-v42.sql`. It validates original draft payloads and writes only fresh V4.2 candidate snapshots outside Git.

```sh
node tools/export-player-image-prompts.mjs --input verified-initial-players.json --out ./private-v42-prompts
node --test tests/player-portrait-v42-family.test.mjs tests/player-portrait-v41-diversity.test.mjs tests/player-portrait-chatgpt.test.mjs tests/player-portrait-chat-export.test.mjs
```

The exporter without `--version` uses V4.2. The previous V4.1 export option is rejected. The ChatGPT handoff exports `buildChatGptFamilyV42PortraitExecutionFromSnapshot` and includes the new canonical prompt verbatim. Continue single-image, native alpha and visual/technical QA rules.

## Activation is blocked pending separate authorisation

[Archived destructive cutover proposal and activation conditions](archive/legacy-brand/docs/player-portraits-v42-family-context.md.historical-activation.txt). Do not execute that historical migration procedure against any current database. The approved V1/V2 source contract preserves committed snapshots; no migration, deployment, image generation or publication is authorized by this documentation.
