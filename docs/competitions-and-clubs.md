# Competitions and clubs

Rules live in `data/divisions.json`, `data/international-competitions.json` and `assets/competition-rules.js`. If this page and those files differ, the files win.

## Domestic divisions

16 divisions, two per country, with 16 clubs each. Every club plays 30 rounds, home and away. A win is worth 3 points, a draw 1.

| Division | Position | Outcome |
| --- | --- | --- |
| First | 1 | Champion |
| First | 2–12 | Stays |
| First | 13–14 | Two-leg playout; the loser goes down |
| First | 15–16 | Relegated |
| Second | 1–2 | Promoted |
| Second | 3–6 | Playoffs (3 v 6 and 4 v 5 over two legs, then a single final); the winner goes up |
| Second | 7–16 | Stays |

Ties on points are decided by: points, goal difference and goals in the matches between the tied clubs (applied again to those still tied); then overall goal difference, goals scored, wins and a reproducible draw.

## International cups

The **Sovereign Cup** (`int-1`) and the **Federation Cup** (`int-2`) have 24 clubs each. For Season 1 every country sends ranks 1–3 to the Sovereign Cup and 4–6 to the Federation Cup; see [Calendar and world](calendar-and-world.md).

1. League phase: 6 matches, 3 at home and 3 away.
2. Places 1–4 reach the quarter-finals, 5–12 play a two-leg playoff, 13–24 are out.
3. Two-leg quarter-finals and semi-finals, then the final.

Cup ties on points use overall goal difference, goals, wins, away goals, away wins and the opponents' results, not head-to-head.

## Clubs

- 320 fictional clubs, 40 per country: Italy, England, Spain, Germany, France, Portugal, Netherlands and Brazil. 256 play in the divisions; 64 (8 per country) are outside.
- A club is identified by **country and club number (1–40)**, never by name or division, because both can change.
- `data/clubs-registry.csv` is the source, mirrored by `data/clubs.json`. Each club has city, names, a unique three-letter abbreviation, nickname, description, two colours and stadium.
- Nicknames, club names and division names stay in their original language. Descriptions are translated.
- 352 rivalries are listed in `data/club-rivalries.*`.

## Competition logos

There are 18 identities, one per competition, in `assets/competitions/<ID>/`, each with primary and compact versions for light and dark.

- Edit only the light `primary.svg`; `tools/generate-competition-identity-variants.mjs` creates the other versions.
- Colours are in `data/competition-identities.json`; `tools/validate-division-assets.mjs` checks the result.
- Style: modern football heraldry, one family per country, solemn in the first division and simpler in the second.
- Never stretch a logo or add backgrounds and shadows.

## Club crests

`assets/clubs/{COUNTRY}/{id}/crest.svg`: SVG 1.1, 1024 × 1024, transparent, with title, city and project metadata, an English description and the official club colours. The visible crest fills 88–92% of the height.

- Never change the club catalogue to fit a drawing.
- 29 older crests use extra colours; they are listed in `tools/club-crest-paint-exceptions.json`. New exceptions need owner approval.
- Check crests with `tools/club-crest-assets.mjs` and `tools/club-crest-metadata.mjs`.

**Any change to names, colours, logos or crests needs owner approval.**

## Pages

All competitions share one renderer (`tools/render-competition-page.mjs`) and one script (`assets/competition-page.js`). Club pages come from `tools/generate-club-pages.mjs`. Never edit the generated HTML by hand.
