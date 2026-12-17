import { createClient } from 'npm:@supabase/supabase-js@2.116.0';
import { corsHeaders, json, opaqueToken, normalizeEmail, readBody, keyedHash, generateOtp } from '../_shared/recovery.ts';
declare const Deno: { serve: (handler: (req: Request) => Promise<Response> | Response) => void; env: { get: (key: string) => string | undefined } };
declare const EdgeRuntime: { waitUntil: (task: Promise<unknown>) => void };
const GENERIC_SUCCESS = 'If an account exists for that email, a verification code has been sent.';
const RATE_LIMIT_MESSAGE = 'Too many requests. Please wait and try again with a new security check.';

// Use only the Cloudflare address header as a secondary abuse-control signal.
// The independent global and email limits still apply if it is absent or forged.
function clientAddress(req: Request): string {
  const value = req.headers.get('cf-connecting-ip')?.trim() ?? '';
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(value)) {
    const parts = value.split('.').map(Number);
    if (parts.every(part => part <= 255)) return parts.join('.');
  }
  if (value.length <= 45 && value.includes(':') && /^[a-f\d:.]+$/i.test(value)) {
    try { return new URL(`http://[${value}]/`).hostname.slice(1, -1); }
    catch { /* Invalid addresses share the fallback bucket. */ }
  }
  return 'unknown';
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
  const body = await readBody(req).catch(() => ({} as Record<string, unknown>));
  const email = normalizeEmail(body.email);
  if (!email) return json({ error: 'Please enter a valid email address.' }, 400);
  const captchaToken = body.captchaToken;
  if (typeof captchaToken !== 'string' || !captchaToken.trim() || captchaToken.length > 2048) {
    return json({ error: 'Complete the security check and try again.' }, 400);
  }
  const url = Deno.env.get('SUPABASE_URL'), key = Deno.env.get('SERVICE_ROLE_KEY');
  const providerKey = Deno.env.get('RESEND_API_KEY'), secret = Deno.env.get('PASSWORD_RESET_OTP_SECRET');
  const captchaSecret = Deno.env.get('TURNSTILE_SECRET_KEY')?.trim();
  const expectedHostname = Deno.env.get('TURNSTILE_EXPECTED_HOSTNAME')?.trim().toLowerCase() || 'turnstile.peartap.com';
  if (!url || !key || !providerKey || !secret || !captchaSecret) return json({ error: 'Password reset is temporarily unavailable.' }, 503);
  const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const [ipHash, captchaHash] = await Promise.all([
    keyedHash(`reset-rate:ip:${clientAddress(req)}`, secret),
    keyedHash(`reset-rate:captcha:${captchaToken}`, secret),
  ]);
  const { data: captchaAllowed, error: captchaLimitError } = await admin.rpc('reserve_password_reset_rate', {
    p_phase: 'captcha', p_ip_hash: ipHash, p_email_hash: null, p_captcha_hash: captchaHash,
  });
  if (captchaLimitError) return json({ error: 'Password reset is temporarily unavailable.' }, 503);
  if (captchaAllowed !== true) return json({ error: RATE_LIMIT_MESSAGE }, 429);

  try {
    const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST', signal: AbortSignal.timeout(8000),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ secret: captchaSecret, response: captchaToken }),
    });
    if (!response.ok) return json({ error: 'Password reset is temporarily unavailable.' }, 503);
    const result = await response.json();
    const errors = Array.isArray(result?.['error-codes']) ? result['error-codes'] : [];
    if (errors.some((code: unknown) => typeof code === 'string' && ['internal-error', 'invalid-input-secret', 'missing-input-secret'].includes(code))) {
      return json({ error: 'Password reset is temporarily unavailable.' }, 503);
    }
    if (result?.success !== true || result.hostname !== expectedHostname) {
      return json({ error: 'The security check could not be verified. Please try again.' }, 403);
    }
  } catch {
    return json({ error: 'Password reset is temporarily unavailable.' }, 503);
  }

  const emailHash = await keyedHash(`email:${email}`, secret);
  const { data: requestAllowed, error: requestLimitError } = await admin.rpc('reserve_password_reset_rate', {
    p_phase: 'request', p_ip_hash: ipHash, p_email_hash: emailHash, p_captcha_hash: null,
  });
  if (requestLimitError) return json({ error: 'Password reset is temporarily unavailable.' }, 503);
  if (requestAllowed !== true) return json({ error: RATE_LIMIT_MESSAGE }, 429);

  const challenge = opaqueToken(), otp = generateOtp();
  const [flowHash, codeHash] = await Promise.all([
    keyedHash(`flow:${challenge}`, secret), keyedHash(`otp:${email}:${challenge}:${otp}`, secret),
  ]);
  const { data: userId, error: lookupError } = await admin.rpc('find_auth_user_id_by_email', { p_email: email });
  if (lookupError) return json({ error: 'Password reset is temporarily unavailable.' }, 503);
  const { data: send, error } = await admin.rpc('prepare_password_reset_flow', {
    p_flow_hash: flowHash, p_email_hash: emailHash, p_user_id: userId, p_code_hash: codeHash,
  });
  if (error) return json({ error: 'Password reset is temporarily unavailable.' }, 503);
  // After account-independent rate limiting, known and unknown addresses
  // receive the same response shape/status, even when no email is sent.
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
