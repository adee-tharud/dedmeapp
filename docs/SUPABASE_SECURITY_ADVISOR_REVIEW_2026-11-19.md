# Supabase Security Advisor review for Pebble

19 November 2026

**Release decision.** Prioritize two database changes before a broad public launch. Remove `account_is_active(uuid)` from the Data API and harden cross-account push-token transfers. The other seven RPC warnings describe privileged functions with scoped access or an internal policy dependency. Keep their current behavior while tightening exposure where practical. Leaked-password protection is a separate Auth hardening item and requires Supabase Pro or higher.

## What the live project shows

The live Security Advisor reproduced the attachment’s nine `SECURITY DEFINER` warnings and one leaked-password warning. It also reported four informational RLS notices and zero `ERROR` findings. The nine functions run with `postgres` privileges. Each has a fixed search path and grants `EXECUTE` to `authenticated`. Effective execution was denied for `anon`, and none grants execution to PostgreSQL `PUBLIC`. The warning identifies an elevated API surface. The authorization checks inside each function determine who can use it and what it can do. [Supabase Advisor rule 0029](https://supabase.com/docs/guides/observability/advisors?queryGroups=lint&lint=0029_authenticated_security_definer_function_executable)

## Assessment of all ten warnings

| Finding | Live behavior | Recommendation |
| --- | --- | --- |
| `account_is_active(uuid)` | An arbitrary profile UUID is accepted. The result reveals whether that profile exists and is outside the deletion workflow. An absent profile and one pending deletion both return `false`. The function is used by RLS and privileged database code. No application RPC caller was found in the repository. | **Fix before public launch.** Move the helper to a schema excluded from the Data API, update its database references, and preserve the permissions required by policies. [Supabase guidance for RLS helpers](https://supabase.com/kb/troubleshooting/do-i-need-to-expose-security-definer-functions-in-row-level-security-policies-iI0uOw) |
| `register_push_token(text, text)` | A signed-in active account can reassign an existing Expo push token if it already knows the token. The function checks token format and derives the new account from `auth.uid()`. It does not verify possession of the device. Direct table reads are restricted to the token’s owner. If a token leaks, reassignment could disrupt or misroute missed-check-in alerts. | **Fix before public launch.** Require an authorized handoff before transferring an existing registration. Test ordinary registration, token renewal, and account switching on a shared device. [Database migration](../supabase/migrations/20261113071800_isolate_recovery_and_account_deletion.sql#L235) · [Notification client](../src/features/notifications/notifications.service.ts#L104) |
| `accept_caregiver_invite(text, uuid)` | Accepts only a pending, unexpired invite for the caller’s verified email. Self-invites are rejected. The caller identity comes from `auth.uid()`. | Keep the mobile RPC. Preserve tests for the wrong email, expiration, and reuse. |
| `account_deletion_pending()` | Returns only the caller’s pending-deletion flag. The app uses it when RLS hides the frozen profile. | Keep the mobile RPC and preserve the deletion recovery flow. |
| `complete_member_onboarding()` | Updates only the caller’s active profile after checking that the caller has added a caregiver. | Keep the mobile RPC and the enforced setup prerequisite. |
| `confirm_welfare_check(uuid, text)` | Requires a confirmation assigned to the caller, an accepted caregiver relationship, and an active Stage 3 event. It blocks responses once delivery or resolution has started, or if the member has checked in. | Keep the mobile RPC. Preserve tests for unrelated and revoked caregivers and already resolved events. |
| `is_onboarding_complete()` | Returns the caller’s own onboarding status and is used by RLS. No application RPC caller was found in the repository. | Move it to a non-exposed schema as lower-priority cleanup. Verify the message and check-in policies afterward. |
| `prepare_caregiver_invite(uuid)` | The invite Edge Function calls it with the user’s JWT. The RPC limits updates to the caller’s pending invite and applies a resend cooldown before rotating its token. | Keep the existing grant while the Edge Function uses the user-scoped client. Any server-only redesign should preserve sender authorization and the atomic cooldown. [Invite Edge Function](../supabase/functions/send-caregiver-invite/index.ts#L114) |
| `revoke_caregiver(uuid)` | Only the owner can revoke the caregiver link. The RPC records a check-in for that owner to invalidate the previous safety cycle and writes an audit event. | Keep the mobile RPC and preserve owner-only revocation tests. |
| Leaked-password protection disabled | Hosted Auth shows an eight-character minimum, secure password change enabled, and the leaked-password check off. The hosted minimum matches the reset handler’s minimum length. | For public production, enable the leaked-password check after upgrading to Pro or higher. Verify sign-up, password change, and the custom reset flow in staging. [Supabase password security](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection) · [Reset handler](../supabase/functions/complete-password-reset/index.ts#L18) |

## Informational notices

`password_reset_challenges`, `password_reset_flows`, `security_events`, and `stage_3_outcomes` have RLS enabled with no policies. Live grants confirm that the application roles have no direct access to these server-side tables. Leave them closed.

## Verification scope

Reviewed the pasted Advisor export, the live Advisor output, deployed function bodies and privileges, deployed policies, the hosted Auth settings, and the matching repository call sites. The push-token and account-status findings come from deployed code inspection. Their production impact was not tested against live accounts or devices. No production configuration or data was changed. Expo lint and TypeScript checks passed.
