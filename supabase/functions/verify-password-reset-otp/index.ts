// Verifies the six-digit OTP and returns a short-lived opaque reset grant.
// Deploy with: npx supabase functions deploy verify-password-reset-otp --no-verify-jwt
import { createClient } from 'npm:@supabase/supabase-js@2';

declare const Deno: {
  serve: (handler: (req: Request) => Promise<Response> | Response) => void;
  env: { get: (key: string) => string | undefined };
};

const corsHeaders = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' };
const json = (body: Record<string, unknown>, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Cache-Control': 'no-store', 'Content-Type': 'application/json' } });

async function keyedHash(value: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(value));
  return Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function createGrant(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
  const body = await req.json().catch(() => ({}));
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  const code = typeof body?.code === 'string' ? body.code : '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !/^\d{6}$/.test(code)) return json({ error: 'Enter a valid email address and 6-digit code.' }, 400);

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SERVICE_ROLE_KEY');
  const otpSecret = Deno.env.get('PASSWORD_RESET_OTP_SECRET');
  if (!supabaseUrl || !serviceRoleKey || !otpSecret) return json({ error: 'Password reset is temporarily unavailable. Please try again later.' }, 503);

  const grant = createGrant();
  const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
  const [emailHash, codeHash, grantHash] = await Promise.all([
    keyedHash(`email:${email}`, otpSecret),
    keyedHash(`otp:${email}:${code}`, otpSecret),
    keyedHash(`grant:${email}:${grant}`, otpSecret),
  ]);
  const { data: verified, error } = await admin.rpc('verify_password_reset_challenge', { p_email_hash: emailHash, p_code_hash: codeHash, p_grant_hash: grantHash });
  if (error) {
    console.error('[verify-password-reset-otp] Challenge verification failed:', error.message);
    return json({ error: 'We could not verify that code. Please request a new one.' }, 503);
  }
  if (!verified) return json({ error: 'That code is invalid or has expired. Please request a new one.' }, 400);
  return json({ grant });
});
