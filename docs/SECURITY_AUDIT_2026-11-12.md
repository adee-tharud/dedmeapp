# PearTap security audit — 12 November 2026

Reviewed commit: `b38e8a5` (working tree initially clean). Expo SDK: 57.

## Assessment and scope

The repository has meaningful access controls, but it should not receive a
security sign-off yet. The most urgent issues concern incorrect safety
escalations, disclosure of private drafts between accounts, ineffective
account deletion, and the inability to revoke an accepted caregiver.

This audit covers the mobile client's authentication and navigation, local
storage and encryption, Supabase migrations in chronological order, all five
Edge Function entry points, message-release logic, configuration, current
tracked-file secret patterns, and npm dependency advisories. It includes
disposable PostgreSQL tests and a replay of the actual draft store.

No production requests, account creation, email/push delivery, migrations,
deployments, credential rotation, or application fixes were performed.
The tests use only synthetic users and data. Production configuration and
deployed migration state may differ from this repository.

Severity is contextual: **High** means material privacy or safety impact under
the stated conditions; **Medium** means narrower impact, an architectural
condition, or additional attacker prerequisites. No critical issue was
established. This is a repository audit with local verification, not a complete
penetration test of a deployed service or a native app binary.

## Findings

| ID | Severity | Observation | Evidence |
| --- | --- | --- | --- |
| S01 | Medium | Clients can forge check-in timestamps and indefinitely suppress their own monitoring | Actual SQL migrations and authenticated role |
| S02 | High | Capped global queries allow one account to hide other users' check-ins | Actual SQL rows + emulated configured response cap; worker source |
| S03 | Medium | Public reset requests can exhaust another user's recovery quota and enumerate accounts | SQL challenge lifecycle + public handler source |
| S04 | High | Plaintext draft and recipient survive sign-out/account changes | Actual Zustand store replay + auth source |
| S05 | High | Delete-account confirmation performs no deletion or cancellation | Direct source verification |
| S06 | High | An accepted caregiver cannot be revoked by the owner | Actual SQL migrations and owner role |
| S07 | Medium, conditional | Invitation redemption is not bound to the intended email identity | Actual SQL redemption by a different-email account |
| S08 | Medium overall | Dependencies include high-severity advisories, including a routing dependency | Current npm audit + installed dependency paths |
| S09 | Medium | Ambiguous email failures discard the timestamp needed to bound safe retries | Delivery control flow + provider's documented retention |
| S10 | High | Acting as a caregiver silently disables monitoring of an existing member | Actual SQL relationships + exact worker filter replay |

### S01 — Server does not own check-in time

Locations: `supabase/migrations/20261020000000_enforce_email_confirmation_and_onboarding.sql:184`,
`supabase/migrations/20260929065620_init_schema.sql:29`,
`supabase/migrations/20261112100000_fixed_message_delivery_delay.sql:48`.

The insert policy verifies account ownership and completed onboarding, but does
not constrain `checked_in_at`. A database default is not a forced value.
An authenticated caller can submit `checked_in_at = '2099-01-01'` directly,
even though the app normally omits the timestamp. The replay successfully
stored that date. The worker uses the latest supplied timestamp to calculate
the next check-in; the release gate also treats future check-ins as evidence
of safety. The cancellation trigger can clear existing schedules from the
same forged input.

An account holder can alter their own schedule legitimately, so timestamp
forgery alone is rated Medium. A stolen session can use it for persistent
sabotage, and S02 turns unrestricted inserts into a cross-account problem.

Fix: use a constrained check-in RPC or a server trigger that always sets the
timestamp for client writes. Limit insert columns, derive ownership from
`auth.uid()`, and apply a server-side check-in frequency/idempotency policy.
Reserve historical imports for a separately privileged path.

### S02 — Global response truncation corrupts safety decisions

Locations: `supabase/functions/check-missed-checkins/index.ts:1202`, `:1232`,
`:1273`, `:1291`; `supabase/config.toml:18`.

Profiles, caregiver links, and check-ins are fetched without pagination.
The checked-in configuration caps API results at 1000 rows. The check-in query
orders all monitored users' history together, then builds a latest-per-user
map in JavaScript. Rows omitted by the cap become indistinguishable from a
user who has never checked in.

The local replay inserted one current check-in for member B, then 1001
future check-ins for account A using the authenticated role. With the same
global ordering and a 1000-row response limit, B's valid check-in vanished
from the returned page. The worker can consequently treat B as overdue and
advance alerts even while B is within their selected cadence. Later release
gates check for a check-in after the new escalation event; they do not repair
this incorrect overdue decision. This creates a plausible path to false
message release after the caregiver timeout if B makes no further check-in.

This was a SQL reproduction of the truncation prerequisite, not an executed
production exploit or a running PostgREST end-to-end test. The deployed cap
must still be inspected. Ordinary historical growth can cause the same issue;
unpaginated profiles also omit users once that query exceeds its cap.

Fix: compute latest check-in and overdue eligibility in a protected database
query/RPC, returning one row per member. Process members in deterministic
batches with explicit pagination. Never interpret an incomplete global page
as a complete absence of records. Address S01 and rate-limit writes as well.

### S03 — Password recovery can be denied and account existence exposed

Locations: `supabase/functions/request-password-reset/index.ts:73`, `:84`;
`supabase/migrations/20261020010000_password_reset_challenges.sql:64`, `:108`.

The password-reset entry point is intended to be public. It makes an account
lookup and creates/rotates a challenge before any proof that the requester
controls the email address. Two requests consume the account's entire daily
allowance. Five wrong code submissions invalidate the remaining challenge.
The replay confirmed both behaviors against the real SQL functions. A person
who knows the address can deny recovery for the rest of the database day,
and repeat this on subsequent days. This does not establish account takeover.

There is also a deterministic enumeration signal: once an existing account's
quota is exhausted the endpoint returns 429, while unknown addresses return
the generic 200 response before the challenge step. The handler does not
define an IP/device/global limiter or bot challenge. Supabase Auth's built-in
limits do not automatically establish protection for this custom flow;
upstream gateway controls were not inspected.

Fix: add layered public-endpoint abuse controls, return uniform outward
responses for existing and unknown addresses, avoid rotating a valid code on
every request, and provide a recovery design that an unauthenticated third
party cannot exhaust for an entire day. Keep the existing HMAC protection,
attempt bounds, and one-use grant semantics.

### S04 — A subsequent account can inherit an unfinished private letter

Locations: `src/features/messages/messages.draft.store.ts:32`,
`src/features/auth/auth.service.ts:90`,
`src/features/auth/AuthContext.tsx:185`,
`src/app/message/new/step-4.tsx:82`.

The composer uses a process-wide Zustand singleton with no account identifier.
It holds plaintext, recipient details, and confirmation state. Logout and
auth-state handling clear React Query but do not reset this store. The only
composer reset is after successful activation.

Scenario: account A writes a private draft, leaves the composer, and signs out.
Account B signs in on the same running app and opens the composer. B can
inherit A's text and recipient, and could save it under B's identity. The
replay executed the actual store and confirmed retention; account switching
on a device was not UI-tested. Restarting the process normally clears the
memory-only store, so this is a shared-running-app exposure.

Fix: bind drafts to an account and reset sensitive state on every identity
change, sign-out, forced expiry, and failed-auth teardown. Cancel in-flight
draft work so it cannot repopulate the store after the reset. Add an
account-switch regression check.

### S05 — Account deletion is a no-op while messages remain armed

Location: `src/app/(tabs)/settings.tsx:135`, especially `:141`.

The confirmation promises permanent deletion of the account, messages, and
contacts. Its destructive button executes `onPress: () => {}`. No deletion
request, message cancellation, or local-secret cleanup occurs. A user can
reasonably leave the app believing the action has been performed, while
the scheduler can continue monitoring and releasing their final messages.

Fix: implement an authenticated server-owned deletion workflow that first
disables monitoring and cancels unsent delivery under the same locks used
by send claims, then removes the account and appropriate dependent data.
Require recent authentication, report actual success/failure, and clear local
keys/state only after a confirmed outcome. Account for already in-flight
provider requests; they cannot be recalled by a database deletion.

### S06 — Permanent caregiver access cannot be withdrawn

Locations: `supabase/migrations/20261019000000_harden_authorization_and_delivery.sql:125`,
`:134`; `src/features/contacts/caregivers.service.ts:152`.

Owners can modify or delete only pending invitations. There is no accepted-link
revocation RPC. The local replay accepted an invite, then issued owner-scoped
DELETE and UPDATE statements: both affected zero rows. The former trusted
caregiver retains profile/check-in read access and eligibility for future
welfare decisions. A compromised caregiver account or changed relationship
therefore requires administrator intervention to remove. S05 also prevents
the user from relying on in-app account deletion as a way out.

Fix: provide a protected revoke operation and UI, deriving the owner from the
session. Serialize it with delivery decisions; invalidate pending decisions
and push eligibility and define how the expected caregiver set changes for
an ongoing event. Keep an audit record without granting continued read access.

### S07 — The invitation email is not an identity boundary

Location: `supabase/migrations/20261020000000_enforce_email_confirmation_and_onboarding.sql:108`.

The RPC requires a valid authenticated session and unexpired token, but never
compares the caller's verified email with `caregivers.email`. A different-email
account successfully redeemed the synthetic invite and gained the associated
profile read access. This requires possession of the token; UUID guessing or
token theft was not demonstrated. Owners can also read the token by design.

If invites are deliberately transferable bearer capabilities, this is a
documented product tradeoff rather than an authentication bypass. If adding
a named email is intended to authorize that specific person, a forwarded,
copied, or intercepted code allows the wrong identity to become the caregiver.
S06 makes that mistaken acceptance particularly difficult to recover from.

Fix: decide and document the intended semantics. For email-bound invites,
compare against trusted, verified auth email inside the RPC and require a
fresh invitation to change recipients. Do not use caller-controlled metadata
as proof of email ownership.

### S08 — Current dependencies have unresolved advisories

Evidence: `docs/security-audit-2026-11-12/npm-audit.json`; `package-lock.json`.

The fresh full npm audit reports **23 affected package entries: 0 critical,
6 high, 14 moderate, 3 low**. These counts include propagated dependency
entries and toolchain packages; they are not 23 independently exploitable
application vulnerabilities. The old report's counts are no longer current.

Notable paths:

- `expo-router@57.0.22 → query-string@7.1.3 → decode-uri-component@0.2.2`:
  denial-of-service advisories affect malformed percent-encoded input. Router
  path/state modules import `query-string`, making this more relevant than
  a build-only package. Native URL-size limits and actual exploit reachability
  were not tested. See the [decoder advisory](https://github.com/advisories/GHSA-qr28-fpjm-wq7f).
- Direct `zod@4.6.5`: the [collection-validation advisory](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5)
  identifies 4.6.6 as patched. Current auth schemas use scalar fields, so this
  audit did not establish the vulnerable collection-validation path in the app.
- `node-forge@1.4.0` is under Expo CLI. Its high-severity advisories primarily
  require separate assessment of developer/build tooling exposure.

Fix: plan SDK-compatible updates using the project-mandated Expo installer,
starting with the reachable router path and safe direct patches. Validate
transitive changes and rerun the audit. Do not apply `npm audit fix --force`:
some suggested resolutions change SDK major versions or downgrade packages.
The Deno `npm:@supabase/supabase-js@2` and `npm:tweetnacl@1` imports are outside
the npm lockfile inventory and need a separate pinned deployment inventory.

### S09 — Ambiguous sends can be retried after provider deduplication expires

Locations: `supabase/functions/check-missed-checkins/index.ts:852`, `:985`;
the 23-hour stale-claim guard at `:763`.

On a network exception, `releaseClaim` returns the message to `active` and
clears `delivery_started_at`. A network exception can occur after the provider
accepted the send but before its response arrived. After a long outage the
active row is eligible for another claim, with no preserved first-attempt time
to enforce the 23-hour guard. That guard applies only to stale `sending` rows.

Example: provider accepts at T0, response is lost, the catch resets the row,
and the next successful run is at T0+25h. The same provider key can now send
the sensitive letter again because [Resend retains idempotency keys for 24 hours](https://resend.com/docs/dashboard/emails/idempotency-keys).
This is a source-level inference for an ambiguous-failure/outage scenario;
no real duplicate email was sent or provider-timeout simulation executed.

Fix: preserve an immutable first-provider-attempt timestamp and an explicit
unknown-outcome state. Bound retries from that original attempt; distinguish
definitive rejection from possible acceptance. Require provider reconciliation
or operator review when the deduplication window has elapsed. Include the
same scenario in failure-injection testing.

### S10 — Dual-role members silently lose their own monitoring

Locations: `supabase/functions/check-missed-checkins/index.ts:1223`, `:1250`;
`supabase/migrations/20261009000000_caregiver_roles_and_push_tokens.sql:11`.

The data model explicitly permits a person to be both monitored and a caregiver.
The worker excludes any profile whose ID appears as `caregiver_user_id`
anywhere, including a person who has their own accepted circle and armed
messages. Accepting someone else's invitation can therefore silently stop
the member's own reminders, escalation, and message delivery.

The replay created a member with an accepted caregiver, then made that member
a caregiver of a second person. Applying the exact worker filter removed the
first member from the monitored set. This is a verified safety-availability
defect, not evidence that an outsider can disable arbitrary users without
their participation.

Fix: represent monitoring enrollment independently of caregiver relationships.
Query completed, enrolled monitored members explicitly; allow both roles to
coexist in the client. Require an intentional, visible action to disable a
member's own plan.

## Additional risks and validation gaps

- **Escrow trust:** the project-wide escrow secret can decrypt all v2 bodies.
  This is disclosed in `src/features/messages/SECURITY.md`; it remains an
  architectural confidentiality risk. Isolate decryption and audit access
  if protection from unrelated function compromise is required.
- **Key lifecycle:** `scripts/generate-escrow-keys.js:29` overwrites the existing
  private-key file without a rotation procedure. Ciphertexts have no escrow
  key ID. Running it and replacing the production secret can make old messages
  undeliverable. Do not rotate until retained keys and versioned decryption
  are designed and tested. The audit did not run this script.
- **Device-key recovery:** `getOrCreateKey` creates a new device key when none
  exists. A new phone cannot open existing user envelopes without a recovery
  design; the server escrow is a separate capability. Test device replacement
  and loss explicitly. [Expo SDK 57 SecureStore documentation](https://docs.expo.dev/versions/v57.0.0/sdk/securestore.md)
  describes storage and platform lifecycle constraints.
- **Session lifetime:** the advertised 30-day maximum is local bookkeeping;
  the server session timebox is commented out, and `SIGNED_IN` resets the local
  timestamp. A stolen refresh token can bypass the app's clock entirely if
  production has no server-side lifetime. Verify dashboard settings against
  [Supabase session controls](https://supabase.com/docs/guides/auth/sessions).
- **Password policy drift:** local server config permits six-character signup
  passwords while the client requires eight. `secure_password_change` is false.
  Verify production values and enforce the intended policy at Auth, including
  direct requests that bypass UI validation.
- **Partial Stage 3 setup:** the worker creates events and confirmation rows
  through separate requests. If some rows fail, `allOkay` can select the
  resolution branch while the SQL RPC rejects the incomplete caregiver count,
  with no timeout fallthrough. Test and repair partial setup, and make event
  plus confirmation creation atomic/recoverable.
- **Native/device validation:** no release APK/IPA, runtime network capture,
  screenshot/app-switcher exposure, backup extraction, clipboard behavior,
  biometric reauthentication, or rooted/jailbroken-device tests were performed.
- **Production validation:** deployed RLS/grants, Edge Function versions and
  gateway limits, cron authorization, secrets permissions, API row caps, audit
  logging, provider settings, and incident alerting remain unverified. PGlite
  serializes operations; the replay is not a concurrent lock stress test.
- **Secrets:** the current tracked-text pattern/JWT-role scan found no private
  keys, service-role JWTs, or the selected credential patterns. `.env` is
  ignored and contains only three `EXPO_PUBLIC_` variable names. Public anon
  keys, escrow public keys, project IDs, and Google client configuration are
  not by themselves secret exposures. No exhaustive Git-history or external
  secret-manager scan was performed.

## Controls verified and checks run

The disposable database applies every checked-in migration except the external
`pg_cron` scheduler installation. Its roles/default grants approximate Supabase;
it does not replace verification against an actual deployed Supabase instance.

- Cross-account check-in writes are rejected by RLS.
- Authenticated clients cannot invoke service-only delivery/reset RPCs.
- Anonymous message access/reset-state reads are denied.
- The existing delivery tests verify server-owned schedule fields, 48-hour
  boundaries, repeated claims, check-in cancellation, and caregiver unanimity.
- Bodies use authenticated encryption with per-message random keys/nonces;
  private device keys are stored through SecureStore. This was a code review,
  not independent cryptographic certification.
- Delivery/invite HTML escapes user-controlled message/name content.
- Initial `npx --no-install expo lint`: passed.
- Initial `npx --no-install tsc --noEmit`: passed. The tsconfig excludes Edge
  Functions; this is not Deno typechecking.
- Existing suite with temporary PGlite: **29 passed, 1 skipped, 0 failed**.
  The skipped case is the optional Postman/provider integration. The first run
  failed because PGlite was absent; installing the documented runtime in `/tmp`
  resolved the database suite without changing project dependencies.
- Local security replay: completed with seven finding observations and positive
  access-control checks. These assertions deliberately demonstrate the current
  flaws; a passing replay does **not** mean the application is secure.
- Current npm audit: **23 package entries**, as recorded above.

Replay command after installing the test-only runtime per
`docs/MESSAGE_DELIVERY_TIMING.md`:

```sh
DELIVERY_TEST_PGLITE_MODULE=/private/tmp/deadme-security-tests/node_modules/@electric-sql/pglite/dist/index.js node scripts/security-audit.mjs
```

Artifacts: `scripts/security-audit.mjs`,
`docs/security-audit-2026-11-12/local-replay.json`, and
`docs/security-audit-2026-11-12/npm-audit.json`.

## Remediation order

1. Fix the incomplete global check-in query and server-own check-in timestamps
   (S02/S01), and preserve monitoring for dual-role members (S10).
2. Clear and account-scope draft state (S04); implement truthful deletion and
   caregiver revocation with delivery-lock coordination (S05/S06).
3. Harden public password recovery and decide invitation identity semantics
   (S03/S07).
4. Preserve ambiguous-send history, address partial Stage 3 setup, and verify
   failure recovery before relying on final-message delivery (S09).
5. Apply compatible dependency patches (S08), then verify the deployed service
   and release binaries. Retest cross-account denial and safety boundaries
   after every authorization or delivery change.

The earlier `SECURITY_REVIEW_REPORT.md` remains historical context. Its
remediation claims and dependency counts do not supersede these current
observations, and neither report establishes production deployment health.
