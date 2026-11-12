# Account limits: implementation and verification

Implemented locally on 10 November 2026. The production migration and production count audit have not been run.

## Contract

- Each monitored account owns at most two caregivers and two stored secret messages.
- Every caregiver row counts, including pending, expired, and accepted invitations. Every stored message counts, including draft, active, sending, and sent.
- Existing excess rows are preserved. Those accounts cannot create another record until the relevant count falls below two; existing operations remain available under their original permissions.
- Resending/accepting an invitation and editing/activating/delivering a message do not allocate capacity. Deleting a permitted row releases capacity. Existing deletion permissions remain unchanged.
- The caregiver's watch list is not limited by these rules.

The creation endpoints keep their existing payloads and success responses. A capacity failure uses PostgreSQL code `PT409`, which PostgREST maps to HTTP 409:

| Resource | `details` | `message` |
| --- | --- | --- |
| Caregivers | `caregiver_limit_reached` | `You've reached the limit of 2 caregivers.` |
| Secret messages | `secret_message_limit_reached` | `You've reached the limit of 2 secret messages.` |

The application maps only these known errors to `AccountLimitError`, so existing screens can show the message through their existing error handling. Other failures retain their original behavior. Creation hooks invalidate their lists on a capacity error; the existing save-and-activate hook already invalidates on settlement. Usage counters, entry-point disabling, and the caregiver screen's switch to its mutation hook belong to the later UI work.

## Database design

The new migration is `supabase/migrations/20261110000000_enforce_account_resource_limits.sql`.

A row trigger runs before insertion. It rejects foreign-account API writes before checking capacity, serializes creation using the owning profile, and counts actual stored rows without filtering by status. It deliberately writes the profile's existing ID back to itself: values and onboarding state stay identical, but the new row version makes competing repeatable-read/serializable transactions abort instead of using an obsolete count. Under read committed isolation, a competing request waits and then sees the committed count. This introduces one profile row version per successful creation and avoids maintaining a separate usage counter.

The volatile trigger also sees earlier rows in a batch. If the batch exceeds capacity, the whole statement rolls back. Owner changes are rejected, including service-role owner changes, to prevent moving records around the insert cap. Ordinary updates do not run the capacity count. Row-level policies and column grants are preserved; the trigger function is not executable as a client RPC.

At repeatable read/serializable isolation, a competing transaction may receive SQLSTATE `40001` and must retry its transaction. On retry after the last slot is committed, creation receives the capacity error. Normal PostgREST requests use read committed isolation.

## Local verification

Requirements: Node 22.18+ (tested with Node 24.8), Python 3, PostgreSQL 17 `initdb` and `pg_ctl`, and the Python driver in `tests/requirements.txt`. Install test-only Python dependencies in an isolated environment; no application dependency was added.

```sh
npm run test:limits
# With psycopg available to python3 and PostgreSQL 17 binaries on PATH:
npm run test:limits:db
# Alternatively point PG_BIN at the directory containing initdb and pg_ctl:
PG_BIN=/path/to/postgresql/17/bin npm run test:limits:db
```

The database test always creates and destroys its own temporary cluster. It accepts no remote connection string and listens only on a private Unix socket. The fixture provides Supabase-style auth helpers, roles, and default grants, then executes the existing repository migrations and the new migration. Only the cron/vault HTTP scheduling migration is excluded; tests do not send email, push notifications, or messages.

Verified against PostgreSQL 17.11:

- First and second inserts succeed; third inserts fail, with client constants checked against actual database behavior.
- Pending, expired, and accepted caregivers count; all four message statuses count.
- Foreign/anonymous creation is refused; other accounts' records stay hidden.
- Service-role inserts also obey limits; ownership reassignment cannot bypass them.
- Single and multi-row rejection is atomic, including a batch competing for one remaining slot.
- Existing excess records remain readable/updatable and are reported by the count audit.
- Pending/draft deletion frees capacity; accepted caregivers and sent messages retain their existing deletion protection.
- Invitation preparation, token acceptance, onboarding completion, and check-in insertion continue working at capacity.
- Message editing, repeated activation, and service-role delivery status transitions continue working at capacity.
- Two overlapping writes were exercised under read committed, repeatable read, and serializable isolation for both resources. Tests observe an actual lock wait before releasing the first transaction. Rollback of the first writer lets the waiting request claim the slot.
- The migration and scoped rollback preserve existing RLS policies and records.

The four JavaScript tests cover shared limits, both error mappings, and preserving unrelated failures. Typecheck passes. Expo lint exits successfully with the existing unused `Image` import warning in the Messages screen.

These are local SQL and error-mapping results. Full hosted PostgREST responses, live-user counts, device flows, and email/push delivery have not been exercised by this step.

## Deployment and rollback

1. Run `supabase/checks/account_resource_limits.sql` through the target database's administrator connection. It reads owner IDs and counts only. Review any existing excess accounts; the migration preserves them rather than deleting data.
2. Apply the new migration before publishing the client update. Older clients still receive an error on a third insertion, although their displayed wording may be generic.
3. Run the same read-only audit and validate authenticated creation/status transitions in the target environment with designated test accounts. Do not use real message content for validation.

If enforcement needs to be rolled back, run the following as a new forward migration. This removes only the added triggers/function; the harmless message owner index can remain. Stored records and existing security policies are preserved.

```sql
DROP TRIGGER IF EXISTS trg_enforce_caregiver_limit ON public.caregivers;
DROP TRIGGER IF EXISTS trg_enforce_message_limit ON public.messages;
DROP FUNCTION IF EXISTS public.enforce_account_resource_limit();
```

Technical references: [PostgreSQL locking](https://www.postgresql.org/docs/17/explicit-locking.html), [transaction isolation](https://www.postgresql.org/docs/17/transaction-iso.html), [trigger visibility](https://www.postgresql.org/docs/17/trigger-datachanges.html), and [PostgREST error mapping](https://docs.postgrest.org/en/stable/references/errors.html).
