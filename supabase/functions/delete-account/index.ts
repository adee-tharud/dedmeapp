import { createClient } from 'npm:@supabase/supabase-js@2.116.0';
import { corsHeaders, json, readBody } from '../_shared/recovery.ts';
declare const Deno: { serve: (handler: (req: Request) => Promise<Response> | Response) => void; env: { get: (key: string) => string | undefined } };
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
  const jwt = req.headers.get('Authorization')?.match(/^Bearer (.+)$/i)?.[1];
  if (!jwt) return json({ error: 'Please sign in again.' }, 401);
  const body = await readBody(req).catch(() => ({} as Record<string, unknown>));
  const password = body.password;
  if (typeof password !== 'string' || !password || new TextEncoder().encode(password).length > 72) return json({ error: 'Enter your current password.' }, 400);
  const url = Deno.env.get('SUPABASE_URL'), key = Deno.env.get('SERVICE_ROLE_KEY'), anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  if (!url || !key || !anonKey) return json({ error: 'Account deletion is temporarily unavailable.' }, 503);
  const options = { auth: { persistSession: false, autoRefreshToken: false } };
  const admin = createClient(url, key, options);
  // User identity and email come only from server-verified Auth data.
  const { data: { user }, error: userError } = await admin.auth.getUser(jwt);
  if (userError || !user?.email) return json({ error: 'Please sign in again.' }, 401);
  const verifier = createClient(url, anonKey, options);
  const { data: confirmed, error: passwordError } = await verifier.auth.signInWithPassword({ email: user.email, password });
  if (passwordError || confirmed.user?.id !== user.id || !confirmed.session) return json({ error: 'Your password could not be verified. Please try again.' }, 403);
  const { data: prepared, error: prepareError } = await admin.rpc('prepare_account_deletion', { p_user_id: user.id });
  if (prepareError || !prepared) {
    await verifier.auth.signOut({ scope: 'local' });
    return json({ error: 'Could not prepare account deletion. Please try again.' }, 503);
  }
  // Revoke refresh sessions; RLS and the frozen profile also block unexpired JWTs.
  const { error: revokeError } = await admin.auth.admin.signOut(confirmed.session.access_token, 'global');
  if (revokeError) return json({ error: 'Your account is frozen for deletion. Sign in and retry deletion or contact support.' }, 503);
  const { error: deleteError } = await admin.auth.admin.deleteUser(user.id, false);
  if (deleteError) return json({ error: 'Your account is frozen for deletion. Sign in and retry deletion or contact support.' }, 503);
  return json({ deleted: true });
});
