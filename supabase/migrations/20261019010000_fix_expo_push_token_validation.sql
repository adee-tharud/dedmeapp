-- Expo push tokens are returned as ExpoPushToken[...] or ExponentPushToken[...].
-- With PostgreSQL standard-conforming strings, one backslash is sufficient to
-- escape a square bracket for the regular-expression engine. The previous
-- function used two and consequently rejected every valid Expo token.

CREATE OR REPLACE FUNCTION public.register_push_token(
  p_token text,
  p_platform text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_user_id uuid := auth.uid();
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  IF p_platform NOT IN ('ios', 'android') THEN
    RAISE EXCEPTION 'Invalid push-token platform.';
  END IF;

  IF p_token IS NULL
     OR char_length(p_token) > 512
     OR p_token !~ '^(Expo|Exponent)PushToken\[[^]]+\]$' THEN
    RAISE EXCEPTION 'Invalid Expo push token.';
  END IF;

  DELETE FROM public.push_tokens
   WHERE token = p_token
     AND user_id <> v_user_id;

  INSERT INTO public.push_tokens (user_id, token, platform)
  VALUES (v_user_id, p_token, p_platform)
  ON CONFLICT (token) DO UPDATE
    SET user_id = EXCLUDED.user_id,
        platform = EXCLUDED.platform,
        created_at = now();
END;
$$;

REVOKE ALL ON FUNCTION public.register_push_token(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_push_token(text, text) TO authenticated;
