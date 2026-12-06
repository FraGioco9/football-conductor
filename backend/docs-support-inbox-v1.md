# Support Inbox #1021 — source-only foundation (Draft/HOLD)

Owner approved lean text-only V1 on 2026-12-06. The first three implementation slices introduce pure inbound/outbound policy, bounded raw/MIME parsing, isolated SQL/store contracts and an internal ingestion function, not an active mailbox. No Worker handler, database binding, provider call, public route or UI is enabled.

## Source audit and boundaries
- Current http-admin.ts gates existing Admin routes through authorizeUnifiedAdmin; account-permissions.ts and unified authorization currently allow only admin.access/admin.world.read/admin.world.write. Do not equate any of these with Support capability. Introduce explicit authorization and revocation tests before connecting a private service binding.
- Existing native Cloudflare adapter is transactional only. Support must have separate opt-in/config/binding and provider certification. No reuse of transactional sender or fallback.
- backend/src/support-mail-policy.ts is a pure building block: conservative ASCII envelope comparison (domain normalization only, unsupported syntax fails safely), versioned length-framed receipt hash, limits for already parsed text and omitted attachments, conservative reference matching, fixed-sender reply preparation from separately verified recipient evidence. It does NOT parse MIME or prove recipient identity. Parser must bound input before allocation and supply verified counts, including every omitted attachment; unsupported envelope syntax or malformed input must be handled under safe reject/quarantine policy. Unicode/quoted local parts are unsupported by this initial helper, not silently normalized.
- No new dependencies. No generated frontend files modified. Test inventory registers the Node contracts.

## Remaining implementation, not separate product decisions
1. Bounded MIME ingestion and isolated Support-only D1 schema/store, atomic receipts, quarantine, retention/purge and recoverability; synthetic runtime tests. Validate real D1 storage/batch and provider limits before integration.
2. Dedicated Support Worker, explicit current Admin permission/CSRF checks and independent Support authorization over private same-environment service binding. No public mailbox.
3. Human send command with durable receipt and unknown-outcome handling; provider adapter remains disabled until eligibility, recipient verification and threading support are certified.
4. Minimal desktop Admin inbox with existing generated-page sources, locale/theme and accessibility conventions. Verify privacy/recovery procedures, exact-head CI and browser QA.
5. Separate approvals for merge, provisioning, Preview, routing cutover and retirement. Current Gmail forwarding remains unchanged.

No real messages, remote DB, binding configuration, deployment or billing change. This is not completion of SI-05.

## Second slice: isolated inbound store
- Separate schema in backend/support-migrations (not backend/migrations); deliberate unconfigured singleton environment marker. No provisioning or runtime configuration. Never apply to gameplay D1.
- readSupportRaw enforces actual bytes and declared-size consistency; stream reader is not a MIME parser. The store accepts only trusted synthetic/already parsed input, verifies the raw fingerprint and projection budgets, atomically inserts receipt + conversation + inbound message via Database.batch; duplicate fingerprint skips all mutations. Thread match inside transaction, restricted/expired/different-correspondent or ambiguous references cannot join; legitimate eligible resolved/waiting case reopens. No attachment bytes or raw MIME persisted.
- Quarantine currently stores minimized reason-only receipt with original receipt time and expiration; no release capability or unsafe bytes. Evidence-bearing restricted review, expiry enforcement, purge/tombstones, verified privacy/recovery and bounded parser still required. This is not a complete ingress handler or real-mail readiness.
- Six synthetic Node contracts exercise actual isolated in-memory SQLite transactions via a test-only D1-shaped adapter; this does not certify Cloudflare D1 batch, provider delivery or hosted Preview. No live mail, shared D1, or generated page changes.

## Third slice: bounded MIME ingress
- Internal parser supports a conservative common-mail subset: plain/HTML text, mixed/alternative/related multipart (implicit first root only), base64/quoted-printable/7bit/8bit/binary, selected text charsets and B/Q subjects. All parts count toward hard budgets; attachments are decoded only for size accounting and omitted, no bytes retained. Prefer readable plain alternatives; HTML is lexically extracted without a DOM, fetching or execution, and the result must only be rendered as literal text. It is not a general HTML sanitizer or full RFC MIME implementation.
- Unsupported syntax/charset/encapsulated mail, ambiguous envelope/From/Reply-To/Sender, malformed or hard-limit input and unavailable body are rejected before writes. Do not silently acknowledge a reason-only receipt for otherwise readable unsupported messages; recoverable evidence-bearing quarantine remains a later gate. Unsupported mail compatibility and provider rejection semantics must be tested before cutover; keep forwarding until certified.
- support-ingest.ts connects bounded raw collection, parse and atomic storage; no active Worker or SMTP acknowledgement. Seven new parser contracts and one end-to-end synthetic SQLite ingress contract; exact-head CI and disposable D1 runtime certification still required. No dependency or infrastructure changes.
