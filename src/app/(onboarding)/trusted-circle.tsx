import React from 'react';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FeatureWalkthrough } from '@/components/onboarding/FeatureWalkthrough';
import { colors } from '@/theme/tokens';

export default function TrustedCircleScreen() {
  const continueToCaregiverSetup = () => router.push('/(onboarding)/caregiver');

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.grey[50] }} edges={['top', 'bottom']}>
      <FeatureWalkthrough
        step="trusted-circle"
        onBack={() => router.back()}
        onNext={continueToCaregiverSetup}
        onSkip={continueToCaregiverSetup}
      />
    </SafeAreaView>
  );
}
