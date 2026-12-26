# Calendar and world

There is one shared world. Its state (generation, revision, season, day and phase) lives in D1 and only server commands can change it. The page someone is viewing, the browser clock and the local Debug panel never move the world.

## The 56-day season

One real day is one simulated football week. `assets/world-calendar-model.js` is the source of this timetable.

| Days | What happens |
|---|---|
| 1–12 | Preseason |
| 13–31 | National rounds 1–19; cup rounds 1–6 on days 16, 19, 22, 25, 28 and 31 |
| 32–33 | Midseason pause |
| 34–50 | National rounds 20–30; cup rounds 7–12 on days 36, 38, 41, 43, 46 and 48 |
| 51 | Pause |
| 52 | National postseason marker 31 |
| 53 | Federation Cup final, then national postseason marker 32 |
| 54 | Sovereign Cup final, then national postseason marker 33 |
| 55 | Pause |
| 56 | Transition to the next season |

A full season has 4,082 matches: 3,840 domestic league, 56 domestic postseason and 186 international.

## Competitions in the season

- 16 domestic divisions, two per country, 16 clubs and 30 rounds each, followed by the postseason.
- Two international cups with 24 clubs each, three per country. Last season's winner always has a place in the cup it won; the reallocation rule is in `backend/src/domain/qualification/international-holder-allocation-proposal.ts`.
- Cup rounds 1–6 are the league phase, 7–8 the playoffs, 9–10 the quarterfinals and 11–12 the semifinals.
- Season 1 participants are fixed in `backend/catalogues/season-1.participants.json`: in each country clubs 1–16 play the first division, 17–32 the second, 1–3 the Sovereign Cup and 4–6 the Federation Cup. Clubs 33–40 are outside the competitions.

## Running a season

**Season 0 is the unstarted world**, not a season that was played. Everything below is done from `/admin`.

1. Confirm the domestic and the international participants separately, then prepare the season.
2. Day 1: confirm the entrants. Day 2: publish the domestic calendar. Day 3: draw the cups and publish their calendar.
3. Advance through the days. Each advance plays the matches of the day it arrives at.
4. At the end of day 56: archive the season, close it, then prepare the next one. There is no day 57.

The code can currently prepare Season 1 and, from it, Season 2. Later seasons still need development.

Days 28 and 56 are also paydays, so their economic steps must be complete before moving on. Archiving may ask to be repeated while coach contracts are still being closed.

## Rules that never change

- Each command is one all-or-nothing database transaction with a permanent record. Repeating it returns the saved result.
- Results, draws and archives already recorded are never recalculated or drawn again, not even when a rule changes later.
- Only `initial-leagues-v2` calendars are valid; older calendars are rejected, not converted.
- Generated identities (matches, portraits, player progression) follow the version pinned to their world generation. New versions never rewrite old ones.
- Missing evidence is shown as unavailable, never replaced by an invented result.

## Resetting the world

The reset returns the world to Season 0 and starts a new generation. It deletes calendars, results, archives and the public match numbers, which start again from the beginning. Accounts, permissions, licences, footballers and contracts remain. It is irreversible and always needs explicit owner approval.

## Public history

`/history` lists only seasons that are archived and closed, with 16 domestic champions and 2 cup winners each. `data/history/` contains verified exports only.
