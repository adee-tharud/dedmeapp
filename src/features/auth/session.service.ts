/**
 * Session Lifecycle Service — manages the 30-day (1-month) session window
 * in Expo SecureStore (device Keychain on iOS / Keystore on Android).
 *
 * Supabase Security Guide §4 & §5:
 * - Sensitive session metadata lives in SecureStore, never plain AsyncStorage.
 * - All session business logic is encapsulated under src/features/auth/.
 */
import * as SecureStore from 'expo-secure-store';

const SESSION_CREATED_AT_KEY = 'deadme_session_created_at';

/**
 * 30 days in milliseconds (1 month):
 * 30 days * 24 hours * 60 minutes * 60 seconds * 1000 ms = 2,592,000,000 ms.
 */
export const ONE_MONTH_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * Persists the timestamp when an authenticated session is established.
 */
export async function recordSessionStart(timestamp: number = Date.now()): Promise<void> {
  try {
    await SecureStore.setItemAsync(SESSION_CREATED_AT_KEY, timestamp.toString());
  } catch (error) {
    console.error('[SessionService] Failed to record session start:', error);
  }
}

/**
 * Reads the session start timestamp from SecureStore.
 * Returns null if no timestamp has been saved yet.
 */
export async function getSessionStartTime(): Promise<number | null> {
  try {
    const raw = await SecureStore.getItemAsync(SESSION_CREATED_AT_KEY);
    if (!raw) return null;
    const parsed = parseInt(raw, 10);
    return Number.isFinite(parsed) ? parsed : null;
  } catch (error) {
    console.error('[SessionService] Failed to read session start time:', error);
    return null;
  }
}

/**
 * Evaluates whether the current session has exceeded the 30-day (1-month) limit.
 *
 * If no timestamp exists yet (e.g. an existing session before this feature was introduced),
 * returns false and allows the caller to initialize the timestamp.
 */
export async function isSessionExpired(maxDurationMs: number = ONE_MONTH_MS): Promise<boolean> {
  const startTime = await getSessionStartTime();
  if (startTime === null) {
    return false;
  }

  const elapsed = Date.now() - startTime;
  // If the clock was corrupted or skewed negatively by more than 1 day, treat as invalid
  if (elapsed < -86400000) {
    return true;
  }

  return elapsed > maxDurationMs;
}

/**
 * Removes the session timestamp from SecureStore.
 * Called when a session is explicitly terminated via sign-out or expired.
 */
export async function clearSessionMetadata(): Promise<void> {
  try {
    await SecureStore.deleteItemAsync(SESSION_CREATED_AT_KEY);
  } catch (error) {
    console.error('[SessionService] Failed to clear session metadata:', error);
  }
}

const HAS_REGISTERED_KEY = 'deadme_has_registered';
const LAST_USER_ROLE_KEY = 'deadme_last_user_role';
const PENDING_SIGNUP_KEY = 'deadme_pending_signup_v1';
const PENDING_PASSWORD_RESET_KEY = 'deadme_pending_password_reset_v1';
const EMAIL_OTP_TTL_MS = 60 * 60 * 1000;
const PASSWORD_RESET_GRANT_TTL_MS = 10 * 60 * 1000;

interface PendingSignup {
  email: string;
  userId: string;
  requestedAt: number;
}

interface PendingPasswordReset {
  email: string;
  grant: string;
  verifiedAt: number;
}

/**
 * Records only the non-secret context needed to resume an interrupted signup.
 * Passwords and OTPs are never persisted on the device.
 */
export async function savePendingSignup(email: string, userId: string): Promise<void> {
  try {
    const pendingSignup: PendingSignup = {
      email: email.trim().toLowerCase(),
      userId,
      requestedAt: Date.now(),
    };
    await SecureStore.setItemAsync(PENDING_SIGNUP_KEY, JSON.stringify(pendingSignup));
  } catch (error) {
    console.error('[SessionService] Failed to save pending signup:', error);
  }
}

/**
 * Returns a valid pending signup for this email, if one exists. Invalid and
 * expired records are removed so they cannot affect a later registration.
 */
export async function getPendingSignup(email: string): Promise<PendingSignup | null> {
  try {
    const raw = await SecureStore.getItemAsync(PENDING_SIGNUP_KEY);
    if (!raw) return null;

    const parsed = JSON.parse(raw) as Partial<PendingSignup>;
    const normalizedEmail = email.trim().toLowerCase();
    const age = typeof parsed.requestedAt === 'number' ? Date.now() - parsed.requestedAt : NaN;
    if (
      parsed.email === normalizedEmail &&
      typeof parsed.userId === 'string' &&
      typeof parsed.requestedAt === 'number' &&
      age >= 0 &&
      age < EMAIL_OTP_TTL_MS
    ) {
      return {
        email: parsed.email,
        userId: parsed.userId,
        requestedAt: parsed.requestedAt,
      };
    }

    await SecureStore.deleteItemAsync(PENDING_SIGNUP_KEY);
    return null;
  } catch (error) {
    console.error('[SessionService] Failed to read pending signup:', error);
    return null;
  }
}

/** Removes the saved signup context after successful verification. */
export async function clearPendingSignup(): Promise<void> {
  try {
    await SecureStore.deleteItemAsync(PENDING_SIGNUP_KEY);
  } catch (error) {
    console.error('[SessionService] Failed to clear pending signup:', error);
  }
}

/**
 * Stores only the opaque, short-lived reset grant after the server verifies an
 * OTP. The OTP and the new password are never written to device storage.
 */
export async function savePendingPasswordReset(email: string, grant: string): Promise<void> {
  try {
    const pendingReset: PendingPasswordReset = {
      email: email.trim().toLowerCase(),
      grant,
      verifiedAt: Date.now(),
    };
    await SecureStore.setItemAsync(PENDING_PASSWORD_RESET_KEY, JSON.stringify(pendingReset));
  } catch (error) {
    console.error('[SessionService] Failed to save password reset context:', error);
  }
}

/** Returns a reset grant only for the matching email and its 10-minute lifetime. */
export async function getPendingPasswordReset(email: string): Promise<PendingPasswordReset | null> {
  try {
    const raw = await SecureStore.getItemAsync(PENDING_PASSWORD_RESET_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingPasswordReset>;
    const age = typeof parsed.verifiedAt === 'number' ? Date.now() - parsed.verifiedAt : NaN;
    const normalizedEmail = email.trim().toLowerCase();
    if (
      parsed.email === normalizedEmail &&
      typeof parsed.grant === 'string' && /^[a-f\d]{64}$/i.test(parsed.grant) &&
      Number.isFinite(age) && age >= 0 && age < PASSWORD_RESET_GRANT_TTL_MS
    ) {
      return { email: parsed.email, grant: parsed.grant, verifiedAt: parsed.verifiedAt! };
    }
    await SecureStore.deleteItemAsync(PENDING_PASSWORD_RESET_KEY);
    return null;
  } catch (error) {
    console.error('[SessionService] Failed to read password reset context:', error);
    return null;
  }
}

export async function clearPendingPasswordReset(): Promise<void> {
  try {
    await SecureStore.deleteItemAsync(PENDING_PASSWORD_RESET_KEY);
  } catch (error) {
    console.error('[SessionService] Failed to clear password reset context:', error);
  }
}

/**
 * Persists whether the user has previously completed registration / account setup
 * on this device. When true, unauthenticated app boots route to Sign-In instead of Welcome.
 */
export async function setHasRegistered(registered = true): Promise<void> {
  try {
    if (registered) {
      await SecureStore.setItemAsync(HAS_REGISTERED_KEY, 'true');
    } else {
      await SecureStore.deleteItemAsync(HAS_REGISTERED_KEY);
    }
  } catch (error) {
    console.error('[SessionService] Failed to set registration status:', error);
  }
}

/**
 * Reads whether this device has a registered account.
 */
export async function getHasRegistered(): Promise<boolean> {
  try {
    const value = await SecureStore.getItemAsync(HAS_REGISTERED_KEY);
    return value === 'true';
  } catch (error) {
    console.error('[SessionService] Failed to read registration status:', error);
    return false;
  }
}

/**
 * Persists the user's primary role ('caregiver' or 'user') so cold-boot routing can
 * navigate directly to the appropriate screen without an intermediate redirect.
 */
export async function setLastUserRole(role: 'caregiver' | 'user'): Promise<void> {
  try {
    await SecureStore.setItemAsync(LAST_USER_ROLE_KEY, role);
  } catch (error) {
    console.error('[SessionService] Failed to set last user role:', error);
  }
}

/**
 * Reads the cached user role.
 */
export async function getLastUserRole(): Promise<'caregiver' | 'user' | null> {
  try {
    const role = await SecureStore.getItemAsync(LAST_USER_ROLE_KEY);
    return role === 'caregiver' || role === 'user' ? role : null;
  } catch (error) {
    console.error('[SessionService] Failed to get last user role:', error);
    return null;
  }
}

