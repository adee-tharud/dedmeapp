import { useEffect } from 'react';
import { Alert, AppState } from 'react-native';
import { registerPushToken } from './notifications.service';

export function useRegisterPushToken(userId: string) {
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    let running = false;
    let registered = false;
    let requestPermission = true;
    let explained = false;

    const attempt = async () => {
      if (cancelled || running || registered) return;
      running = true;
      try {
        const result = await registerPushToken(userId, () => !cancelled, requestPermission);
        requestPermission = false;
        if (cancelled) return;
        registered = result === 'registered';
        if (result === 'handoff_required' && !explained && AppState.currentState === 'active') {
          explained = true;
          Alert.alert(
            'Device notifications are pending',
            'This device is linked to a previous account. Sign in to that account and log out while online, then sign back in here to enable alerts.',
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
