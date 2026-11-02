import React, { useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
} from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path, Rect } from 'react-native-svg';
import { colors, fontSizes, fontWeights, radii, spacing } from '../../theme/tokens';
import { completeMemberOnboarding, useAuth } from '@/features/auth';

// ── Pear Mark icon ────────────────────────────────────────────────────────────
function PearMark({ size = 22, color = colors.brand[600] }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 25 25" fill="none">
      <Path
        d="M12.5 5.41598C7.95455 5.41598 6.81818 7.97042 5.68182 10.5249C4.54545 13.0793 0 14.7823 0 18.1882C0 22.4456 5.68182 25 12.5 25C19.3182 25 25 22.4456 25 18.1882C25 14.7823 20.4545 13.0793 19.3182 10.5249C18.1818 7.97042 17.0455 5.41598 12.5 5.41598ZM13.6364 3.71303C13.6364 0.307111 18.1818 -0.544368 22.7273 0.307111C21.5909 3.71303 18.1818 5.41598 13.6364 3.71303Z"
        fill={color}
      />
    </Svg>
  );
}

// ── Calendar icon ─────────────────────────────────────────────────────────────
function CalendarIcon({ color = colors.brand[600] }: { color?: string }) {
  return (
    <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
      <Rect x="3" y="4" width="18" height="18" rx="2" stroke={color} strokeWidth={1.6} fill="none" />
      <Path d="M16 2v4M8 2v4M3 10h18" stroke={color} strokeWidth={1.6} strokeLinecap="round" fill="none" />
    </Svg>
  );
}

// ── Step bar ──────────────────────────────────────────────────────────────────
function StepBar() {
  return (
    <View style={stepStyles.row}>
      {[0, 1, 2, 3, 4].map((i) => (
        <View key={i} style={[stepStyles.pill, stepStyles.active]} />
      ))}
    </View>
  );
}
const stepStyles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing[2] },
  pill: { height: 4, borderRadius: radii.full, width: 32 },
  active: { backgroundColor: colors.brand[600] },
});

// ── Plan definitions (keep id / name / price matching existing logic) ─────────
const PLANS = [
  {
    id: 'free',
    label: 'Free trial',
    duration: 'Two weeks',
    durationSuffix: ' free',
    price: null,
    priceUnit: null,
  },
  {
    id: 'yearly',
    label: 'Monthly',
    duration: '$4.99',
    durationSuffix: null,
    price: '$4.99',
    priceUnit: '/ month',
  },
] as const;

type PlanId = 'free' | 'yearly' | 'lifetime';

const CTA_LABELS: Record<string, string> = {
  free:     'Continue with free trial',
  yearly:   'Continue with monthly',
  lifetime: 'Continue',
};

export default function PlanScreen() {
  const [selected, setSelected] = useState<PlanId>('free');
  const [isCompleting, setIsCompleting] = useState(false);
  const [error, setError] = useState('');
  const { refreshOnboardingStatus } = useAuth();

  const handleContinue = async () => {
    setError('');
    setIsCompleting(true);
    try {
      // This RPC verifies that the member saved a caregiver before the account
      // can leave onboarding. Payment remains intentionally out of scope here.
      await completeMemberOnboarding();
      const status = await refreshOnboardingStatus();
      if (status !== 'complete') {
        throw new Error('Could not verify account setup. Please try again.');
      }
      router.replace('/(tabs)');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not complete account setup. Please try again.');
    } finally {
      setIsCompleting(false);
    }
  };

  const ctaLabel = CTA_LABELS[selected] ?? 'Continue';

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right', 'bottom']}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* ── Logo row ─────────────────────────────────────────────────── */}
        <View style={styles.logoRow}>
          <PearMark size={22} color={colors.brand[600]} />
          <Text style={styles.logoText}>pear tap</Text>
        </View>

        {/* ── Step header ──────────────────────────────────────────────── */}
        <View style={styles.stepHeader}>
          <View style={styles.stepMeta}>
            <Text style={styles.stepLabel}>
              <Text style={styles.stepNumber}>05 / 05</Text>
              {'  ·  YOUR PLAN'}
            </Text>
            <Text style={styles.stepRight}>Sign up</Text>
          </View>
          <StepBar />
        </View>

        {/* ── Heading ──────────────────────────────────────────────────── */}
        <View style={styles.headingBlock}>
          <Text style={styles.headline}>
            {'One last step.\nChoose your plan.'}
          </Text>
          <Text style={styles.subtitle}>
            Start with a free trial or choose the monthly subscription.
          </Text>
        </View>

        {/* ── Plan cards ───────────────────────────────────────────────── */}
        <View style={styles.plans}>
          {PLANS.map((plan) => {
            const isSelected = selected === plan.id;
            return (
              <TouchableOpacity
                key={plan.id}
                style={[styles.planCard, isSelected && styles.planCardSelected]}
                onPress={() => setSelected(plan.id as PlanId)}
                activeOpacity={0.85}
                accessibilityRole="radio"
                accessibilityState={{ checked: isSelected }}
                accessibilityLabel={plan.label}
              >
                {/* Top row: icon + label + radio */}
                <View style={styles.planTop}>
                  <View style={styles.planLabelRow}>
                    <CalendarIcon color={isSelected ? colors.brand[600] : colors.grey[400]} />
                    <Text style={[styles.planLabel, isSelected && styles.planLabelSelected]}>
                      {plan.label}
                    </Text>
                  </View>
                  {/* Radio button */}
                  <View style={[styles.radioOuter, isSelected && styles.radioOuterSelected]}>
                    {isSelected && <View style={styles.radioInner} />}
                  </View>
                </View>

                {/* Duration / price row */}
                <View style={styles.planPriceRow}>
                  <Text style={[styles.planDuration, isSelected && styles.planDurationSelected]}>
                    {plan.duration}
                  </Text>
                  {plan.durationSuffix && (
                    <Text style={[styles.planDurationSuffix, isSelected && styles.planDurationSuffixSelected]}>
                      {plan.durationSuffix}
                    </Text>
                  )}
                  {plan.priceUnit && (
                    <Text style={styles.planUnit}>{plan.priceUnit}</Text>
                  )}
                </View>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* ── Error ────────────────────────────────────────────────────── */}
        {error !== '' && (
          <View style={styles.errorBanner}>
            <Text style={styles.errorBannerText}>{error}</Text>
          </View>
        )}

        {/* ── Spacer ───────────────────────────────────────────────────── */}
        <View style={styles.spacer} />

        {/* ── CTA button ───────────────────────────────────────────────── */}
        <TouchableOpacity
          style={[styles.btn, isCompleting && styles.btnDisabled]}
          activeOpacity={0.88}
          onPress={handleContinue}
          disabled={isCompleting}
          accessibilityRole="button"
          accessibilityLabel={ctaLabel}
        >
          <Text style={styles.btnText}>
            {isCompleting ? 'Setting up…' : ctaLabel}
          </Text>
          {!isCompleting && <Text style={styles.btnArrow}>→</Text>}
        </TouchableOpacity>

        {/* ── Footer ───────────────────────────────────────────────────── */}
        <Text style={styles.footNote}>A little reassurance, your way.</Text>

      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.white,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: spacing[6],
    paddingTop: spacing[2],
    paddingBottom: spacing[8],
    gap: spacing[5],
  },

  // Logo
  logoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing[2],
    paddingTop: spacing[2],
  },
  logoText: {
    fontSize: fontSizes.xl,
    fontWeight: fontWeights.semibold,
    color: colors.brand[900],
    letterSpacing: -0.2,
  },

  // Step header
  stepHeader: {
    gap: spacing[2],
  },
  stepMeta: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  stepLabel: {
    fontSize: 11,
    color: colors.grey[400],
    letterSpacing: 0.4,
  },
  stepNumber: {
    fontWeight: fontWeights.bold,
    color: colors.brand[600],
  },
  stepRight: {
    fontSize: fontSizes.sm,
    color: colors.grey[400],
  },

  // Heading
  headingBlock: {
    gap: spacing[2],
  },
  headline: {
    fontSize: 30,
    fontWeight: fontWeights.extrabold,
    color: colors.brand[900],
    letterSpacing: -0.6,
    lineHeight: 38,
  },
  subtitle: {
    fontSize: fontSizes.sm,
    color: colors.grey[500],
    lineHeight: fontSizes.sm * 1.6,
  },

  // Plan cards
  plans: {
    gap: spacing[4],
  },
  planCard: {
    backgroundColor: colors.white,
    borderRadius: radii.xl,
    borderWidth: 1.5,
    borderColor: colors.grey[200],
    padding: spacing[5],
    gap: spacing[3],
  },
  planCardSelected: {
    backgroundColor: colors.brand[50],
    borderColor: colors.brand[500],
    borderWidth: 2,
  },

  // Plan top row
  planTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  planLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[2],
  },
  planLabel: {
    fontSize: fontSizes.md,
    fontWeight: fontWeights.semibold,
    color: colors.grey[500],
  },
  planLabelSelected: {
    color: colors.brand[700],
  },

  // Radio
  radioOuter: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: colors.grey[300],
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioOuterSelected: {
    borderColor: colors.brand[600],
    backgroundColor: colors.brand[600],
  },
  radioInner: {
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: colors.white,
  },

  // Price / duration
  planPriceRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: spacing[1],
  },
  planDuration: {
    fontSize: 28,
    fontWeight: fontWeights.extrabold,
    color: colors.grey[400],
    letterSpacing: -0.4,
  },
  planDurationSelected: {
    color: colors.brand[900],
  },
  planDurationSuffix: {
    fontSize: fontSizes.md,
    color: colors.grey[400],
    fontWeight: fontWeights.regular,
  },
  planDurationSuffixSelected: {
    color: colors.grey[500],
  },
  planUnit: {
    fontSize: fontSizes.sm,
    color: colors.grey[400],
    marginLeft: spacing[1],
  },

  // Error
  errorBanner: {
    backgroundColor: '#FEF2F2',
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: '#FECACA',
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[3],
  },
  errorBannerText: {
    fontSize: fontSizes.sm,
    color: colors.danger,
    fontWeight: fontWeights.medium,
  },

  // Spacer
  spacer: { flex: 1, minHeight: spacing[8] },

  // Button
  btn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing[3],
    backgroundColor: colors.brand[600],
    borderRadius: radii.full,
    paddingVertical: 18,
    width: '100%',
    shadowColor: colors.brand[800],
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.25,
    shadowRadius: 14,
    elevation: 6,
  },
  btnDisabled: {
    opacity: 0.5,
  },
  btnText: {
    fontSize: fontSizes.md,
    fontWeight: fontWeights.bold,
    color: colors.white,
    letterSpacing: 0.2,
  },
  btnArrow: {
    fontSize: fontSizes.lg,
    color: colors.white,
  },

  // Footer
  footNote: {
    textAlign: 'center',
    fontSize: fontSizes.xs,
    color: colors.grey[400],
  },
});
