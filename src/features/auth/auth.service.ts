/**
 * Auth API functions — all Supabase auth calls live here, never directly
 * in component JSX-adjacent code (Security Guide §5).
 *
 * Each function surfaces the real Supabase error to the caller (§4):
 * never navigate forward on failure or swallow the error silently.
 */
import { supabase } from '@/lib/supabase';
import type {
  PasswordResetInput,
  PasswordResetRequestInput,
  SignUpInput,
  SignInInput,
  VerifyOtpInput,
} from './auth.schema';
import {
  clearPendingSignup,
  clearSessionMetadata,
  getPendingSignup,
  recordSessionStart,
  savePendingSignup,
  clearPendingPasswordReset,
  getPendingPasswordReset,
  savePendingPasswordReset,
  savePasswordResetChallenge,
  getPasswordResetChallenge,
  clearDeletedAccountStorage,
} from './session.service';
import { signOutWithPushHandoff } from '@/features/notifications';
import { useDraftStore } from '@/features/messages/messages.draft.store';
import { queryClient } from '@/lib/queryClient';
import { updateProfile } from './profile.service';

/**
 * Sign up a new user with email + password.
 * On success, Supabase sends a 6-digit OTP to the email address.
 * The caller should navigate to the verify-otp screen to complete verification.
 *
 * Returns the user (without a session — session is granted after OTP is verified).
 * Throws an AuthError on failure so the calling component can display it.
 */
export async function signUp({ name, email, password, captchaToken }: SignUpInput & { captchaToken?: string }) {
  const trimmedName = name.trim();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      ...(captchaToken && { captchaToken }),
      // No emailRedirectTo — OTP flow does not use deep links
      data: {
        name: trimmedName,
      },
    },
  });
  if (error) throw error;

  // Retain only enough non-secret context to resume this confirmation later.
  // This avoids rotating the existing OTP when the user returns to sign-up.
  if (data.user?.id && !data.session) {
    await savePendingSignup({ email, userId: data.user.id, requestedAt: Date.now() })
      .catch(() => console.warn('[Auth] Could not save signup progress on this device.'));
  }

  // Best-effort immediate write to profiles table if user is available
  if (data?.user?.id) {
    try {
      await supabase
        .from('profiles')
        .update({ name: trimmedName })
        .eq('id', data.user.id);
    } catch {
      // Handled by handle_new_user database trigger fallback
    }
  }

  return data;
}

/**
 * Sign in an existing user with email + password.
 * Throws the real Supabase AuthError on failure (e.g. "Invalid login
 * credentials") so the UI can surface it — never silently succeed.
 *
 * Upon successful sign-in, begins a fresh 30-day session tracking window.
 */
export async function signIn({ email, password, captchaToken }: SignInInput & { captchaToken?: string }) {
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
    ...(captchaToken && { options: { captchaToken } }),
  });
  if (error) throw error;
  if (data?.session) {
    await recordSessionStart();
  }
  return data;
}

/**
 * Sign out the current user and clear their session and 30-day metadata from SecureStore.
 */
export async function signOut(scope: 'local' | 'global' = 'global') {
  const { data } = await supabase.auth.getSession();
  useDraftStore.getState().bindToUser(null);
  await queryClient.cancelQueries();
  queryClient.clear();
  const pushReleased = await signOutWithPushHandoff(data.session?.user.id, async () => {
    await Promise.allSettled([clearSessionMetadata(), clearPendingPasswordReset()]);
    const { error } = await supabase.auth.signOut({ scope });
    if (error) throw error;
  });
  return { pushReleased };
}

/**
 * Verify a 6-digit OTP code that Supabase sent to the user's email.
 * On success, Supabase establishes a full session for the user and records the session start.
 *
 * type = 'signup'   → verifying a new sign-up
 * type = 'email'    → verifying an email change
 * type = 'magiclink'→ verifying a passwordless sign-in
 * type = 'recovery' → verifying a password reset
 */
export async function verifyOtp({ email, token, type }: VerifyOtpInput) {
  const { data, error } = await supabase.auth.verifyOtp({
    email,
    token,
    type,
  });
  if (error) throw error;
  if (data?.session) {
    await recordSessionStart();
  }
  if (type === 'signup' && data.session) {
    // Keep a name edit across the verification handoff so onboarding can
    // retry saving it using the authenticated session.
    try {
      const pending = await getPendingSignup(email);
      if (pending && pending.userId === data.session.user.id && !pending.editedName) {
        await clearPendingSignup(pending);
      }
    } catch {
      console.warn('[Auth] Could not clear completed signup progress.');
    }
  }
  return data;
}

/**
 * Resend the OTP (or confirmation email) to the given address.
 * Should only be callable after the client-side cooldown (60 s) to avoid
 * flooding; Supabase also applies its own server-side rate limit.
 */
export async function resendOtp(email: string, captchaToken?: string) {
  const { error } = await supabase.auth.resend({
    type: 'signup',
    email,
    ...(captchaToken && { options: { captchaToken } }),
  });
  if (error) throw error;

  const requestedAt = Date.now();
  try {
    const pendingSignup = await getPendingSignup(email);
    if (pendingSignup) await savePendingSignup({ ...pendingSignup, requestedAt });
  } catch {
    console.warn('[Auth] Could not save the resend time on this device.');
  }
  return requestedAt;
}

/** Applies a resumed signup's name edit only to its verified account. */
export async function finishPendingSignup(userId: string, email: string): Promise<void> {
  const pending = await getPendingSignup(email);
  if (!pending || pending.userId !== userId) return;

  if (pending.editedName) {
    const user = await getAuthUser();
    if (user?.id !== userId || !user.email_confirmed_at || user.email?.trim().toLowerCase() !== pending.email) {
      throw new Error('Please sign in to the account you verified.');
    }
    if (user.user_metadata.name !== pending.editedName) {
      const { data, error } = await supabase.auth.updateUser({ data: { name: pending.editedName } });
      if (error) throw error;
      if (data.user?.id !== userId) throw new Error('Your account changed. Please sign in again.');
    }
    await updateProfile(userId, { name: pending.editedName });
  }
  await clearPendingSignup(pending);
}

async function getFunctionErrorMessage(error: unknown, fallback: string): Promise<string> {
  const context = (error as { context?: { json?: () => Promise<unknown> } } | null)?.context;
  if (context?.json) {
    try {
      const body = await context.json() as { error?: unknown };
      if (typeof body.error === 'string') return body.error;
    } catch {
      // Fall through to the safe generic error below.
    }
  }
  return fallback;
}

/** Starts the server-owned email OTP password-reset flow. */
export async function requestPasswordReset({ email, captchaToken }: PasswordResetRequestInput & { captchaToken?: string }): Promise<void> {
  if (!captchaToken) throw new Error('Security check is unavailable. Please try again later.');
  const { data, error } = await supabase.functions.invoke('request-password-reset', {
    body: { email: email.trim().toLowerCase(), captchaToken },
  });
  if (error) throw new Error(await getFunctionErrorMessage(error, 'Could not start password reset. Please try again.'));
  if (typeof data?.challenge !== 'string' || !/^[a-f\d]{64}$/.test(data.challenge)) throw new Error('Could not start password reset. Please try again.');
  await savePasswordResetChallenge(email, data.challenge);
}

/**
 * Validates an OTP on the server. On success only a short-lived, opaque reset
 * grant is kept in SecureStore; the OTP itself is never persisted.
 */
export async function verifyPasswordResetOtp(email: string, code: string): Promise<void> {
  const challenge = await getPasswordResetChallenge(email);
  if (!challenge) throw new Error('Your reset attempt has expired. Please request a new code.');
  const { data, error } = await supabase.functions.invoke('verify-password-reset-otp', {
    body: { email: email.trim().toLowerCase(), challenge, code },
  });
  if (error) throw new Error(await getFunctionErrorMessage(error, 'Could not verify that code. Please try again.'));
  const grant = (data as { grant?: unknown } | null)?.grant;
  if (typeof grant !== 'string' || !/^[a-f\d]{64}$/i.test(grant)) {
    throw new Error('Could not verify that code. Please request a new one.');
  }
  await savePendingPasswordReset(email, challenge, grant);
}

/** Completes a verified password reset and invalidates the stored reset grant. */
export async function completePasswordReset({ password }: PasswordResetInput, email: string): Promise<void> {
  const pendingReset = await getPendingPasswordReset(email);
  if (!pendingReset) throw new Error('Your password-reset session has expired. Please start again.');

  const { error } = await supabase.functions.invoke('complete-password-reset', {
    body: { email: pendingReset.email, challenge: pendingReset.challenge, grant: pendingReset.grant, password },
  });
  if (error) throw new Error(await getFunctionErrorMessage(error, 'Could not reset your password. Please try again.'));
  await clearPendingPasswordReset();
}

/**
 * Get the currently authenticated user from the verified session.
 * Prefer this over getSession().user — getUser() re-validates the token
 * against Supabase's servers (Security Guide §6).
 */
export async function getAuthUser() {
  const { data, error } = await supabase.auth.getUser();
  if (error) throw error;
  return data.user;
}

/** Permanently deletes only the server-verified current account after fresh reauthentication. */
export async function deleteAccount(password: string, unfinishedAccountId?: string, captchaToken?: string): Promise<{ localCleanupComplete: boolean }> {
  const user = await getAuthUser();
  if (!user) throw new Error('Please sign in again.');
  if (unfinishedAccountId && user.id !== unfinishedAccountId) {
    throw new Error('The signed-in account changed. Please try again.');
  }
  const { data, error } = await supabase.functions.invoke('delete-account', {
    // Older deployments only accept POST for full account deletion.
    method: unfinishedAccountId ? 'DELETE' : 'POST',
    body: { password, ...(unfinishedAccountId && { unfinishedAccountId }), ...(captchaToken && { captchaToken }) },
  });
  if (error) throw new Error(await getFunctionErrorMessage(error, 'Could not delete your account. Please try again.'));
  if (data?.deleted !== true) throw new Error('Account deletion was not confirmed. Please try again.');
  useDraftStore.getState().bindToUser(null);
  await queryClient.cancelQueries();
  queryClient.clear();
  const cleanup = await Promise.allSettled([
    clearDeletedAccountStorage(user.id),
    supabase.auth.signOut({ scope: 'local' }).then(({ error: signOutError }) => { if (signOutError) throw signOutError; }),
  ]);
  return { localCleanupComplete: cleanup.every(r => r.status === 'fulfilled') };
}
