import { StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Button } from '@/components/ui/Button';
import { ACCOUNT_LIMITS } from '@/features/limits/account-limits';
import { canActivateMessage, type MessageReadiness } from '@/features/messages/message-readiness';
import { colors, fontSizes, fontWeights, radii, spacing } from '@/theme/tokens';

export function MessageReadinessNotice({ readiness, mode }: {
  readiness: MessageReadiness | undefined;
  mode: 'caregiver' | 'activation' | 'paused';
}) {
  if (!readiness || (mode === 'caregiver' ? readiness.has_caregiver : canActivateMessage(readiness))) return null;

  const needsCheckIn = mode !== 'caregiver' && !readiness.has_checked_in;
  const viewCircle = readiness.has_pending_invite || readiness.caregiver_count >= ACCOUNT_LIMITS.caregivers;

  return (
    <View style={styles.notice} accessibilityLiveRegion="polite">
      <Text style={styles.title}>
        {mode === 'paused' ? 'Secret-message delivery is paused'
          : mode === 'activation' ? 'Before you can activate'
          : readiness.has_pending_invite ? 'Waiting for your caregiver to accept' : 'Connect a caregiver'}
      </Text>
      {needsCheckIn && (
        <>
          <Text style={styles.copy}>Tap “I’m okay” on Home to record your first check-in.</Text>
          <Button label="Go to Check In" size="sm" variant="outline" onPress={() => router.navigate('/(tabs)')} />
        </>
      )}
      {!readiness.has_caregiver && (
        <>
          <Text style={styles.copy}>
            {readiness.has_pending_invite
              ? 'Your caregiver needs to accept the invitation before secret messages can be sent.'
              : 'Invite someone you trust and wait for them to accept. Secret-message delivery requires a connected caregiver.'}
          </Text>
          <Button
            label={viewCircle ? 'View your circle' : 'Invite a caregiver'}
            size="sm"
            variant="outline"
            onPress={() => router.push(viewCircle ? '/(tabs)/contacts' : '/invite-caregiver')}
          />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  notice: {
    backgroundColor: colors.surface.warningSubtle,
    borderRadius: radii.lg,
    padding: spacing[4],
    gap: spacing[2],
  },
  title: {
    color: colors.surface.warningDark,
    fontSize: fontSizes.sm,
    fontWeight: fontWeights.bold,
  },
  copy: { color: colors.grey[700], fontSize: fontSizes.sm, lineHeight: 20 },
});
