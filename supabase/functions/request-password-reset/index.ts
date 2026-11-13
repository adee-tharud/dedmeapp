import { createClient } from 'npm:@supabase/supabase-js@2.116.0';
import { corsHeaders, json, opaqueToken, normalizeEmail, readBody, keyedHash, generateOtp } from '../_shared/recovery.ts';
declare const Deno: { serve: (handler: (req: Request) => Promise<Response> | Response) => void; env: { get: (key: string) => string | undefined } };
declare const EdgeRuntime: { waitUntil: (task: Promise<unknown>) => void };
const GENERIC_SUCCESS = 'If an account exists for that email, a verification code has been sent.';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
  const body = await readBody(req).catch(() => ({} as Record<string, unknown>));
  const email = normalizeEmail(body.email);
  if (!email) return json({ error: 'Please enter a valid email address.' }, 400);
  const url = Deno.env.get('SUPABASE_URL'), key = Deno.env.get('SERVICE_ROLE_KEY');
  const providerKey = Deno.env.get('RESEND_API_KEY'), secret = Deno.env.get('PASSWORD_RESET_OTP_SECRET');
  if (!url || !key || !providerKey || !secret) return json({ error: 'Password reset is temporarily unavailable.' }, 503);
  const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const challenge = opaqueToken(), otp = generateOtp();
  const [flowHash, emailHash, codeHash] = await Promise.all([
    keyedHash(`flow:${challenge}`, secret), keyedHash(`email:${email}`, secret), keyedHash(`otp:${email}:${challenge}:${otp}`, secret),
  ]);
  const { data: userId, error: lookupError } = await admin.rpc('find_auth_user_id_by_email', { p_email: email });
  if (lookupError) return json({ error: 'Password reset is temporarily unavailable.' }, 503);
  const { data: send, error } = await admin.rpc('prepare_password_reset_flow', {
    p_flow_hash: flowHash, p_email_hash: emailHash, p_user_id: userId, p_code_hash: codeHash,
  });
  if (error) return json({ error: 'Password reset is temporarily unavailable.' }, 503);
  // Known, unknown and throttled addresses receive the same response shape/status.
  // Provider timing and failure never reveal whether an account exists.
  if (send) EdgeRuntime.waitUntil((async () => {
    try {
      const result = await fetch('https://api.resend.com/emails', {
        method: 'POST', signal: AbortSignal.timeout(15000),
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${providerKey}`, 'Idempotency-Key': `password-reset/${flowHash}` },
        body: JSON.stringify({ from: Deno.env.get('RESEND_FROM_EMAIL') || 'PearTap <noreply@example.com>', to: [email], subject: 'Your PearTap password reset code',
          text: `Your PearTap password reset code is ${otp}. It expires in 10 minutes. If you did not request this, you can ignore this email.` }),
      });
      if (!result.ok) console.error('[request-password-reset] Email delivery failed:', result.status);
    } catch { console.error('[request-password-reset] Email delivery unavailable.'); }
  })());
  return json({ message: GENERIC_SUCCESS, challenge });
});
