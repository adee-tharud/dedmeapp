-- Server-owned password-reset challenges.
--
-- The application never stores a plaintext OTP. The Edge Functions HMAC both
-- the OTP and the short-lived post-verification grant before calling these
-- functions. Keeping the state here makes the daily request limit effective
-- across devices and app reinstalls.

CREATE TABLE IF NOT EXISTS public.password_reset_challenges (
  email_hash text PRIMARY KEY,
  user_id uuid NOT NULL,
  code_hash text NOT NULL,
  grant_hash text,
  request_date date NOT NULL DEFAULT CURRENT_DATE,
  request_count smallint NOT NULL DEFAULT 1 CHECK (request_count BETWEEN 1 AND 2),
  verification_attempt_count smallint NOT NULL DEFAULT 0 CHECK (verification_attempt_count BETWEEN 0 AND 5),
  expires_at timestamptz NOT NULL,
  verified_at timestamptz,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.password_reset_challenges ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.password_reset_challenges FROM PUBLIC, anon, authenticated;

-- Creates or rotates a challenge. A newly issued code always supersedes the
-- previous code and any verified-but-unused grant for this email.
CREATE OR REPLACE FUNCTION public.prepare_password_reset_challenge(
  p_email_hash text,
  p_user_id uuid,
  p_code_hash text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_challenge public.password_reset_challenges;
BEGIN
  IF p_email_hash IS NULL OR length(p_email_hash) < 32
     OR p_code_hash IS NULL OR length(p_code_hash) < 32
     OR p_user_id IS NULL THEN
    RAISE EXCEPTION 'Invalid reset challenge.';
  END IF;

  INSERT INTO public.password_reset_challenges (
    email_hash, user_id, code_hash, expires_at
  )
  VALUES (
    p_email_hash, p_user_id, p_code_hash, now() + interval '10 minutes'
  )
  ON CONFLICT (email_hash) DO NOTHING;

  IF FOUND THEN
    RETURN;
  END IF;

  SELECT * INTO v_challenge
    FROM public.password_reset_challenges
   WHERE email_hash = p_email_hash
   FOR UPDATE;

  IF v_challenge.request_date = CURRENT_DATE AND v_challenge.request_count >= 2 THEN
    RAISE EXCEPTION 'You have reached today''s password-reset limit. Please try again tomorrow.';
  END IF;

  UPDATE public.password_reset_challenges
     SET user_id = p_user_id,
         code_hash = p_code_hash,
         grant_hash = NULL,
         request_date = CURRENT_DATE,
         request_count = CASE
           WHEN v_challenge.request_date = CURRENT_DATE THEN v_challenge.request_count + 1
           ELSE 1
         END,
         verification_attempt_count = 0,
         expires_at = now() + interval '10 minutes',
         verified_at = NULL,
         used_at = NULL,
         updated_at = now()
   WHERE email_hash = p_email_hash;
END;
$$;

-- Verifies an OTP once and swaps it for a short-lived reset grant. Five
-- incorrect entries invalidate the current challenge.
CREATE OR REPLACE FUNCTION public.verify_password_reset_challenge(
  p_email_hash text,
  p_code_hash text,
  p_grant_hash text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_challenge public.password_reset_challenges;
BEGIN
  SELECT * INTO v_challenge
    FROM public.password_reset_challenges
   WHERE email_hash = p_email_hash
   FOR UPDATE;

  IF NOT FOUND
     OR v_challenge.used_at IS NOT NULL
     OR v_challenge.verified_at IS NOT NULL
     OR v_challenge.expires_at <= now()
     OR v_challenge.verification_attempt_count >= 5 THEN
    RETURN false;
  END IF;

  IF v_challenge.code_hash <> p_code_hash THEN
    UPDATE public.password_reset_challenges
       SET verification_attempt_count = verification_attempt_count + 1,
           expires_at = CASE
             WHEN verification_attempt_count + 1 >= 5 THEN now()
             ELSE expires_at
           END,
           updated_at = now()
     WHERE email_hash = p_email_hash;
    RETURN false;
  END IF;

  UPDATE public.password_reset_challenges
     SET grant_hash = p_grant_hash,
         verified_at = now(),
         -- The OTP cannot be presented again after it has yielded a grant.
         code_hash = '',
         updated_at = now()
   WHERE email_hash = p_email_hash;

  RETURN true;
END;
$$;

-- Claims a verified reset grant exactly once before the Edge Function changes
-- the password through the Auth admin API.
CREATE OR REPLACE FUNCTION public.claim_password_reset_challenge(
  p_email_hash text,
  p_grant_hash text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_challenge public.password_reset_challenges;
BEGIN
  SELECT * INTO v_challenge
    FROM public.password_reset_challenges
   WHERE email_hash = p_email_hash
   FOR UPDATE;

  IF NOT FOUND
     OR v_challenge.used_at IS NOT NULL
     OR v_challenge.verified_at IS NULL
     OR v_challenge.verified_at + interval '10 minutes' <= now()
     OR v_challenge.grant_hash IS NULL
     OR v_challenge.grant_hash <> p_grant_hash THEN
    RAISE EXCEPTION 'This password-reset session is invalid or has expired.';
  END IF;

  UPDATE public.password_reset_challenges
     SET used_at = now(),
         grant_hash = NULL,
         updated_at = now()
   WHERE email_hash = p_email_hash;

  RETURN v_challenge.user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.prepare_password_reset_challenge(text, uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.verify_password_reset_challenge(text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.claim_password_reset_challenge(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.prepare_password_reset_challenge(text, uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.verify_password_reset_challenge(text, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.claim_password_reset_challenge(text, text) TO service_role;

-- Kept private to the service-role Edge Function so no client can enumerate
-- registered email addresses or account identifiers.
CREATE OR REPLACE FUNCTION public.find_auth_user_id_by_email(p_email text)
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = auth, pg_catalog
AS $$
  SELECT id
    FROM auth.users
   WHERE lower(email) = lower(trim(p_email))
   LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.find_auth_user_id_by_email(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.find_auth_user_id_by_email(text) TO service_role;
