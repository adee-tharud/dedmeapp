# Remaining security issues — remediation results, 13 November 2026

Project: **pebble**, `ezejtcwknwstlrtuhsus`.

The live database is now **PostgreSQL 17.11.0.019**, both follow-up migrations
are applied, and the updated backend functions are deployed and source-verified.
The mobile fixes have now been built and installed as an **internal testing
release** on both emulators; see [mobile release results](MOBILE_RELEASE_2026-11-13.md)
for build links, manual-test status and verification limits. This is not an all-clear
for every operational or application-security concern.

This follows [the earlier database remediation](DATABASE_REMEDIATION_2026-11-13.md)
and supersedes its “still open” status for the items below. The original audit
reports remain historical evidence.

## Results

| Open item | Current result |
| --- | --- |
| D06 — PostgreSQL maintenance | **Completed live.** Upgraded 17.6.1.166 → 17.11.0.019 through the dashboard's in-place upgrade after encrypted backup/restore verification. Supabase reports ACTIVE_HEALTHY; SQL independently reports PostgreSQL 17.11. |
| Historical NOT VALID constraints | **Completed live.** All nine were checked first: zero violations. They are now validated without rewriting user data. |
| S03 — reset challenge overwrite, shared daily lockout, response enumeration | **Remediated at the protocol/database layer.** Independent 256-bit challenges, per-flow codes/guess budgets, single-use grants, uniform known/unknown/throttled response shape/status, background email delivery, no shared two-per-day lock. Old shared-email RPCs are retired. Sustained email-request abuse remains a limitation below. |
| S04 — cross-account private drafts | **Implemented in mobile source.** Drafts bind to an account and generation; identity changes/sign-out clear plaintext and recipient state and cancel/clear query caches. Late work cannot activate or repopulate a new account's draft/cache. Detail cache keys include the account. Auth work runs outside the SDK callback lock and ignores stale account reads. Private screens are concealed during account resolution/redirects. |
| S05 — account deletion did nothing | **Backend deployed; mobile flow implemented.** Server-verified current JWT plus fresh current-password verification; freeze monitoring/database access, revoke refresh sessions, hard-delete the Auth identity and cascade owned data. Failures remain frozen and have an authenticated retry screen. Local draft/cache/device-key/reset context cleanup follows confirmed deletion. |
| Deleting a caregiver could erase another member's fixed roster | **Completed live.** Historical confirmation slots, decisions and deadlines survive with a null deleted identity. Unlinking serializes with the member safety lock; pending slots expire on their original deadline. Future cycles exclude the deleted identity. A two-session native PostgreSQL test verifies the lock and preserved roster. |
| S06 — owner could not revoke accepted caregiver in the app | **Mobile action implemented.** The accepted-caregiver button calls the already deployed owner-only revocation RPC, explains cancellation, and refreshes contact/check-in state. |
| S10 — dual-role navigation | **Mobile source updated.** Monitoring enrollment takes priority for a member's primary role; Watching/Alerts remain accessible to members who also care for someone. The independent database enrollment remains enabled. |
| S08 — vulnerable dependencies | **High/moderate entries removed.** Expo 57-compatible patches and patched Zod installed; URI decoder CommonJS bridge and scoped glob override verified with a clean install, actual Router query/path APIs, malformed percent input, lint, and native bundles. Audit: 23 entries → **3 low, 0 moderate/high/critical**. Top-level Edge runtime imports are pinned to Supabase JS 2.116.0 and TweetNaCl 1.0.3. |
| Backup/restore and unknown delivery outcomes | **Documented and exercised within stated scope.** Encrypted database archives restored in isolated PostgreSQL; an archive reader and an operator recovery runbook are included. Recurring offsite backups, alerting ownership and real-provider reconciliation are ongoing operational work. |
| Database network allowlist | **Retained at your explicit request.** IPv4/IPv6 ranges remain open to authenticated direct connections. SSL is still mandatory after the upgrade. |

## What remains open

1. **Internal testing release completed.** Version 1.0.1 was built in EAS and
   installed on the iPhone 16 Pro simulator and Pixel 8 Pro emulator. You reported
   finishing manual testing on both. Detailed account-dependent automated device
   coverage remains limited; see [the release report](MOBILE_RELEASE_2026-11-13.md).
   Wider store distribution was outside the selected internal-release scope.
2. **Leaked-password protection remains disabled.** The organization remains on
   Free; Supabase documents this feature for Pro and above. No paid subscription
   change was made. Server-enforced session timeboxing is also not certified;
   the existing device-side 30-day timer does not provide it.
   [Supabase password security](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection).
3. **Continuous recovery-email abuse needs gateway/CAPTCHA protection.** The
   60-second email reservation protects sending volume and preserves existing
   attempts, but a sustained requester can compete for a new reservation. This
   does not restore the old daily lockout or erase an existing flow; it still
   means S03 is not a complete bot/denial-of-service solution. A trusted rate
   limiter or CAPTCHA provider, its credentials, and mobile integration remain
   to be configured. Database/provider timing is not claimed constant-time.
4. **Three low npm entries remain:** `deepmerge` and its propagated
   `@svgr/plugin-svgo` / `react-native-svg-transformer` build dependency chain.
   No patched deepmerge release was available. The audit's forced remedy would
   downgrade the transformer; it was not applied. Track the
   [upstream issue](https://github.com/TehShrike/deepmerge/issues/273).
5. **Operations remain ongoing:** secure offsite backup/key custody, scheduled
   restore drills, alert ownership, and reconciliation of any unknown provider
   outcome. The recovery procedure does not silently reset an expired delivery
   attempt. Real SMTP success, hosted Auth deletion of a real identity, full
   native UI/device behavior, and broad concurrency/load stress are not certified
   by these tests.

## Deployment and preservation evidence

Applied migrations:

- `20261113060541_harden_database_safety_boundaries.sql` (earlier pass)
- `20261113071800_isolate_recovery_and_account_deletion.sql`
- `20261113080433_preserve_deleted_caregiver_rosters.sql`

Deployed source read-back matches every local entry point and shared helper:
request/verify/complete password reset **v7**, delete-account **v1**,
check-missed-checkins **v19**, send-caregiver-invite **v20**. Their prior JWT
verification settings were retained; delete-account verifies the token through
Auth itself and requires the password. Bundle hashes and exact comparisons are
recorded in the evidence directory.

Final live checks: one profile/Auth user/identity, two messages **still active**,
one caregiver, one check-in, zero pending deletions and reset flows. The
15-minute cron job is active; its post-upgrade 08:15 UTC run succeeded and
there were zero cron failures in the final 30-minute window. This verifies
scheduler execution, not real provider delivery. No existing
account, message or caregiver was deleted to test the remediation. Eleven public
tables have RLS; no historical constraint remains unvalidated. Reset storage and
preparation/deletion RPCs remain inaccessible to ordinary API roles. The old
service reset preparation route is no longer executable.

The first documented free-plan pause/restore maintenance attempt returned the
same 17.6 engine. Its row/permission/scheduler checks passed. The authenticated
dashboard then offered the actual **17.11.0.019** in-place target; that upgrade
completed under your explicit downtime approval. This distinction matters:
restarting/restoring a project alone was not evidence of an engine update.
[Supabase upgrade procedure](https://supabase.com/docs/guides/platform/upgrading).

Before the in-place upgrade, an encrypted `pg_dump` custom archive covering
`public`, `auth`, `storage`, and `supabase_migrations` was authenticated, listed
and restored successfully in PostgreSQL 17.12. Restored account, identity,
message, caregiver and check-in counts matched live; RLS/policies were present.
The restored cluster was stopped and its data removed. Archives/keys stay under
Git-ignored `.private-backups/` with restrictive permissions. This is a database
restore test, not a full hosted-runtime recovery drill; see the runbook's scope.
PostgreSQL 17.12 was installed locally for these temporary tests; no permanent
local database service was started.

## Verification

- **49 tests passed**, zero failures/skips, through the Postman simulation.
  All **13** provider/control requests were mocked; **zero** passed through to a
  real provider. Tests execute actual migrations, Edge handlers and Supabase JS
  over HTTP; the Auth adapter and Resend stand-in do not prove hosted-provider
  behavior. The real two-session native PostgreSQL test separately passed.
- Expo lint, application TypeScript and separate strict Edge Function TypeScript
  checks passed. The app tsconfig excludes Edge Functions, so those checks were
  run separately.
- iOS and Android production Hermes bundle exports passed. Clean `npm ci` with
  the repository's `.npmrc` passed in a temporary directory with install scripts
  disabled; the patched Router decoder contract passed there as well. Expo's
  online compatibility check reports dependencies up to date.
- Non-destructive live HTTP checks passed: unknown reserved-domain reset
  request **200** with opaque challenge, missing-challenge verify **400**,
  invalid completion **400**, unauthenticated deletion **401**; all `no-store`.
  These checks sent no real account email and deleted no identity.
- Health advisors report no findings. Security advisors report nine intentional
  authenticated definer entry points plus the unresolved leaked-password warning;
  four private service-only RLS tables have informational no-policy notices.
  No ERROR entries are reported. These intentionally retained notices are not
  counted as fixed by hiding them.

Evidence: [database-remediation-2026-11-13/](database-remediation-2026-11-13/),
including live SQL verification, function read-back/hashes, backup restore counts,
HTTP checks, final npm audit, advisor snapshots and check summaries. Simulation
assumptions and limits are recorded alongside the Postman simulation. Use
[SECURITY_OPERATIONS.md](SECURITY_OPERATIONS.md) for rollout and recovery.
