# Security operations and recovery

## Backup and restore

Security remediation created AES-256-GCM encrypted `pg_dump` custom archives in
`.private-backups/` (ignored by Git; directory 0700, files 0600). Each backup has
`.dump.enc`, `.json` metadata, and a `.key` file. Keep the key in a separately
protected location when copying an archive off this computer. Losing that key
makes the backup unusable. These local copies are not a recurring/offsite backup
service and do not enable PITR.

Scope: `public`, `auth`, `storage`, `supabase_migrations`. Auth records are
sensitive. The archive contains database object definitions, permissions, and
data. It does not export Edge Function secrets, provider configuration, role
passwords, cron/vault state, or Storage object bytes. Storage contained zero
objects at capture time. Keep platform configuration and function deployments
under a separate recovery procedure. Do not commit decrypted data or keys.

The pre-maintenance archives were authenticated, listed, and restored into an
isolated PostgreSQL 17.12 cluster with Supabase role names and `pgcrypto` /
`uuid-ossp` provisioned locally. Restored counts matched live account, identity,
message, caregiver and check-in totals. This tests these database schemas and
data; it does not recreate the complete hosted Supabase runtime. The local
cluster was stopped and restored data removed after verification.

Inspect an archive without creating a plaintext file:

```sh
PG_RESTORE=/opt/homebrew/opt/libpq/bin/pg_restore \
  node scripts/read-encrypted-backup.mjs /absolute/path/backup-base --list
```

For a restore drill, provision a separate empty PostgreSQL target with matching
managed role names and required extensions; preserve ownership/grant semantics
when planning a hosted migration. The reader's `--restore` mode uses libpq `PG*`
environment variables, authenticates the entire encrypted archive before any
write, then restores in one transaction. Use a password file rather than putting
credentials in shell history. Do not point a drill at the live database.

After restoring: compare table counts and constraints, verify Auth identities,
RLS and function grants, deploy the recorded function versions, restore secrets
through the platform, and re-establish the intended scheduler exactly once.
Recheck SSL enforcement and network settings. Perform controlled login/recovery
and safety-cycle tests with dedicated test accounts before reopening traffic.

## Unknown or expired email-delivery outcomes

`delivery_first_attempt_at` is immutable and defines a 23-hour automatic retry
window. An external email request may have succeeded even if its response was
lost. The scheduler deliberately stops automatic claims after the window.

1. Find the message's first-attempt time, provider idempotency key, safety event,
   and worker error. Handle encrypted bodies and recipients as private data.
2. Reconcile the idempotency key with provider delivery/request records. Confirm
   whether the provider accepted the request; elapsed time alone is not proof
   that it failed. Missing provider evidence is an unknown outcome.
3. If accepted, record the provider receipt and reconcile the delivery status
   through a reviewed operator change. Do not send a second copy to discover
   what happened.
4. If definitively rejected/not accepted, agree on a fresh send with the account
   owner and use a new, explicitly authorized delivery attempt. Recheck the
   current safety/check-in gate. Do not clear the immutable first-attempt marker
   or silently reuse an expired provider deduplication key.
5. Keep unknown cases stopped and escalate for a decision. No broad SQL reset,
   trigger disabling, or background automatic resend is part of this runbook.

Caregiver revocation and deletion cancel unclaimed safety work. A provider
request already in progress cannot be recalled. Deleting a caregiver identity preserves its historical roster slot, decision,
and deadline while clearing the identity reference. Pending deleted identities
therefore time out through the original safety gate; they do not disappear from
the expected count or extend the deadline. Do not fabricate a welfare response
or safety check-in to make the counts match.

## Frozen account deletion

Deletion requires a verified current JWT plus the current password. The server
freezes the profile and stops monitoring before revoking refresh sessions and
hard-deleting the Auth identity. RLS and guarded RPCs deny old JWTs while deletion
is pending. Owned rows cascade when Auth deletion succeeds.

An Auth/storage/provider failure can leave a frozen profile. The new app routes
that account to a deletion retry screen after sign-in. Retry deletion with fresh
password verification; do not re-enable monitoring as a generic error workaround.
If Storage is added later, remove or transfer owned objects through the Storage
API before deleting Auth; never delete only its metadata in SQL.

## Push registration limits

Each account can enroll up to five notification devices. New registrations,
reactivations and other registration changes are limited to ten per ten-minute
window and twenty per 24-hour window. An ordinary refresh of an active device
does not consume this quota. The worker contacts at most five devices per
recipient and claims at most twenty due deliveries per recipient in each batch.

Expo-confirmed invalid registrations stop receiving pushes and free a slot on
the owner's next enrollment. A registration last refreshed more than 365 days
ago can give up its slot when its owner is enrolling a new device at capacity.
Both retain the existing token ownership reservation. Working registrations
remain eligible for safety alerts regardless of how long the app stays closed.
If all five slots are in use, the account owner can sign out on an unused device
and retry registration. Legacy over-cap accounts retain their stored records;
the five most recently registered devices receive notifications.

## Recovery abuse and production rollout

Each reset attempt has an independent random challenge, code hash, guess budget,
and one-use grant. Known, unknown and email-throttled requests share a 200
response shape; email delivery occurs after the response. A 60-second delivery
cooldown reduces email floods and does not overwrite an existing valid attempt.

This is not bot protection. A sustained requester can compete for a new email
reservation each minute. Configure a trusted gateway limiter or CAPTCHA provider
and verify client integration before claiming continuous targeted request abuse
is prevented. Do not trust caller-supplied IP headers as an authorization boundary.

The new reset protocol requires the updated mobile app; old clients without a
challenge token fail closed. Build and distribute a tested release, including
native-module patches. Test sign-in/out, account A → B draft isolation, recovery
and resend, deletion failure/retry, caregiver removal, dual-role navigation,
notifications, and screen-reader concealment on both iOS and Android. Use dedicated
synthetic accounts; never test destructive deletion on a customer's identity.

Leaked-password protection and server-enforced session timeboxing need a separate
hosted plan/configuration decision. A client-side 30-day timer is not a server
session limit. Keep administrative alerting and periodic restore drills owned by
an operator; this remediation does not establish an unattended incident service.
