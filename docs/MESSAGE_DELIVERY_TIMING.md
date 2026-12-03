# Secret-message delivery timing

The composer has two choices: the full check-in plan, or the full plan plus
48 hours. The extra delay applies even when a caregiver reports an emergency.
It starts at the time the standard option becomes eligible, not the caregiver
notification, message creation, activation, or the next scheduler run.

An unanswered caregiver window releases standard messages after 36 hours and
delayed messages after 84 hours from the start of the welfare check.
Activation requires a personal check-in and a connected caregiver. Delivery
stays on hold when there is nobody to run the welfare check. If a previous
welfare check loses its entire connected roster, the next connected caregiver
gets a fresh 36-hour window. The 15-minute cron cadence means sending can occur
on the next run after the due time.

## Storage and worker contract

- `timing_type`: `full_plan` or `longer_wait` for new composer submissions.
- `delivery_delay_hours`: server-derived `0` or `48`. Existing records receive
  `0`, retaining their previous actual behavior even if `timing_type` was
  `longer_wait`. Message details use the saved delay, not the legacy string.
- `delivery_due_at` and `delivery_escalation_event_id`: server-only schedule,
  assigned once per safety cycle after release is permitted. Retries do not
  move the due time. Scheduling fields cannot be set directly by clients.
- `claim_stage_3_outcome`: schedules active messages, returning `false` while
  nothing is due. A `waiting` outcome keeps the cycle and caregiver decisions
  open. After a worker acquires the existing `delivering` lease, only due
  messages are fetched and claimed through `claim_scheduled_message`.
- `claim_scheduled_message`: rechecks the caregiver gate and fresh check-ins
  in the database immediately before changing one due message to `sending`.
- Legacy in-flight claims with no schedule are attached to their eligible
  safety cycle without changing their provider key or send-start timestamp,
  preserving the existing stale-claim recovery window.
- `complete_stage_3_outcome`: keeps the outcome `waiting` until all active or
  in-flight messages have finished. It must not write a delivered terminal
  event after sending only the standard-timing message.

A new check-in clears active schedules and invalidates the old event. Unanimous
safe responses from all expected caregivers also clear schedules when the
worker resolves the event. One safe response out of two does not override an
unanswered caregiver or an emergency response. Existing immutable caregiver
decisions remain immutable. Sent messages stay sent; active unsent messages
remain armed for a future safety cycle after the current send is cancelled.

Check-ins, caregiver decisions, and delivery claims acquire the same per-user
transaction lock, followed by the event lock. A check-in committed before a
message claim prevents that send. Once a message is claimed, its provider
request may already be in progress and cannot be recalled. Provider idempotency
keys and stale-claim recovery retain their existing behavior.

## Verification

The database suite executes the actual migrations in a disposable PGlite
PostgreSQL runtime. It checks legacy preservation, server-managed fields,
permissions, 47h59m/48h boundaries, stable schedules, emergency responses,
caregiver replacement, mixed timings, repeated claims, safety cancellation,
and a fresh cycle.
PGlite serializes queries; this is not a concurrent multi-connection lock test.

Install the test-only runtime outside the mobile project, then run:

```sh
npm install --prefix /tmp/deadme-delivery-tests --no-package-lock --no-audit --no-fund @electric-sql/pglite@0.5.16
export DELIVERY_TEST_PGLITE_MODULE=/tmp/deadme-delivery-tests/node_modules/@electric-sql/pglite/dist/index.js
npm run test:messages
```

For the HTTP integration case, use the local Postman simulation:

```sh
postman simulation run postman/simulations/message-delivery/message-delivery.sim.yaml \
  --proxy --no-history --output ndjson \
  --lift 'env DELIVERY_TEST_SIMULATION=1 NO_PROXY=127.0.0.1,localhost node --use-env-proxy --test tests/message-delivery.test.mjs'
```

This runs the real worker's Stage 3 path with the real Supabase HTTP client,
a local PostgREST-shaped test adapter backed by PostgreSQL, and a Resend
stand-in. It exercises escrow decryption, standard delivery, no premature
48-hour send, provider failure/retry, stable idempotency keys, and no send on a
terminal retry. Both the database and the provider use only synthetic data.
The Node 24 test runner must support `--use-env-proxy`. No live Supabase,
Resend, or Expo push requests are made. This does not establish live delivery,
Supabase deployment health, concurrent locking, or device rendering.

The Postman mock was authored from the existing caller and Resend's published
[send-email](https://resend.com/docs/api-reference/emails/send-email) and
[idempotency](https://resend.com/docs/dashboard/emails/idempotency-keys)
contracts. Owner workspace discovery was skipped because the local CLI's
credential lookup failed. Unmodeled endpoints return 501. The test control
endpoint and failure header are local-only; never deploy this mock publicly.

## Deployment

Coordinate the migration and worker deployment before releasing the client.
The old worker ignores schedules, so it must not run once 48-hour messages can
be created. In a maintenance window:

1. Pause the `check-missed-checkins` cron job and let any running worker finish.
2. Apply `20261112100000_fixed_message_delivery_delay.sql`.
3. Deploy the updated `check-missed-checkins` function using the existing
   service credentials and escrow configuration.
4. Verify the new RPCs and worker in staging, then resume the 15-minute cron.
5. Release the app and verify the two saved timing choices on a device.

Do not restore the old worker while delayed messages are armed; pause the job
if rollback is needed. Existing messages remain zero-delay after migration.
The saved-draft persistence and active-message editing/deactivation features
are separate work and are not added by this change.
