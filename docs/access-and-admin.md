# Accounts, administration and club roles

"Account" means a real person who signs in. "Footballer" means a fictional player: see [players and contracts](players-and-contracts.md).

## What is public

The site, clubs, competitions, calendar, dashboard and guide need no sign-in. Their APIs never look at cookies and never return emails, sessions, permissions or tokens. Only the personal account pages and `/admin` need a sign-in.

The authoritative list of routes and methods is `backend/src/api-route-inventory.mjs`; tests compare it with the real handlers.

## Accounts

- Registration asks for email, password and username; nationality and city are optional and private. A username has 3–24 letters, digits or underscores and is unique regardless of upper/lower case.
- An old username is never available again, not even to the person who had it, and old profile links do not redirect. Changing only upper/lower case keeps the same identity. Disabled or unverified accounts have no public profile.
- Passwords have 15–128 characters and are stored only as Argon2id verifiers.
- Email verification links last 24 hours, password reset links 30 minutes. Each works once, and D1 stores only a digest of it.
- Resetting a password signs the account out everywhere. Verifying an email never signs anyone in.
- Messages never reveal whether an email address is registered.
- A session ends after 7 days without use or after 30 days at most. The cookie is `HttpOnly`, `SameSite=Strict` and, outside local work, `Secure`.
- Every change needs the exact configured origin and a CSRF token.

| Attempts allowed | Per source | Per account | Window |
|---|---|---|---|
| Login | 30 | 5 | 15 minutes |
| Registration, email change, password reset | 10 | 3 | 1 hour |

## Email

Account emails go out through the native Cloudflare `EMAIL` binding (`backend/src/cloudflare-email-delivery.ts`). Without a complete, explicit configuration the service answers 503 instead of creating a half-finished account. Preview uses the `cloudflare-preview` mode and sends only to an approved list of at most 10 recipients. The old Gmail path is retired. The disposable local inbox is enabled only in isolated automated tests (`backend/wrangler.toml`), never on the shared Cloudflare Preview D1.

## Administration

There is one sign-in for everything; the separate Admin login no longer exists. An Admin request needs a valid account session plus permissions stored in D1:

| Action | Permissions |
|---|---|
| Read | `admin.access`, `admin.world.read` |
| Change | `admin.access`, `admin.world.write`, plus origin and CSRF checks |
| Read club finances | `admin.access`, `admin.world.read` and a separate finance grant |

- Registering never grants permissions, and the interface hiding a button is not a security check: the server always decides.
- Permissions are checked again inside the same database transaction that makes the change (`backend/src/atomic-guard.ts`). If they were revoked meanwhile, nothing is written.
- Commands carry an idempotency key and the expected world revision, so repeating or racing one cannot apply it twice.
- The old `admin_accounts` rows stay as the permanent author of past operations. They give no access.
- On Cloudflare DEV Preview (`app.preview.footballconductor.com`), development tools — player photo generation and Photo Review (`/dev/photo-review`), Kit Editor (`/dev/kit-editor`), Debug Settings (`/__fc_dev__/*`, `/api/dev/match-players`), and Match Engine (`/dev/match-engine`) — are served only to authenticated Admin sessions (`admin.access` + `admin.world.read`, plus `admin.world.write` and CSRF for writes). Guests and non-admin players see unmodified public pages and receive `404`/`401`/`403` on all DEV tool routes and APIs; the public host (`preview.footballconductor.com`) and Production keep them disabled.
- In local development, on localhost and with `--lan`, the Kit Editor, Photo Review and Match Engine pages also require an Admin session. See [local environment](local-environment.md).

To manage permissions on an isolated local Miniflare test/rehearsal database (never Cloudflare Preview D1), stop any local test Worker and run:

```bash
npm --prefix backend run admin:permissions -- status --email <email>
```

The other actions are `init`, `grant`, `revoke`, `economy-grant` and `economy-revoke`. Changes are only simulated unless you add `--apply`. The tool works on local Miniflare state only. Granting or revoking signs the account out. A normal revoke also removes the finance grant, and granting again does not restore it.

## Club licences

`/admin/licenses` assigns a club to a verified account, replaces the holder or revokes the licence. A club has one holder at a time. Every change is recorded permanently, a world reset does not touch licences, and an account holding one cannot be deleted until it is revoked.

## President and coach

The licence holder is the president. A club can also have a separate coach under contract.

| Role | Can manage |
|---|---|
| President | Licence, finances, contracts, academy, coach appointment, roster |
| Coach | Lineup, tactics, training, roster |

- With no coach under contract, the president also acts as coach. With a coach under contract, the president does not get the coach's powers, even when the coach is absent: the automatic system handles the sport.
- After 7 days without access a coach counts as inactive.
- An invitation lasts 7 days. Only the invited person can accept or decline it.
- The coach's salary is fixed for the whole term, including automatic extensions. A different salary needs a new contract after the old one expires.
- Missing or contradictory evidence always means "no authority", never a guess.

The rules live in `backend/src/club-role-policy.ts` and the `backend/src/club-coach-*` files.

## Support inbox

The `/api/admin/support` code (`backend/src/support-*.ts`) runs on its own database, with migrations in `backend/support-migrations/`. **Never apply those to the game database.** The functional version is accepted ([#1021](https://github.com/FraGioco9/football-conductor/issues/1021)), but receiving, sending and maintenance stay switched off, and activation needs separate owner approval.

Rules that hold whenever it is used:

- Support access is separate from Admin permissions.
- Messages are text only: attachments and original raw emails are never stored.
- If the outcome of a send is unknown, never resend it or unlock it because time has passed. Check the provider's evidence first.
- Restoring a backup must never bring back erased data or send old messages again.
- Never put exported conversations or identity evidence in logs, issues or ordinary replies.
