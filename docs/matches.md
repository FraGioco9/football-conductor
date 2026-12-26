# Matches

## How a result is produced

Official matches use a **temporary automatic lineup** (`backend/src/temporary-lineup-v1.mjs`): a 4-3-3 of eleven real, eligible, contracted players, chosen the same way every time for the same inputs. A side with fewer than eleven players uses a neutral team strength; players and scorers are never invented.

The real Match Engine is developed separately as a lab in [`match-engine/`](../match-engine/README.md) and does not decide official results.

Results, appearances, goals, extra time and penalties are frozen when the day is processed. They are read back, never recomputed. Penalty shoot-out kicks are not goals and have no named taker.

## Match events

The event model places goals, assists, cards and substitutions inside an existing result; it never changes the score. Its limits:

- up to 9 substitutes on the bench, 5 changes in 3 windows, plus one change and one window in extra time;
- a replaced player does not return, and a player sent off is not replaced;
- if the goalkeeper is lost and cannot be replaced, a player on the pitch takes over.

An event that was not recorded is shown as unavailable, never as zero.

## Public addresses

| Address | Returns |
| --- | --- |
| `/api/matches/:id` | The match |
| `/api/matches/:id/stats` | Lineups and statistics; `statistics: null` until the match is completed |
| `/api/matches/:id/events` | Timeline |
| `/api/matches?season=N&day=D` | All matches of a day |
| `/api/matches/seasons/:season/competitions/:id` | Matches of a competition |
| `/api/clubs/{COUNTRY}-{CLUB_ID}/seasons/{n}/fixtures` | Fixtures of a club |

Unknown match: 404. Changed while reading: 409. Temporarily unavailable: 503. Private player attributes are never returned.

The stadium is fixed when the draw is published. A knockout match whose venue is not known has no venue, and no kickoff time is published.

Links to a match are built only from its own identifiers (`assets/match-references.mjs`), never from club names. If the identifier is missing there is no link.

## Player rankings

Order of the tables: rating, goals, assists, goals and assists per 90 minutes, goalkeeper clean sheets, starts, red cards, minutes. There is no yellow-card ranking. The minimum to appear depends on the matches played by the player's club in that competition:

| Ranking | Minimum |
| --- | --- |
| Rating | rated in 50% of matches |
| Goals, assists, red cards | at least 1 |
| Goals and assists per 90 | at least 1 contribution and 40% of the minutes |
| Clean sheets | at least 1, and 50% of matches; needs 60 minutes in goal without conceding |
| Starts, minutes | 50% |

With nobody eligible the table says "No players". Ratings are temporary (`test-rating-v1`).

## Display

- The scoreboard is one shared flat strip: at most 284 × 48 px on desktop and 268 × 48 px on mobile. Logos are never altered, and the space is reserved before data arrives.
- The match page shows scoreboard, pitch, the two teams and an overview.
- The dashboard shows World Status, Match Centre (up to four results and four upcoming matches) and the next three calendar events, all from published world data.
