import { createClient } from 'npm:@supabase/supabase-js@2.116.0';
import { corsHeaders, json, readBody } from '../_shared/recovery.ts';
declare const Deno: { serve: (handler: (req: Request) => Promise<Response> | Response) => void; env: { get: (key: string) => string | undefined } };
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: { ...corsHeaders, 'Access-Control-Allow-Methods': 'POST, DELETE, OPTIONS' } });
  }
  const unfinishedOnly = req.method === 'DELETE';
  if (req.method !== 'POST' && !unfinishedOnly) return json({ error: 'Method not allowed.' }, 405);
  const jwt = req.headers.get('Authorization')?.match(/^Bearer (.+)$/i)?.[1];
  if (!jwt) return json({ error: 'Please sign in again.' }, 401);
  const body = await readBody(req).catch(() => ({} as Record<string, unknown>));
  const password = body.password;
  const unfinishedAccountId = body.unfinishedAccountId;
  const captchaToken = body.captchaToken;
  if (typeof password !== 'string' || !password || new TextEncoder().encode(password).length > 72) return json({ error: 'Enter your current password.' }, 400);
  if (captchaToken !== undefined && (typeof captchaToken !== 'string' || !captchaToken.trim() || captchaToken.length > 2048)) {
    return json({ error: 'The security check is invalid. Please try again.' }, 400);
  }
  if (unfinishedOnly && (typeof unfinishedAccountId !== 'string' || !unfinishedAccountId)) {
    return json({ error: 'Invalid account selection.' }, 400);
  }
  const url = Deno.env.get('SUPABASE_URL'), key = Deno.env.get('SERVICE_ROLE_KEY'), anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  if (!url || !key || !anonKey) return json({ error: 'Account deletion is temporarily unavailable.' }, 503);
  const options = { auth: { persistSession: false, autoRefreshToken: false } };
  const admin = createClient(url, key, options);
  // User identity and email come only from server-verified Auth data.
  const { data: { user }, error: userError } = await admin.auth.getUser(jwt);
  if (userError || !user?.email) return json({ error: 'Please sign in again.' }, 401);
  if (unfinishedOnly && unfinishedAccountId !== user.id) {
    return json({ error: 'The signed-in account changed. Please try again.' }, 409);
  }
  const verifier = createClient(url, anonKey, options);
  const { data: confirmed, error: passwordError } = await verifier.auth.signInWithPassword({
    email: user.email,
    password,
    ...(captchaToken && { options: { captchaToken } }),
  });
  if (passwordError?.code === 'captcha_failed') return json({ error: 'The security check could not be verified. Please try again.' }, 403);
  if (passwordError || confirmed.user?.id !== user.id || !confirmed.session) return json({ error: 'Your password could not be verified. Please try again.' }, 403);
  const preparation = unfinishedOnly ? 'prepare_unfinished_account_deletion' : 'prepare_account_deletion';
  const { data: prepared, error: prepareError } = await admin.rpc(preparation, { p_user_id: user.id });
  if (prepareError || prepared !== true) {
    await verifier.auth.signOut({ scope: 'local' });
    if (!prepareError && unfinishedOnly) {
      return json({ error: 'This account has completed setup or has saved activity. Use a different email to keep the account.' }, 409);
    }
    return json({ error: 'Could not prepare account deletion. Please try again.' }, 503);
  }
  // Revoke refresh sessions; RLS and the frozen profile also block unexpired JWTs.
  const { error: revokeError } = await admin.auth.admin.signOut(confirmed.session.access_token, 'global');
  if (revokeError) return json({ error: 'Your account is frozen for deletion. Sign in and retry deletion or contact support.' }, 503);
  const { error: deleteError } = await admin.auth.admin.deleteUser(user.id, false);
  if (deleteError) return json({ error: 'Your account is frozen for deletion. Sign in and retry deletion or contact support.' }, 503);
  return json({ deleted: true });
});
