import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Animated,
} from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Button } from '../../../components/ui/Button';
import { colors, fontSizes, fontWeights, radii, spacing } from '../../../theme/tokens';

// Store Animated.Values in useState so they're plain variables (not refs),
// satisfying the react-hooks/refs rule while keeping the same runtime behaviour.
// useState with a function initialiser guarantees a single Animated.Value instance.
export default function Step5Screen() {
  const [scale] = useState(() => new Animated.Value(0.7));
  const [opacity] = useState(() => new Animated.Value(0));

  useEffect(() => {
    Animated.parallel([
      Animated.spring(scale, { toValue: 1, useNativeDriver: true, damping: 12, stiffness: 120 }),
      Animated.timing(opacity, { toValue: 1, duration: 400, useNativeDriver: true }),
    ]).start();
  }, [opacity, scale]);

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <Animated.View style={[styles.container, { opacity }]}>
        <View style={styles.header}>
          <Text style={styles.headerTitle}>Secure messages</Text>
        </View>

        <View style={styles.content}>
          <Animated.View style={[styles.messageIcon, { transform: [{ scale }] }]}>
            <View style={styles.messageIconTile}>
              <Ionicons name="mail-outline" size={42} color={colors.brand[600]} />
            </View>
            <View style={styles.lockBadge}>
              <Ionicons name="lock-closed-outline" size={18} color={colors.white} />
            </View>
          </Animated.View>

          <View style={styles.textBlock}>
            <Text style={styles.eyebrow}>SAFELY TUCKED AWAY</Text>
            <Text style={styles.title}>Your message{`\n`}is ready</Text>
            <Text style={styles.subtitle}>One less thing to worry about.</Text>
          </View>

          <View style={styles.privacyCard}>
            <View style={styles.privacyIcon}>
              <Ionicons name="shield-checkmark-outline" size={19} color={colors.brand[600]} />
            </View>
            <View style={styles.privacyCopy}>
              <Text style={styles.privacyTitle}>Private until it’s needed</Text>
              <Text style={styles.privacyText}>
                Your check-in plan includes a welfare check with your connected caregivers before your message can be released.
              </Text>
            </View>
          </View>

          <View style={styles.hintRow}>
            <Ionicons name="create-outline" size={19} color={colors.brand[600]} />
            <Text style={styles.hintText}>You can change or deactivate it anytime before it sends.</Text>
          </View>
        </View>

        <View style={styles.spacer} />

        <View style={styles.actionFooter}>
          <Button
            label="Back to messages"
            onPress={() => router.replace('/(tabs)/messages')}
            style={styles.backBtn}
          />
        </View>
      </Animated.View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.sky.bg },
  container: { flex: 1, paddingHorizontal: spacing[5] },
  header: { minHeight: 56, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { fontSize: fontSizes.md, fontWeight: fontWeights.bold, color: colors.brand[900] },
  content: { alignItems: 'center', gap: spacing[5], paddingTop: spacing[7] },
  messageIcon: { width: 116, height: 116, position: 'relative' },
  messageIconTile: {
    width: 116,
    height: 116,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii['2xl'],
    backgroundColor: colors.brand[100],
  },
  lockBadge: {
    position: 'absolute',
    right: -5,
    bottom: -5,
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.full,
    borderWidth: 3,
    borderColor: colors.sky.bg,
    backgroundColor: colors.brand[600],
  },
  textBlock: { alignItems: 'center', gap: spacing[3] },
  eyebrow: {
    fontSize: 10,
    fontWeight: fontWeights.extrabold,
    color: colors.brand[600],
    letterSpacing: 0.8,
    textAlign: 'center',
  },
  title: {
    fontSize: fontSizes['3xl'],
    fontWeight: fontWeights.extrabold,
    color: colors.brand[900],
    letterSpacing: -0.5,
    textAlign: 'center',
    lineHeight: 38,
  },
  subtitle: {
    fontSize: fontSizes.sm,
    color: colors.grey[500],
    textAlign: 'center',
    lineHeight: 21,
  },
  privacyCard: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing[3],
    padding: spacing[4],
    borderRadius: radii['2xl'],
    backgroundColor: colors.white,
  },
  privacyIcon: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.md,
    backgroundColor: colors.brand[50],
  },
  privacyCopy: { flex: 1, gap: spacing[1] },
  privacyTitle: { fontSize: fontSizes.sm, fontWeight: fontWeights.bold, color: colors.brand[900] },
  privacyText: { fontSize: fontSizes.xs, lineHeight: 18, color: colors.grey[500] },
  hintRow: { width: '100%', flexDirection: 'row', alignItems: 'flex-start', gap: spacing[3] },
  hintText: { flex: 1, fontSize: fontSizes.xs, lineHeight: 18, color: colors.grey[500] },
  spacer: { flex: 1 },
  actionFooter: { paddingTop: spacing[4], paddingBottom: spacing[3] },
  backBtn: { width: '100%', borderRadius: radii.full },
});
