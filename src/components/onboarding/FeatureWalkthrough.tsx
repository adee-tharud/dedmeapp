import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Path, type SvgProps } from 'react-native-svg';
import OneTapHero from '../../../assets/screenphotoone.svg';
import SilentProtectionHero from '../../../assets/screenphototwo.svg';
import GentleGraceHero from '../../../assets/screenphotothree.svg';
import TrustedCircleHero from '../../../assets/screenphotofour.svg';
import SecureVaultHero from '../../../assets/screenphotofive.svg';
import { BackButton } from '@/components/common';
import { Button } from '@/components/ui/Button';
import { colors, fontSizes, fontWeights, radii, spacing } from '@/theme/tokens';

export type FeatureWalkthroughStep = 'one-tap' | 'silent-protection' | 'gentle-grace' | 'trusted-circle' | 'secure-vault';

type FeatureWalkthroughProps = {
  step: FeatureWalkthroughStep;
  onNext: () => void;
} & ({
  variant?: 'onboarding';
  onBack: () => void;
  onSkip: () => void;
} | {
  variant: 'in-app';
  onBack?: never;
  onSkip?: never;
});

const STORIES: Record<FeatureWalkthroughStep, {
  Hero: React.ComponentType<SvgProps>;
  eyebrow: string;
  title: string;
  description: string;
  footer: string;
  nextLabel: string;
}> = {
  'one-tap': {
    Hero: OneTapHero,
    eyebrow: 'ONE TAP A DAY',
    title: 'A small tap.\nThen, on with your day.',
    description: 'Open pear tap and tap “I’m okay.” That’s your daily check-in, done in a moment, at a time that works for you.',
    footer: 'You choose your daily check-in time.',
    nextLabel: 'Next',
  },
  'silent-protection': {
    Hero: SilentProtectionHero,
    eyebrow: 'SILENT PROTECTION',
    title: 'Quiet by default.\nPrivate by design.',
    description: 'When you check in, pear tap stays quiet. No routine alerts or check-in messages are sent to your circle. Your day is yours.',
    footer: 'Reassurance doesn’t have to interrupt.',
    nextLabel: 'Next',
  },
  'gentle-grace': {
    Hero: GentleGraceHero,
    eyebrow: 'SMART ESCALATION',
    title: 'A little extra time.\nA gentle nudge.',
    description: 'Miss your scheduled check-in? A gentle grace period begins, with friendly reminders and time to respond before anyone is alerted.',
    footer: 'A missed check-in is not an immediate alert.',
    nextLabel: 'Continue',
  },
  'trusted-circle': {
    Hero: TrustedCircleHero,
    eyebrow: 'TRUSTED CIRCLE ALERT',
    title: 'Your people,\nonly when needed.',
    description: 'If your grace period ends with no response, pear tap alerts the loved ones or caregivers you choose, so they can reach out and help.',
    footer: 'You decide who’s in your trusted circle.',
    nextLabel: 'Next',
  },
  'secure-vault': {
    Hero: SecureVaultHero,
    eyebrow: 'SECURE VAULT DELIVERY',
    title: 'Private notes.\nShared with purpose.',
    description: 'Your vault is end-to-end encrypted on your device. Notes and vital information go to chosen recipients only if the full escalation plan triggers.',
    footer: 'pear tap doesn’t replace emergency services. In an emergency, call your local emergency number.',
    nextLabel: 'Get started',
  },
};

function PearMark() {
  return (
    <Svg width={23} height={23} viewBox="0 0 25 25" fill="none">
      <Path
        d="M12.5 5.41598C7.95455 5.41598 6.81818 7.97042 5.68182 10.5249C4.54545 13.0793 0 14.7823 0 18.1882C0 22.4456 5.68182 25 12.5 25C19.3182 25 25 22.4456 25 18.1882C25 14.7823 20.4545 13.0793 19.3182 10.5249C18.1818 7.97042 17.0455 5.41598 12.5 5.41598ZM13.6364 3.71303C13.6364 0.307111 18.1818 -0.544368 22.7273 0.307111C21.5909 3.71303 18.1818 5.41598 13.6364 3.71303Z"
        fill={colors.brand[600]}
      />
    </Svg>
  );
}

export function FeatureWalkthrough({ step, variant = 'onboarding', onBack, onNext, onSkip }: FeatureWalkthroughProps) {
  const story = STORIES[step];
  const stepIndex = Object.keys(STORIES).indexOf(step);
  const isOnboarding = variant === 'onboarding';
  const Hero = story.Hero;

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        {isOnboarding && onBack && <BackButton onPress={onBack} style={styles.backButton} />}
        <View style={styles.brand} accessibilityLabel="pear tap">
          <PearMark />
          <Text style={styles.brandText}>pear tap</Text>
        </View>
        {isOnboarding && (
          <TouchableOpacity onPress={onSkip} style={styles.skipButton} accessibilityRole="button" accessibilityLabel="Skip introduction">
            <Text style={styles.skipText}>Skip</Text>
          </TouchableOpacity>
        )}
      </View>

      <View style={styles.heroFrame}>
        <Hero width="100%" height="100%" />
      </View>

      <View style={styles.copy}>
        <Text style={styles.eyebrow}>
          {isOnboarding && `${String(stepIndex + 1).padStart(2, '0')} / 05   ·   `}
          {story.eyebrow}
        </Text>
        <Text style={styles.title}>{story.title}</Text>
        <Text style={styles.description}>{story.description}</Text>
      </View>

      <View style={styles.bottomContent}>
        {isOnboarding && (
          <View style={styles.progress} accessibilityLabel={`Step ${stepIndex + 1} of 5`}>
            {Object.keys(STORIES).map((key, index) => (
              <View key={key} style={[styles.progressDot, index === stepIndex && styles.progressDotActive]} />
            ))}
          </View>
        )}
        <Button
          label={isOnboarding ? story.nextLabel : 'Write a message'}
          onPress={onNext}
          rightIcon={<Ionicons name="arrow-forward" size={20} color={colors.white} />}
          style={styles.nextButton}
        />
        <Text style={styles.footer}>{story.footer}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: spacing[5], backgroundColor: colors.grey[50] },
  header: { height: 64, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  backButton: { width: 72 },
  brand: { position: 'absolute', left: 0, right: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing[1] },
  brandText: { fontSize: fontSizes.xl, fontWeight: fontWeights.medium, color: colors.brand[900] },
  skipButton: { minWidth: 44, minHeight: 44, alignItems: 'flex-end', justifyContent: 'center' },
  skipText: { fontSize: fontSizes.sm, color: colors.grey[500] },
  heroFrame: { width: '100%', aspectRatio: 390 / 326, alignItems: 'center', justifyContent: 'center' },
  copy: { flex: 1, paddingTop: spacing[5], gap: spacing[3] },
  eyebrow: { fontSize: 10, fontWeight: fontWeights.extrabold, letterSpacing: 1, color: colors.brand[600] },
  title: { fontSize: fontSizes['3xl'], lineHeight: 37, fontWeight: fontWeights.extrabold, letterSpacing: -0.6, color: colors.brand[900] },
  description: { fontSize: fontSizes.md, lineHeight: 23, color: colors.grey[500] },
  bottomContent: { gap: spacing[3], paddingBottom: spacing[2] },
  progress: { flexDirection: 'row', alignSelf: 'center', alignItems: 'center', gap: 5 },
  progressDot: { width: 7, height: 7, borderRadius: radii.full, backgroundColor: colors.brand[200] },
  progressDotActive: { width: 25, backgroundColor: colors.brand[600] },
  nextButton: { width: '100%', borderRadius: radii.lg },
  footer: { minHeight: 28, paddingHorizontal: spacing[2], fontSize: fontSizes.xs, lineHeight: 16, textAlign: 'center', color: colors.grey[500] },
});
