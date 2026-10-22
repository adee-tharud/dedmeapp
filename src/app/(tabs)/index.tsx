/**
 * Home screen — the main dashboard.
 *
 * Security Guide §5: all Supabase calls in feature service files.
 * Security Guide §6: data fetching via hook layer; user.id read once
 *   from auth context and passed into hooks — never called inside queries.
 */
import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Animated,
  Dimensions,
  ScrollView,
  ActivityIndicator,
} from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { colors, fontSizes, fontWeights, radii, spacing, shadows } from '@/theme/tokens';
import { useAuth } from '@/features/auth/AuthContext';
import { useProfile, setLastUserRole } from '@/features/auth';
import { useLatestCheckIn, useRecordCheckIn, isCheckInDue, isCheckedInToday } from '@/features/checkin';
import { useCaregivers, useCaregiverWatch } from '@/features/contacts';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const OUTER_RING_SIZE = Math.min(SCREEN_WIDTH * 0.68, 252);
const INNER_BUTTON_SIZE = Math.round(OUTER_RING_SIZE * 0.82);

export default function HomeScreen() {
  // §6: read user.id once from auth context; pass into all hooks
  const { user, userRole } = useAuth();
  const userId = user?.id ?? '';

  // ── Animations ─────────────────────────────────────────────────────────────
  const [scale] = useState(() => new Animated.Value(1));
  const [pulseAnim] = useState(() => new Animated.Value(1));

  // ── Data fetching — via hook layer, never raw service calls ───────────────
  const { data: profile }       = useProfile();
  const { data: latestCheckIn, isLoading: isCheckInLoading } = useLatestCheckIn(userId);
  const { data: caregivers }    = useCaregivers(userId);
  const { data: watchedList }   = useCaregiverWatch(userId);

  const isCaregiverOnly = (watchedList?.length ?? 0) > 0 && (caregivers?.length ?? 0) === 0;

  useEffect(() => {
    if (userRole === 'caregiver' || isCaregiverOnly) {
      setLastUserRole('caregiver');
      router.replace('/(tabs)/caregiver-home');
    } else if (caregivers && caregivers.length > 0) {
      setLastUserRole('user');
    }
  }, [userRole, isCaregiverOnly, caregivers]);

  // ── Derived state ──────────────────────────────────────────────────────────
  const displayName      = profile?.name?.trim().split(' ')[0] ?? null;
  const checkedIn        = isCheckedInToday(latestCheckIn?.checked_in_at);
  const frequencyDays    = profile?.check_in_frequency_days ?? 1;
  const checkInDue       = isCheckInDue(
    latestCheckIn?.checked_in_at,
    frequencyDays,
    profile?.reminder_time,
  );

  const todayFormatted = new Date()
    .toLocaleDateString('en-US', {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
    })
    .toUpperCase();

  const formatLastCheckInDate = (isoStr?: string | null) => {
    if (!isoStr) return null;
    const d = new Date(isoStr);
    const now = new Date();
    const isCurrentYear = d.getFullYear() === now.getFullYear();
    return d.toLocaleDateString('en-US', {
      month: 'long',
      day: 'numeric',
      ...(isCurrentYear ? {} : { year: 'numeric' }),
    });
  };

  const lastCheckInDateStr = formatLastCheckInDate(latestCheckIn?.checked_in_at);

  const formatTimeSnippet = (timeStr?: string | null) => {
    if (!timeStr) return '9:00 AM';
    const parts = timeStr.split(':');
    const rawH = parseInt(parts[0] || '9', 10);
    const m = parts[1] || '00';
    const p = rawH >= 12 ? 'PM' : 'AM';
    let h12 = rawH % 12;
    if (h12 === 0) h12 = 12;
    return `${h12}:${m} ${p}`;
  };

  const userGreeting = displayName ? `${displayName}, how are you today?` : 'How are you today?';

  useEffect(() => {
    if (checkedIn) return;
    const pulse = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 1.04,
          duration: 1500,
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 1500,
          useNativeDriver: true,
        }),
      ]),
    );
    pulse.start();
    return () => pulse.stop();
  }, [checkedIn, pulseAnim]);

  // ── Check-in mutation — via hook layer ────────────────────────────────────
  const checkInMutation = useRecordCheckIn(userId);

  const handleCheckIn = () => {
    if (checkedIn || checkInMutation.isPending || !userId) return;

    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});

    // Tap pop animation
    Animated.sequence([
      Animated.spring(scale, { toValue: 0.92, useNativeDriver: true, speed: 40 }),
      Animated.spring(scale, { toValue: 1.05, useNativeDriver: true, speed: 20 }),
      Animated.spring(scale, { toValue: 1, useNativeDriver: true, speed: 15 }),
    ]).start();

    checkInMutation.mutate();
  };

  // ── Render ─────────────────────────────────────────────────────────────────
  if (userRole === 'caregiver' || isCaregiverOnly) {
    return null;
  }

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* ── Top Bar ──────────────────────────────────────────────────────── */}
        <View style={styles.topBar}>
          <Text style={styles.brandTitle}>PearTap</Text>
        </View>

        {/* ── Headline Section ────────────────────────────────────────────── */}
        <View style={styles.headlineSection}>
          <Text style={styles.dateLabel}>{todayFormatted}</Text>
          <Text style={styles.heroTitle}>A little moment{'\n'}for yourself.</Text>
          <Text style={styles.heroSubtitle}>{userGreeting}</Text>
        </View>

        {/* ── Central Circular Button Widget ──────────────────────────────── */}
        <View style={styles.widgetWrapper}>
          {/* Outer concentric halo ring */}
          <Animated.View
            style={[
              styles.outerRing,
              checkedIn ? styles.outerRingDone : { transform: [{ scale: pulseAnim }] },
            ]}
          >
            {/* Inner Tap Button */}
            <Animated.View style={{ transform: [{ scale }] }}>
              <TouchableOpacity
                style={[styles.checkInBtn, checkedIn && styles.checkInBtnDone]}
                onPress={handleCheckIn}
                activeOpacity={0.88}
                accessibilityRole="button"
                accessibilityLabel={checkedIn ? 'Checked in' : 'I’m okay, tap to check in'}
                disabled={checkedIn || checkInMutation.isPending || (isCheckInLoading && !latestCheckIn)}
              >
                {checkInMutation.isPending || (isCheckInLoading && !latestCheckIn) ? (
                  <ActivityIndicator color={colors.brand[600]} size="large" />
                ) : checkedIn ? (
                  <View style={styles.btnContent}>
                    <Ionicons name="checkmark-circle-outline" size={46} color={colors.success} />
                    <Text style={[styles.btnTitle, styles.btnTitleDone]}>I’m okay</Text>
                    <Text style={styles.btnSubtextDone}>Checked in</Text>
                  </View>
                ) : (
                  <View style={styles.btnContent}>
                    <Ionicons name="heart-outline" size={44} color={colors.brand[600]} />
                    <Text style={styles.btnTitle}>I’m okay</Text>
                    <Text style={styles.btnSubtext}>Tap to check in</Text>
                  </View>
                )}
              </TouchableOpacity>
            </Animated.View>
          </Animated.View>
        </View>

        {/* ── Caption ─────────────────────────────────────────────────────── */}
        <View style={styles.captionContainer}>
          {!checkedIn && checkInDue ? (
            <>
              <Text style={styles.dueAlertTitle}>
                {lastCheckInDateStr
                  ? `Please hurry. Your last check-in was on ${lastCheckInDateStr}.`
                  : 'Please hurry. You have not checked in yet.'}
              </Text>
              <Text style={styles.captionSub}>No alert is sent when you check in.</Text>
            </>
          ) : !checkedIn ? (
            <>
              <Text style={styles.captionTitle}>
                Your check-in opens at {formatTimeSnippet(profile?.reminder_time)}.
              </Text>
              <Text style={styles.captionSub}>You can still check in early whenever you like.</Text>
            </>
          ) : (
            <>
              <Text style={styles.captionTitle}>One tap. Then back to your day.</Text>
              <Text style={styles.captionSub}>No alert is sent when you check in.</Text>
            </>
          )}
        </View>

        {/* ── Rhythm Summary Card ─────────────────────────────────────────── */}
        <TouchableOpacity
          style={styles.rhythmCard}
          onPress={() => router.push('/settings/rhythm')}
          activeOpacity={0.85}
          accessibilityLabel="Check-in rhythm and reminder time"
        >
          <View style={styles.rhythmCol}>
            <Text style={styles.rhythmColLabel}>Your rhythm</Text>
            <Text style={styles.rhythmColValue}>
              {frequencyDays === 1 ? 'Every day' : `Every ${frequencyDays} days`}
            </Text>
          </View>
          <View style={styles.rhythmDivider} />
          <View style={styles.rhythmCol}>
            <Text style={styles.rhythmColLabel}>Reminder</Text>
            <Text style={styles.rhythmColValue}>
              {formatTimeSnippet(profile?.reminder_time)}
            </Text>
          </View>
        </TouchableOpacity>

        {/* ── Check-in error ───────────────────────────────────────────────── */}
        {checkInMutation.isError && (
          <View style={styles.errorBanner}>
            <Text style={styles.errorText}>
              Could not record check-in. Please try again.
            </Text>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.sky.bg },
  scrollContent: {
    paddingHorizontal: spacing[6],
    paddingBottom: spacing[8],
    gap: spacing[4],
    alignItems: 'center',
  },

  // Top Bar
  topBar: {
    width: '100%',
    paddingTop: spacing[2],
  },
  brandTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: colors.brand[900],
    letterSpacing: -0.5,
  },

  // Headline
  headlineSection: {
    width: '100%',
    gap: 6,
    marginTop: spacing[1],
  },
  dateLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.grey[500],
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
  heroTitle: {
    fontSize: 34,
    lineHeight: 40,
    fontWeight: '800',
    color: colors.brand[900],
    letterSpacing: -0.6,
  },
  heroSubtitle: {
    fontSize: fontSizes.md,
    lineHeight: 22,
    color: colors.grey[600],
    marginTop: 2,
  },

  // Circular Button Widget
  widgetWrapper: {
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: spacing[2],
  },
  outerRing: {
    width: OUTER_RING_SIZE,
    height: OUTER_RING_SIZE,
    borderRadius: OUTER_RING_SIZE / 2,
    backgroundColor: 'rgba(219, 239, 254, 0.45)',
    borderWidth: 1.5,
    borderColor: colors.brand[100],
    alignItems: 'center',
    justifyContent: 'center',
  },
  outerRingDone: {
    backgroundColor: colors.surface.successLight,
    borderColor: colors.surface.successBorder,
  },
  checkInBtn: {
    width: INNER_BUTTON_SIZE,
    height: INNER_BUTTON_SIZE,
    borderRadius: INNER_BUTTON_SIZE / 2,
    backgroundColor: colors.white,
    borderWidth: 1.5,
    borderColor: colors.brand[200],
    alignItems: 'center',
    justifyContent: 'center',
    ...shadows.card,
  },
  checkInBtnDone: {
    borderColor: colors.surface.successBorder,
    backgroundColor: colors.white,
  },
  btnContent: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnTitle: {
    fontSize: 25,
    fontWeight: '800',
    color: colors.brand[900],
    letterSpacing: -0.5,
    marginTop: 4,
  },
  btnTitleDone: {
    color: colors.surface.successText,
  },
  btnSubtext: {
    fontSize: fontSizes.sm,
    fontWeight: fontWeights.medium,
    color: colors.brand[600],
    marginTop: 2,
  },
  btnSubtextDone: {
    fontSize: fontSizes.sm,
    fontWeight: fontWeights.medium,
    color: colors.surface.successDark,
    marginTop: 2,
  },

  // Caption
  captionContainer: {
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: spacing[4],
  },
  dueAlertTitle: {
    fontSize: 15,
    fontWeight: fontWeights.semibold,
    color: colors.brand[900],
    textAlign: 'center',
    lineHeight: 21,
  },
  captionTitle: {
    fontSize: 15,
    fontWeight: fontWeights.medium,
    color: colors.grey[700],
    textAlign: 'center',
  },
  captionSub: {
    fontSize: fontSizes.xs,
    color: colors.grey[500],
    textAlign: 'center',
  },

  // Rhythm Card
  rhythmCard: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
    backgroundColor: colors.white,
    borderRadius: radii.xl,
    paddingVertical: spacing[4],
    paddingHorizontal: spacing[5],
    borderWidth: 1,
    borderColor: colors.brand[100],
    marginTop: spacing[2],
    ...shadows.card,
  },
  rhythmCol: {
    flex: 1,
    gap: 4,
  },
  rhythmColLabel: {
    fontSize: fontSizes.xs,
    color: colors.grey[500],
    fontWeight: fontWeights.medium,
  },
  rhythmColValue: {
    fontSize: fontSizes.md,
    fontWeight: fontWeights.bold,
    color: colors.brand[900],
  },
  rhythmDivider: {
    width: 1,
    height: 36,
    backgroundColor: colors.brand[100],
    marginHorizontal: spacing[4],
  },

  // Error
  errorBanner: {
    width: '100%',
    backgroundColor: colors.surface.dangerSubtle,
    borderRadius: radii.lg,
    padding: spacing[3],
    borderWidth: 1,
    borderColor: colors.surface.dangerBorderSubtle,
  },
  errorText: { color: colors.surface.dangerText, fontSize: fontSizes.sm, textAlign: 'center' },
});
