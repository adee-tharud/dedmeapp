# Message allowance: approved step 5

Implemented locally on 11 November 2026. No app release or live database change was made.

Registration setup states both free allowances. Circle and the caregiver invitation screen show the two-caregiver allowance and usage. Messages now shows “You can store up to 2 secret messages,” server-backed usage, and a reason when both slots are occupied. The empty-state and “Add” entry buttons are disabled until the count is known, when the count request fails, and at capacity.

The shared `message/new` layout checks a fresh count before showing any composer route, including direct links. Once admitted, a composer remains open if another device fills the last slot; the final save checks the server again. The insert is also subject to the step-1 database limit. All stored statuses count, including drafts and sent messages. A count or save failure keeps the composer content available and never advances to the success screen.

After a successful insert, activation retries reuse the saved draft ID and skip the creation count check. A successful creation or draft deletion invalidates the usage count. Existing message activation, status updates, encryption, timing, and delivery behavior were not changed.

## Verification

- `CI=1 EXPO_OFFLINE=1 npx --no-install expo lint`: passed.
- `npx --no-install tsc --noEmit`: passed.
- `npm run test:onboarding`: 17 passing tests.
- `npm run test:limits`: 4 passing tests.
- `CI=1 EXPO_OFFLINE=1 npx --no-install expo export --platform ios --platform android`: both bundles exported.
- The earlier disposable PostgreSQL suite covers all stored statuses, creation at 0/1/2 slots, competing inserts, draft deletion, and activation retry. It was not rerun here because PostgreSQL 17 tools and `psycopg` are unavailable in this environment.

The existing “Save as draft” controls on composer steps 1–3 only keep progress in the in-memory composer store; they do not create a stored message or use a server slot. This pre-existing behavior was not changed. The capacity migration still requires deployment before the hosted database enforces the two-message maximum. The iOS simulator launch issue previously reported by the user remains untouched.
