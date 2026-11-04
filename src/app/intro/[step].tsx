import React from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FeatureWalkthrough, type FeatureWalkthroughStep } from '@/components/onboarding/FeatureWalkthrough';
import { colors } from '@/theme/tokens';

const PRE_REGISTRATION_STEPS: FeatureWalkthroughStep[] = [
  'one-tap',
  'silent-protection',
  'gentle-grace',
];

export default function IntroStepScreen() {
  const { step } = useLocalSearchParams<{ step?: string }>();
  const currentStep = PRE_REGISTRATION_STEPS.includes(step as FeatureWalkthroughStep)
    ? step as FeatureWalkthroughStep
    : 'one-tap';
  const currentIndex = PRE_REGISTRATION_STEPS.indexOf(currentStep);

  const continueToSignUp = () => router.replace('/(auth)/');
  const goNext = () => {
    const nextStep = PRE_REGISTRATION_STEPS[currentIndex + 1];
    if (nextStep) {
      router.push(`/intro/${nextStep}`);
      return;
    }
    continueToSignUp();
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.grey[50] }} edges={['top', 'bottom']}>
      <FeatureWalkthrough
        step={currentStep}
        onBack={() => router.back()}
        onNext={goNext}
        onSkip={continueToSignUp}
      />
    </SafeAreaView>
  );
}
