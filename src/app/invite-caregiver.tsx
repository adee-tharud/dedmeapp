import React, { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BackButton } from '@/components/common';
import { CaregiverForm, type CaregiverDetails } from '@/components/contacts/CaregiverForm';
import { ButtonSpinner } from '@/components/ui/ButtonSpinner';
import { useAuth } from '@/features/auth/AuthContext';
import { useCaregivers, useSaveCaregiver } from '@/features/contacts';
import { ACCOUNT_LIMITS } from '@/features/limits/account-limits';
import { colors, fontSizes, fontWeights, radii, spacing } from '@/theme/tokens';

export default function InviteCaregiverScreen() {
  const { user, userRole } = useAuth();
  const userId = user?.id ?? '';
  const caregivers = useCaregivers(userId, 0);
  const save = useSaveCaregiver(userId);
  const [error, setError] = useState('');
  const countKnown = !!user && caregivers.data !== undefined && !caregivers.isError;
  const count = caregivers.data?.length ?? 0;
  const atCapacity = countKnown && count >= ACCOUNT_LIMITS.caregivers;

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)/contacts');
    }
  };

  const handleSubmit = async (details: CaregiverDetails) => {
    if (!user || !countKnown || caregivers.isFetching || atCapacity || userRole !== 'user') return;
    setError('');
    try {
      await save.mutateAsync({ ...details, userId, accountEmail: user.email });
      router.replace('/(tabs)/contacts');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not send the invitation. Please try again.');
      void caregivers.refetch();
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <BackButton showArrow onPress={handleBack} style={styles.backButton} />
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={styles.title}>Invite a caregiver</Text>
          <Text style={styles.subtitle}>Add someone you trust to your circle.</Text>
          <Text style={styles.allowance}>You can add up to {ACCOUNT_LIMITS.caregivers} caregivers.</Text>

          {userRole === 'user' && countKnown && (
            <Text style={styles.usage}>{count} of {ACCOUNT_LIMITS.caregivers} caregivers</Text>
          )}

          {userRole !== 'user' && (
            <Text style={styles.notice}>Only monitored members can invite caregivers.</Text>
          )}

          {userRole === 'user' && !countKnown && !caregivers.isError && (
            <View style={styles.loading}>
              <ActivityIndicator color={colors.brand[600]} />
              <Text style={styles.subtitle}>Checking your circle…</Text>
            </View>
          )}

          {userRole === 'user' && caregivers.isError && (
            <View style={styles.noticeBox}>
              <Text style={styles.notice}>Could not load your circle. Your invitation has not been sent.</Text>
              <TouchableOpacity onPress={() => { void caregivers.refetch(); }} disabled={caregivers.isFetching} accessibilityRole="button" accessibilityLabel="Retry loading circle" accessibilityState={{ disabled: caregivers.isFetching, busy: caregivers.isFetching }}>
                <Text style={[styles.retry, caregivers.isFetching && { opacity: 0 }]} aria-hidden={caregivers.isFetching}>Try again</Text>
                {caregivers.isFetching && <ButtonSpinner color={colors.brand[700]} overlay />}
              </TouchableOpacity>
            </View>
          )}

          {userRole === 'user' && atCapacity && (
            <Text style={styles.notice}>You&apos;ve reached the limit of {ACCOUNT_LIMITS.caregivers} caregivers. Cancel a pending invitation to make room.</Text>
          )}

          {userRole === 'user' && countKnown && !atCapacity && (
            <CaregiverForm
              accountEmail={user?.email}
              onSubmit={handleSubmit}
              submitLabel="Send invitation"
              submitting={save.isPending}
              disabled={caregivers.isFetching}
            />
          )}

          {error !== '' && <Text style={styles.notice} accessibilityRole="alert">{error}</Text>}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.white },
  flex: { flex: 1 },
  backButton: { marginStart: spacing[4], marginTop: spacing[2] },
  content: { flexGrow: 1, paddingHorizontal: spacing[6], paddingTop: spacing[4], paddingBottom: spacing[8], gap: spacing[4] },
  title: { fontSize: 30, fontWeight: fontWeights.extrabold, color: colors.brand[900] },
  subtitle: { fontSize: fontSizes.md, color: colors.grey[500], lineHeight: 22 },
  allowance: { fontSize: fontSizes.sm, color: colors.brand[900] },
  usage: { fontSize: fontSizes.sm, fontWeight: fontWeights.bold, color: colors.brand[700] },
  loading: { alignItems: 'center', gap: spacing[3], paddingVertical: spacing[5] },
  noticeBox: { gap: spacing[3], padding: spacing[4], backgroundColor: colors.brand[50], borderRadius: radii.lg },
  notice: { fontSize: fontSizes.sm, color: colors.surface.dangerText, lineHeight: 21 },
  retry: { color: colors.brand[700], fontWeight: fontWeights.bold, paddingVertical: spacing[2] },
});
