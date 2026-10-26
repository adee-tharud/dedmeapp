import React from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button } from '@/components/ui/Button';
import { useAuth, useProfile } from '@/features/auth';
import { formatReminderTime } from '@/features/settings/reminder-time.utils';
import { colors, fontSizes, fontWeights, radii, spacing } from '@/theme/tokens';

export default function SafetyPlanScreen() {
  const { userRole } = useAuth();
  const { data: profile } = useProfile();
  const reminderTime = formatReminderTime(profile?.reminder_time);

  const steps = [
    {
      title: 'Your check-in is due',
      description: `Your cadence is every day. Your reminder is set for ${reminderTime}.`,
    },
    {
      title: 'A gentle first reminder',
      description: 'We remind you to check in. Your caregivers are not contacted yet.',
    },
    {
      title: 'A second reminder',
      description: `After your ${profile?.grace_period_hours ?? 24}-hour grace window, we try again.`,
    },
    {
      title: 'Your circle is contacted',
      description: `After another ${profile?.grace_period_hours ?? 24}-hour window, caregivers are asked to check on you.`,
    },
    {
      title: 'Message-release decision',
      description: 'A caregiver’s “They need help” response releases messages. With no response, release follows the 36-hour caregiver decision window.',
    },
  ];

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backButton} accessibilityRole="button" accessibilityLabel="Go back">
          <Ionicons name="arrow-back" size={24} color={colors.brand[900]} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Your safety plan</Text>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={styles.title}>Care, without{`\n`}the constant calls.</Text>
        <Text style={styles.subtitle}>Know exactly what happens if you miss a check-in.</Text>

        <View style={styles.timeline}>
          {steps.map((step, index) => (
            <View key={step.title} style={styles.timelineRow}>
              <View style={styles.markerColumn}>
                <View style={styles.marker} />
                {index < steps.length - 1 && <View style={styles.line} />}
              </View>
              <View style={styles.stepContent}>
                <Text style={styles.stepTitle}>{step.title}</Text>
                <Text style={styles.stepDescription}>{step.description}</Text>
              </View>
            </View>
          ))}
        </View>

        {userRole !== 'caregiver' && (
          <View style={styles.actions}>
            <Button label="Take a quick tour" onPress={() => router.push('/settings/rhythm?tour=1')} />
            <TouchableOpacity onPress={() => router.push('/settings/rhythm')} accessibilityRole="button" accessibilityLabel="Edit reminder time">
              <Text style={styles.editLink}>Edit reminder time</Text>
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.grey[50] },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing[4], paddingHorizontal: spacing[5], paddingVertical: spacing[4] },
  backButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: radii.full },
  headerTitle: { fontSize: fontSizes.xl, fontWeight: fontWeights.bold, color: colors.brand[900] },
  content: { paddingHorizontal: spacing[6], paddingTop: spacing[7], paddingBottom: spacing[12], gap: spacing[6] },
  title: { fontSize: 44, fontWeight: fontWeights.extrabold, lineHeight: 52, letterSpacing: -1.5, color: colors.brand[900] },
  subtitle: { maxWidth: 600, fontSize: fontSizes['2xl'], lineHeight: 34, color: colors.grey[600] },
  timeline: { gap: 0 },
  timelineRow: { flexDirection: 'row', minHeight: 142 },
  markerColumn: { width: 76, alignItems: 'center' },
  marker: { width: 24, height: 24, borderRadius: radii.full, borderWidth: 2, borderColor: colors.brand[200], backgroundColor: colors.grey[50] },
  line: { flex: 1, width: 2, marginVertical: -1, backgroundColor: colors.brand[100] },
  stepContent: { flex: 1, gap: spacing[2], paddingTop: spacing[1], paddingBottom: spacing[6] },
  stepTitle: { fontSize: fontSizes.xl, fontWeight: fontWeights.bold, color: colors.brand[900] },
  stepDescription: { fontSize: fontSizes.lg, lineHeight: 28, color: colors.grey[600] },
  actions: { gap: spacing[4] },
  editLink: { textAlign: 'center', fontSize: fontSizes.md, fontWeight: fontWeights.bold, color: colors.brand[700] },
});
