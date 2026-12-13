import React from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BackButton } from '@/components/common';
import { useAuth, useProfile } from '@/features/auth';
import { formatReminderTime } from '@/features/settings/reminder-time.utils';
import { colors, fontSizes, fontWeights, radii, spacing } from '@/theme/tokens';

export default function SafetyPlanScreen() {
  const { userRole } = useAuth();
  const { data: profile } = useProfile();
  const reminderTime = formatReminderTime(profile?.reminder_time);

  const steps = [
    {
      label: `AT ${reminderTime.toUpperCase()}`,
      title: 'Your check-in is due',
      description: `Your cadence is every day. Your reminder is set for ${reminderTime}.`,
    },
    {
      label: 'IF YOU HAVE NOT CHECKED IN',
      title: 'A gentle first reminder',
      description: 'We remind you to check in. Your caregivers are not contacted yet.',
    },
    {
      label: `AFTER ${profile?.grace_period_hours ?? 24} HOURS`,
      title: 'A second reminder',
      description: `After your ${profile?.grace_period_hours ?? 24}-hour grace window, we try again.`,
    },
    {
      label: `AFTER ANOTHER ${profile?.grace_period_hours ?? 24} HOURS`,
      title: 'Your circle is contacted',
      description: `After another ${profile?.grace_period_hours ?? 24}-hour window, your connected caregivers are asked to check on you. If nobody has accepted an invitation, this step waits.`,
    },
    {
      label: 'IF A RESPONSE IS NEEDED',
      title: 'Message-release decision',
      description: 'An emergency response or the 36-hour caregiver decision window allows delivery. Each message can wait an extra 48 hours. A check-in or caregiver safety resolution cancels pending sends. Delivery pauses if you lose your last connected caregiver.',
    },
  ];

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <View style={styles.headerSide}>
          <BackButton showArrow onPress={() => router.back()} />
        </View>
        <Text style={styles.headerTitle} accessibilityRole="header">Your safety plan</Text>
        <View style={styles.headerSide} />
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.hero}>
          <Text style={styles.eyebrow}>HOW YOUR PLAN WORKS</Text>
          <Text style={styles.title}>Care without constant calls.</Text>
          <Text style={styles.subtitle}>
            Gentle reminders come first. Your circle is only contacted if they go unanswered.
          </Text>
        </View>

        <View style={styles.reassuranceCard}>
          <View style={styles.reassuranceIcon}>
            <Ionicons name="shield-checkmark-outline" size={20} color={colors.brand[700]} />
          </View>
          <Text style={styles.reassuranceText}>
            You stay in control. We start with two reminders before asking your circle to check in.
          </Text>
        </View>

        <View style={styles.timelineSection}>
          <Text style={styles.sectionTitle}>Your plan, step by step</Text>
          <View style={styles.timeline}>
            {steps.map((step, index) => (
              <View key={step.title} style={styles.timelineRow}>
                <View style={styles.markerColumn}>
                  <View style={styles.marker}>
                    <Text style={styles.markerText}>{index + 1}</Text>
                  </View>
                  {index < steps.length - 1 && <View style={styles.line} />}
                </View>
                <View style={styles.stepContent}>
                  <Text style={styles.stepLabel}>{step.label}</Text>
                  <Text style={styles.stepTitle}>{step.title}</Text>
                  <Text style={styles.stepDescription}>{step.description}</Text>
                </View>
              </View>
            ))}
          </View>
        </View>

        {userRole !== 'caregiver' && (
          <View style={styles.actions}>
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
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[2],
    minHeight: 60,
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[2],
    borderBottomWidth: 1,
    borderBottomColor: colors.grey[100],
  },
  headerSide: { width: 72, flexShrink: 0 },
  headerTitle: {
    flex: 1,
    textAlign: 'center',
    fontSize: fontSizes.xl,
    fontWeight: fontWeights.bold,
    color: colors.brand[900],
  },
  content: { paddingHorizontal: spacing[5], paddingTop: spacing[6], paddingBottom: spacing[12], gap: spacing[6] },
  hero: { gap: spacing[3] },
  eyebrow: {
    fontSize: fontSizes.xs,
    fontWeight: fontWeights.extrabold,
    letterSpacing: 1.1,
    color: colors.brand[700],
  },
  title: {
    maxWidth: 480,
    fontSize: fontSizes['3xl'],
    fontWeight: fontWeights.extrabold,
    lineHeight: 36,
    letterSpacing: -0.7,
    color: colors.brand[900],
  },
  subtitle: { maxWidth: 520, fontSize: fontSizes.lg, lineHeight: 26, color: colors.grey[600] },
  reassuranceCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing[3],
    padding: spacing[4],
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.brand[100],
    backgroundColor: colors.brand[50],
  },
  reassuranceIcon: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.full,
    backgroundColor: colors.white,
  },
  reassuranceText: { flex: 1, fontSize: fontSizes.sm, lineHeight: 20, color: colors.brand[900], fontWeight: fontWeights.medium },
  timelineSection: { gap: spacing[4] },
  sectionTitle: { fontSize: fontSizes.xl, fontWeight: fontWeights.bold, color: colors.grey[800] },
  timeline: { gap: 0 },
  timelineRow: { flexDirection: 'row' },
  markerColumn: { width: 40, alignItems: 'center' },
  marker: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.full,
    borderWidth: 2,
    borderColor: colors.brand[300],
    backgroundColor: colors.white,
  },
  markerText: { fontSize: 12, fontWeight: fontWeights.extrabold, color: colors.brand[700] },
  line: { flex: 1, width: 2, marginVertical: spacing[1], backgroundColor: colors.brand[100] },
  stepContent: { flex: 1, gap: spacing[1], paddingTop: spacing[1], paddingBottom: spacing[6] },
  stepLabel: { fontSize: 11, fontWeight: fontWeights.extrabold, letterSpacing: 0.8, color: colors.brand[700] },
  stepTitle: { fontSize: fontSizes.lg, lineHeight: 24, fontWeight: fontWeights.bold, color: colors.brand[900] },
  stepDescription: { fontSize: fontSizes.md, lineHeight: 23, color: colors.grey[600] },
  actions: { gap: spacing[4], paddingTop: spacing[2] },
  editLink: { textAlign: 'center', fontSize: fontSizes.md, fontWeight: fontWeights.bold, color: colors.brand[700] },
});
