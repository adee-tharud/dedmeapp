import type { ReactNode } from 'react';
import { View } from 'react-native';
import { router, useSegments } from 'expo-router';
import { useAuth } from '@/features/auth/AuthContext';
import { useVaultStore } from '@/features/messages/vault.service';
import { colors } from '@/theme/tokens';
import { VaultPinModal } from './VaultPinModal';

export function VaultGate({ children, route }: { children: ReactNode; route: 'list' | 'detail' | 'composer' }) {
  const { user, userRole, onboardingStatus, isLoading } = useAuth();
  const { grant, generation } = useVaultStore();
  const segments: readonly string[] = useSegments();
  const active = route === 'list' ? segments[0] === '(tabs)' && segments[1] === 'messages'
    : route === 'composer' ? segments[0] === 'message' && segments[1] === 'new'
    : segments[0] === 'message' && segments[1] === '[id]';
  if (!isLoading && userRole === 'user' && onboardingStatus === 'complete' && user && grant?.userId === user.id) return children;
  if (!active || isLoading || userRole !== 'user' || onboardingStatus !== 'complete' || !user) return <View style={{ flex: 1, backgroundColor: colors.sky.bg }} />;
  return <VaultPinModal key={`${user.id}-${generation}`} userId={user.id}
    onCancel={() => router.replace('/(tabs)')}
    // An interrupted composer has cleared its private unsaved draft. Return to
    // the list so saved drafts can be reopened and a new draft starts cleanly.
    onUnlocked={route === 'composer' ? () => router.replace('/(tabs)/messages') : undefined} />;
}
