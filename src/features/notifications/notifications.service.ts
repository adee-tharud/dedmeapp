/**
 * Notifications service — Expo push token registration and unregistration.
 *
 * ⚠️  Push token retrieval only works in a DEVELOPMENT BUILD or production.
 *     It is NOT supported in Expo Go. All calls are wrapped in try/catch so
 *     the app never crashes in Expo Go — it simply skips token registration
 *     and logs a warning.
 *
 * EAS Project ID: 6e64a881-fb6d-4cad-acf8-977996dc1777
 */
import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import { randomUUID } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { supabase } from '@/lib/supabase';
import { colors } from '@/theme/tokens';

const PUSH_TOKEN_REGISTRATION_KEY = 'deadme_push_token_registration_v1';

interface StoredPushTokenRegistration {
  userId: string;
  token: string;
  handoffProof?: string;
}

type RegistrationResult = 'registered' | 'handoff_required' | 'device_limit' | 'rate_limited' | 'unavailable';
let pushOperation: Promise<unknown> = Promise.resolve();
let registrationPauses = 0;
let registrationRevision = 0;

function queuePushOperation<T>(operation: () => Promise<T>): Promise<T> {
  const next = pushOperation.then(operation);
  pushOperation = next.catch(() => undefined);
  return next;
}

async function savePushTokenRegistration(registration: StoredPushTokenRegistration): Promise<void> {
  await SecureStore.setItemAsync(
    PUSH_TOKEN_REGISTRATION_KEY,
    JSON.stringify(registration),
  );
}

async function readPushTokenRegistration(): Promise<StoredPushTokenRegistration | null> {
  const raw = await SecureStore.getItemAsync(PUSH_TOKEN_REGISTRATION_KEY);
  if (!raw) return null;

  try {
    const parsed = JSON.parse(raw) as Partial<StoredPushTokenRegistration>;
    if (typeof parsed.userId !== 'string' || typeof parsed.token !== 'string') return null;
    return {
      userId: parsed.userId,
      token: parsed.token,
      handoffProof: typeof parsed.handoffProof === 'string' ? parsed.handoffProof : undefined,
    };
  } catch {
    return null;
  }
}

// ── Push token helpers ────────────────────────────────────────────────────────

/**
 * Requests permission and registers this installation for the active account.
 */
export async function registerPushToken(
  userId: string,
  isCurrent: () => boolean,
  requestPermission: boolean,
): Promise<RegistrationResult> {
  const revision = registrationRevision;
  const canRegister = () => isCurrent() && registrationPauses === 0 && revision === registrationRevision;
  try {
    const platform = Platform.OS;
    if (!canRegister() || (platform !== 'ios' && platform !== 'android')) {
      return 'unavailable';
    }

    // Android 13 requires a channel before requesting notification permission or
    // retrieving a push token. Await this rather than racing it in a separate effect.
    await setupAndroidNotificationChannel();

    // 1. Request permission
    const { status: existing } = await Notifications.getPermissionsAsync();
    let finalStatus = existing;

    if (existing !== 'granted' && requestPermission) {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }

    if (finalStatus !== 'granted') {
      console.warn('[Notifications] Permission not granted — push tokens not registered.');
      return 'unavailable';
    }

    // 2. Get push token (requires dev build — throws in Expo Go)
    const projectId =
      Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;

    if (!projectId) {
      throw new Error('Missing EAS project ID; refusing to register a push token.');
    }

    const tokenData = await Notifications.getExpoPushTokenAsync({ projectId });
    const token = tokenData.data;

    return await queuePushOperation(async () => {
      if (!canRegister()) return 'unavailable';
      const stored = await readPushTokenRegistration();
      if (!canRegister()) return 'unavailable';
      const { error } = await (supabase.rpc as any)('register_push_token', {
        p_token: token,
        p_platform: platform,
        p_expected_user_id: userId,
        p_handoff_proof: stored?.token === token ? stored.handoffProof ?? null : null,
      });
      if (error?.code === 'PT409' && error.details === 'push_device_limit_reached') return 'device_limit';
      if (error?.code === 'PT409') return 'handoff_required';
      if (error?.code === 'PT429') return 'rate_limited';
      if (error) throw error;

      await savePushTokenRegistration({ userId, token });
      return 'registered';
    });
  } catch (err) {
    // In Expo Go, getExpoPushTokenAsync throws:
    //   "ERROR: expo-notifications: getExpoPushTokenAsync: native module not available"
    // The app continues normally without push registration.
    console.warn('[Notifications] Push token registration skipped:', err);
    return 'unavailable';
  }
}

/**
 * Releases the device before invalidating its session. Persist the proof
 * first so a lost response or interrupted sign-out cannot lose it.
 */
export async function signOutWithPushHandoff(
  userId: string | undefined,
  signOut: () => Promise<void>,
): Promise<boolean> {
  registrationPauses += 1;
  registrationRevision += 1;
  let pushReleased = false;
  let restoreUser: string | undefined;
  try {
    pushReleased = await queuePushOperation(async () => {
      try {
        const stored = await readPushTokenRegistration();
        if (!stored) return true;
        if (stored.userId !== userId) return false;
        const handoffProof = stored.handoffProof ?? randomUUID();
        if (!stored.handoffProof) await savePushTokenRegistration({ ...stored, handoffProof });
        const { error } = await (supabase.rpc as any)('release_push_token', {
          p_token: stored.token,
          p_expected_user_id: userId,
          p_handoff_proof: handoffProof,
        });
        if (error) throw error;
        return true;
      } catch (error) {
        console.warn('[Notifications] Could not release this device before sign-out:', error);
        return false;
      }
    });
    await signOut();
    return pushReleased;
  } catch (error) {
    if (pushReleased) restoreUser = userId;
    throw error;
  } finally {
    registrationPauses -= 1;
    // If sign-out failed, the expected account in the RPC still protects
    // against restoring notifications under a different session.
    if (restoreUser) await registerPushToken(restoreUser, () => true, false);
  }
}

// ── Android notification channel (required for Android 8+) ───────────────────

/**
 * Set up the default Android notification channel.
 * Call once at app startup. Safe to call multiple times — Expo deduplicates.
 */
export async function setupAndroidNotificationChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync('default', {
    name: 'Check-in alerts',
    importance: Notifications.AndroidImportance.MAX,
    vibrationPattern: [0, 250, 250, 250],
    lightColor: colors.accent.notify,
  });
}
