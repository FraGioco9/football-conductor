# Football Conductor — documentation index

One short, current page per topic. The code, `CLAUDE.md` and `AGENTS.md` win over anything written here.

## The project

| Topic | Page |
| --- | --- |
| Overview and quick start | [Root README](../README.md) |
| How the parts fit together | [Architecture](architecture/overview.md) |
| Pages, style, performance, accessibility | [Frontend](architecture/frontend.md) |
| Starting the game on your computer | [Local environment](local-environment.md) |
| Accounts, permissions, administration | [Access and administration](access-and-admin.md) |
| Data storage and migrations | [Database](database.md) |
| Automated checks | [CI guide](ci/README.md) and [evidence checklist](ci/evidence-checklist.md) |

## The game

| Topic | Page |
| --- | --- |
| Seasons, days, cups, world reset | [Calendar and world](calendar-and-world.md) |
| Rules, divisions, clubs, logos and crests | [Competitions and clubs](competitions-and-clubs.md) |
| Results, events, rankings | [Matches](matches.md) |
| Players, contracts, value, training | [Players and contracts](players-and-contracts.md) |
| Player photos | [Portraits](portraits.md) and [photo server](portrait-server.md) |
| Currency, rewards, salaries | [Economy](economy.md) |
| Match Engine (lab only) | [Match Engine](../match-engine/README.md) |

## Reference material

- [Brand kit](brand/conductor/README.md)
- [Provider contract](architecture/provider-contract.md) (historical, still read by automated checks)

## Rules for this folder

- One page per topic, short and in English. Update the existing page instead of adding a new one, and link instead of copying.
- Progress, status and open decisions belong in issues and in the [roadmap](https://github.com/FraGioco9/football-conductor/issues/681), not here.
- Finished plans, audits and reports are removed; Git history keeps them.
