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
import { CaregiverForm, type CaregiverDetails } from '@/components/contacts/CaregiverForm';
import { ButtonSpinner } from '@/components/ui/ButtonSpinner';
import { colors, fontSizes, fontWeights, radii, spacing } from '../../theme/tokens';
import { useAuth } from '../../features/auth/AuthContext';
import { useMemberSetup } from '@/features/auth/useMemberSetup';
import { ACCOUNT_LIMITS } from '@/features/limits/account-limits';

export default function CaregiverScreen() {
  const { user } = useAuth();
  const { caregivers, completion } = useMemberSetup();
  const submissionInFlight = useRef(false);
  // Keep the active submission visible until the auth redirect reaches Home.
  const finishing = completion.isPending || completion.isSuccess;
  const hasSavedCaregiver = (caregivers.data?.length ?? 0) > 0;
  const circleLoaded = caregivers.data !== undefined && !caregivers.isError;
  const canSubmit = !!user && circleLoaded && !caregivers.isFetching && !finishing;
  const showForm = finishing ? completion.variables !== undefined : circleLoaded && !hasSavedCaregiver;
  const showResume = !showForm && (finishing || (circleLoaded && hasSavedCaregiver));
  const finishLabel = 'Finish setup';
  const finishingLabel = 'Finishing setup…';
  const error = completion.error
    ? completion.error instanceof Error ? completion.error.message : 'Could not finish setup. Please try again.'
    : '';

  const handleNext = async (details?: CaregiverDetails) => {
    if (!canSubmit || submissionInFlight.current) return;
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
            <Text style={styles.logoText}>PearTap</Text>
          </View>

          <View style={styles.sectionMeta}>
            <Text style={styles.sectionLabel}>YOUR CAREGIVER</Text>
            <Text style={styles.sectionContext}>Sign up</Text>
          </View>

          {/* ── Heading ──────────────────────────────────────────────────── */}
          <View style={styles.headingBlock}>
            <Text style={styles.headline}>Your trusted person</Text>
            {showForm && (
              <Text style={styles.subtitle}>Who would you like to look out for you? Add their details below.</Text>
            )}
            {showResume && <Text style={styles.subtitle}>Your caregiver details are saved.</Text>}
          </View>

          {!finishing && !circleLoaded && !caregivers.isError && (
            <View style={styles.loadingState}>
              <ActivityIndicator color={colors.brand[600]} />
              <Text style={styles.subtitle}>Checking your setup…</Text>
            </View>
          )}

          {!finishing && caregivers.isError && (
            <View style={styles.errorBanner}>
              <Text style={styles.errorBannerText}>Could not load your saved caregivers.</Text>
              <TouchableOpacity
                onPress={() => { void caregivers.refetch(); }}
                disabled={caregivers.isFetching}
                accessibilityRole="button"
                accessibilityLabel="Retry loading your saved caregivers"
                accessibilityState={{ disabled: caregivers.isFetching, busy: caregivers.isFetching }}
                style={styles.retryButton}
              >
                {caregivers.isFetching ? <ButtonSpinner color={colors.brand[700]} /> : <Text style={styles.retryText}>Try again</Text>}
              </TouchableOpacity>
            </View>
          )}

          {/* ── Form ─────────────────────────────────────────────────────── */}
          {showForm && (
            <CaregiverForm
              accountEmail={user?.email}
              onSubmit={handleNext}
              submitLabel={finishLabel}
              submittingLabel={finishingLabel}
              submitting={finishing}
              disabled={!canSubmit}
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

          {showResume && (
            <TouchableOpacity
              style={[styles.btn, !canSubmit && styles.btnDisabled]}
              activeOpacity={0.88}
              onPress={() => { void handleNext(); }}
              disabled={!canSubmit}
              accessibilityRole="button"
              accessibilityLabel={finishing ? finishingLabel : finishLabel}
              accessibilityState={{ disabled: !canSubmit, busy: finishing }}
            >
              <Text style={[styles.btnText, finishing && { opacity: 0 }]} aria-hidden={finishing}>{finishLabel}</Text>
              {finishing && <ButtonSpinner color={colors.white} overlay />}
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

  sectionMeta: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  sectionLabel: {
    fontSize: 11,
    color: colors.grey[400],
    letterSpacing: 0.4,
  },
  sectionContext: {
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

  loadingState: { alignItems: 'center', gap: spacing[3], paddingVertical: spacing[5] },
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
    alignItems: 'center',
    justifyContent: 'center',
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
    textAlign: 'center',
    fontSize: fontSizes.md,
    fontWeight: fontWeights.bold,
    color: colors.white,
    letterSpacing: 0.2,
  },

  // Footer
  footNote: {
    textAlign: 'center',
    fontSize: fontSizes.xs,
    color: colors.grey[400],
  },
});
