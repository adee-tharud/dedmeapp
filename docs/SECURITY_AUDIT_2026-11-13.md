# PearTap — deployed database and code security audit

**Date:** 13 November 2026 (Asia/Colombo)  
**Project:** `pebble` / `ezejtcwknwstlrtuhsus`, Tokyo region  
**Repository:** `b38e8a5ec9750ec59c8822a92f9a9956d41a6432`, Expo SDK 57

## Assessment

**The deployed backend should not receive a security/safety sign-off yet.**
The most urgent finding is a deployment mismatch: the new scheduling database
migration is installed, but the deployed worker still uses an older direct
message claim. It can bypass the 48-hour per-message delay when a standard
message is also due, and bypass a check-in that occurs after the event claim.

This is relevant to the current data: the read-only aggregate query found
**one account with two active messages, one standard and one with a 48-hour
delay**. No early delivery was triggered or observed during the audit.

The previous report's database concerns are largely supported by the live
definitions. Some are latent rather than currently exercised: there are no
future check-ins, accepted caregiver links, or dual-role members in today's
aggregate snapshot. One earlier detail needs correction: live policies permit
editing accepted caregiver contact details, although revocation is still blocked.

## What was actually checked

The Supabase plugin was installed/enabled, but its query tools were not exposed
in this chat. The existing authenticated **Supabase CLI 2.118.0** connection
successfully provided access to the linked project. The audit used that
connection rather than assuming plugin access had worked.

Live checks included:

- Catalog inspection of all **9 public application tables**, **21 public
  functions**, policies, grants, constraints, triggers, indexes, and role flags.
- Migration ledger: **all 22 checked-in migrations are recorded**, including
  `20261112100000_fixed_message_delivery_delay.sql`.
- Download and comparison of all **5 deployed Edge Functions**. Four match
  the repository byte for byte; `check-missed-checkins` does not.
- Security/performance advisors, sanitized cron metadata, database SSL and
  network controls, selected remote configuration, and anonymous aggregate
  impact counts.
- Local PostgreSQL reproduction using the captured live function definitions,
  policies, and effective API grants over synthetic data. This separately
  checks ordinary-user permissions; administrator catalog access is not used
  as evidence that ordinary users can perform an operation.
- Current client/code review, repository replay, lint, typecheck, existing
  tests, and a fresh dependency advisory query.

**Hosted SQL was SELECT-only inside read-only transactions.** No customer IDs,
addresses, message text, keys, or token values were returned. No production
account was created, data modified, recovery quota consumed, email/push sent,
migration applied, function deployed, cron paused, or setting changed.
The CLI temporarily initialized its managed login role for inspection. A remote
configuration download wrote only into an isolated `/tmp` audit directory.

### Evidence labels

- **Confirmed live:** the deployed definitions/configuration were inspected.
- **Reproduced locally:** the stated operation succeeded against captured live
  definitions with synthetic data; it was not exploited on production records.
- **Confirmed code:** supported by source/state replay, not device testing.
- **Conditional:** behavior is established but whether it violates the intended
  product contract needs a decision.
- **Unverified:** required access/testing was outside this read-only audit.

High/Medium/Low ratings reflect privacy and safety impact under the stated
conditions, not a claim that every issue is remotely exploitable. No Critical
vulnerability or evidence of compromise was established.

## Immediate findings from deployed infrastructure

### D01 / D02 — High: old worker bypasses new delivery safeguards

**Confirmed live + reproduced locally.**

Evidence: [function comparison](security-audit-2026-11-13/function-comparison.json),
[deployment diff](security-audit-2026-11-13/worker-deployment.diff),
[deployed source](security-audit-2026-11-13/deployed-check-missed-checkins.ts.txt),
[local reproduction](security-audit-2026-11-13/deployed-local-replay.json).

The deployed worker is **version 15**. It selects every active message for the
member and directly runs the equivalent of:

```sql
UPDATE messages
SET status = 'sending', delivery_started_at = now(), updated_at = now()
WHERE id = $1 AND status = 'active'
RETURNING id;
```

The repository version instead filters by the current event and due time and
uses `claim_scheduled_message`, which rechecks the safety gate under the user's
transaction lock. The deployed worker never calls that RPC.

**D01 — delay bypass:** with one standard and one delayed message, the event
claim succeeds because the standard message is due. The old worker then claims
both. The reproduction confirmed the delayed row's `delivery_due_at` was in
the future and the new RPC refused it, while the deployed direct UPDATE
accepted it. An account with exactly this mixed active configuration exists
in the aggregate snapshot. A delayed-only account remains blocked by the event
claim until due; this is not a universal bypass for every delayed message.

**D02 — cancellation race:** after a successful event claim but before a
per-message claim, a fresh member check-in can clear the schedule. The new RPC
then refuses delivery, but the old direct UPDATE still claims that active row.
The reproduction confirmed both outcomes. No actual network send was executed.

**Fix first:** coordinate the worker deployment with the already-installed
database contract, verify both cases in staging, and review any pending mixed
messages before resuming reliance on scheduled releases. Pause release
processing during remediation if necessary; the audit did not do so. Confirm
the deployed source/hash after deployment, rather than trusting local tests.

### D03 — Medium: six extra live policies bypass narrower state rules

**Confirmed live + reproduced locally.**

The live database contains these policies absent from the migration-derived
repository state:

| Table | Extra policies |
| --- | --- |
| `caregivers` | `insert own caregivers`, `select own caregivers`, `update own caregivers` |
| `profiles` | `select own profile`, `insert own profile`, `update own profile` |

The extra caregiver INSERT and UPDATE policies test ownership only. Permissive
policies combine with OR, so the newer pending-only policies do not override
them. See [PostgreSQL's RLS rules](https://www.postgresql.org/docs/17/ddl-rowsecurity.html).

The captured-policy replay established that an authenticated owner can:

- Insert `status='accepted'` directly with no linked caregiver identity.
- Edit contact details on an already accepted caregiver row.

The owner **cannot** rewrite `caregiver_user_id` because column grants still
block it. This finding is state-rule drift, not proof of cross-account takeover.
The orphan accepted row cannot receive caregiver prompts and cannot be removed
through the pending-only owner deletion policy. Today's snapshot contains no
such orphan rows.

**Fix:** reconcile the six policies with the intended access model through a
reviewed migration; test the effective combination of grants and policies.
Inspect existing accepted/orphan records before tightening access. The extra
profile policies do not currently override the protected-column grants, but
are additional drift that should be removed or explicitly justified.

### D04 — Medium: direct database connections do not require SSL

**Confirmed live.** [SSL evidence](security-audit-2026-11-13/ssl.json) reports
`currentConfig.database = false`. [Network evidence](security-audit-2026-11-13/network.json)
allows `0.0.0.0/0` and `::/0`.

This allows connections from any source that passes database authentication,
and does not require direct database clients to use encryption. It does not
mean the mobile app's Supabase HTTPS traffic is plaintext, or that an attacker
can connect without credentials. No plaintext login was attempted.

**Fix:** ensure every administrative/server database client verifies TLS, then
enable [database SSL enforcement](https://supabase.com/docs/guides/platform/ssl-enforcement).
Restrict database/pooler source networks where operationally practical using
[network restrictions](https://supabase.com/docs/guides/platform/network-restrictions).
Those restrictions are not a substitute for public Data API authorization.

### D05 — Medium: deployed password policy is weaker than the client

**Confirmed configuration + advisor result.** Remote configuration comparison
and download retain `minimum_password_length = 6`; the client schema requires
8. `secure_password_change = false`, and the security advisor reports disabled
leaked-password protection. No six-character account was created to test this.

Client validation can be bypassed with a direct Auth request. The password-reset
Edge Function enforces 8 characters, but that does not strengthen the separate
signup/change-password endpoints.

**Fix:** enforce the intended minimum in hosted Auth, enable leaked-password
protection if supported by the plan, and define recent-authentication policy
for sensitive account changes. Remote TOTP enrollment/verification is enabled;
that alone does not establish app enrollment UX or mandatory MFA.

### D06 — Medium: database engine is behind security maintenance releases

**Confirmed version; per-CVE exploitability not established.** The live server
reports PostgreSQL **17.6**; project metadata reports build **17.6.1.166**.
Supabase's September release notice describes security fixes in the move from
17.6 to 17.11. See the [official maintenance notice](https://supabase.com/changelog/postgres-15-19-17-11-breaking-changes).

**Fix:** review the project's offered upgrade path and current release notes,
backups, extension compatibility, and staging behavior, then schedule a supported
maintenance upgrade. Do not infer that every CVE in a release notice is
exploitable through this application. Installed extensions include `pgcrypto`,
`pg_cron`, `pg_net`, and Vault; no `ltree` or `btree_gist` extension was listed.

### D07 — Medium availability concern: missing hot-path indexes

**Confirmed schema; workload impact not benchmarked.** `check_ins` has only its
primary-key index; `escalation_events` also has only its primary key. The worker
frequently filters by owner and orders by time. There is no standalone index
on `caregiver_confirmations.escalation_event_id` for event-only lookups.

**Fix:** evaluate indexes on `(user_id, checked_in_at DESC)`,
`(user_id, created_at DESC)`, and confirmation event IDs against actual query
plans, preferably alongside the S02 database-side latest-check-in query.
Today's tiny dataset is not suffering demonstrated index-related load.
The 26 advisor `auth_rls_initplan` warnings are also performance work: use
initplan-friendly identity expressions where appropriate and verify plans.

### D08 — Low hardening: excessive grants and trigger-function exposure

**Confirmed grants; no anonymous privileged operation demonstrated.** Three
trigger functions have anonymous EXECUTE: `handle_new_user`,
`snapshot_message_sender_name`, and `cancel_pending_message_deliveries`.
The local replay confirmed direct calls fail because they return `trigger`.
The advisor's generic RPC wording is therefore not proof that these operations
are anonymously exploitable.

API roles also hold unnecessary table privileges such as TRUNCATE. PostgreSQL
does not apply RLS to TRUNCATE, but no direct SQL credentials or HTTP truncate
operation for those roles was established. `anon` and `authenticated` are
NOLOGIN roles and cannot create objects in the inspected schemas.

**Fix:** revoke unnecessary trigger EXECUTE and table privileges, and set explicit
default privileges for future objects. Preserve the authenticated entry points
that intentionally use carefully authorized SECURITY DEFINER code.

### D09 — Medium: partial caregiver setup can stall a timed-out event

**Confirmed code + captured-definition local reproduction.** Both worker versions
insert the Stage 3 event and its confirmations through separate requests. If one
of two confirmations is missing and the existing row is `person_okay`, the
worker's `allOkay` branch attempts only resolution. The database correctly
refuses resolution because one expected caregiver is missing, but the worker
returns without attempting timeout delivery.

The replay confirmed the resolution claim returns false even though the release
gate reports the deadline has passed. No incomplete event exists in today's
aggregate snapshot. This is a recoverability failure, not evidence of current
lost delivery.

**Fix:** create/reconcile event and confirmation rows atomically or durably, and
make the worker handle an incomplete response set without selecting a permanent
dead end. Test restart/partial-write recovery and duplicate caregiver identities.

## Verification of every finding in the 12 November report

The original IDs are retained to make the reports comparable.

| ID | Result | Current impact and recommended action |
| --- | --- | --- |
| **S01** Future check-in timestamps | **Confirmed live + reproduced locally.** Authenticated INSERT includes `checked_in_at`; no deployed check-in trigger forces server time. | No future rows currently observed. Derive identity and time server-side, limit client columns, and enforce write idempotency/rate limits. |
| **S02** Global response truncation | **Confirmed deployed defect; truncation reproduced locally.** API cap is 1000; deployed worker batches all history without pagination/latest-per-user aggregation. | Only 1 profile and 1 check-in currently exist, so ordinary row-volume truncation is not happening today. A malicious account or future growth can fill the page. Query latest check-ins in the database and paginate members deterministically. |
| **S03** Recovery denial/enumeration | **Confirmed live definitions and matching deployed handlers; local lifecycle replay.** Two public requests can consume the per-email daily quota; wrong guesses invalidate the code. Existing-email quota exhaustion yields a different response than an unknown email. | No real recovery requests were sent. Add layered endpoint abuse controls, uniform responses, and recovery that cannot be exhausted for a whole day by a third party. Upstream custom gateway protections were not independently verified. |
| **S04** Draft survives logout | **Confirmed code/state replay.** The unscoped Zustand store retains plaintext/recipient, and auth teardown does not reset it. | Same-process account switching on a shared device can expose a draft. Scope/reset state on identity changes and protect against late in-flight writes. No native UI account-switch test was performed. |
| **S05** Delete account does nothing | **Confirmed code.** `src/app/(tabs)/settings.tsx:141` is an empty handler. No deletion endpoint or deletion/revocation database RPC was found in this project's inventory. | Both active messages remain armed after this UI action. Implement authenticated, recently verified deletion coordinated with delivery locks and confirmed server completion. Existing external provider requests cannot be recalled. |
| **S06** Accepted caregiver cannot be revoked | **Confirmed live + reproduced locally.** Owner DELETE allows pending links only and no revocation RPC exists. | No accepted links exist today. Add a protected revocation workflow that removes read/decision eligibility and handles active safety events. **Correction:** the live extra UPDATE policy allows editing accepted contact details; the earlier repository-only claim that all accepted updates affect zero rows does not apply live. |
| **S07** Invite not bound to email | **Confirmed behavior; conditional security finding.** Captured RPC accepts an authenticated different-email bearer of the valid token. | No token theft or guessing demonstrated. Decide whether invitations are transferable capabilities or identity-bound. For identity-bound invites, check trusted verified Auth email inside the RPC. |
| **S08** Dependencies | **Fresh audit confirms 23 affected package entries:** 0 critical, 6 high, 14 moderate, 3 low. | Counts include dependency propagation/tooling, not 23 independent exploitable bugs. Assess reachable router decoding first, apply compatible patches, and validate Expo SDK compatibility. |
| **S09** Ambiguous email retries | **Confirmed in both source versions; consequence inferred from provider retention.** Network-error handling resets active state and clears the first-attempt timestamp. | No stale `sending` claims currently exist; that does not rule out ambiguous sends returned to `active`. Preserve first-attempt/unknown-outcome history and reconcile retries past the provider deduplication window. No real provider failure was injected. |
| **S10** Dual-role monitoring exclusion | **Confirmed in deployed and repository worker filters; locally reproduced relationships.** Any caregiver membership excludes the profile from monitoring. | No dual-role or excluded armed account currently exists. Represent monitoring enrollment independently and support both roles. A member accepting another invitation must not silently disable their own plan. |

### Additional detail for S08 and S09

The routing path is `expo-router@57.0.22 → query-string@7.1.3 →
decode-uri-component@0.2.2`. Malformed percent-encoding advisories apply; a native
device crash/exploit was not reproduced. Direct `zod@4.6.5` is also flagged,
but the currently reviewed scalar auth schemas do not establish the vulnerable
collection path. `node-forge@1.4.0` is under Expo CLI and needs build-tooling
exposure analysis. Details and advisory links are retained in the
[fresh npm result](security-audit-2026-11-13/npm-audit.json).

Do not run `npm audit fix --force`: suggested resolutions include SDK-major
changes/downgrades. Use the project's Expo-compatible dependency process.
Deno's major-only npm imports are not covered by the app lockfile audit.

For S09, if a provider accepts at T0 but the response is lost, clearing the
claim can permit a retry after a long outage without an original-time bound.
The same key can send again after [Resend's 24-hour retention](https://resend.com/docs/dashboard/emails/idempotency-keys).
That is an ambiguous-failure scenario inferred from inspected code and the
provider contract, not a witnessed duplicate email.

## Current data snapshot — anonymous aggregates only

| Observation | Count |
| --- | ---: |
| Profiles | 1 |
| Check-in rows | 1 |
| Caregiver links | 1 |
| Accepted linked / accepted unlinked caregivers | 0 / 0 |
| Active standard / active 48-hour messages | 1 / 1 |
| Armed accounts with mixed timings | **1** |
| Future check-ins more than five minutes ahead | 0 |
| Dual-role members / armed accounts excluded by caregiver filter | 0 / 0 |
| Incomplete confirmation events / stale claims over 23 hours | 0 / 0 |

These are point-in-time counts, not evidence that risks cannot be triggered
later or that no previous incident occurred. Source: [aggregate evidence](security-audit-2026-11-13/impact-counts.json).

## Advisor results: interpret rather than count as vulnerabilities

The advisor returned **81 WARN entries, no ERROR entries**:

| Category | Count | Interpretation |
| --- | ---: | --- |
| Anonymous SECURITY DEFINER execution | 3 | Trigger-only functions; direct calls refused in replay. Least-privilege cleanup. |
| Authenticated SECURITY DEFINER execution | 9 | Includes intentional authorized RPCs and the trigger functions. Review each; not automatically an exploit. |
| Leaked-password protection disabled | 1 | Real Auth hardening gap (D05). |
| Repeated auth-expression evaluation | 26 | Query-planning/performance work. |
| Multiple permissive policies | 42 | Includes role/action repetitions and intentional read alternatives; the extra caregiver write policies have a concrete state-rule effect (D03). |

Evidence: [raw advisor results](security-audit-2026-11-13/advisors.json).

## Controls that are present

- All 9 public application tables and inspected storage tables have RLS enabled.
  `stage_3_outcomes` and `password_reset_challenges` have no client row policies.
- Ordinary API roles cannot read `auth.users`; service-only reset/release RPCs
  are not executable by anonymous or authenticated API callers.
- Captured-definition local checks reject cross-account check-in writes and
  protected caregiver identity rewrites.
- Email confirmation is enabled; anonymous sign-ins are disabled; refresh-token
  rotation is enabled and JWT lifetime is configured as 3600 seconds.
- Five Edge Functions are active. Public recovery functions have gateway JWT
  checking disabled by design; scheduler authorization is checked inside its
  source, and invitation sending uses gateway JWT checks plus verified-user RPCs.
- The cron job is active every 15 minutes and uses Vault, with no literal JWT
  detected in the command. Command text and secret values were not exported.
- No storage buckets were listed; no public file bucket exposure was found.
- Body encryption uses authenticated encryption and random per-message material;
  encryption code and escaped email templates were reviewed. This is not a
  cryptographic certification or a guarantee against server escrow compromise.

## Remaining architectural and verification limits

- **Escrow isolation:** a project-level escrow private key can decrypt all v2
  bodies. Project-wide function compromise has a large confidentiality blast
  radius. The audit did not read secret values or test escrow access isolation.
- **Key rotation/recovery:** the key-generation script overwrites its output,
  ciphertexts lack an escrow key ID, and device keys have no implemented
  cross-device recovery path. Plan retained/versioned keys and recovery before
  rotation or promising device replacement support.
- **Session lifetime:** the app's 30-day rule is local bookkeeping and resets
  on `SIGNED_IN`. The CLI exporter did not establish a remote session timebox;
  server-side maximum lifetime remains unverified. Do not treat a missing
  exported setting as proof that the dashboard has no control configured.
- **Auth redirect drift:** remote `site_url` is `deadme://`, while app.json uses
  `peartap`. Current signup uses manual OTP, so this is not a demonstrated
  current login break; verify any future redirect-based flow before enabling it.
- **Legacy validation:** multiple constraints are `NOT VALID`. PostgreSQL still
  enforces them for new/changed rows; that flag alone is not a validation bypass.
  Historical rows need review before validating constraints.
- **No production exploit tests:** no test accounts were added to the live
  project. Captured-definition PostgreSQL replay is stronger than reviewing
  repository SQL alone, but does not establish actual HTTP gateway behavior,
  concurrent timing on production, or provider delivery.
- **Device/release tests remain:** no APK/IPA extraction, TLS capture, clipboard,
  backup, app-switcher, deep-link abuse, or rooted-device tests were performed.
- **Operations remain:** actual cron success/delivery history, backups/restore,
  monitoring, organization access/MFA, external gateway rate limits, credential
  rotation history, and production incident logs were not audited. Current
  configuration snapshots are not proof of absence of prior compromise.

## Verification and evidence files

- `npx --no-install expo lint`: **passed**.
- `npx --no-install tsc --noEmit`: **passed**. Edge Functions are excluded by the
  repository tsconfig; this is not a Deno typecheck.
- Existing tests with disposable PGlite: **29 passed, 1 skipped, 0 failed**.
  The skipped test is the optional provider/Postman integration.
- Both repository and captured-deployed-definition audit replays completed.
  Their assertions intentionally establish the current flaws; passing is not
  a security approval. PGlite is single-connection and does not stress-test
  concurrent locks. No app dependencies were changed.
- A fresh npm audit was saved. Its exit code 1 indicates advisories, not a
  failed network request.

Primary artifacts are under `docs/security-audit-2026-11-13/`:

| File | Purpose |
| --- | --- |
| `catalog.sql`, `catalog.json` | Read-only deployed schema/security snapshot |
| `operational.sql`, `operational.json` | Migration ledger, sanitized cron, schema access |
| `impact-counts.sql`, `impact-counts.json` | Aggregate current exposure |
| `functions.json`, `function-comparison.json`, `worker-deployment.diff` | Deployment inventory and drift |
| `deployed-check-missed-checkins.ts.txt` | Frozen deployed worker source |
| `config-selected.json`, `config-diff-summary.json`, `ssl.json`, `network.json` | Selected non-secret configuration |
| `advisors.json`, `npm-audit.json` | Advisor and dependency evidence |
| `deployed-local-replay.json`, `repository-local-replay.json` | Synthetic reproduction output |

Replay using the temporary PGlite install described in
`docs/MESSAGE_DELIVERY_TIMING.md`:

```sh
DELIVERY_TEST_PGLITE_MODULE=/private/tmp/deadme-security-tests/node_modules/@electric-sql/pglite/dist/index.js node scripts/verify-deployed-security.mjs
DELIVERY_TEST_PGLITE_MODULE=/private/tmp/deadme-security-tests/node_modules/@electric-sql/pglite/dist/index.js node scripts/security-audit.mjs
```

Read-only collection is recorded by `scripts/capture-supabase-audit.py` and the
saved SQL. No application behavior or deployed configuration was fixed during
this audit. The earlier report remains historical; this report supersedes its
claims about what has actually been verified in the linked project.

## Recommended remediation sequence

1. **Resolve D01/D02 first:** coordinate delivery-worker deployment, test mixed
   delays and the check-in race, inspect the current armed messages, and verify
   the deployed source/hash. Do not rely on a database migration alone.
2. Fix S01/S02 and S10: server-owned check-ins, database-side latest/overdue
   queries, deterministic batching, and independent monitoring enrollment.
3. Fix S04/S05/S06: identity-scoped drafts, real deletion/cancellation, and
   caregiver revocation with delivery-lock coordination.
4. Reconcile D03 policy drift, address D09 partial-state recovery, and retain
   first-attempt/unknown-delivery history for S09.
5. Enable validated transport/Auth hardening, plan supported Postgres/dependency
   updates, and remove unnecessary privileges after compatibility checks.
6. Repeat ordinary-user HTTP tests and concurrent safety-boundary tests in
   staging, then verify deployment and native release behavior before sign-off.
