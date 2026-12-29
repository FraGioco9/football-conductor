# Players and contracts

This page is the single reference for approved footballer identity, generation, progression, retirement, and contract rules (consolidating the historical `#390` decision log). Economic balance decisions live in [issue #1068](https://github.com/FraGioco9/football-conductor/issues/1068); contracts and transfers delivery lives in [issue #587](https://github.com/FraGioco9/football-conductor/issues/587).

## Identity and positions

- Every footballer has permanent identity fields: names, primary (and optional secondary) nationality, birthplace, date of birth, age, height, preferred foot, and natural positions.
- Positions, in display order: `GK, RB, RWB, CB, LWB, LB, DM, RM, CM, LM, RW, AM, LW, ST`.
- Primary and secondary positions follow compatibility rules; outfield players receive low auto-generated goalkeeper attributes (`1–15`).
- **Never public:** development aptitude, generation seed, retirement age, and growth-slowdown age. Public data is limited by an explicit allowlist in `backend/src/footballer-public-projection.ts`; new fields must be added there on purpose.

## Creating players and attribute rules

An administrator creates players from `/admin/players`:

1. The server prepares a preview. Nothing is saved in the game.
2. The administrator reviews it and types `GENERATE PLAYERS`.
3. All players in the preview are saved together. Repeating the request does not create duplicates.

A preview expires, and stops being valid if the options or the world change. Each player gets a permanent number that is never reused.

- **Attribute caps:** newly generated sporting attributes are capped at `1–95`; career progression and development aptitude remain `1–99`.
- **Role-weighted generation offsets:** when conditioning outfield attributes upward toward a target primary suitability, attribute groups scale by role relevance — **essential `100%`**, **support `100%`**, **additional `75%`**, and **non-influential (`other`) `40%`** (using the highest applicable tier across primary and secondary positions). Non-influential attributes are excluded from high-suitability dispersion compression so elite players keep realistic contrast. For goalkeepers (`70/30`), auxiliary and non-influential outfield skills scale at `30%`, while `heading` remains independent.
- **Attribute variety:** outfield attributes of the same role group are spread around the group's own average, so players of equal ability have recognisable strengths and weaknesses. The target spread (standard deviation) is `5` for essential, `6` for support, `7` for additional and `8` for non-influential attributes. It is applied after the dispersion compression above and narrows only near the `95` cap. Group averages do not change, so primary suitability is unaffected. Contrary attributes, values set by an administrator and goalkeepers are left out.
- **Contrary attributes:** skills that clash with the primary role are always low (typical value `28`, always `15–42`, rising only slightly in elite players), instead of following the offsets above. They are outside the role's suitability formula, so primary suitability is unaffected. If a secondary position uses the attribute (essential, support or additional), it is not lowered; values set by an administrator are kept.

  | Primary role | Always low |
  |---|---|
  | ST | tackling, marking |
  | LW, RW, AM | tackling, marking, heading |
  | LM, RM | marking, heading |
  | CM | heading |
  | DM | shooting, crossing |
  | CB | shooting, crossing, dribbling |
  | LB, RB, LWB, RWB | shooting |
- **Record order:** stored players use one field order: ID, names, origin, formation club, career status, ages, body and foot, positions, development aptitude, attributes. Growth-slowdown and retirement ages are added only when the player is saved, never in previews.

## Progression and training

Attributes grow through experience: natural development, training, and sporting XP from matches.

- There are 23 training programs in fixed and custom groups; each player has one group and one individual target.
- Training is private to the people allowed to manage that club; the public page shows only published progress.
- **XP age multipliers (4 sets):** each player has a private **growth-slowdown age** in `26–29`, drawn on a bell distribution (`26`: 20%, `27`: 30%, `28`: 30%, `29`: 20%), assigned once when the player is created. Before that age, all sets share the same youth curve; from the player's slowdown age onward, XP multipliers decay steeply over 6 seasons (reaching `0` at age `32`–`35` depending on the set).
- Implementation lives in `backend/src/domain/progression/`; numerical economic coordination remains in [#1068](https://github.com/FraGioco9/football-conductor/issues/1068).

## Youth Academy supply

Approved seasonal supply (`E3-A`): **5 candidates per active club per season** (256 active clubs = 1,280 candidates; `0` for the 64 inactive clubs), with 5 distinct primary roles and tier-based recipes.

## Contracts

A signed contract is the **only** link between a player and a club. No contract means free agent, which does not mean the player is for sale.

- A contract lasts 1 to 3 seasons and always ends on day 56.
- The minimum annual salary is 40,000 CC in the first division and 20,000 CC in the second. A promotion raises lower salaries to the new minimum from then on, never backwards.
- Terms never change after signing. History is kept.
- Contract terms are public on the player page. Negotiations and unpaid salaries are private.
- Transfers and contract negotiation between users are not available yet.

Economy V2 may change these values: see [Economy](economy.md).

## Between two seasons

After day 56 every active player gets one year older, expired contracts close and retiring players leave. This happens once, in the same operation that prepares the new season. Missing players are not replaced automatically.

Retirement age is drawn once, when the player is created. The chance of retiring rises with age at the end of the season: 2% at 33, 12% at 35, 45% at 37, 100% at 40.

## Market value

Market value is only informative: it is not a price or a salary. It is calculated by `backend/src/player-market-value.mjs` and kept in an index; value rankings are unavailable until the whole index is current. To refresh a **local** database, from `backend/`:

```bash
node --experimental-strip-types tools/refresh-player-market-values.mts --state "<folder>" --confirm-local-refresh
```

## Opening world

The planned opening world has 6,400 players with contracts: 25 for each of the 256 clubs in the divisions. The 64 other clubs start empty.
