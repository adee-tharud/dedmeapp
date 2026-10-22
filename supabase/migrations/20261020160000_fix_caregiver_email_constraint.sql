-- Fix caregivers_email_format check constraint.
-- The original regex used '\\.' which in PostgreSQL evaluates to a literal
-- backslash followed by any character, not a literal dot.
-- Replace with '[.]' which unambiguously matches a literal dot.

ALTER TABLE public.caregivers
  DROP CONSTRAINT IF EXISTS caregivers_email_format,
  ADD CONSTRAINT caregivers_email_format
    CHECK (
      char_length(email) <= 254
      AND email ~* '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
    ) NOT VALID;
