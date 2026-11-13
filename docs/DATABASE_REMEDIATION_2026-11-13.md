# Database security remediation — 13 November 2026

Project: `pebble` / `ezejtcwknwstlrtuhsus`.

**Follow-up:** see [remaining-issues remediation results](SECURITY_REMEDIATION_2026-11-13.md)
for the subsequent engine upgrade, recovery/deletion deployment, mobile changes,
dependency patches and current open items. The status below records the earlier database pass.

The database migration and matching backend worker have been **applied to the
live project**, and the effective permissions and deployed source were read back.
Mobile screens and client feature code were left for the requested later phase.

## Applied and verified

| Audit issue | Result |
| --- | --- |
| D01/D02: old worker bypasses delay/check-in cancellation | A database BEFORE trigger enforces schedule, safety gate, event outcome, and provider retry window even for direct service-role UPDATEs. The tested worker was deployed and its downloaded SHA-256 matches the repository. |
| D03: extra permissive policies | Replaced the policies on the nine application tables. The six untracked permissive policies are absent. Policies explicitly target authenticated users and use initplan-friendly identity checks. |
| S01: forged check-ins and insert flooding | Direct client inserts may supply only `user_id`; a trigger checks ownership, sets ID/time, and serializes a one-minute insert cooldown. Controlled internal RPC check-ins remain possible. |
| S02: incomplete global history query | Added a service-only latest-per-member query and changed the worker to use deterministic UUID keyset pages. Large history cannot crowd another member's latest check-in out of a response. |
| S06: accepted caregiver revocation | Added authenticated owner-only `revoke_caregiver(uuid)`. Revocation cancels the old safety cycle, removes the relationship, blocks stale profile/confirmation access and decisions, and appends a private audit event. |
| S07: invitation identity | Acceptance now requires the trusted, verified Auth email to match the invited address. Expiry, single use, identity derivation, self-acceptance prevention, and locking remain enforced. |
| S09: lost retry-window history | Added immutable `delivery_first_attempt_at`. Returning a failed send to `active` no longer resets the original 23-hour automatic retry window. Further automatic claims are blocked after that window. |
| S10: dual-role members excluded from monitoring | Added server-managed `monitoring_enabled`, backfilled existing member plans, and made onboarding enable it. Caregiver acceptance does not disable an existing member plan. The worker reads this independent enrollment state. |
| D09: partial welfare-check creation | The event, expected caregiver count, and confirmation roster now commit in one database transaction. Existing open events are repaired without extending their original deadlines. Later accepted caregivers join future cycles rather than changing an in-progress roster. |
| D04: SSL not enforced | Hosted database SSL enforcement is enabled and independently read back as `database: true`. |
| D05: password-policy mismatch | Hosted minimum password length raised from 6 to 8; secure password changes enabled. A follow-up config comparison shows no difference for the two declared settings. Local config records the same policy. |
| D07/D08: indexes and excessive privileges | Added indexes for check-in history, escalation history, and confirmation-event lookup, plus a unique accepted caregiver identity index. Removed anonymous table access, client TRUNCATE/REFERENCES/TRIGGER privileges, and direct API execution of trigger-only helpers. Future table/function defaults are more restrictive. |

The read-back verification found both existing messages still **active**, with
their original standard/48-hour selections preserved. No account, message, or
caregiver was deleted as part of remediation. Tests used synthetic local data;
the live project was not used to exercise delivery or account-recovery flows.
Its existing scheduler remains active.

## Important contract details

- **Revocation is available at the database/API layer.** The caller supplies
  `p_caregiver_id` to `revoke_caregiver`; owner identity comes from the session.
  No client may delete another owner's relationship. Its mobile button remains
  part of the later UI work.
- **Revocation records a safety check-in.** It is an explicit action by the
  monitored person, and invalidates the old safety cycle atomically. An external
  request that was already claimed may already be in progress and cannot be
  recalled. Old confirmation rows remain as history but cease to authorize
  access after the relationship is removed.
- **Rosters are fixed per event.** The database creates the entire roster while
  holding the same member lock used by acceptance and revocation. A failed
  confirmation insert rolls back event creation, allowing a clean retry.
- **Expired retry windows require reconciliation.** A first send attempt may
  have reached the provider even when its response was lost. After 23 hours,
  the database refuses automatic retries rather than risking a second delivery.
  This includes long provider outages; operators must reconcile the provider
  outcome before clearing/recovering such a message through a controlled process.
- **New public objects need explicit grants.** New table/function defaults no
  longer grant ordinary API users automatic access. Apply grants and RLS together
  when implementing future features.
- **Caregiver-only accounts stay unenrolled.** Existing members are backfilled
  from owned caregiver/message/check-in records. Future member onboarding enables
  their plan. The mobile role/navigation experience for dual-role users still
  needs attention in the later client phase.

## Verification

Migration: `20261113060541_harden_database_safety_boundaries.sql`.

Live read-back confirms:

- The migration is recorded and both safety triggers are enabled.
- Legacy policy count is zero.
- Anonymous message read and trigger execution privileges are false.
- Authenticated direct timestamp insert and message TRUNCATE privileges are false.
- Ordinary check-in insertion and owner revocation remain available.
- Cross-member listing is service-only, with one current monitored member returned.
- SSL is required; the two Auth configuration changes match their desired values.
- The deployed worker source SHA-256 is
  `b3e66279b089c1078d03705ee8f404cc96b6bee3876bbeb365a22fd0c2895caa`,
  identical to the tested source.

Local verification includes eight new database tests covering permission drift,
forged/rate-limited/cross-account check-ins, old direct claims, cancellation,
immutable attempt history and expiry, invitation identity, revocation, atomic
rosters/failure rollback, fixed-roster semantics, large history, and paging.
The delivery suite now runs against the hardening migration as well.

The complete suite with provider integration enabled passed **38 tests, with
zero failures and zero skipped tests**. The existing Postman proxy intercepted
all six provider/control requests; zero passed through to a real provider.
This verifies code against the local stand-in, not real email delivery.
The database runtime serializes queries; concurrent multi-connection stress
testing remains separate.

Expo lint, application typecheck, and a separate strict backend-worker TypeScript
check passed. The ordinary project tsconfig excludes Edge Functions, so the
separate check was necessary.

Supabase advisor WARN entries dropped from **81 to 8**:

- Seven concern intentionally authenticated SECURITY DEFINER entry points,
  including the new revocation RPC. Their identity/owner checks and grants are
  tested; removing those grants would break the intended operations.
- One reports leaked-password protection still disabled. It is not claimed fixed.
- No anonymous-definer, duplicate-policy, or auth-initplan warnings remain in
  this advisor snapshot. No ERROR entries were reported.

## Still open / later phase

1. **PostgreSQL maintenance upgrade (D06): not performed.** The installed engine
   is still 17.6. The backup-list API returned no physical backup entries, and
   PITR is disabled. This does not prove no other backup exists, but it does not
   establish a tested restore point. Before a managed upgrade: verify/create
   an independent restorable backup, review the platform's offered target and
   extension compatibility, select a maintenance window, perform the upgrade,
   and repeat smoke/security checks. The migration did not restart or upgrade
   the engine.
2. **Leaked-password protection: not enabled.** The available CLI configuration
   interface does not expose this hosted Auth toggle. Enable it through an
   authorized dashboard/Management API connection and verify plan support and
   the resulting advisor state. No credentials were extracted to work around
   the connection boundary.
3. **Password-reset abuse/enumeration (S03): not fixed by these schema changes.**
   Public endpoint behavior and challenge isolation must change together; a
   database quota adjustment alone would not solve it. This remains work for
   the backend/client recovery-flow phase. Existing HMAC, bounded attempts,
   and one-use grants remain in place.
4. **Mobile work remains:** real account deletion, draft cleanup, revocation UI,
   and dual-role navigation. The new RPC is not a replacement for wiring the
   required client action. Dependency updates and native-device tests also
   remain outside this database pass.
5. **Network allowlist:** direct database connections still allow all source
   CIDRs that authenticate. SSL is now mandatory. Do not guess trusted ranges;
   identify actual administrative/server egress IPs before restricting them.
6. **Historical NOT VALID constraints and operator recovery:** this pass did
   not rewrite historical user data or clear unknown provider outcomes. Review
   historical constraint violations and backup/restore/alerting procedures
   separately. Leaked credential detection and server session lifetime are not
   certified by this deployment.

## Files and deployment evidence

- Migration: `supabase/migrations/20261113060541_harden_database_safety_boundaries.sql`
- Backend integration: `supabase/functions/check-missed-checkins/index.ts`
- Tests: `tests/database-security.test.mjs`, `tests/message-delivery.test.mjs`
- Live verification SQL/results, deployment receipts, worker hash, settings
  read-back, backup metadata, advisor results and test summaries:
  `docs/database-remediation-2026-11-13/`
- Simulation provenance/context:
  `postman/simulations/message-delivery/message-delivery.context.yaml`

The audit reports remain point-in-time historical records. This document states
which findings were addressed and which remain open; it is not an all-clear for
the complete application.
