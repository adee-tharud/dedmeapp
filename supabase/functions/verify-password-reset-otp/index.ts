import { createClient } from 'npm:@supabase/supabase-js@2.116.0';
import { corsHeaders, json, opaqueToken, validToken, normalizeEmail, readBody, keyedHash } from '../_shared/recovery.ts';
declare const Deno: { serve: (handler: (req: Request) => Promise<Response> | Response) => void; env: { get: (key: string) => string | undefined } };
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
  const body = await readBody(req).catch(() => ({} as Record<string, unknown>));
  const email = normalizeEmail(body.email), challenge = body.challenge, code = body.code;
  if (!email || !validToken(challenge) || typeof code !== 'string' || !/^\d{6}$/.test(code)) return json({ error: 'Start a new reset and enter its 6-digit code.' }, 400);
  const url = Deno.env.get('SUPABASE_URL'), key = Deno.env.get('SERVICE_ROLE_KEY'), secret = Deno.env.get('PASSWORD_RESET_OTP_SECRET');
  if (!url || !key || !secret) return json({ error: 'Password reset is temporarily unavailable.' }, 503);
  const grant = opaqueToken();
  const [flowHash, emailHash, codeHash, grantHash] = await Promise.all([
    keyedHash(`flow:${challenge}`, secret), keyedHash(`email:${email}`, secret),
    keyedHash(`otp:${email}:${challenge}:${code}`, secret), keyedHash(`grant:${email}:${challenge}:${grant}`, secret),
  ]);
  const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await admin.rpc('verify_password_reset_flow', { p_flow_hash: flowHash, p_email_hash: emailHash, p_code_hash: codeHash, p_grant_hash: grantHash });
  if (error) return json({ error: 'Password reset is temporarily unavailable.' }, 503);
  if (!data) return json({ error: 'That code is invalid or has expired. Please request a new one.' }, 400);
  return json({ grant });
});
