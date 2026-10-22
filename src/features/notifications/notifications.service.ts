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
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { supabase } from '@/lib/supabase';
import { colors } from '@/theme/tokens';

const PUSH_TOKEN_REGISTRATION_KEY = 'deadme_push_token_registration_v1';

interface StoredPushTokenRegistration {
  userId: string;
  token: string;
}

async function savePushTokenRegistration(userId: string, token: string): Promise<void> {
  await SecureStore.setItemAsync(
    PUSH_TOKEN_REGISTRATION_KEY,
    JSON.stringify({ userId, token } satisfies StoredPushTokenRegistration),
  );
}

async function readPushTokenRegistration(): Promise<StoredPushTokenRegistration | null> {
  const raw = await SecureStore.getItemAsync(PUSH_TOKEN_REGISTRATION_KEY);
  if (!raw) return null;

  try {
    const parsed = JSON.parse(raw) as Partial<StoredPushTokenRegistration>;
    return typeof parsed.userId === 'string' && typeof parsed.token === 'string'
      ? { userId: parsed.userId, token: parsed.token }
      : null;
  } catch {
    return null;
  }
}

async function clearPushTokenRegistration(
  expected?: StoredPushTokenRegistration,
): Promise<void> {
  const stored = await readPushTokenRegistration();
  if (!stored || !expected || (stored.userId === expected.userId && stored.token === expected.token)) {
    await SecureStore.deleteItemAsync(PUSH_TOKEN_REGISTRATION_KEY);
  }
}

// ── Push token helpers ────────────────────────────────────────────────────────

/**
 * Requests notification permissions, gets the Expo push token,
 * and upserts it into the push_tokens table.
 *
 * Returns the token string on success, null if:
 *   - Running in Expo Go (native module unavailable)
 *   - User denied notification permissions
 *   - Any unexpected error
 */
export async function registerPushToken(userId: string): Promise<string | null> {
  try {
    if (!userId || (Platform.OS !== 'ios' && Platform.OS !== 'android')) {
      return null;
    }

    // Android 13 requires a channel before requesting notification permission or
    // retrieving a push token. Await this rather than racing it in a separate effect.
    await setupAndroidNotificationChannel();

    // 1. Request permission
    const { status: existing } = await Notifications.getPermissionsAsync();
    let finalStatus = existing;

    if (existing !== 'granted') {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }

    if (finalStatus !== 'granted') {
      console.warn('[Notifications] Permission not granted — push tokens not registered.');
      return null;
    }

    // 2. Get push token (requires dev build — throws in Expo Go)
    const projectId =
      Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;

    if (!projectId) {
      throw new Error('Missing EAS project ID; refusing to register a push token.');
    }

    const tokenData = await Notifications.getExpoPushTokenAsync({ projectId });
    const token = tokenData.data;

    // 3. Determine platform
    const platform = Platform.OS === 'ios' ? 'ios' : 'android';

    // 4. The server-side RPC derives the account from the verified JWT and
    // atomically detaches this device token from any previous account.
    const { error } = await (supabase.rpc as any)('register_push_token', {
      p_token: token,
      p_platform: platform,
    });

    if (error) {
      console.error('[Notifications] Failed to save push token:', error.message);
      return null;
    }

    await savePushTokenRegistration(userId, token);
    return token;
  } catch (err) {
    // In Expo Go, getExpoPushTokenAsync throws:
    //   "ERROR: expo-notifications: getExpoPushTokenAsync: native module not available"
    // We log it and return null — the app continues normally.
    console.warn('[Notifications] Push token registration skipped:', err);
    return null;
  }
}

/**
 * Removes the push token from the database on sign-out.
 * Safe to call even if the token doesn't exist in the DB.
 */
export async function unregisterPushToken(
  userId: string,
  token: string,
): Promise<void> {
  try {
    const { error } = await supabase
      .from('push_tokens')
      .delete()
      .eq('user_id', userId)
      .eq('token', token);

    if (error) {
      console.error('[Notifications] Failed to remove push token:', error.message);
      return;
    }
    await clearPushTokenRegistration({ userId, token });
  } catch (err) {
    console.warn('[Notifications] unregisterPushToken error:', err);
  }
}

/**
 * Removes the one locally registered device token while the caller's Supabase
 * session is still valid. Used before all explicit or forced sign-outs so a
 * shared device cannot continue receiving the former user's safety alerts.
 */
export async function unregisterStoredPushToken(): Promise<void> {
  try {
    const stored = await readPushTokenRegistration();
    if (!stored) return;
    await unregisterPushToken(stored.userId, stored.token);
  } catch (err) {
    console.warn('[Notifications] Stored push-token cleanup failed:', err);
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
