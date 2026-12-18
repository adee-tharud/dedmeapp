import { router, Redirect } from 'expo-router';
import { View } from 'react-native';
import { useAuth } from '@/features/auth/AuthContext';
import { VaultPinModal } from '@/components/messages/VaultPinModal';
import { useVaultStore } from '@/features/messages/vault.service';
import { colors } from '@/theme/tokens';

export default function VaultPinSettingsScreen() {
  const { user, userRole, isLoading, onboardingStatus } = useAuth();
  const generation = useVaultStore(state => state.generation);
  if (isLoading || !user) return <View style={{ flex: 1, backgroundColor: colors.sky.bg }} />;
  if (userRole !== 'user' || onboardingStatus !== 'complete') return <Redirect href="/(tabs)/settings" />;
  return <VaultPinModal key={`${user.id}-${generation}`} userId={user.id} management onCancel={() => { if (router.canGoBack()) router.back(); else router.replace('/settings/privacy'); }} />;
}
