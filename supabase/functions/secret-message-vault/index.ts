import { createClient } from 'npm:@supabase/supabase-js@2.116.0';
import { corsHeaders, json, keyedHash, opaqueToken, readBody, validToken } from '../_shared/recovery.ts';

declare const Deno: { serve: (handler: (req: Request) => Promise<Response> | Response) => void; env: { get: (key: string) => string | undefined } };
const pinValid = (value: unknown): value is string => typeof value === 'string' && /^\d{4}$/.test(value);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const digest = async (token: string) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))), byte => byte.toString(16).padStart(2, '0')).join('');

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: { ...corsHeaders, 'Access-Control-Allow-Methods': 'POST, OPTIONS' } });
  if (req.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
  const jwt = req.headers.get('Authorization')?.match(/^Bearer (.+)$/i)?.[1];
  if (!jwt) return json({ error: 'Please sign in again.' }, 401);
  const body = await readBody(req).catch(() => ({} as Record<string, unknown>));
  const { action, pin, newPin, password, captchaToken, token } = body;
  if (typeof action !== 'string' || !['status', 'setup', 'unlock', 'change', 'reset', 'lock'].includes(action)) return json({ error: 'Invalid request.' }, 400);
  const verifiesPin = action === 'unlock' || action === 'change';
  const setsPin = action === 'setup' || action === 'reset' || action === 'change';
  const verifiesPassword = action === 'setup' || action === 'reset';
  if ((verifiesPin && !pinValid(pin)) || (setsPin && !pinValid(newPin)) || (action === 'lock' && !validToken(token))) return json({ error: 'Enter a valid four-digit PIN.' }, 400);
  if (verifiesPassword && (typeof password !== 'string' || !password || new TextEncoder().encode(password).length > 72)) return json({ error: 'Enter your current password.' }, 400);
  if (captchaToken !== undefined && (typeof captchaToken !== 'string' || !captchaToken.trim() || captchaToken.length > 2048)) return json({ error: 'Invalid security check.' }, 400);
  const url = Deno.env.get('SUPABASE_URL'), serviceKey = Deno.env.get('SERVICE_ROLE_KEY'), anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const pepper = Deno.env.get('SECRET_MESSAGE_VAULT_PEPPER');
  if (!url || !serviceKey || !anonKey || !pepper || pepper.length < 32) return json({ error: 'The vault is temporarily unavailable.' }, 503);
  try {
    const options = { auth: { persistSession: false, autoRefreshToken: false } };
    const admin = createClient(url, serviceKey, options);
    const { data: { user }, error: userError } = await admin.auth.getUser(jwt);
    const { data: claims, error: claimsError } = await admin.auth.getClaims(jwt);
    const sessionId = claims?.claims.session_id;
    if (userError || claimsError || !user?.email || claims?.claims.sub !== user.id || typeof sessionId !== 'string' || !uuid.test(sessionId)) return json({ error: 'Please sign in again.' }, 401);
    if (verifiesPassword) {
      const verifier = createClient(url, anonKey, options);
      const { data: confirmed, error } = await verifier.auth.signInWithPassword({
        email: user.email, password: password as string,
        ...(typeof captchaToken === 'string' && { options: { captchaToken } }),
      });
      if (error || confirmed.user?.id !== user.id || !confirmed.session) return json({ error: 'Your password or security check could not be verified.' }, 403);
      await verifier.auth.signOut({ scope: 'local' });
    }
    const grantToken = action === 'lock' ? token as string : opaqueToken();
    const { data, error } = await admin.rpc('secret_message_vault_action', {
      p_user_id: user.id, p_session_id: sessionId, p_action: action,
      p_pin_hash: verifiesPin ? await keyedHash(`vault-pin:${user.id}:${pin}`, pepper) : null,
      p_new_pin_hash: setsPin ? await keyedHash(`vault-pin:${user.id}:${newPin}`, pepper) : null,
      p_token_hash: await digest(grantToken),
    });
    if (error || !data) return json({ error: 'The vault is temporarily unavailable.' }, 503);
    if (data.status === 'session_invalid') return json({ error: 'Please sign in again.' }, 401);
    if (data.status === 'ok' && data.expires_at) return json({ ...data, token: grantToken });
    return json(data);
  } catch {
    return json({ error: 'The vault is temporarily unavailable.' }, 503);
  }
});
