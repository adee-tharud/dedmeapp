import { createClient } from 'npm:@supabase/supabase-js@2.116.0';
import { corsHeaders, json, validToken, normalizeEmail, readBody, keyedHash } from '../_shared/recovery.ts';
declare const Deno: { serve: (handler: (req: Request) => Promise<Response> | Response) => void; env: { get: (key: string) => string | undefined } };
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
  const body = await readBody(req).catch(() => ({} as Record<string, unknown>));
  const email = normalizeEmail(body.email), challenge = body.challenge, grant = body.grant, password = body.password;
  if (!email || !validToken(challenge) || !validToken(grant) || typeof password !== 'string' || password.length < 8 || new TextEncoder().encode(password).length > 72) return json({ error: 'The reset session or password is invalid.' }, 400);
  const url = Deno.env.get('SUPABASE_URL'), key = Deno.env.get('SERVICE_ROLE_KEY'), secret = Deno.env.get('PASSWORD_RESET_OTP_SECRET');
  if (!url || !key || !secret) return json({ error: 'Password reset is temporarily unavailable.' }, 503);
  const [flowHash, emailHash, grantHash] = await Promise.all([
    keyedHash(`flow:${challenge}`, secret), keyedHash(`email:${email}`, secret), keyedHash(`grant:${email}:${challenge}:${grant}`, secret),
  ]);
  const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: userId, error } = await admin.rpc('claim_password_reset_flow', { p_flow_hash: flowHash, p_email_hash: emailHash, p_grant_hash: grantHash });
  if (error || !userId) return json({ error: 'This reset session is invalid or expired. Please start again.' }, 400);
  const { error: updateError } = await admin.auth.admin.updateUserById(userId, { password });
  if (updateError) return json({ error: 'Could not update your password. Please start a new reset.' }, 503);
  return json({ message: 'Your password has been reset.' });
});
