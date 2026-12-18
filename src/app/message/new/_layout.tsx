import { VaultGate } from '@/components/messages/VaultGate';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '@/features/auth/AuthContext';
import { useMessageCount } from '@/features/messages';
import { ACCOUNT_LIMITS } from '@/features/limits/account-limits';
import { ButtonSpinner } from '@/components/ui/ButtonSpinner';
import { colors, fontSizes, fontWeights, radii, spacing } from '@/theme/tokens';

export default function NewMessageLayout() {
  return <VaultGate route="composer"><NewMessageLayoutContent /></VaultGate>;
}

function NewMessageLayoutContent() {
  const { user } = useAuth();
  const userId = user?.id ?? '';
  const count = useMessageCount(userId);
  const [admittedUserId, setAdmittedUserId] = useState<string | null>(null);
  const freshSlotAvailable = !!userId && !count.isFetching && !count.isError
    && count.data !== undefined && count.data < ACCOUNT_LIMITS.secretMessages;

  // Admit the current composer after a fresh count. Keep it mounted if another
  // device later fills the slot; the final save still rechecks server capacity.
  useEffect(() => {
    if (!freshSlotAvailable || admittedUserId === userId) return;
    const timer = setTimeout(() => setAdmittedUserId(userId), 0);
    return () => clearTimeout(timer);
  }, [admittedUserId, freshSlotAvailable, userId]);

  if (admittedUserId !== userId && !freshSlotAvailable) {
    const loading = !userId || (!count.isError && (count.isFetching || count.data === undefined));
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.center}>
          {loading && <ActivityIndicator color={colors.brand[600]} size="large" />}
          <Text style={styles.title}>
            {loading ? 'Checking your messages…' : count.isError
              ? 'Could not check your messages' : 'Message limit reached'}
          </Text>
          <Text style={styles.explanation}>You can store up to {ACCOUNT_LIMITS.secretMessages} secret messages.</Text>
          {!loading && !count.isError && count.data !== undefined && (
            <Text style={styles.explanation}>
              You&apos;ve reached the limit of {ACCOUNT_LIMITS.secretMessages} secret messages.
            </Text>
          )}
          {count.isError && (
            <TouchableOpacity style={styles.button} onPress={() => { void count.refetch(); }} disabled={count.isFetching} accessibilityRole="button" accessibilityLabel="Retry checking messages" accessibilityState={{ disabled: count.isFetching, busy: count.isFetching }}>
              {count.isFetching ? <ButtonSpinner color={colors.brand[700]} /> : <Text style={styles.buttonText}>Try again</Text>}
            </TouchableOpacity>
          )}
          <TouchableOpacity style={styles.button} onPress={() => router.replace('/(tabs)/messages')} accessibilityRole="button" accessibilityLabel="Back to messages">
            <Text style={styles.buttonText}>Back to messages</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.sky.bg },
        animation: 'slide_from_right',
        gestureEnabled: true,
      }}
    />
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.sky.bg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing[4], padding: spacing[6] },
  title: { fontSize: fontSizes.xl, fontWeight: fontWeights.bold, color: colors.brand[900], textAlign: 'center' },
  explanation: { fontSize: fontSizes.sm, color: colors.grey[600], textAlign: 'center', lineHeight: 21 },
  button: { minHeight: 48, minWidth: 170, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.white, borderRadius: radii.xl, paddingHorizontal: spacing[4] },
  buttonText: { color: colors.brand[700], fontWeight: fontWeights.bold },
});
