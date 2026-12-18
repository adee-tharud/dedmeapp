/**
 * Caregiver alerts.
 *
 * This is the single in-app destination for a watched person's missed or due
 * check-ins and for active welfare-check requests. The watch list intentionally
 * stays informational so urgent actions are never hidden behind a person card.
 */
import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { ButtonSpinner } from '@/components/ui/ButtonSpinner';
import { colors, fontSizes, fontWeights, radii, spacing, shadows } from '@/theme/tokens';
import { useAuth } from '@/features/auth';
import { useCaregiverWatch } from '@/features/contacts';
import { computeWatchStatus } from '@/utils';

type AlertKind = 'welfare' | 'overdue' | 'due';

interface CaregiverAlert {
  id: string;
  kind: AlertKind;
  monitoredUserId: string;
  welfareEventId?: string | null;
  name: string;
  relationship: string;
  lastCheckIn: string | null;
}

const ALERT_STYLE: Record<AlertKind, {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  iconColor: string;
  backgroundColor: string;
  borderColor: string;
  title: string;
}> = {
  welfare: {
    icon: 'warning',
    iconColor: colors.surface.dangerText,
    backgroundColor: colors.surface.danger,
    borderColor: colors.surface.dangerBorder,
    title: 'Welfare check required',
  },
  overdue: {
    icon: 'alert-circle-outline',
    iconColor: colors.surface.dangerText,
    backgroundColor: colors.surface.danger,
    borderColor: colors.surface.dangerBorder,
    title: 'Check-in missed',
  },
  due: {
    icon: 'time-outline',
    iconColor: colors.surface.warningDark,
    backgroundColor: colors.surface.warning,
    borderColor: colors.surface.warningBorder,
    title: 'Check-in due',
  },
};

function displayNameFor(row: {
  caregiver: { relationship: string | null };
  monitoredPersonName: string | null;
}) {
  return row.monitoredPersonName?.trim() ||
    (row.caregiver.relationship && row.caregiver.relationship.toLowerCase() !== 'other'
      ? row.caregiver.relationship
      : 'Monitored person');
}

function formatLastCheckIn(value: string | null) {
  return value
    ? new Date(value).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })
    : 'No check-in recorded yet';
}

export default function AlertsScreen() {
  const { user } = useAuth();
  const userId = user?.id ?? '';
  const { data: watchedList, isLoading, isFetching, isError, refetch } = useCaregiverWatch(userId);
  const [refreshing, setRefreshing] = useState(false);

  useFocusEffect(useCallback(() => {
    if (userId) void refetch();
  }, [refetch, userId]));

  const alerts = (watchedList ?? []).reduce<CaregiverAlert[]>((items, row) => {
    const name = displayNameFor(row);
    const base = {
      monitoredUserId: row.caregiver.user_id,
      welfareEventId: row.welfareEventId,
      name,
      relationship: row.caregiver.relationship ?? 'Monitored',
      lastCheckIn: row.lastCheckInAt,
    };

    // A welfare request supersedes the ordinary missed-check-in alert for the
    // same person, so caregivers get one clear action instead of duplicates.
    if (row.hasPendingWelfareCheck) {
      items.push({ ...base, id: `welfare-${row.caregiver.id}`, kind: 'welfare' });
      return items;
    }

    const status = computeWatchStatus(row.lastCheckInAt, row.frequencyDays ?? 1);
    if (status === 'overdue') {
      items.push({ ...base, id: `overdue-${row.caregiver.id}`, kind: 'overdue' });
    }
    if (status === 'due') {
      items.push({ ...base, id: `due-${row.caregiver.id}`, kind: 'due' });
    }
    return items;
  }, []);

  const onRefresh = async () => {
    setRefreshing(true);
    await refetch();
    setRefreshing(false);
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.brand[600]} />}
      >
        <View style={styles.heading}>
          <Text style={styles.eyebrow}>Your watch</Text>
          <Text style={styles.title}>Alerts</Text>
          <Text style={styles.subtitle}>
            Important check-in updates for the people you&apos;re watching.
          </Text>
        </View>

        {isLoading && (
          <View style={styles.centerState}>
            <ActivityIndicator size="large" color={colors.brand[600]} />
            <Text style={styles.centerText}>Loading alerts…</Text>
          </View>
        )}

        {isError && (
          <TouchableOpacity style={styles.errorState} onPress={() => refetch()} disabled={isFetching} accessibilityRole="button" accessibilityState={{ disabled: isFetching, busy: isFetching }}>
            {isFetching ? <ButtonSpinner color={colors.surface.dangerText} /> : <Ionicons name="alert-circle-outline" size={22} color={colors.surface.dangerText} />}
            <Text style={styles.errorText}>Could not load alerts. Tap to retry.</Text>
          </TouchableOpacity>
        )}

        {!isLoading && !isError && alerts.length === 0 && (
          <View style={styles.centerState}>
            <View style={styles.emptyIconWrap}>
              <Ionicons name="checkmark-circle-outline" size={42} color={colors.surface.successDark} />
            </View>
            <Text style={styles.emptyTitle}>You&apos;re all caught up</Text>
            <Text style={styles.centerText}>There are no check-in alerts right now.</Text>
          </View>
        )}

        {!isLoading && !isError && alerts.map(alert => {
          const appearance = ALERT_STYLE[alert.kind];
          return (
            <View
              key={alert.id}
              style={[styles.alertCard, { backgroundColor: appearance.backgroundColor, borderColor: appearance.borderColor }]}
            >
              <View style={styles.alertHeader}>
                <Ionicons name={appearance.icon} size={22} color={appearance.iconColor} />
                <View style={styles.alertCopy}>
                  <Text style={[styles.alertTitle, { color: appearance.iconColor }]}>{appearance.title}</Text>
                  <Text style={styles.personName}>{alert.name}</Text>
                  <Text style={styles.relationship}>{alert.relationship}</Text>
                </View>
              </View>

              <Text style={styles.detail}>
                {alert.kind === 'welfare'
                  ? `${alert.name} has not checked in and may need help.`
                  : alert.kind === 'overdue'
                    ? 'Their reminder has been sent. We will notify you if a welfare check is needed.'
                    : 'Their next check-in is due now.'}
              </Text>
              <Text style={styles.lastCheckIn}>Last check-in: {formatLastCheckIn(alert.lastCheckIn)}</Text>

              {alert.kind === 'welfare' && (
                <TouchableOpacity
                  style={styles.welfareButton}
                  onPress={() => router.push({
                    pathname: '/welfare-check/[userId]',
                    params: { userId: alert.monitoredUserId, eventId: alert.welfareEventId ?? undefined },
                  })}
                  accessibilityRole="button"
                  accessibilityLabel={`Start welfare check for ${alert.name}`}
                >
                  <Text style={styles.welfareButtonText}>Welfare Check</Text>
                </TouchableOpacity>
              )}
            </View>
          );
        })}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.sky.bg },
  content: { padding: spacing[5], paddingBottom: spacing[10], gap: spacing[4] },
  heading: { gap: spacing[1], marginBottom: spacing[1] },
  eyebrow: {
    color: colors.caregiver[700], fontSize: fontSizes.xs, fontWeight: fontWeights.bold,
    letterSpacing: 0.8, textTransform: 'uppercase',
  },
  title: { color: colors.brand[900], fontSize: fontSizes['3xl'], fontWeight: fontWeights.extrabold },
  subtitle: { color: colors.grey[500], fontSize: fontSizes.sm, lineHeight: 20 },
  centerState: { alignItems: 'center', gap: spacing[3], paddingVertical: spacing[12], paddingHorizontal: spacing[6] },
  centerText: { color: colors.grey[500], fontSize: fontSizes.sm, lineHeight: 20, textAlign: 'center' },
  emptyIconWrap: {
    alignItems: 'center', backgroundColor: colors.surface.success, borderRadius: radii.full,
    height: 76, justifyContent: 'center', width: 76,
  },
  emptyTitle: { color: colors.brand[900], fontSize: fontSizes.xl, fontWeight: fontWeights.bold },
  errorState: {
    alignItems: 'center', backgroundColor: colors.surface.danger, borderColor: colors.surface.dangerBorder,
    borderRadius: radii.lg, borderWidth: 1, flexDirection: 'row', gap: spacing[3], padding: spacing[4],
  },
  errorText: { color: colors.surface.dangerText, flex: 1, fontSize: fontSizes.sm, fontWeight: fontWeights.medium },
  alertCard: { borderRadius: radii.xl, borderWidth: 1, gap: spacing[3], padding: spacing[4], ...shadows.card },
  alertHeader: { alignItems: 'flex-start', flexDirection: 'row', gap: spacing[3] },
  alertCopy: { flex: 1, gap: 2 },
  alertTitle: { fontSize: fontSizes.md, fontWeight: fontWeights.bold },
  personName: { color: colors.brand[900], fontSize: fontSizes.md, fontWeight: fontWeights.bold },
  relationship: { color: colors.grey[600], fontSize: fontSizes.xs },
  detail: { color: colors.grey[700], fontSize: fontSizes.sm, lineHeight: 20 },
  lastCheckIn: { color: colors.grey[500], fontSize: fontSizes.xs },
  welfareButton: {
    alignItems: 'center', backgroundColor: colors.surface.dangerText, borderRadius: radii.full,
    justifyContent: 'center', marginTop: spacing[1], padding: spacing[3],
  },
  welfareButtonText: { textAlign: 'center', color: colors.white, fontSize: fontSizes.sm, fontWeight: fontWeights.bold },
});
