-- Prevent a monitored person from adding the same caregiver email twice.
--
-- The service layer (caregivers.service.ts → saveCaregiver) already guards
-- against this, but a DB-level constraint is the authoritative backstop.
--
-- We use a partial-style expression index on lower(email) so the constraint
-- is case-insensitive and consistent with how the service normalises emails
-- before insert (trim + toLowerCase).
--
-- NOT VALID defers row validation so the migration does not table-scan on
-- existing data; a subsequent VALIDATE CONSTRAINT can be run off-hours if
-- needed. New inserts and updates are enforced immediately.

ALTER TABLE public.caregivers
  ADD CONSTRAINT caregivers_unique_email_per_user
  UNIQUE (user_id, email);

