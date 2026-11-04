import React from 'react';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FeatureWalkthrough } from '@/components/onboarding/FeatureWalkthrough';
import { colors } from '@/theme/tokens';

export default function VaultIntroScreen() {
  const beginMessage = () => router.push('/message/new/step-1');

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.grey[50] }} edges={['top', 'bottom']}>
      <FeatureWalkthrough
        step="secure-vault"
        onBack={() => router.back()}
        onNext={beginMessage}
        onSkip={beginMessage}
      />
    </SafeAreaView>
  );
}
