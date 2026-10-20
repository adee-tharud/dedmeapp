// Sends a server-owned, six-digit password reset challenge.
// Deploy with: npx supabase functions deploy request-password-reset --no-verify-jwt
import { createClient } from 'npm:@supabase/supabase-js@2';

declare const Deno: {
  serve: (handler: (req: Request) => Promise<Response> | Response) => void;
  env: { get: (key: string) => string | undefined };
};

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const GENERIC_SUCCESS = 'If an account exists for that email, a verification code has been sent.';

function json(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Cache-Control': 'no-store', 'Content-Type': 'application/json' },
  });
}

function normalizeEmail(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const email = value.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 254 ? email : null;
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');
}

async function keyedHash(value: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'],
  );
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(value));
  return Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function generateOtp(): string {
  // Rejection sampling avoids the tiny modulo bias introduced by mapping a
  // 32-bit random integer directly into a one-million-code range.
  const upperBound = Math.floor(0x1_0000_0000 / 1_000_000) * 1_000_000;
  const value = new Uint32Array(1);
  do crypto.getRandomValues(value); while (value[0] >= upperBound);
  return String(value[0] % 1_000_000).padStart(6, '0');
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);

  const email = normalizeEmail((await req.json().catch(() => ({})))?.email);
  if (!email) return json({ error: 'Please enter a valid email address.' }, 400);

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SERVICE_ROLE_KEY');
  const resendApiKey = Deno.env.get('RESEND_API_KEY');
  const otpSecret = Deno.env.get('PASSWORD_RESET_OTP_SECRET');
  if (!supabaseUrl || !serviceRoleKey || !resendApiKey || !otpSecret) {
    console.error('[request-password-reset] Required server secret is missing.');
    return json({ error: 'Password reset is temporarily unavailable. Please try again later.' }, 503);
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
  const { data: userId, error: lookupError } = await admin.rpc('find_auth_user_id_by_email', { p_email: email });
  if (lookupError) {
    console.error('[request-password-reset] Account lookup failed:', lookupError.message);
    return json({ error: 'Password reset is temporarily unavailable. Please try again later.' }, 503);
  }

  // Do not reveal whether the email belongs to an account.
  if (!userId) return json({ message: GENERIC_SUCCESS });

  const otp = generateOtp();
  const emailHash = await keyedHash(`email:${email}`, otpSecret);
  const codeHash = await keyedHash(`otp:${email}:${otp}`, otpSecret);
  const { error: challengeError } = await admin.rpc('prepare_password_reset_challenge', {
    p_email_hash: emailHash,
    p_user_id: userId,
    p_code_hash: codeHash,
  });
  if (challengeError) {
    const limited = /today's password-reset limit/i.test(challengeError.message);
    return json({ error: limited ? challengeError.message : 'Password reset is temporarily unavailable. Please try again later.' }, limited ? 429 : 503);
  }

  const safeEmail = escapeHtml(email);
  const from = Deno.env.get('RESEND_FROM_EMAIL') || 'PearTap <noreply@example.com>';
  const subject = 'Your PearTap password reset code';
  const resendResponse = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${resendApiKey}`,
      'Idempotency-Key': `password-reset/${emailHash}/${codeHash}`,
    },
    body: JSON.stringify({
      from,
      to: [email],
      subject,
      text: `Your PearTap password reset code is ${otp}. It expires in 10 minutes. If you did not request this, you can ignore this email.`,
      html: `<!doctype html><html><body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;background:#f8fafc;padding:24px;color:#0f172a"><main style="max-width:520px;margin:auto;background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:32px"><h1 style="font-size:22px;margin:0 0 16px">Reset your password</h1><p>Use this code to reset the password for <strong>${safeEmail}</strong>.</p><p style="font-size:28px;font-weight:700;letter-spacing:6px;text-align:center;background:#eef2ff;border-radius:12px;padding:18px">${otp}</p><p style="color:#64748b">This code expires in 10 minutes and can be used only once. If you did not request it, you can safely ignore this email.</p></main></body></html>`,
    }),
  });
  if (!resendResponse.ok) {
    console.error('[request-password-reset] Email provider rejected reset email:', resendResponse.status);
    return json({ error: 'We could not send the verification code. Please try again later.' }, 503);
  }

  return json({ message: GENERIC_SUCCESS });
});
