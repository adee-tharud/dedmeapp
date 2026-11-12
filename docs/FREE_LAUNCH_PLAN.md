# Free launch: subscription removal and account limits

Date: 10 November 2026

Status: approved steps 1 through 5 are implemented locally. See [account-limit implementation and tests](ACCOUNT_LIMITS.md), [registration changes and tests](REGISTRATION_FREE_LAUNCH.md), [invitation changes](CAREGIVER_INVITATIONS_FREE_LAUNCH.md), [presentation cleanup](SUBSCRIPTION_PRESENTATION_REMOVAL.md), and [message allowance changes](MESSAGE_ALLOWANCE_FREE_LAUNCH.md). The capacity migration has not been deployed. The detailed sequence below separates the first approved step into sections 1 and 2; approved steps 2, 3, 4, and 5 correspond to sections 3, 4, 6, and 5.

## Intended behavior

PearTap is free to use, with no paid plan selection, trial, billing section, renewal date, paid badge, or membership upsell.

“Monitor user” is interpreted as the monitored person/member: the account that checks in and owns a caregiver circle and secret messages. The current code represents this role as `user`. The caregiver's watch list is a different relationship and does not acquire a two-person limit.

| Resource | Limit per monitored account | Proposed counting rule |
| --- | --- | --- |
| Caregivers | 2 | All saved caregiver rows, whether pending or accepted. Expired invitations still occupy a slot while their row remains saved. Resending and accepting an invitation do not consume another slot. |
| Secret messages | 2 | All stored message rows: draft, active, sending, and sent. An unsaved composer does not count. Editing or activating an existing message does not consume another slot. |

Required user-facing copy:

- “You can add up to 2 caregivers.”
- “You can store up to 2 secret messages.”
- At capacity: “You've reached the limit of 2 caregivers.” / “You've reached the limit of 2 secret messages.”

Show usage such as “1 of 2 caregivers” and “2 of 2 secret messages.” Do not offer an upgrade or imply payment unlocks more capacity.

## Findings from the current repository

| Area | Current behavior | Planned change |
| --- | --- | --- |
| `src/app/(onboarding)/plan.tsx` | Trial/monthly selection; also calls `completeMemberOnboarding()` and refreshes server onboarding status. | Remove the paid selection and move completion into the final caregiver setup step. |
| `src/app/(onboarding)/caregiver.tsx` | Saves a caregiver, navigates to the plan screen, and says “Next, choose your subscription.” | Finish member setup after the caregiver is saved; explain the two-caregiver allowance. |
| Registration, OTP, and role selection | Five-step indicators include the plan step. | Update the member flow to four numbered steps, retaining existing educational walkthroughs and the caregiver joining branch. |
| `src/app/(tabs)/settings.tsx` | Fixed “Yearly” profile badge and “Subscription & billing” row with a renewal date. | Remove the badge and billing row, including unused styles/imports. |
| `src/app/(tabs)/contacts.tsx` | Says free includes one caregiver and promotes membership. “Invite someone” opens an onboarding route. | Explain the limit of two, show usage, and use a separate authenticated caregiver-add route. |
| `src/app/(tabs)/messages.tsx` and `src/app/message/new/` | Creation is unrestricted; no explicit billing text was found in the current message UI. | Add the two-message notice and creation controls at every entry/save path. Preserve check-in-plan terminology. |
| Contact/message services and database migrations | Creation has no account-count cap. | Add authoritative database enforcement and readable app errors. |
| `README.md` | Old free/yearly/lifetime pricing with conflicting allowances. | Replace pricing with current free access and both limits. |
| Historical audit | Records the former subscription defects. | Preserve the audit history; add a resolution reference after implementation. |

No purchase SDK or payment integration was found in the inspected package manifest and application source. This does not verify any external App Store or Play Console configuration.

## Implementation sequence

### 1. Establish the limits and existing-data treatment

- Define named application constants for both limits and use them for copy and UI behavior.
- Match those values in a new database migration; cover agreement between client expectations and database behavior in validation.
- Before deployment, inspect aggregate counts for accounts already above either cap without reading message bodies.
- Do not automatically delete caregivers or messages. If over-limit accounts exist, resolve the transition policy before release. The proposed safe transition is to retain existing records and block additional creation; this is an explicit exception to an immediate universal maximum of two.
- Existing policies allow deletion of pending caregivers and draft messages only. Active/sending/sent messages continue occupying slots. Changing those deletion policies or disconnecting accepted caregivers requires separate consideration because delivery and welfare checks depend on them.
- When implementing the invitation UI in step 4, add a small, confirmed “Cancel invitation” action for pending/expired invitations so abandoned invites can release capacity. Keep it within the existing owner-only, pending-only deletion policy, and verify cancellation invalidates the old invite code. Do not promise that accepted caregivers or sent messages can be removed.

### 2. Enforce capacity in the database

- Add new migrations rather than rewriting previously applied migrations.
- Enforce a maximum of two on caregiver/message insertion for each owning account. Cover any supported ownership reassignment as well, or keep ownership immutable.
- Serialize competing creates for the same owner with database locking so two devices cannot both claim the final slot. A client count check alone is insufficient.
- Ensure batch inserts cannot exceed the cap and that direct authenticated database requests obey it.
- Keep existing row-level security and column privileges intact. Capacity checks must not expose another account's counts or weaken ownership checks.
- Return distinguishable capacity errors that the app can turn into clear messages and a refreshed count.
- Apply creation limits without blocking invitation acceptance/resends, message edits, activation retries, or delivery status transitions.

### 3. Remove the plan step while preserving setup

Implemented locally; see [step-2 verification](REGISTRATION_FREE_LAUNCH.md). The original screen is now a guarded compatibility redirect for old links.

- Move the existing server completion call and verified status refresh out of the plan screen into the final caregiver setup flow.
- Complete setup only after a caregiver record exists. Keep OTP/email verification and the server-managed onboarding requirement.
- Support retry and reopening: if caregiver creation succeeded but completion or status refresh failed, allow finishing setup using the saved caregiver instead of inserting another one.
- Preserve the caregiver join/accept-invitation path and its role refresh.
- Update all member registration progress indicators from five steps to four.
- Remove the subscription screen and its navigation references. If the old route has been shipped or linked externally, provide a neutral compatibility redirect that respects authentication and incomplete setup.
- Verify the first-session reminder guide still starts after successful completion and that returning accounts go to the correct home screen.

### 4. Separate normal invitations from registration

Implemented locally; see [step-3 verification](CAREGIVER_INVITATIONS_FREE_LAUNCH.md).

- Extract the reusable caregiver form into a component outside `src/app/`.
- Keep the onboarding route responsible for completing initial setup.
- Add a normal authenticated route for “Invite someone,” protected by the root navigation guards. Successful creation returns to Circle and refreshes the list/count.
- This separation is necessary because the current root guard redirects completed accounts away from onboarding routes.
- Show the two-caregiver allowance during setup and in Circle. Disable adding at capacity with a visible explanation and accessible disabled state.
- Handle loading and failed count requests explicitly; do not treat missing data as zero usage.
- Preserve duplicate-email protection, invitation expiry, resend cooldown, invite acceptance, and existing welfare relationships.

### 5. Apply the two-message limit throughout the composer

Implemented locally; see [step-5 verification](MESSAGE_ALLOWANCE_FREE_LAUNCH.md).

- Show the allowance and current usage in the message list; update both the empty-state and “Add another” entry points.
- Guard direct composer entry and recheck on save, since another device may have used the final slot.
- Keep typed content available after a capacity/network error; do not show a success screen for a rejected save.
- Preserve the existing saved-draft ID during activation retries. Saving message number two must not cause a capacity guard to prevent activating that same message.
- Refresh usage after successful creation or draft deletion. Updates and activation of existing messages must work at capacity.
- Leave encryption, recipient handling, release timing, delivery claims, and delivery idempotency unchanged.

### 6. Finish copy and cleanup

The subscription presentation cleanup is implemented locally; see [step-4 verification](SUBSCRIPTION_PRESENTATION_REMOVAL.md). The message allowance display and creation controls are covered in section 5.

- Remove billing badges, prices, renewal dates, free-trial references, membership promotions, subscription-only types, and unused presentation code.
- Put the two allowances in onboarding, Circle/invitation UI, Messages, and current product documentation.
- Preserve the actual safety/check-in plan, including `timing_type = 'full_plan'`.
- Preserve event subscriptions and cleanup calls used by authentication, app state, and notifications; these are unrelated to commercial subscriptions.
- Run a repository-wide search and review remaining matches by meaning rather than deleting every occurrence of “plan,” “member,” or “subscription.”

## Verification and release gates

| Scenario | Required result |
| --- | --- |
| New member signup | Verification, caregiver save, server completion, and home/reminder guide work without plan selection. |
| Interrupted setup | Resume successfully after the caregiver was saved; no duplicate caregiver or stuck account. |
| Returning member invites someone | New invite route stays open and returns to Circle; no signup screen or redirect loop. |
| Caregiver signup and sign-in | Existing invite acceptance and caregiver home/watch list continue working. |
| Caregiver counts 0, 1, and 2 | First and second additions work; third is refused by both UI and database. |
| Pending/accepted/expired caregivers | Each saved row counts; resend/accept reuse the row; confirmed pending cancellation releases one slot. |
| Messages 0, 1, and 2 | First and second saves work; third is refused for every combination of stored statuses. |
| Existing message at capacity | Read, permitted edit, activation, activation retry, and server delivery continue working. |
| Draft deletion | Capacity updates and another message can be created. |
| Competing requests | Concurrent devices and batch/direct inserts cannot push a below-limit account above two. |
| Error and offline paths | Clear failure state, no false success, preserved composer content, refreshed counts after rejection. |
| Account isolation | Another user's IDs cannot be used to create, count, cancel, or delete their data. |
| Core safety behavior | Check-ins, reminders, escalation, welfare responses, and authorized message delivery still pass regression checks. |
| Mobile navigation/layout | iOS and Android checks cover back navigation, deep links, loading, disabled states, and updated step indicators. |
| Static checks | Expo lint and TypeScript typecheck pass; final copy/search audit finds no remaining commercial subscription UI. |

Use a local/test database with synthetic records to validate enforcement, concurrency, and rollback. Rehearse the database migration and app update together. Deploy database enforcement before the client release so older clients cannot bypass the cap; check that their error handling remains usable. Keep rollback scripts scoped to the added enforcement and do not delete stored data during rollback.

## Baseline checks

Run on the unchanged application before this plan was written:

- `CI=1 EXPO_OFFLINE=1 npx --no-install expo lint`: exit 0; one existing unused `Image` import warning in `src/app/(tabs)/messages.tsx`.
- `npx --no-install tsc --noEmit`: exit 0.
- These were the pre-implementation checks. Subsequent database and concurrency results for the first approved step are recorded in [ACCOUNT_LIMITS.md](ACCOUNT_LIMITS.md). Device verification remains pending.

The repository uses Expo `~57.0.24` and `package-lock.json`, with no Bun lockfile found.

## Technical references consulted

- [Expo SDK 57 documentation](https://docs.expo.dev/versions/v57.0.0/)
- [Expo documentation index](https://docs.expo.dev/llms.txt)
- [Expo Router introduction](https://docs.expo.dev/router/introduction/)
- [PostgreSQL explicit locking](https://www.postgresql.org/docs/current/explicit-locking.html)
