import React, { useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { CaregiverForm, type CaregiverDetails } from '@/components/contacts/CaregiverForm';
import { colors, fontSizes, fontWeights, radii, spacing } from '../../theme/tokens';
import { useAuth } from '../../features/auth/AuthContext';
import { useMemberSetup } from '@/features/auth/useMemberSetup';
import { ACCOUNT_LIMITS } from '@/features/limits/account-limits';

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

// ── Step bar ──────────────────────────────────────────────────────────────────
function StepBar() {
  return (
    <View style={stepStyles.row}>
      {[0, 1, 2, 3].map((i) => (
        <View
          key={i}
          style={[stepStyles.pill, stepStyles.active]}
        />
      ))}
    </View>
  );
}
const stepStyles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing[2] },
  pill: { height: 4, borderRadius: radii.full },
  active:   { width: 32, backgroundColor: colors.brand[600] },
});

export default function CaregiverScreen() {
  const { user } = useAuth();
  const { caregivers, completion } = useMemberSetup();
  const submissionInFlight = useRef(false);
  const loading = completion.isPending;
  const hasSavedCaregiver = (caregivers.data?.length ?? 0) > 0;
  const circleLoaded = caregivers.data !== undefined && !caregivers.isError;
  const canContinue = !!user && circleLoaded && !caregivers.isFetching && hasSavedCaregiver;
  const error = completion.error
    ? completion.error instanceof Error ? completion.error.message : 'Could not finish setup. Please try again.'
    : '';

  const handleNext = async (details?: CaregiverDetails) => {
    if (!user || !circleLoaded || caregivers.isFetching || submissionInFlight.current) return;
    if (!details && !hasSavedCaregiver) return;
    submissionInFlight.current = true;
    try {
      await completion.mutateAsync(hasSavedCaregiver ? undefined : details);
      // RootNavigator leaves setup only after the refreshed status is complete.
    } catch {
      // The mutation exposes the error and retains the saved circle for retry.
    } finally {
      submissionInFlight.current = false;
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right', 'bottom']}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.kav}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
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
                <Text style={styles.stepNumber}>04 / 04</Text>
                {'  ·  YOUR CAREGIVER'}
              </Text>
              <Text style={styles.stepRight}>Sign up</Text>
            </View>
            <StepBar />
          </View>

          {/* ── Heading ──────────────────────────────────────────────────── */}
          <View style={styles.headingBlock}>
            <Text style={styles.headline}>{hasSavedCaregiver ? 'Your circle is saved' : 'Your trusted person'}</Text>
            <Text style={styles.subtitle}>
              {hasSavedCaregiver
                ? 'Your caregiver details are already saved. Finish setup to start using PearTap.'
                : 'Who would you like to look out for you? Add their details below.'}
            </Text>
          </View>

          {!circleLoaded && !caregivers.isError && (
            <View style={styles.loadingState}>
              <ActivityIndicator color={colors.brand[600]} />
              <Text style={styles.subtitle}>Checking your setup…</Text>
            </View>
          )}

          {caregivers.isError && (
            <View style={styles.errorBanner}>
              <Text style={styles.errorBannerText}>Could not load your saved caregivers.</Text>
              <TouchableOpacity
                onPress={() => { void caregivers.refetch(); }}
                disabled={caregivers.isFetching}
                accessibilityRole="button"
                accessibilityLabel="Retry loading your saved caregivers"
                style={styles.retryButton}
              >
                <Text style={styles.retryText}>{caregivers.isFetching ? 'Checking…' : 'Try again'}</Text>
              </TouchableOpacity>
            </View>
          )}

          {circleLoaded && hasSavedCaregiver && (
            <View style={styles.form}>
              {caregivers.data?.map(caregiver => (
                <View key={caregiver.id} style={styles.savedCaregiver}>
                  <Text style={styles.savedName}>{caregiver.name}</Text>
                  <Text style={styles.subtitle}>{caregiver.email}</Text>
                  <Text style={styles.subtitle}>
                    {caregiver.status === 'accepted' ? 'Connected' : 'Invitation pending'}
                  </Text>
                </View>
              ))}
            </View>
          )}

          {/* ── Form ─────────────────────────────────────────────────────── */}
          {circleLoaded && !hasSavedCaregiver && (
            <CaregiverForm
              onSubmit={handleNext}
              submitLabel="Finish setup"
              submitting={loading}
              disabled={!user || caregivers.isFetching}
            />
          )}

          {/* ── Error banner ─────────────────────────────────────────────── */}
          {error !== '' && (
            <View style={styles.errorBanner}>
              <Text style={styles.errorBannerText}>{error}</Text>
            </View>
          )}

          {/* ── Spacer ───────────────────────────────────────────────────── */}
          <View style={styles.spacer} />

          {hasSavedCaregiver && (
            <TouchableOpacity
              style={[styles.btn, (!canContinue || loading) && styles.btnDisabled]}
              activeOpacity={0.88}
              onPress={() => { void handleNext(); }}
              disabled={!canContinue || loading}
              accessibilityRole="button"
              accessibilityLabel="Finish setup"
              accessibilityState={{ disabled: !canContinue || loading, busy: loading }}
            >
              <Text style={styles.btnText}>{loading ? 'Finishing setup…' : 'Finish setup'}</Text>
              {!loading && <Text style={styles.btnArrow}>→</Text>}
            </TouchableOpacity>
          )}

          {/* ── Footer ───────────────────────────────────────────────────── */}
          <Text style={styles.footNote}>
            PearTap is free to use. You can add up to {ACCOUNT_LIMITS.caregivers} caregivers.
            {' You can store up to '}{ACCOUNT_LIMITS.secretMessages} secret messages.
          </Text>

        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.white,
  },
  kav: { flex: 1 },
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
    lineHeight: 36,
  },
  subtitle: {
    fontSize: fontSizes.sm,
    color: colors.grey[500],
    lineHeight: fontSizes.sm * 1.6,
  },

  // Form
  form: {
    gap: spacing[4],
  },
  loadingState: { alignItems: 'center', gap: spacing[3], paddingVertical: spacing[5] },
  savedCaregiver: {
    gap: spacing[1],
    padding: spacing[4],
    borderRadius: radii.lg,
    backgroundColor: colors.brand[50],
  },
  savedName: { fontSize: fontSizes.md, color: colors.brand[900], fontWeight: fontWeights.medium },
  retryButton: { minHeight: 44, justifyContent: 'center' },
  retryText: { color: colors.brand[700], fontWeight: fontWeights.bold },

  // Error banner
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
  spacer: { flex: 1, minHeight: spacing[4] },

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
