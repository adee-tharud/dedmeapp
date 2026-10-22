// Applies a new password after an OTP-derived reset grant is claimed once.
// Deploy with: npx supabase functions deploy complete-password-reset --no-verify-jwt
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

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
  const body = await req.json().catch(() => ({}));
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  const grant = typeof body?.grant === 'string' ? body.grant : '';
  const password = typeof body?.password === 'string' ? body.password : '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !/^[a-f\d]{64}$/i.test(grant) || password.length < 8 || password.length > 72) return json({ error: 'The reset session or password is invalid.' }, 400);

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SERVICE_ROLE_KEY');
  const otpSecret = Deno.env.get('PASSWORD_RESET_OTP_SECRET');
  if (!supabaseUrl || !serviceRoleKey || !otpSecret) return json({ error: 'Password reset is temporarily unavailable. Please try again later.' }, 503);

  const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
  const [emailHash, grantHash] = await Promise.all([keyedHash(`email:${email}`, otpSecret), keyedHash(`grant:${email}:${grant}`, otpSecret)]);
  const { data: userId, error: claimError } = await admin.rpc('claim_password_reset_challenge', { p_email_hash: emailHash, p_grant_hash: grantHash });
  if (claimError || !userId) return json({ error: 'This password-reset session is invalid or has expired. Please start again.' }, 400);

  const { error: updateError } = await admin.auth.admin.updateUserById(userId, { password });
  if (updateError) {
    console.error('[complete-password-reset] Auth password update failed:', updateError.message);
    return json({ error: 'We could not reset your password. Please contact support.' }, 503);
  }
  return json({ message: 'Your password has been reset.' });
});
