# BRAND-CLEANUP-01 — residual namespaces and cutover proposal (#895)

> LEG-02 implementation supersedes the earlier proposal for the scoped source contracts; the historical proposal below remains intact. See [LEG-02 source contracts](leg-02-source-contracts.md).

Baseline: main `fdec70aacf4c3bdb8c0338b06c315d7911774786`, 1 Dec 2026. Targeted connector inspection; full checkout unavailable (DNS failure). Do not treat this as exhaustive. Currency #891/#894 and infrastructure retirement #804 are separate. No runtime security or storage contract is changed by this proposal.

## Naming and sequencing

Proposed project prefix FC/fc, or existing neutral names where preferable. Retain historical, immutable and negative-test evidence. Never substitute arbitrary occurrences of "fa" or ordinary architecture terms.

1. Complete an exact-checkout tracked-content inventory before namespace-wide edits. Coordinate overlapping source with #894 and other active PRs, especially the DEV API proxy. No currency edits here.
2. Browser storage: introduce canonical `football-conductor:` keys. For persistent theme/language read a valid canonical value first; only on missing/invalid canonical state use a validated old value, write the canonical value successfully, then remove the old key. Retain existing default/error behavior if storage is unavailable. For session navigation preserve the existing return-path validation and consume/remove both keys; never bypass same-origin checks. Migrate debug keys only in authorized local DEV; verify debug OFF and reset. Audit inline first-paint scripts and generated shells before implementing; do not edit generated HTML by hand. Time-bound fallback until migration/release QA is certified; no blind removal of preferences.
3. Rename frontend classes, data attributes, JS globals, IDs, event names and test selectors as an atomic dependency set; regenerate via canonical generators and verify stable first paint, all locales and responsive layout. Rename DEV paths/env variables only with every producer/consumer and operator command; deny both old and new internal path prefixes on hosted/public serving, even after retirement. No protection weakening.
4. Security proposal below requires owner review before implementation. Keep the existing security contracts until a coordinated verified cutover. 
5. External state verification and any account mutation are separately approved. The GitHub ruleset ID 25124023 is active, protects main, enforces deletion/non-fast-forward protection, pull requests, required status checks and linear history; no bypass actors were returned. Proposed name FC-MAIN-PROTECTION, rename only with unchanged ID/rules/conditions/actors/check contexts. Read back before/after. Codex environment actual binding remains unknown; old pilot #524 and example #504 are closed, no automation starts. Gmail sender recorded in historical docs is not verified active; verify only permitted nonsecret metadata; no email or credential changes.

## Proposed security contract (review required)

- Cookies: `fa_player_local` → `fc_player_local`; `__Host-fa_player` → `__Host-fc_player`. Prefer one coordinated fresh-login boundary, not ambiguous dual-cookie authority. Preserve exact host-only attributes, local/HTTPS separation, expiry, logout and no cross-origin cookie forwarding. Old cookies must not grant authority after cutover; explicitly expire old names on their own host. Require owner approval of fresh-login/session invalidation impact before activation; no destructive D1 operation. Test old/new/duplicate/mixed/foreign cookies, logout and account-wide revocation.
- CSRF derivations: current `fa-player-csrf-v1:` and `fa-admin-csrf-v1:` generate tokens whose digests are persisted in sessions; simply changing strings can break existing sessions. Propose new versioned `fc-player-csrf-v2:` / `fc-admin-csrf-v2:` for new sessions at the coordinated fresh-login boundary. Preserve token digest storage, strict digest verification, exact Origin, credential-version and expiry protections. No rewriting stored digests, no dual acceptance without an explicit authenticated version and tests; inventory every token issue/reissue/bridge and any remaining admin compatibility first. Confirm isolated migration/rollback before actual activation; if old sessions cannot safely survive rollback require fresh login on rollback too. No mass revocation implied.
- Non-currency headers: propose `X-FC-Expected-Pool` and `X-FC-Source-SHA` with coordinated DEV proxy, Worker, release package, browser/CI consumer and smoke-check updates. Preserve fail-closed mismatched/absent pool checks as currently required and exact source SHA verification. Reject ambiguity when both names appear. Do not accept an old header as proof of the new contract. Coordinate currency header naming with #891; no changes to #894 from this PR.
- Deployment sequence: prepare and prove isolated local Worker/D1 and browser tests with both valid and rejected paths, align source at exact main and certify required checks, obtain separate owner review/merge/activation authorization, deploy compatible package and update DEV together; read-only hosted smoke then separately authorized authenticated acceptance. Keep prior package as rollback and require reauthentication if needed. No reset, replay, D1 rewrite or credential forwarding.

## Full audit procedure (pending actual checkout)

Use a clean checkout pinned to the reviewed SHA, not the online shared database. On PowerShell or a POSIX shell:

```text
git rev-parse HEAD
git status --short
git ls-files
git grep -I -n -i -E 'football[ _-]?architect|architect credits|x-fa-|__host-fa_|__fa_dev__|(^|[^[:alnum:]_])fa[_-]|data-fa-|faShell|faDebug|faDev' HEAD --
git grep -I -n -i -E 'localStorage|sessionStorage|csrf|set-cookie|postMessage|idempotency' HEAD --
```

Search generated artifacts as well as canonical sources, filename variants, remaining camel-case identifiers and serialized/hashing namespaces; review binaries visually and active PR diffs. The broad second search is for manual dependency discovery, not a renaming rule. Keep historical artifacts and negative assertions unchanged; report the path, match class, owning issue and justification for each retained item without copying sensitive values. Scan again after regeneration; distinguish absence of active names from permitted history. A zero search result from unindexed GitHub code search is not certification.

## First safe source batch

Active eight horizontal/vertical wordmark SVGs: rename the local outlined glyph IDs and references only (fa-b/r → fc-b/r); reverse substitution must recover the original bytes. Preserve staged historical approved kit, artwork, palette and geometry. Branding test checks correct lettering, unique/resolved local references and obsolete glyph IDs. Current operational docs distinguish closed D1 cutover and disabled historical Codex pilot from actual live state. Native generator/browser and exact-head CI not yet certified.


## Coupled Debug and scroll source batch — generation HOLD

Debug keys now use `football-conductor:` in inspected private bootstrap, clock, fixtures/history progress, preview flag, and public runtime readers gated by Debug. The protected bootstrap migrates only explicitly valid old values when the canonical key is absent; canonical OFF or an invalid canonical enable value cannot be overridden by old ON. Failed storage writes cannot activate Debug. Canonical readers and writers retain existing season/day/matchday bounds, events, and rollback. View-scroll keys now use the same namespace in Competition, Club, and Player Detail; validated legacy nonnegative offsets are read on demand, copied before removal and never replace a valid canonical offset. Club/Competition first-paint generators are edited along with runtime, and inspected browser fixtures use canonical keys.

**HOLD:** checked-in HTML is still the previous generated output. No hand editing of generated pages. DNS prevents native checkout and canonical generation; generation and tests must run on the exact candidate before any merge or publication. Coordinate #894 (club-page/player-detail/generate-club-pages and player-detail tests), #892 (player-detail and tests), #890 (DEV server); no modifications to their branches. Remaining inventory and potential consumers (including old calendar-selection test fixture, other namespaces and generated source) are not certified complete. No cookie, CSRF, header, schema, external account, remote D1 or permission change.


## Exact-head recovery — 1 Dec 2026

Main advanced to `609531f44310943c62768ea66876624292418e98` via #892. Player View scroll now belongs to the parser-time renderer, not player-detail runtime. Carry forward all merged History source/assets/tests and migrate the scroll key in that renderer only. Preserve its startup restoration timing and leave generated outputs to the canonical generator. The neutral competition compatibility shell now refreshes the same canonical sidebar bootstrap as other pages.

The previous #896 head `31d1ed2c2dc273283aa7a135dfd394f43a5dac4c` failed Site (25 failed tests), Browser QA, Admin UI and FULL checks. Logs show generator drift, old fixture keys and first-paint/session-presentation mismatches; no PASS is claimed. Correct known stale fixture seeds and the multiline Debug bootstrap fixture parser. First-paint failures still need real generated output and rerun. #898 now also touches shared navigation, so coordinate before broad frontend changes.

Read-only inventory: `node tools/brand-namespace-audit.mjs HEAD` reports exact commit, tracked paths and candidate path/rule groups without printing source text. Classifications are review hints, not permission to change security, currency, history or arbitrary identifiers. On exact-head CI only, a failed existing generator consistency test invokes `tools/diagnose-generated-drift.mjs`: Git worktree at the exact commit, normal canonical generation, mandatory `--check`, allowlisted generated file patches with original/new Git blob SHA, bounded log chunks, cleanup. A failed check still fails, no additional workflow or dispatch, no public artifact/deploy or network credential access. Import outputs only if the complete manifest and blob identities verify; run normal generator consistency on the subsequent exact head. Local isolated fixture exercised the diagnostic successfully; real repository generation still pending because the checkout is blocked by DNS.


## Canonical generated-output recovery — 1 Dec 2026

The existing Site job [142322269589](https://github.com/FraGioco9/football-conductor/actions/runs/46553346476/job/142322269589) on exact head `2ee366dc6923bad1a3f48ce90ba44535a6aa6076` emitted a complete manifest for 48 tracked HTML outputs and 69 patch chunks, with `GEN_DRIFT_END` reporting canonical generator `--check` PASS in its isolated worktree. Decoded TAP escaping and joined split log lines; verified each original Git blob ID, every hunk's removed lines and counts, each reconstructed output Git blob ID, and the final Git tree. All 48 output hashes match the manifest; no other blob changed in the generated-output tree `8587f1995ec974ddf82defa9a8e4d4555fb177cd`. Outputs are canonical generator results, not manually edited HTML. This is generation evidence for the preceding head; required exact-head repository checks remain pending on the recovery commit.

The preceding Site suite still failed (24 failed tests), Browser QA and FULL failed; do not treat isolated generator PASS as overall acceptance. Corrected the synthetic login's stale permission cache key and History's script concatenation separator, both test-only fixes. Main remains #892; coordinate #894, #898 and #899 before the wider frontend namespace migration.

Exact-head inventory before recovery: 2,394 tracked paths; legacy-brand 187, currency-review 107, browser-storage 97, frontend-namespace 648, DEV-operator 97, security-review 33 candidate paths (categories overlap, not confirmed residual defects). No matching filenames. Classify intentionally retained migration fallbacks, historical/negative assertions, currency work and sensitive contracts separately; repeat inventory after subsequent changes. DNS still prevents local checkout; no deploy, remote D1 operation or external account changes.


## DEV namespace cutover and historical documentation boundary

The FC DEV candidate changes five operator environment names to `FC_ADMIN_API_TARGET`, `FC_ADMIN_API_POOL`, `FC_DEV_LAN`, `FC_DEV_LAN_HOST` and `FC_DEV_OPERATOR_SOURCE`, and moves the protected virtual module and manifest namespace to `/__fc_dev__/`. The old path must be denied even in authorized local DEV; public and hosted Preview must deny both prefixes and never stage their content. This does not authorize publishing a protected artifact or enabling a provider environment. The changed protected manifest requires fresh exact-hash approval and independent verification before any separately authorized publication.

The dated G10 reviews (`docs/g10-access-01-collaborator-gate.md`, `docs/g10-access-04-final-review.md`, `docs/g10-access-05-protected-architecture.md`, `docs/g10-access-07-authorization-matrix.md`, and `docs/g10-public-02-exposure-audit.md`) and the earlier History implementation notes retain their reviewed legacy path examples and evidence. For any future acceptance under the migrated contract, exercise the new protected paths and also verify explicit denial of the retired paths on every origin; public clients must be denied both. The historical hashes and prior dispositions do not establish acceptance of the FC candidate. No old provider project or protection bypass may be reactivated.

Current candidate source was prepared via connector reads because the local checkout is DNS-blocked; complete repository-native CI, exact-head inventory, and physical-device/hosted QA remain outstanding.


## LAB route inventory checkpoint — 2 Dec 2026

Exact inspected published head `d78132602325ec2f6732282d682ccdfbd5939846`. The existing namespace inventory now has a dedicated `lab-private-route-review` group for both literal old and proposed canonical route prefixes. This only reports candidate paths, not permission to rename or change security policy. The 8 isolated pattern checks cover both names and unrelated DEV/neutral names; native Git inventory execution remains pending.

- Runtime owners inspected: `tools/dev-standings-preview.mjs` (explicit asset mapping, sidebar bootstrap and missing-document guard), `match-engine/lab/index.html`, `match-engine/src/sidebar-shell.mjs`, `match-engine/src/lab.mjs` (absolute imports and dynamic Rapier import). `match-engine/tests/action-labs-browser.test.mjs` intercepts the legacy lab module; `match-engine/tests/lab-route.test.mjs` checks positive assets, private hosts, public exclusions and transitive import closure. `lab-viewport-browser.test.mjs` has no literal prefix on this exact head. No route changes yet; remaining producer/consumer search is not exhaustive.
- `tools/ci-match-engine.cjs`: `staticRoutes` accepts only additive, allowlisted exact route rows; the namespace cutover must not qualify as isolated economic evidence reuse. Keep historical legacy classification, reject mixed old/new additions, recognize both prefixes in backend/tool dependency scans, and test that the coordinated cutover remains fail-closed. The public file allowlist rejects both namespace families by default; explicitly test both, unknown assets, and old local route retirement before cutover. No CI policy or public/hosted protection changed in this checkpoint.
- Exact tracked stylesheet inventory (22 assets CSS plus one LAB CSS): the only literal `--fa-space-2` occurrence is the consumer in `assets/account.css`; no literal legacy or canonical definition in those 23 files. Inline/dynamic definitions and page consumers still require review; retain the declaration until geometry-preserving behavior is demonstrated. Do not invent a token value.

Draft/HOLD: prepare the route cutover only after complete dependency inventory and coordinated CI/public boundary review. No manual dispatch, deploy, D1 mutation, security/external cutover or merge. This checkpoint does not certify native CI.
