# Normal caregiver invitations: approved step 3

Implemented locally on 11 November 2026. No app release or live database change was made.

The Circle tab opens a dedicated authenticated `invite-caregiver` route. The registration caregiver screen still finishes initial setup, while both screens use the same form component outside `src/app/`. The new route is guarded for signed-out, incomplete, and caregiver-only accounts, and successful saves return to Circle with an updated query cache.

Circle and the invitation screen show the two-caregiver allowance and saved-row usage. Pending, accepted, and expired saved invitations all occupy a slot. Creation is unavailable while the count loads, after a count error, and at capacity. The database migration from step 1 remains the authoritative limit for races and direct requests. A rejected save leaves the form inputs intact and refreshes the count.

Pending invitations have a confirmed cancellation action. The owner-only, pending-only delete releases a slot; deleting the row makes its old invitation code unusable. Accepted caregiver links cannot be cancelled through this action. Resending and accepting an invitation continue to reuse the saved row.

## Verification

- `npm run test:onboarding`: 17 passing tests, including the new route guard scenarios.
- `npm run test:limits`: 4 passing tests.
- `CI=1 EXPO_OFFLINE=1 npx --no-install expo lint`: exit 0, with the existing unused `Image` warning in Messages.
- `npx --no-install tsc --noEmit`: passed.
- `CI=1 EXPO_OFFLINE=1 npx --no-install expo export --platform ios --platform android`: both bundles exported successfully.
- The disposable PostgreSQL suite now includes cancellation, account isolation, old-code invalidation, and slot reuse checks. It could not be run in this environment because PostgreSQL 17 tools and `psycopg` are unavailable.

The iOS simulator launch problem reported after step 2 is separate and remains unresolved at the user's request. Native device navigation and invitation email delivery were not tested here.
