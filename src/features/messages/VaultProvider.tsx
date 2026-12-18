import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { useSegments } from 'expo-router';
import { useAuth } from '@/features/auth/AuthContext';
import { lockVault, useVaultStore } from './vault.service';

export function isVaultRoute(segments: readonly string[]) {
  return segments[0] === 'message' || (segments[0] === '(tabs)' && segments[1] === 'messages');
}

export function VaultProvider({ children }: { children: ReactNode }) {
  const { user, userRole, onboardingStatus } = useAuth();
  const segments: readonly string[] = useSegments();
  const inVault = isVaultRoute(segments);
  const inPinSettings = segments[0] === 'settings' && segments[1] === 'vault-pin';
  const allowed = userRole === 'user' && onboardingStatus === 'complete' ? user?.id : undefined;
  const previous = useRef({ inVault, inPinSettings, allowed });
  const grant = useVaultStore(state => state.grant);

  useLayoutEffect(() => {
    const before = previous.current;
    if (before.allowed !== allowed || (before.inVault && !inVault) || (before.inPinSettings && !inPinSettings)) lockVault();
    previous.current = { inVault, inPinSettings, allowed };
  }, [allowed, inVault, inPinSettings]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state !== 'active') lockVault();
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (!grant) return;
    const timer = setTimeout(() => { if (useVaultStore.getState().grant === grant) lockVault(); }, Math.max(0, grant.expiresAt - Date.now()));
    return () => clearTimeout(timer);
  }, [grant]);

  return children;
}
