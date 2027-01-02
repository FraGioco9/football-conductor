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

- **Attribute caps:** the age-16 draw and manual attribute overrides use `1–95`. Progression can raise attributes to `99`, including during generation at an older age. Development aptitude uses `1–99`.
- **Generation at 16:** a level (primary suitability) is drawn first, then every attribute is drawn around it according to how much it matters for the primary role. Attributes never decline afterwards.
- **Generation age:** the Admin generator defaults to age 16. The age field accepts a fixed age or an inclusive range within `16–39`. The local preview CLI accepts `--age 25` or `--age 20:25`. An explicit range samples uniformly.
- **Older players:** the same seed and generation options produce the same age-16 profile. Each completed season from 16 to the selected age adds the calibrated XP for natural development, general and primary-role training, and neutral match exposure. A 25-year-old receives nine seasons of progression. This calculation establishes the player's entry attributes without adding historical matches, training sessions or progression events. Pending previews for older players created before this rule require a fresh preview.

  | Group | Share of the level | Typical distance from the level | Spread |
  |---|---|---|---|
  | Essential | `65%` | `+3` | `5.5` |
  | Support | `25%` | `−3` | `6.8` |
  | Additional | `10%` | `−18` | `8.5` |
  | Other | none | `−18` | `8.5` |

  Every attribute rises with the level, whatever its group, and stays within `2.2` spreads of its typical value. The group averages are then adjusted so the primary role matches the drawn level. The essential spread narrows for very strong players, near the `95` cap.
- **Linked attributes:** speed–agility, tackling–marking and passing–vision tend to be high or low together, without being equal.
- **Secondary positions:** the attributes a secondary position needs are lifted. About `7%` of secondary positions are better than the primary role (by at least 3 points), `20–25%` are equivalent and the rest are weaker; the level always refers to the primary role.
- **Height:** taller players tend to be better at heading and slightly stronger; tall goalkeepers are better in the air.
- **Goalkeepers:** `70%` essential and `30%` support attributes. Their other attributes follow the level loosely; outfield players have goalkeeping attributes between `1` and `15`.
- **Manual values:** attribute overrides apply to the age-16 profile and the other attributes adapt to the requested level. Progression then applies to those starting values.
- **Record order:** stored players use one field order: ID, names, origin, formation club, career status, ages, body and foot, positions, development aptitude, attributes. The growth-slowdown age used to calculate older previews is retained at approval. Retirement age is assigned at approval and exceeds the entry age. Both ages are private.

## Progression and training

Attributes grow through experience: natural development, training, and sporting XP from matches.

- There are 23 training programs in fixed and custom groups; each player has one group and one individual target.
- **XP sources:** each season's personal budget is split into natural development (40%), training (30%), and matches (30%). Natural development covers the outfield attributes (goalkeepers: the attributes of their role).
- **XP weights by role group:** natural development, training, and matches weigh each essential attribute `150`, support `100`, additional and other `40`. Attributes never decline.
- **Cost of each point:** one curve for every attribute and role, from `610` XP at the bottom to about `8,400` for `93→94`. From there each step grows by 20% (`94→95` about `11,000`, `98→99` about `27,200`), so `98` is very rare and `99` rarer still. Each player's cost varies by up to ±30%.
- Training is private to the people allowed to manage that club; the public page shows only published progress.
- **XP age multipliers (4 sets):** each player has a private **growth-slowdown age** in `26–29`, drawn on a bell distribution (`26`: 20%, `27`: 30%, `28`: 30%, `29`: 20%), assigned once when the player is created. Before that age, all sets share the same youth curve; from the player's slowdown age onward, XP multipliers decay steeply over 6 seasons (reaching `0` at age `32`–`35` depending on the set).
- Implementation lives in `backend/src/domain/progression/`; numerical economic coordination remains in [#1068](https://github.com/FraGioco9/football-conductor/issues/1068).

## Youth Academy supply

Approved seasonal supply (`E3-A`): **5 candidates per active club per season** (256 active clubs = 1,280 candidates; `0` for the 64 inactive clubs), with 5 distinct primary roles and tier-based recipes.

## Contracts

The signed contract identifies the club that holds the player's term and
wage obligation. A player without a contract is a free agent.

The sporting roster uses the club holding the contract by default. A
time-bounded sporting registration assigns the player to a different
club for matches and Training as of its first tick. At the end tick, the
player returns to the contract club if the term is still effective. All
existing signed terms work without a separate registration row. The roster
and Training use the sporting club. Contract and payroll reads retain the
signed term. See **Loan negotiation** and **Loan execution** below.

- A contract lasts 1 to 3 seasons and always ends on day 56.
- The minimum annual salary is 40,000 CC in the first division and 20,000 CC in the second. A promotion raises lower salaries to the new minimum from then on, never backwards.
- Terms never change after signing. History is kept.
- Contract terms are public on the player page. Negotiations and unpaid salaries are private.
- Transfers and contract negotiation between users are not available yet.

For an Economy V2 opening, the initial wage uses the player's primary
position suitability, the signed term and a deterministic seasonal factor.
The server applies the [approved CC scale](cc-rounding.md) once after those
adjustments. The funding preview and actual signing use the same calculation.

Economy V2 contracts signed in D1 pay 70% of the original signed salary while
the club plays in D2. The reduction is rounded half-up to a whole CC and the
full salary resumes in D1. A D2 signing keeps its agreed rate. Both payroll
and the displayed current salary use the authoritative membership for that
season. Signed terms and prior payroll receipts stay intact.

### Admin renewals at season opening

In a local or preview Economy V2 world, an authorized Admin can renew an
AI-managed club's player during day 0 of season preparation. Use the existing
contract preview and signing endpoints with `renewalOfContractId`. The current
season and world revision are checked on both calls. The old term must have
expired naturally with the same club. The new term starts at that exact tick
and its rounded salary request is at least the effective wage of the expiring
season. Signing requires a fresh quote and is idempotent.

The club must have completed prior payroll and have no arrears. First-season
wages, including existing commitments, must fit in cash plus the funded day-28
league guarantee. The renewal also has to fit in same-division expected prize
income plus the available cash spread over the requested term. Until the market
provides a relegation-risk ranking, D1 clubs use the lower league guarantee for
funding. Cup awards are outside this first renewal flow.

### President renewals

In a local or preview Economy V2 world, the current verified president can
use the private `POST /api/account/player-renewals/preview` and
`POST /api/account/player-renewals/sign` endpoints. They use the same opening
window, expiring salary and funding rules as Admin renewals. Preview takes
`clubKey`, `playerId`, `durationSeasons`, `expectedGeneration` and
`expectedRevision`. The server finds the expired contract. To sign, send the same terms
with the returned `quoteHash` and an `Idempotency-Key` header. Both calls
require an authenticated session and CSRF token. A change to the club
license invalidates the quote. Repeating the same successful confirmation
returns the original signed contract while the caller still has club authority.

### Market offer preview

In a local or preview world, the current verified president can call
`POST /api/account/player-market/preview` with `buyerClub`, `playerId`, `kind`
(`transfer` or `loan`), `offerCc`, `expectedGeneration` and `expectedRevision`.
The private read requires an authenticated session and CSRF token. It shows
the CC offer rounded once using the approved scale and the player's current
affiliation status. An active world reports the current sporting-day window,
with exclusive closing days 13 and 35. It also reports whether the UTC clock
is verified. With a verified clock, an open window includes its UTC opening
and exclusive closing timestamps.

The Worker reads the approved clock from `PLAYER_MARKET_CLOCK`, a JSON object
with `worldGeneration` and `seasonOneDayOneUtc` in
`YYYY-MM-DDT00:00:00Z` form. Leave it unset until the owner approves an
official UTC start for that world generation. A different generation or a
disagreement between UTC and the current sporting day yields no UTC deadline.

The preview is read-only. Binding commands still need bilateral consent,
an atomic deadline check, funding and settlement.

### Loan negotiation

In a local or preview world with a verified UTC clock, the buyer's president
can call `POST /api/account/player-market/loan/propose` with `buyerClub`,
`sellerClub`, `playerId`, `feeCc`, `wageTwentieths`, `optionPriceCc` (or
`null`), `expectedGeneration` and `expectedRevision`. Both clubs need a
verified president. The server rounds the CC amounts and stores the offer,
which expires at the exclusive close of that market window. The same
`Idempotency-Key` can recover the original proposal.

The seller's president can call `POST /api/account/player-market/loan/accept`
with `offerId`, `sellerClub`, `expectedGeneration` and `expectedRevision`.
Both calls require an authenticated session and CSRF token. A license change
invalidates the offer. Acceptance records the seller's consent.

The buyer's president then calls `POST /api/account/player-market/loan/confirm`
with `offerId`, `buyerClub`, `expectedGeneration` and `expectedRevision`.
The server checks the two clubs' authority, ownership, the exclusive
deadline, loan limits, current and next-season roster capacity, and current
season funding. It uses the approved lower league amount for D1 funding
until the opening risk ranking is available. The fee is reserved in the same
transaction as the agreement. The buyer's wage share is recorded in exact
units for future settlement. Repeating confirmation returns the existing
agreement. The loan is scheduled for the next sporting snapshot.

### Loan execution

A confirmed loan is executed on the day it was agreed, before the next day's
lineups and Training are frozen. The DEV operator starts it with the
`execute-loan` action, one due loan at a time and the oldest first; there is no
public route or schedule. The action pays the reserved fee to the seller,
registers the player with the buyer until day 56 and saves a receipt, all in one
transaction. If any part fails, nothing changes. Repeating the action never pays
or registers twice. The seller's signed contract is unchanged.

The calendar cannot move to the next day while an agreement is still waiting.
A loan whose day has passed cannot start, because a registration cannot be
backdated. The `cancel-loan` action closes a due loan only when it can no longer
start: its day has passed, or the contract, the clubs or another registration no
longer allow it. The buyer gets the whole reserved fee back, the player stays
with the seller and the calendar can move on. A loan that can still start is
refused, so this is not a way to withdraw from a confirmed agreement.

The buyer's wage share, loan expiry, early return and purchase options are
tracked in #1068.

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
