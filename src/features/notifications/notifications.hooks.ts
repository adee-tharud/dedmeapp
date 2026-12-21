import { useEffect } from 'react';
import { Alert, AppState } from 'react-native';
import { registerPushToken } from './notifications.service';

const REGISTRATION_REFRESH_MS = 24 * 60 * 60 * 1000;
const RATE_LIMIT_RETRY_MS = 10 * 60 * 1000;

export function useRegisterPushToken(userId: string) {
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    let running = false;
    let nextAttemptAt = 0;
    let requestPermission = true;
    let explained: 'handoff_required' | 'device_limit' | 'rate_limited' | undefined;

    const attempt = async () => {
      if (cancelled || running || Date.now() < nextAttemptAt) return;
      running = true;
      try {
        const result = await registerPushToken(userId, () => !cancelled, requestPermission);
        requestPermission = false;
        if (cancelled) return;
        if (result === 'registered') {
          nextAttemptAt = Date.now() + REGISTRATION_REFRESH_MS;
          explained = undefined;
        }
        if (result === 'rate_limited') nextAttemptAt = Date.now() + RATE_LIMIT_RETRY_MS;
        if (result === 'handoff_required' && explained !== result && AppState.currentState === 'active') {
          explained = result;
          Alert.alert(
            'Device notifications are pending',
            'This device is linked to a previous account. Sign in to that account and log out while online, then sign back in here to enable alerts.',
          );
        }
        if (result === 'device_limit' && explained !== result && AppState.currentState === 'active') {
          explained = result;
          Alert.alert(
            'Device notification limit reached',
            'This account can receive notifications on five devices. Log out of an unused device to enable alerts on this one.',
          );
        }
        if (result === 'rate_limited' && explained !== result && AppState.currentState === 'active') {
          explained = result;
          Alert.alert(
            'Device notifications are pending',
            'There have been too many device registration changes. Try opening the app again later to enable alerts.',
          );
        }
      } finally {
        running = false;
      }
    };

    void attempt();
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') void attempt();
    });
    return () => {
      cancelled = true;
      subscription.remove();
    };
  }, [userId]);
}
