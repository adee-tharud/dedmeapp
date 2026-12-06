/**
 * Role selection screen — shown immediately after sign-up.
 * The user picks whether they are:
 *   A) Someone who needs safety monitoring (the existing flow), or
 *   B) A caregiver joining via an invite code (new flow).
 *
 * A name edited during signup is saved here using the verified session.
 */
import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
} from 'react-native';
import { Redirect, router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { colors, fontSizes, fontWeights, radii, spacing } from '@/theme/tokens';
import { finishPendingSignup, useAuth } from '@/features/auth';

// ── Pear Mark icon ────────────────────────────────────────────────────────────
function PearMark({ size = 22, color = colors.brand[600] }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 25 25" fill="none">
      <Path
        d="M12.5 5.41598C7.95455 5.41598 6.81818 7.97042 5.68182 10.5249C4.54545 13.0793 0 14.7823 0 18.1882C0 22.4456 5.68182 25 12.5 25C19.3182 25 25 22.4456 25 18.1882C25 14.7823 20.4545 13.0793 19.3182 10.5249C18.1818 7.97042 17.0455 5.41598 12.5 5.41598ZM13.6364 3.71303C13.6364 0.307111 18.1818 -0.544368 22.7273 0.307111C21.5909 3.71303 18.1818 5.41598 13.6364 3.71303Z"
        fill={color}
      />
    </Svg>
  );
}

// ── Heart icon (for Monitor / "I want care") ──────────────────────────────────
function HeartIcon({ color = colors.brand[600] }: { color?: string }) {
  return (
    <Svg width={24} height={24} viewBox="0 0 24 24" fill="none">
      <Path
        d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"
        stroke={color}
        strokeWidth={1.8}
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

// ── Hands icon (for Caregiver) ────────────────────────────────────────────────
function HandsIcon({ color = colors.brand[600] }: { color?: string }) {
  return (
    <Svg width={24} height={24} viewBox="0 0 24 24" fill="none">
      <Path
        d="M18 11V8a2 2 0 0 0-4 0v3M14 8V6a2 2 0 0 0-4 0v2M10 8a2 2 0 0 0-4 0v6l-1-1a2 2 0 0 0-2.83 2.83l4 4A6 6 0 0 0 8 21h6a6 6 0 0 0 6-6v-4a2 2 0 0 0-4 0"
        stroke={color}
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </Svg>
  );
}

// ── Role card data ────────────────────────────────────────────────────────────
const ROLES = [
  {
    key: 'member' as const,
    Icon: HeartIcon,
    title: 'I want care',
    description: "I'd like daily check-in support and a trusted person looking out for me.",
  },
  {
    key: 'caregiver' as const,
    Icon: HandsIcon,
    title: 'Caregiver',
    description: "I'm here to support someone else and be part of their trusted circle.",
  },
];

type RoleKey = 'member' | 'caregiver';

// ── Screen ────────────────────────────────────────────────────────────────────
export default function RoleSelectScreen() {
  const { user, pendingCaregiverInvite } = useAuth();
  const [selected, setSelected] = useState<RoleKey | null>(null);
  const [nameSave, setNameSave] = useState<{ userId: string; saved: boolean }>();
  const [nameSaveAttempt, setNameSaveAttempt] = useState(0);
  const verifiedId = user?.id;
  const verifiedEmail = user?.email;
  const canContinue = !!verifiedId && (!verifiedEmail || (nameSave?.userId === verifiedId && nameSave.saved));
  const nameSaveFailed = !!verifiedId && nameSave?.userId === verifiedId && !nameSave.saved;

  useEffect(() => {
    if (!verifiedId || !verifiedEmail) return;
    let active = true;
    void finishPendingSignup(verifiedId, verifiedEmail).then(() => {
      if (active) setNameSave({ userId: verifiedId, saved: true });
    }).catch(() => {
      if (active) setNameSave({ userId: verifiedId, saved: false });
    });
    return () => { active = false; };
  }, [verifiedId, verifiedEmail, nameSaveAttempt]);

  if (canContinue && pendingCaregiverInvite) {
    return <Redirect href="/(onboarding)/caregiver-join" />;
  }

  const handleContinue = () => {
    if (!selected || !canContinue) return;
    if (selected === 'member') {
      // Explain the trusted-circle alert immediately before caregiver setup.
      router.push({
        pathname: '/(onboarding)/trusted-circle',
        params: { userId: verifiedId },
      });
    } else {
      // New caregiver invite-code flow
      router.push({
        pathname: '/(onboarding)/caregiver-join',
        params: { userId: verifiedId },
      });
    }
  };

  const footerText = selected === 'member'
    ? "Next, add your caregiver's details."
    : selected === 'caregiver'
    ? "Next, enter your invite code."
    : "Choose how you'll use pear tap.";

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right', 'bottom']}>
      <View style={styles.container}>

        {/* ── Logo row ─────────────────────────────────────────────────── */}
        <View style={styles.logoRow}>
          <PearMark size={22} color={colors.brand[600]} />
          <Text style={styles.logoText}>pear tap</Text>
        </View>

        <View style={styles.sectionMeta}>
          <Text style={styles.sectionLabel}>YOUR ROLE</Text>
          <Text style={styles.sectionContext}>Sign up</Text>
        </View>

        {/* ── Heading ──────────────────────────────────────────────────── */}
        <View style={styles.headingBlock}>
          <Text style={styles.headline}>A little about you.</Text>
          <Text style={styles.subtitle}>How would you like to use pear tap?</Text>
        </View>

        {/* ── Role cards ───────────────────────────────────────────────── */}
        <View style={styles.cards}>
          {ROLES.map((role) => {
            const isSelected = selected === role.key;
            return (
              <TouchableOpacity
                key={role.key}
                style={[styles.card, isSelected && styles.cardSelected]}
                onPress={() => setSelected(role.key)}
                activeOpacity={0.85}
                accessibilityRole="radio"
                accessibilityState={{ checked: isSelected }}
                accessibilityLabel={role.title}
              >
                {/* Icon + radio row */}
                <View style={styles.cardTop}>
                  <View style={[styles.iconWrap, isSelected && styles.iconWrapSelected]}>
                    <role.Icon color={isSelected ? colors.brand[600] : colors.grey[400]} />
                  </View>
                  {/* Radio button */}
                  <View style={[styles.radioOuter, isSelected && styles.radioOuterSelected]}>
                    {isSelected && <View style={styles.radioInner} />}
                  </View>
                </View>

                <Text style={[styles.cardTitle, isSelected && styles.cardTitleSelected]}>
                  {role.title}
                </Text>
                <Text style={styles.cardDesc}>{role.description}</Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* ── Spacer ───────────────────────────────────────────────────── */}
        <View style={styles.spacer} />

        {/* ── Continue button ──────────────────────────────────────────── */}
        {nameSaveFailed && (
          <Text style={styles.nameSaveError} accessibilityRole="alert">
            Your email is verified. We couldn’t save your updated name.
          </Text>
        )}
        <TouchableOpacity
          style={[styles.btn, !nameSaveFailed && (!selected || !canContinue) && styles.btnDisabled]}
          onPress={nameSaveFailed ? () => {
            setNameSave(undefined);
            setNameSaveAttempt(attempt => attempt + 1);
          } : handleContinue}
          disabled={!nameSaveFailed && (!selected || !canContinue)}
          activeOpacity={0.88}
          accessibilityRole="button"
        >
          <Text style={styles.btnText}>
            {nameSaveFailed ? 'Retry saving name' : canContinue ? 'Continue' : 'Finishing signup…'}
          </Text>
        </TouchableOpacity>

        {/* ── Footer note ──────────────────────────────────────────────── */}
        <Text style={styles.footNote}>{footerText}</Text>

      </View>
    </SafeAreaView>
  );
}

// ── Styles ────────────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
  nameSaveError: {
    color: colors.danger,
    fontSize: fontSizes.sm,
    marginBottom: spacing[3],
    textAlign: 'center',
  },
  safe: {
    flex: 1,
    backgroundColor: colors.white,
  },
  container: {
    flex: 1,
    paddingHorizontal: spacing[6],
    paddingTop: spacing[2],
    paddingBottom: spacing[8],
  },

  // Logo
  logoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing[2],
    paddingTop: spacing[2],
    paddingBottom: spacing[5],
  },
  logoText: {
    fontSize: fontSizes.xl,
    fontWeight: fontWeights.semibold,
    color: colors.brand[900],
    letterSpacing: -0.2,
  },

  sectionMeta: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing[5],
  },
  sectionLabel: {
    fontSize: 11,
    color: colors.grey[400],
    letterSpacing: 0.4,
  },
  sectionContext: {
    fontSize: fontSizes.sm,
    color: colors.grey[400],
  },

  // Heading
  headingBlock: {
    gap: spacing[2],
    marginBottom: spacing[5],
  },
  headline: {
    fontSize: 30,
    fontWeight: fontWeights.extrabold,
    color: colors.brand[900],
    letterSpacing: -0.6,
    lineHeight: 36,
  },
  subtitle: {
    fontSize: fontSizes.sm,
    color: colors.grey[500],
    lineHeight: fontSizes.sm * 1.5,
  },

  // Cards
  cards: {
    gap: spacing[4],
  },
  card: {
    backgroundColor: colors.white,
    borderRadius: radii.xl,
    padding: spacing[5],
    gap: spacing[3],
    borderWidth: 1.5,
    borderColor: colors.grey[200],
  },
  cardSelected: {
    backgroundColor: colors.brand[50],
    borderColor: colors.brand[500],
    borderWidth: 2,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  iconWrap: {
    width: 44,
    height: 44,
    borderRadius: radii.lg,
    backgroundColor: colors.grey[100],
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconWrapSelected: {
    backgroundColor: colors.brand[100],
  },
  radioOuter: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: colors.grey[300],
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioOuterSelected: {
    borderColor: colors.brand[600],
  },
  radioInner: {
    width: 11,
    height: 11,
    borderRadius: 6,
    backgroundColor: colors.brand[600],
  },
  cardTitle: {
    fontSize: fontSizes.lg,
    fontWeight: fontWeights.bold,
    color: colors.grey[700],
    letterSpacing: -0.2,
  },
  cardTitleSelected: {
    color: colors.brand[900],
  },
  cardDesc: {
    fontSize: fontSizes.sm,
    color: colors.grey[500],
    lineHeight: fontSizes.sm * 1.55,
  },

  // Spacer
  spacer: { flex: 1 },

  // Button
  btn: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.brand[600],
    borderRadius: radii.full,
    paddingVertical: 18,
    width: '100%',
    shadowColor: colors.brand[800],
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.25,
    shadowRadius: 14,
    elevation: 6,
  },
  btnDisabled: {
    opacity: 0.5,
  },
  btnText: {
    textAlign: 'center',
    fontSize: fontSizes.md,
    fontWeight: fontWeights.bold,
    color: colors.white,
    letterSpacing: 0.2,
  },

  // Footer
  footNote: {
    textAlign: 'center',
    fontSize: fontSizes.xs,
    color: colors.grey[400],
    marginTop: spacing[4],
  },
});
