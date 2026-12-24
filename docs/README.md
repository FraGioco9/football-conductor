# Football Conductor — documentation index

The current documents of the project. The code, `CLAUDE.md` and `AGENTS.md` win over anything written here.

## Current sources of truth

| Area | Canonical document |
| --- | --- |
| Project and quick start | [Root README](../README.md) |
| Components, ownership, REPO-05 private naming | [Architecture overview](architecture/overview.md) |
| Local Worker/D1, DEV, LAN and PowerShell | [DEV startup](architecture/dev-env-01-startup.md) |
| Routing and query semantics | [Routes](architecture/routes-contract.md) |
| Approved sporting identities and rules | [SH-01](architecture/sh-01-sporting-contracts.md) |
| World state, Season 0 and protected Debug | [SH-03](state/sh-03.md) |
| Public/Player/Admin API | [BE-02](../backend/docs-http-contracts-be-02.md) |
| Auth, CSRF and permission boundaries | [BE-05](../backend/docs-auth-security-be-05.md) |
| 56-day lifecycle and historical archive | [BE-04](../backend/docs-season-lifecycle-be-04.md) |
| Schema, repository, transaction boundaries | [BE-03](../backend/docs-d1-repositories-be-03.md) |
| CI/QA workflows and exact-head evidence | [CI guide](ci/README.md) |
| Evidence statuses and what counts as proof | [Evidence checklist](ci/evidence-checklist.md) |
| Currency contract | [Conductor Credits](currency-brand-891.md) |

## Operations

- [Local Player setup](../backend/docs-player-local-dev.md) and [shared Dev/Preview](../backend/docs-shared-nonproduction.md)
- [Cloudflare Preview](manual-cloudflare-dev-preview.md)
- [Admin operations](admin-world-01-operations.md) (owner only)
- [AI autonomy pilot](ci/ai-autonomy-01.md) (disabled)

## Frontend and sporting references

- [Design system](architecture/fe-01-design-system.md), [mobile](architecture/fe-02-responsive-mobile-ux.md), [performance](architecture/fe-03-frontend-performance.md), [accessibility](architecture/fe-04-accessibility-i18n.md), [visual checks](architecture/fe-05-visual-regression.md)
- [World catalogue](architecture/world-catalog.md), [rules registry](architecture/rules-registry.md), [provider contract](architecture/provider-contract.md)
- [Fixtures](competitions/fixtures.en.md) and [shared competition model](competitions/shared-model.en.md)

## Rules for this folder

- One current document per topic, short and in English. Link instead of copying.
- Progress and status belong in issues and in the [roadmap](https://github.com/FraGioco9/football-conductor/issues/681), not here.
- Finished plans, audits and reports are removed; Git history keeps them.
- Other documents still in this folder are being merged or removed; where they disagree with the code or `CLAUDE.md`, the latter win.
