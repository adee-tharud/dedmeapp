# Free registration: approved step 2

Implemented locally on 10 November 2026. No app release or live database change was made in this step.

## Result

Member registration now has four numbered steps: account creation, email verification, role selection, and caregiver setup. The existing trusted-circle walkthrough remains between role selection and caregiver setup. Password recovery retains its separate two-step progress indicator, and caregiver invite redemption retains its existing completion path.

The final caregiver screen calls the existing server onboarding-completion function and refreshes the authenticated onboarding status. It no longer navigates to plan selection. The root navigator takes the member home only after that refresh confirms completion. The welcome reminder guide waits until the tabs have mounted, so it cannot compete with the setup-to-home redirect.

The former plan route contains only a compatibility redirect. An authenticated, incomplete account reaches caregiver setup; the root guard takes signed-out accounts to authentication and completed accounts to their role's home. No subscription selection, trial, or price remains in registration.

Caregiver setup displays that PearTap is free and allows up to two caregivers and two stored secret messages, using the shared constants introduced in step 1.

## Recovery behavior

- Loading saved caregivers has an explicit loading/error/retry state. A failed read is never treated as an empty circle.
- Every completion attempt reads the saved circle again. Existing caregivers are reused, including after reopening the app or losing the initial insert response.
- If a caregiver already exists, setup shows the saved details and a **Finish setup** action instead of requiring another invitation.
- If creation succeeded but completion or verification failed, retry resumes completion without consuming another caregiver slot.
- A save failure does not complete onboarding. An unconfirmed completion does not navigate to a success screen.
- Inputs and the submit button are disabled during submission; a synchronous in-flight guard also prevents same-frame double taps.
- The existing server requirement for at least one caregiver remains authoritative. Repeating the completion RPC preserves its original completion timestamp.
- The authenticated account ID is used for setup writes; a route parameter cannot select another account.

## Verification

- `npm run test:onboarding`: 16 passing orchestration/navigation unit tests, including persistence followed by a lost response, completion failures, verification failures, reopened setup with one or two caregivers, auth/role hydration, protected routes, and guide timing.
- `npm run test:limits`: 4 passing tests from step 1.
- Temporary PostgreSQL 17 integration suite: passed, including new checks for idempotent onboarding completion and refusal to complete an account without a caregiver. Existing invitation, check-in, capacity, permission, and message-transition checks still pass.
- `npx --no-install tsc --noEmit`: passed.
- `CI=1 EXPO_OFFLINE=1 npx --no-install expo lint`: exit 0, with the existing unused `Image` import warning in the Messages screen.
- `expo export` for iOS and Android: both native bundles exported successfully to a temporary directory.
- Source audit: no commercial subscription copy, five-step registration indicators, or navigation into the old plan screen remains in the registration flow. Authentication event subscriptions are preserved.

The orchestration tests use controlled in-memory actions; they are not hosted API or device tests. The SQL checks execute the real migration functions in a disposable local database. No real signup, email delivery, or end-to-end device navigation was performed. Simulator discovery was unavailable inside the sandbox. Native bundle export verifies bundling, not visual layout or runtime navigation.

## Remaining rollout work

The next approved step is separating normal caregiver invitations from onboarding. Settings billing, Circle membership copy, full message-capacity UI, and the other subscription removal tasks remain in later steps. The step-1 capacity migration still requires deployment before its limits are active in the hosted database.

Implementation follows the [Expo SDK 57 Router reference](https://docs.expo.dev/versions/v57.0.0/sdk/router/) and [Expo Router navigation guidance](https://docs.expo.dev/router/basics/navigation/).
