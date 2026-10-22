import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { StepIndicator } from '@/components/ui/StepIndicator';
import { completePasswordReset, passwordResetSchema } from '@/features/auth';
import { colors, fontSizes, fontWeights, radii, spacing, shadows } from '@/theme/tokens';

export default function ResetPasswordScreen() {
  const { email } = useLocalSearchParams<{ email?: string }>();
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const validation = passwordResetSchema.safeParse({ password, confirmPassword });

  const handleResetPassword = async () => {
    setError('');
    if (!email) {
      setError('Your password-reset session is missing. Please start again.');
      return;
    }
    const result = passwordResetSchema.safeParse({ password, confirmPassword });
    if (!result.success) {
      setError(result.error.issues[0]?.message || 'Please check your new password.');
      return;
    }

    setIsSaving(true);
    try {
      await completePasswordReset(result.data, email);
      router.replace('/(auth)/sign-in');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not reset your password. Please try again.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.kav}>
        <View style={styles.header}>
          <TouchableOpacity style={styles.backButton} onPress={() => router.back()} accessibilityLabel="Go back">
            <Text style={styles.backArrow}>←</Text>
          </TouchableOpacity>
          <Text style={styles.headerTitle}>New password</Text>
          <View style={styles.headerSpacer} />
        </View>

        <View style={styles.stepRow}>
          <StepIndicator total={2} current={2} />
        </View>

        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={styles.title}>Choose a new password</Text>
          <Text style={styles.subtitle}>Create a strong password with at least 8 characters.</Text>

          <View style={styles.form}>
            <Input
              label="New password"
              placeholder="Enter a new password"
              secureTextEntry
              value={password}
              onChangeText={(value) => { setPassword(value); setError(''); }}
              textContentType="newPassword"
              autoComplete="new-password"
            />
            <Input
              label="Confirm new password"
              placeholder="Re-enter your new password"
              secureTextEntry
              value={confirmPassword}
              onChangeText={(value) => { setConfirmPassword(value); setError(''); }}
              textContentType="newPassword"
              autoComplete="new-password"
            />
          </View>

          {error !== '' && (
            <View style={styles.errorBanner}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          )}

          <Button
            label="Reset password"
            onPress={handleResetPassword}
            disabled={!validation.success || isSaving}
            loading={isSaving}
          />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.sky.bg },
  kav: { flex: 1 },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: spacing[5], paddingTop: spacing[3], paddingBottom: spacing[2],
  },
  backButton: {
    width: 40, height: 40, borderRadius: radii.full, backgroundColor: colors.white,
    alignItems: 'center', justifyContent: 'center', ...shadows.sm,
  },
  backArrow: { fontSize: fontSizes.lg, color: colors.brand[900], fontWeight: fontWeights.bold, marginTop: -2 },
  headerTitle: { fontSize: fontSizes.md, fontWeight: fontWeights.semibold, color: colors.brand[900] },
  headerSpacer: { width: 40 },
  stepRow: { alignItems: 'center', paddingVertical: spacing[3] },
  content: { paddingHorizontal: spacing[6], paddingTop: spacing[8], paddingBottom: spacing[10], gap: spacing[6] },
  title: { fontSize: fontSizes['2xl'], fontWeight: fontWeights.extrabold, color: colors.brand[900], letterSpacing: -0.4 },
  subtitle: { fontSize: fontSizes.md, color: colors.grey[500], marginTop: -spacing[4] },
  form: { gap: spacing[4] },
  errorBanner: {
    backgroundColor: colors.surface.danger, borderColor: colors.surface.dangerBorder, borderWidth: 1,
    borderRadius: radii.lg, paddingHorizontal: spacing[4], paddingVertical: spacing[3],
  },
  errorText: { fontSize: fontSizes.sm, color: colors.danger, fontWeight: fontWeights.medium },
});
