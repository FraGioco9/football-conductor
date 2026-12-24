# V4.4 — nationality back in player portraits (#1153)

V4.3 drew every facial feature from the player ID alone, with the same worldwide weights for everyone, so skin, hair and eyes no longer matched the nationality. V4.4 keeps the V4.3 catalogue (`backend/src/player-portrait-v43-catalog.mjs`) and changes only the weights of four axes: complexion, eye colour, hair texture and hair colour.

- **Main background:** chosen as in V4.2, from both nationalities and the origin of the names.
- **Mix:** 85% main background, 15% the other nationality. Without a second nationality, 100% main background.
- **Weights:** broad fictional casting weights in `backend/src/player-portrait-v44.mjs`, not census data. Every option stays possible for every country; unusual ones are rare. BRA, FRA, USA, CAN, AUS and RSA keep the worldwide V4.3 mix.
- **Unchanged:** face shape, features, beard and physique stay independent of the origin.
- **Prompt:** names the family background, and the second one when present. The frozen features win over the background.

The snapshot is `player-portraits-v7` / `player-portrait-v4.4`, identity version 4, with its own seed domain. V4.2 and V4.3 snapshots and prompts are unchanged.

## Release boundary

Migration 0078 only admits the new version: it copies every row exactly and regenerates nothing. New players are still created with V4.2. Recreating the features of players without an approved photo is a separate DEV operation, after owner approval and after a Worker that reads V4.4 is on DEV. Approved photos and their snapshots are never touched.
