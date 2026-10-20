# Security Review Report

## Scope

Static review of the implemented Expo/React Native client, Supabase migrations,
Edge Functions, configuration, and production dependency inventory, followed by
the remediation implemented in this workspace. This report reflects the code
after remediation; production infrastructure has not been changed.

TypeScript and Expo lint checks complete successfully. The current production
dependency audit reports 0 critical, 15 high, and 11 moderate advisories. The
remaining advisories are rooted in the Expo SDK 57 / Metro toolchain and do not
have a safe `npm audit fix` path for this SDK.

Severity reflects impact and likelihood for a safety-critical final-message
delivery application, rather than CVSS alone.

## Summary

| Severity | Finding |
| --- | --- |
| P0 Critical | **Remediated.** Operation-specific RLS, column privileges, immutable-field triggers, and identity-derived RPCs prevent protected-record rewrites. |
| P1 High | **Remediated.** A transactionally claimed Stage 3 outcome now makes any emergency response win; only unanimous safe responses resolve the escalation. |
| P1 High | **Remediated.** Push URLs use `peartap://`, notification responses are validated and routed, and the native notification plugin/channel setup is configured. |
| P1 High | **Remediated.** Per-message delivery claims, stable provider idempotency keys, and transactional terminal outcomes prevent duplicate or falsely completed delivery. |
| P2 | **Open architectural risk.** The escrow private key remains a project-level Edge Function secret; strict isolation needs a separate security boundary. |
| P2 | **Partially remediated.** The critical and one high advisory were pinned to patched versions; 15 high and 11 moderate SDK-toolchain advisories remain without a safe SDK 57 audit fix. |
| P3 | **Remediated.** Onboarding and welfare-check routes now require an authenticated session. |

## Findings

### P0 — RLS policies allow protected-record rewrites

**Status: remediated in the new migration; verify it is deployed before release.**

The caregiver update policy only verifies that the row remains associated with
the current caregiver. It does not prohibit modification of `user_id`, `status`,
invite fields, or other protected columns. PostgreSQL RLS `WITH CHECK` is not
column-level protection.

An accepted caregiver who knows another profile UUID could repoint their own
link, then gain access through the caregiver profile/check-in read policies.

The same pattern exists for welfare confirmations: a caregiver can update any
column on their confirmation row. Since a `SECURITY DEFINER` trigger trusts
`monitored_user_id`, a malicious request can create a false check-in or
escalation-resolution record for a supplied target UUID.

Affected files:

- `supabase/migrations/20261009000000_caregiver_roles_and_push_tokens.sql`, lines 72–75
- `supabase/migrations/20261016100000_caregiver_confirmations.sql`, lines 101–104
- `supabase/migrations/20261018150000_welfare_check_resolution.sql`, lines 27–61

Recommendation: replace broad `FOR UPDATE`/`FOR ALL` policies with
operation-specific policies. Permit decisions only through an RPC that derives
identity from `auth.uid()`, locks immutable columns, and permits only
`pending → person_okay|person_not_okay` transitions.

### P1 — An “okay” response can suppress a later emergency response

**Status: remediated with a transactionally locked Stage 3 outcome claim.**

A caregiver selecting “They’re okay” immediately inserts `stage_3_resolved` and
a check-in through the trigger. The cron job then treats that state as terminal
and will not process another caregiver’s later “They need help” response.

This conflicts with the documented intended priority that any `person_not_okay`
response should win. For a safety-critical final-message system, this is a
serious integrity failure.

Affected files:

- `supabase/migrations/20261018150000_welfare_check_resolution.sql`, lines 35–50
- `supabase/functions/check-missed-checkins/index.ts`, lines 876–890

Recommendation: make one transactional server-side decision engine responsible
for terminal resolution. Do not resolve directly from a caregiver-row trigger.

### P1 — Welfare-check notifications will not reach the decision screen

**Status: remediated in the app configuration, notification handler, and Edge Function URL.**

The app configuration and Edge Function now both use
`peartap://welfare-check/...`. The root layout validates the expected URL
shape, observes notification responses, and routes from
`notification.request.content.data.url`.

Affected files:

- `app.json`, line 9
- `supabase/functions/check-missed-checkins/index.ts`, line 423
- `src/app/_layout.tsx`, lines 25–59

The application also lacks the `expo-notifications` config plugin, and Android
registration starts token acquisition without awaiting channel creation. Expo’s
SDK 57 documentation requires a notification response handler for push
navigation and says Android 13 requires creation of a channel before obtaining a
push token:
https://docs.expo.dev/versions/v57.0.0/sdk/notifications/

Impact: caregivers may never see the welfare-check screen; the 36-hour timeout
can then release messages without human review.

### P1 — Message delivery can duplicate

**Status: remediated with a durable `sending` claim, Resend idempotency key, and terminal-outcome transaction.**

The cron function can read the same active messages concurrently, send each
email, and only then mark it `sent`. There is no delivery claim, lock,
idempotency key, or atomic terminal transition for the escalation event.
Overlapping invocations, retries, or delayed network requests can therefore send
a recipient the same sensitive final message multiple times.

Affected files:

- `supabase/functions/check-missed-checkins/index.ts`, lines 592–805

Recommendation: use a transactional outbox/delivery state, atomically claim
each message before sending, and enforce a unique terminal escalation outcome.

### P2 — Escrow-key blast radius is wider than documented

**Status: open architectural risk; accurately disclosed and cannot be eliminated inside this single Supabase project.**

Messages are not end-to-end encrypted in the strict sense: the server escrow key
can decrypt every v2 message at delivery time. This is an intentional product
tradeoff, but it should be disclosed accurately.

Supabase production secrets are project-level and readable by deployed Edge
Functions. The lower-privilege invite function therefore shares a secret boundary
with `ESCROW_PRIVATE_KEY`. A compromise of function code, deployment
credentials, or a future bug in another function can expose all message
plaintext.

Affected files:

- `supabase/functions/check-missed-checkins/index.ts`, lines 623–678
- `supabase/functions/send-caregiver-invite/index.ts`, lines 63–73

Reference: https://supabase.com/docs/guides/functions/secrets

Recommendation: isolate escrow decryption into a separately governed
service/project or key-management boundary with narrowly scoped invocation and
audit logging.

### P2 — Dependency risk

**Status: partially remediated. The critical advisory and one high advisory are fixed; the current remaining count is 15 high and 11 moderate.**

`npm audit --omit=dev` reports:

- 0 critical advisories
- 15 high advisories
- 11 moderate advisories

The highest-impact chains involve Expo/Metro build tooling; `expo-router` is
also flagged through its query-string dependency. The audit’s proposed versions
are not SDK-compatible recommendations, so do not run a blind `npm audit fix`.
Upgrade only through Expo’s supported SDK/dependency path and re-audit.

### P3 — Client route protection is incomplete

**Status: remediated in the root route guard.**

The root navigator treats only `(tabs)` and `message` as protected. `(onboarding)`
and `welfare-check/[userId]` remain reachable while signed out. RLS appears to
prevent meaningful backend access, but this contradicts the layout’s security
claim and creates inconsistent deep-link behavior.

Affected file:

- `src/app/_layout.tsx`, lines 37–50

## Positive Controls Observed

- Session tokens and the local message key use Expo SecureStore.
- Message bodies are encrypted before database insertion.
- The hardened caregiver-invite RPC derives identity from `auth.uid()` and
  validates invite expiry.
- Service-role credentials are not present in tracked source or the example
  environment file.
- Edge Functions escape HTML inserted into email templates.

## Scope Caveat

This was a source/configuration review. It cannot verify deployed Supabase
migrations, RLS state, Edge Function deployment flags, Auth rate limits, secrets,
EAS credentials, or real-device notification behavior.

## Remediation Implemented

- Added `20261019000000_harden_authorization_and_delivery.sql`. It narrows client
  database privileges, locks invitation rotation and welfare decisions to
  identity-derived RPCs, prevents protected-column rewrites, binds a push token
  to one account at a time, and records one atomic Stage 3 outcome.
- Changed the escalation worker to claim message delivery before sending,
  use stable Resend idempotency keys, retain failed/decryption-impossible
  messages for recovery, stop automatic retries after the provider's
  idempotency window, and create terminal escalation records only after a
  successful transaction.
- Removed the client-side welfare-check update fallback. Caregiver decisions now
  use only the authorization-enforcing RPC.
- Added authenticated notification routing, channel ordering, explicit native
  notification configuration, and device-token cleanup before sign-out/session
  expiry.
- Changed new message encryption to require a valid escrow public key; an
  undecryptable message is no longer accepted or falsely marked delivered.
- Cleared in-memory query data on logout/forced session expiry and corrected the
  UI/documentation that previously described escrow encryption as end-to-end.
- Pinned patched transitive `shell-quote` and `source-map-js` versions, removing
  the critical advisory and one high advisory.

## Production Release Gates

1. Apply the database migration before deploying either changed Edge Function.
   The new client code depends on the RPCs and delivery columns it creates.
2. Deploy `send-caregiver-invite` and `check-missed-checkins`, then confirm the
   latter remains callable only with the configured service-role scheduler
   credential.
3. Set and verify matching escrow keys: the app's
   `EXPO_PUBLIC_ESCROW_PUBLIC_KEY` must match the private
   `ESCROW_PRIVATE_KEY` stored for the worker. New messages intentionally fail
   closed if the public key is absent.
4. Create a new native development/production build. Adding the
   `expo-notifications` config plugin does not alter an already installed app.
5. Test on real Android and iOS devices: notification permission/channel,
   background notification tap, caregiver response races, a retry after a mail
   timeout, and a simultaneous cron invocation.
6. Identify active legacy messages created before escrow was configured. They
   cannot be safely decrypted by the worker and will remain active rather than
   being falsely marked delivered. Have their owner recreate them from the
   originating device before relying on automated delivery.
7. Establish an operational recovery process for a message that remains in
   `sending` after 23 hours. The worker intentionally does not resend after the
   mail provider's idempotency window, because that would risk duplicate final
   delivery. Reconcile it against the provider's delivery log before any manual
   status change or resend.

The app should not be described as "fully safe" or as using strict end-to-end
encryption until the remaining project-wide escrow-key boundary and supported
Expo SDK dependency updates have been addressed.
