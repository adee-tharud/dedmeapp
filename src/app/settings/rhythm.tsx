import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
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
import { useAuth, useProfile } from '@/features/auth';
import { useUpdateSettings } from '@/features/settings';
import {
  dateToReminderTime,
  formatReminderTime,
  reminderTimeToDate,
} from '@/features/settings/reminder-time.utils';
import { markReminderGuideSeen } from '@/features/settings/settings-guide.service';
import { colors, fontSizes, fontWeights, radii, spacing, shadows } from '@/theme/tokens';

export default function CheckInRhythmScreen() {
  const { tour, welcome } = useLocalSearchParams<{ tour?: string; welcome?: string }>();
  const { user } = useAuth();
  const { data: profile, isLoading: profileLoading } = useProfile();
  const updateSettingsMutation = useUpdateSettings(user?.id ?? '');
  const { startTour } = useTourGuide();
  const userId = user?.id ?? '';

  const [pickerVisible, setPickerVisible] = useState(false);
  const [selectedTime, setSelectedTime] = useState(() => reminderTimeToDate());
  const guideStarted = useRef(false);

  const reminderLabel = formatReminderTime(profile?.reminder_time);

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
        value={selectedTime}
        mode="time"
        display={Platform.OS === 'ios' ? 'spinner' : 'default'}
        is24Hour={false}
        minuteInterval={5}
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
    [saveReminderTime, selectedTime],
  );

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => router.back()}
          style={styles.backButton}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Ionicons name="arrow-back" size={22} color={colors.brand[900]} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Check-in reminder</Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.heroIcon}>
          <Ionicons name="time-outline" size={34} color={colors.brand[700]} />
        </View>
        <Text style={styles.title}>Choose a time that feels right.</Text>
        <Text style={styles.subtitle}>
          Your reminder is set for every day. PearTap uses this time in your current time zone to begin your check-in window.
        </Text>

        <TourTarget id="reminder-time-card" style={styles.reminderTarget}>
          <TouchableOpacity
            style={styles.reminderCard}
            activeOpacity={0.8}
            onPress={openTimePicker}
            accessibilityRole="button"
            accessibilityLabel={`Change daily check-in reminder. Currently ${reminderLabel}`}
          >
            <View style={styles.reminderIcon}>
              <Ionicons name="notifications-outline" size={22} color={colors.brand[700]} />
            </View>
            <View style={styles.reminderText}>
              <Text style={styles.reminderLabel}>Daily reminder</Text>
              {profileLoading ? (
                <ActivityIndicator size="small" color={colors.brand[600]} />
              ) : (
                <Text style={styles.reminderTime}>{reminderLabel}</Text>
              )}
            </View>
            <View style={styles.changePill}>
              <Text style={styles.changePillText}>Change</Text>
            </View>
          </TouchableOpacity>
        </TourTarget>

        <View style={styles.note}>
          <Ionicons name="information-circle-outline" size={19} color={colors.brand[700]} />
          <Text style={styles.noteText}>The default is 8:00 PM. Changing this affects future reminders, not any already-started safety check.</Text>
        </View>

        <Button
          label="Choose reminder time"
          onPress={openTimePicker}
          disabled={updateSettingsMutation.isPending}
          loading={updateSettingsMutation.isPending}
        />
      </ScrollView>

      {Platform.OS === 'android' && pickerVisible && picker}

      {Platform.OS === 'ios' && (
        <Modal visible={pickerVisible} transparent animationType="slide" onRequestClose={() => setPickerVisible(false)}>
          <View style={styles.modalOverlay}>
            <View style={styles.pickerCard}>
              <View style={styles.pickerHeader}>
                <Text style={styles.pickerTitle}>Reminder time</Text>
                <TouchableOpacity onPress={() => setPickerVisible(false)} accessibilityRole="button" accessibilityLabel="Cancel reminder time">
                  <Text style={styles.cancelText}>Cancel</Text>
                </TouchableOpacity>
              </View>
              {picker}
              <Button
                label={updateSettingsMutation.isPending ? 'Saving…' : `Save ${formatReminderTime(dateToReminderTime(selectedTime))}`}
                onPress={() => saveReminderTime(selectedTime)}
                disabled={updateSettingsMutation.isPending}
                loading={updateSettingsMutation.isPending}
              />
            </View>
          </View>
        </Modal>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.sky.bg },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing[5], paddingVertical: spacing[3] },
  headerTitle: { fontSize: fontSizes.lg, fontWeight: fontWeights.bold, color: colors.brand[900] },
  backButton: { width: 40, height: 40, borderRadius: radii.full, alignItems: 'center', justifyContent: 'center' },
  headerSpacer: { width: 40 },
  content: { padding: spacing[6], paddingTop: spacing[8], gap: spacing[5] },
  heroIcon: { width: 76, height: 76, borderRadius: radii.full, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.brand[100], alignSelf: 'center' },
  title: { fontSize: fontSizes['3xl'], fontWeight: fontWeights.extrabold, color: colors.brand[900], letterSpacing: -0.8, textAlign: 'center' },
  subtitle: { fontSize: fontSizes.md, lineHeight: fontSizes.md * 1.5, color: colors.grey[600], textAlign: 'center' },
  reminderTarget: { borderRadius: radii.xl },
  reminderCard: { flexDirection: 'row', alignItems: 'center', gap: spacing[4], backgroundColor: colors.white, borderRadius: radii.xl, padding: spacing[5], ...shadows.card },
  reminderIcon: { width: 46, height: 46, borderRadius: radii.md, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.brand[100] },
  reminderText: { flex: 1, gap: 2 },
  reminderLabel: { fontSize: fontSizes.sm, fontWeight: fontWeights.semibold, color: colors.grey[500] },
  reminderTime: { fontSize: fontSizes['2xl'], fontWeight: fontWeights.extrabold, color: colors.brand[900] },
  changePill: { backgroundColor: colors.brand[50], paddingHorizontal: spacing[3], paddingVertical: spacing[2], borderRadius: radii.full },
  changePillText: { color: colors.brand[700], fontSize: fontSizes.sm, fontWeight: fontWeights.bold },
  note: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing[2], backgroundColor: colors.surface.info, borderRadius: radii.md, padding: spacing[4] },
  noteText: { flex: 1, color: colors.accent.textMuted, fontSize: fontSizes.sm, lineHeight: fontSizes.sm * 1.45 },
  modalOverlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: colors.overlay },
  pickerCard: { gap: spacing[4], padding: spacing[5], backgroundColor: colors.white, borderTopLeftRadius: radii['2xl'], borderTopRightRadius: radii['2xl'] },
  pickerHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  pickerTitle: { fontSize: fontSizes.xl, fontWeight: fontWeights.bold, color: colors.brand[900] },
  cancelText: { fontSize: fontSizes.md, fontWeight: fontWeights.semibold, color: colors.brand[700] },
});
