/**
 * Notifications hooks — React wrappers over notifications.service.ts.
 *
 * useRegisterPushToken: call once when a session is confirmed.
 *   Internally memoises the token in state so it can be passed to
 *   unregisterPushToken on sign-out.
 */
import { useEffect, useState } from 'react';
import { registerPushToken, unregisterPushToken } from './notifications.service';

// ── Hook ──────────────────────────────────────────────────────────────────────

/**
 * Registers an Expo push token for the given userId.
 *
 * - Sets up the Android notification channel on first mount.
 * - Attempts token registration whenever userId is truthy.
 * - Gracefully no-ops in Expo Go (see notifications.service for details).
 * - Returns the registered token (or null) for use in unregistration on sign-out.
 *
 * Usage:
 *   const { token } = useRegisterPushToken(user?.id ?? '');
 */
export function useRegisterPushToken(userId: string) {
  const [token, setToken] = useState<string | null>(null);

  useEffect(() => {
    if (!userId) return;

    let cancelled = false;
    let registeredToken: string | null = null;

    void (async () => {
      const nextToken = await registerPushToken(userId);
      if (cancelled) {
        // The account changed while registration was in flight. Do not leave a
        // device token associated with the account that just signed out.
        if (nextToken) await unregisterPushToken(userId, nextToken);
        return;
      }

      registeredToken = nextToken;
      setToken(nextToken);
    })();

    return () => {
      cancelled = true;
      if (registeredToken) {
        void unregisterPushToken(userId, registeredToken);
        registeredToken = null;
      }
      setToken(null);
    };
  }, [userId]);

  /**
   * Call this on sign-out to clean up the token from the database.
   */
  const unregister = async () => {
    if (token && userId) {
      await unregisterPushToken(userId, token);
      setToken(null);
    }
  };

  return { token, unregister };
}
