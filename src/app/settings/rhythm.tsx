import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { TourTarget, useTourGuide } from '@wrack/react-native-tour-guide';
import { Button } from '@/components/ui/Button';
import { BackButton } from '@/components/common';
import { useAuth, useProfile } from '@/features/auth';
import { useUpdateSettings } from '@/features/settings';
import {
  dateToReminderTime,
  formatReminderTime,
  reminderTimeToDate,
} from '@/features/settings/reminder-time.utils';
import { markReminderGuideSeen } from '@/features/settings/settings-guide.service';
import { colors, fontSizes, fontWeights, radii, spacing } from '@/theme/tokens';

export default function CheckInRhythmScreen() {
  const { tour, welcome } = useLocalSearchParams<{ tour?: string; welcome?: string }>();
  const { user } = useAuth();
  const { data: profile, isLoading: profileLoading } = useProfile();
  const updateSettingsMutation = useUpdateSettings(user?.id ?? '');
  const { startTour } = useTourGuide();
  const userId = user?.id ?? '';

  const [pickerVisible, setPickerVisible] = useState(false);
  const [selectedTime, setSelectedTime] = useState<Date | null>(null);
  const guideStarted = useRef(false);

  const reminderLabel = formatReminderTime(profile?.reminder_time);
  const pickerTime = selectedTime ?? reminderTimeToDate(profile?.reminder_time);

  const saveReminderTime = useCallback(
    (time: Date) => {
      if (!userId) return;

      updateSettingsMutation.mutate(
        { reminderTime: dateToReminderTime(time) },
        {
          onSuccess: () => setPickerVisible(false),
          onError: () => Alert.alert('Could not save reminder', 'Please check your connection and try again.'),
        },
      );
    },
    [updateSettingsMutation, userId],
  );

  const openTimePicker = useCallback(() => {
    setSelectedTime(reminderTimeToDate(profile?.reminder_time));
    setPickerVisible(true);
  }, [profile?.reminder_time]);

  const startReminderTour = useCallback(() => {
    startTour(
      [
        {
          id: 'reminder-time',
          targetId: 'reminder-time-card',
          title: 'Choose your check-in time',
          description: `PearTap starts with a daily ${reminderLabel} reminder. Pick a time that fits your routine — you can change it any time in Settings.`,
          tooltipPosition: 'auto',
          spotlightPadding: 8,
          spotlightBorderRadius: radii.xl,
        },
      ],
      {
        tourId: 'reminder-time-intro',
        doneButtonText: 'Set my time',
        skipButtonText: 'Keep default',
        showStepCounter: false,
        tooltipStyles: {
          backgroundColor: colors.white,
          borderRadius: radii.xl,
          titleColor: colors.brand[900],
          descriptionColor: colors.grey[600],
          primaryButtonColor: colors.brand[600],
          buttonTextColor: colors.white,
          skipButtonColor: colors.brand[700],
        },
        spotlightStyles: { overlayColor: colors.brand[950], overlayOpacity: 0.7, enablePulse: true },
        onTourEnd: completed => {
          if (welcome === '1' && userId) {
            void markReminderGuideSeen(userId);
          }
          if (completed) openTimePicker();
        },
      },
    );
  }, [openTimePicker, reminderLabel, startTour, userId, welcome]);

  useEffect(() => {
    if (tour !== '1' || guideStarted.current) return;
    guideStarted.current = true;
    const timer = setTimeout(startReminderTour, 450);
    return () => clearTimeout(timer);
  }, [startReminderTour, tour]);

  const picker = useMemo(
    () => (
      <DateTimePicker
        value={pickerTime}
        mode="time"
        display={Platform.OS === 'ios' ? 'spinner' : 'default'}
        is24Hour={false}
        minuteInterval={5}
        style={styles.timePicker}
        onChange={(event: DateTimePickerEvent, time?: Date) => {
          if (event.type === 'dismissed') {
            setPickerVisible(false);
            return;
          }
          if (!time) return;
          setSelectedTime(time);
          if (Platform.OS === 'android') saveReminderTime(time);
        }}
      />
    ),
    [pickerTime, saveReminderTime],
  );

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <BackButton onPress={() => router.back()} />
        <Text style={styles.headerTitle}>Check-in reminder</Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.hero}>
          <Text style={styles.eyebrow}>MAKE TIME FOR PEACE OF MIND</Text>
          <Text style={styles.title}>A little check-in.{`\n`}A lot of reassurance.</Text>
          <Text style={styles.subtitle}>
            Pick a time that suits your day. We’ll send a gentle reminder at this time, every day.
          </Text>
        </View>

        <TourTarget id="reminder-time-card" style={styles.reminderTarget}>
          <View style={styles.reminderCard}>
            <View style={styles.reminderHeader}>
              <View style={styles.reminderTitleRow}>
                <View style={styles.reminderIcon}>
                  <Ionicons name="time-outline" size={19} color={colors.brand[700]} />
                </View>
                <Text style={styles.reminderLabel}>Daily check-in</Text>
              </View>
              {profileLoading ? (
                <ActivityIndicator size="small" color={colors.brand[600]} />
              ) : (
                <Text style={styles.currentReminder}>Current reminder: {reminderLabel}</Text>
              )}
            </View>

            {Platform.OS === 'ios' ? (
              <View style={styles.inlinePicker}>{picker}</View>
            ) : (
              <TouchableOpacity
                style={styles.androidPicker}
                activeOpacity={0.8}
                onPress={openTimePicker}
                accessibilityRole="button"
                accessibilityLabel={`Change daily check-in reminder. Currently ${reminderLabel}`}
              >
                <Text style={styles.androidPickerTime}>{formatReminderTime(dateToReminderTime(pickerTime))}</Text>
                <Text style={styles.androidPickerHint}>Tap to choose a new time</Text>
              </TouchableOpacity>
            )}

            <View style={styles.timezoneRow}>
              <Ionicons name="globe-outline" size={14} color={colors.grey[500]} />
              <Text style={styles.timezoneText}>Uses your current time zone</Text>
            </View>
          </View>
        </TourTarget>

        <View style={styles.note}>
          <Ionicons name="information-circle-outline" size={19} color={colors.brand[700]} />
          <Text style={styles.noteText}>Changes apply to future reminders. Any safety check already in progress stays the same.</Text>
        </View>

      </ScrollView>

      <View style={styles.actionFooter}>
        <Button
          label={Platform.OS === 'ios' ? 'Save reminder time' : 'Choose reminder time'}
          onPress={Platform.OS === 'ios' ? () => saveReminderTime(pickerTime) : openTimePicker}
          disabled={updateSettingsMutation.isPending}
          loading={updateSettingsMutation.isPending}
        />
        <Text style={styles.footerCaption}>Every day · In your local time</Text>
      </View>

      {Platform.OS === 'android' && pickerVisible && picker}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.sky.bg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 60,
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[2],
  },
  headerTitle: { fontSize: fontSizes.xl, fontWeight: fontWeights.bold, color: colors.brand[900] },
  headerSpacer: { width: 72 },
  scroll: { flex: 1 },
  content: { paddingHorizontal: spacing[5], paddingTop: spacing[7], paddingBottom: spacing[6], gap: spacing[5] },
  hero: { gap: spacing[2] },
  eyebrow: { fontSize: 10, fontWeight: fontWeights.extrabold, letterSpacing: 0.7, color: colors.brand[700] },
  title: { fontSize: 28, lineHeight: 36, fontWeight: fontWeights.extrabold, color: colors.brand[900], letterSpacing: -0.4 },
  subtitle: { fontSize: fontSizes.sm, lineHeight: 21, color: colors.grey[500] },
  reminderTarget: { borderRadius: radii['2xl'] },
  reminderCard: {
    backgroundColor: colors.white,
    borderRadius: radii['2xl'],
    padding: spacing[5],
    gap: spacing[3],
  },
  reminderHeader: { gap: spacing[1] },
  reminderTitleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[2] },
  reminderIcon: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center' },
  reminderLabel: { fontSize: fontSizes.md, fontWeight: fontWeights.bold, color: colors.brand[900] },
  currentReminder: { fontSize: fontSizes.xs, color: colors.grey[500] },
  inlinePicker: { alignItems: 'center', justifyContent: 'center' },
  timePicker: { alignSelf: 'stretch' },
  androidPicker: { alignItems: 'center', justifyContent: 'center', minHeight: 132, gap: spacing[1], borderRadius: radii.lg, backgroundColor: colors.brand[50] },
  androidPickerTime: { fontSize: fontSizes['4xl'], fontWeight: fontWeights.bold, color: colors.brand[900] },
  androidPickerHint: { fontSize: fontSizes.sm, color: colors.brand[700], fontWeight: fontWeights.semibold },
  timezoneRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[2], borderTopWidth: 1, borderTopColor: colors.grey[200], paddingTop: spacing[3] },
  timezoneText: { fontSize: fontSizes.xs, color: colors.grey[500] },
  note: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing[2], backgroundColor: colors.surface.info, borderRadius: radii.lg, padding: spacing[4] },
  noteText: { flex: 1, color: colors.accent.textMuted, fontSize: fontSizes.sm, lineHeight: 20 },
  actionFooter: {
    paddingHorizontal: spacing[5],
    paddingTop: spacing[3],
    paddingBottom: spacing[2],
    backgroundColor: colors.sky.bg,
    gap: spacing[2],
  },
  footerCaption: { textAlign: 'center', fontSize: fontSizes.xs, color: colors.grey[500] },
});
