# Photo server (ChatGPT connection)

The small Cloudflare Worker between Football Conductor and the owner's ChatGPT. "Generate photo" sends it one player text; ChatGPT is notified, creates one image and sends it back; the photo waits here until Photo Review approves or discards it.

- Source: `backend/portrait-server/worker.js`. Configuration: `backend/portrait-server/wrangler.toml`. Checks: `tests/portrait-server.test.mjs`.
- It is separate from the game Worker and has no access to the game database or to the photo archive.
- It has no expiry date. The game side is `backend/src/player-photo-queue.ts` and `backend/src/player-portrait-request.ts`.

## What must never change silently

The Worker name `fc-portrait-plus-test`, the class `PortraitTest`, the binding `TEST`, the tool names, the event name and the storage keys. Changing the name changes the address and forces the owner to reconnect ChatGPT; changing the class or keys loses the waiting photos.

## Secrets

This repository is public, so neither the keys nor their fingerprints are stored here. The server reads two Cloudflare secrets and answers `503 not_configured` to everything while either is missing or malformed.

| Secret | Content |
|---|---|
| `OWNER_KEY_HASHES` | SHA-256 (lowercase hex) of each accepted owner key, separated by commas |
| `PAIR_CODE_HASH` | SHA-256 (lowercase hex) of the one-time code typed when connecting ChatGPT |

The plain owner key stays on the owner's PC as `PORTRAIT_REQUEST_KEY`. A pairing code works once: to connect ChatGPT again, store the hash of a new one.

## Update the existing server

Each update is a publication and needs the owner's explicit approval.

1. Run `node --test tests/portrait-server.test.mjs`.
2. Note the current version id in Cloudflare, for step 5.
3. The first time only, add both secrets **before** the new code. The hashes must be the ones the running server already accepts, otherwise the owner's key stops working and ChatGPT must be reconnected. The version without secrets ignores them.
4. Replace only the code of `fc-portrait-plus-test` with `worker.js`, keeping the `TEST` binding and both secrets. Do not run a plain `wrangler deploy`: the existing server was created without a migration tag, so the `v1` migration could be refused.
5. Check that `/owner/status` answers 401 without the key and, with it, still lists the waiting photos and `listening: true`. If not, roll back to the version noted in step 2.

## Rebuild it from nothing

Only if the server is lost. Photos still waiting for review are lost with it; approved photos are safe in the archive.

1. With the owner's approval, publish with `backend/portrait-server/wrangler.toml` and add both secrets.
2. Put the owner key on the owner's PC as `PORTRAIT_REQUEST_KEY`.
3. In ChatGPT, connect the app at `https://<server address>/mcp`, type the pairing code, and ask the dot to subscribe to `player_photo.requested`.
4. Check that `/owner/status` reports `listening: true`. The subscription lasts at most 24 hours and ChatGPT renews it.
