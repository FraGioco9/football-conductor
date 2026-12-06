# Support Inbox #1021 — source-only foundation (Draft/HOLD)

Owner approved lean text-only V1 on 2026-12-06. This first implementation slice introduces pure inbound/outbound policy and tests, not an active mailbox. No Worker handler, database binding, provider call, public route or UI is enabled.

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
