-- Make the reminder selected in the app the authoritative server-side schedule.
-- `time without time zone` is only meaningful alongside the member's IANA zone.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS time_zone text NOT NULL DEFAULT 'UTC';

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_time_zone_length
  CHECK (char_length(time_zone) BETWEEN 1 AND 100) NOT VALID;

COMMENT ON COLUMN public.profiles.time_zone IS
  'IANA time zone reported by the member device, used with reminder_time to calculate calendar-based check-in due times.';

-- Existing profiles retain UTC until their next authenticated app launch, when
-- the client synchronizes the device IANA time zone. Permit that narrow update.
GRANT UPDATE (time_zone) ON public.profiles TO authenticated;
