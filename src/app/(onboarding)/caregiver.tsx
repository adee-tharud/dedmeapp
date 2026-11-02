import React, { useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { Input } from '../../components/ui/Input';
import { colors, fontSizes, fontWeights, radii, spacing } from '../../theme/tokens';
import { useAuth } from '../../features/auth/AuthContext';
import { saveCaregiver } from '@/features/contacts';

const RELATIONSHIPS = ['Partner', 'Parent', 'Sibling', 'Sister', 'Brother', 'Friend', 'Child', 'Other'];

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

// ── Step bar ──────────────────────────────────────────────────────────────────
function StepBar() {
  return (
    <View style={stepStyles.row}>
      {[0, 1, 2, 3, 4].map((i) => (
        <View
          key={i}
          style={[stepStyles.pill, i <= 3 ? stepStyles.active : stepStyles.inactive]}
        />
      ))}
    </View>
  );
}
const stepStyles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing[2] },
  pill: { height: 4, borderRadius: radii.full },
  active:   { width: 32, backgroundColor: colors.brand[600] },
  inactive: { width: 20, backgroundColor: colors.brand[200] },
});

// ── Mail icon suffix ──────────────────────────────────────────────────────────
function MailIcon() {
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
      <Path
        d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"
        stroke={colors.grey[400]}
        strokeWidth={1.6}
        fill="none"
      />
      <Path d="M22 6L12 13 2 6" stroke={colors.grey[400]} strokeWidth={1.6} strokeLinecap="round" fill="none" />
    </Svg>
  );
}

// ── Phone icon suffix ─────────────────────────────────────────────────────────
function PhoneIcon() {
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
      <Path
        d="M22 16.92v3a2 2 0 01-2.18 2 19.79 19.79 0 01-8.63-3.07A19.5 19.5 0 013.07 12a19.79 19.79 0 01-3.07-8.67A2 2 0 012 1.5h3a2 2 0 012 1.72c.127.96.361 1.903.7 2.81a2 2 0 01-.45 2.11L6.09 9.91a16 16 0 006 6l1.27-1.27a2 2 0 012.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0122 16.92z"
        stroke={colors.grey[400]}
        strokeWidth={1.6}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </Svg>
  );
}

export default function CaregiverScreen() {
  // Session is active after OTP verification; fall back to route param if needed.
  const params = useLocalSearchParams<{ userId?: string }>();
  const { user } = useAuth();
  const userId = user?.id ?? params.userId;
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [relationship, setRelationship] = useState('');
  const [showRelPicker, setShowRelPicker] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const canContinue = name.trim().length > 0 && email.trim().length > 0 && relationship.length > 0;

  const handleNext = async () => {
    if (!canContinue) return;
    if (!userId) {
      setError('Session expired. Please go back and sign in again.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      await saveCaregiver({
        userId,
        name,
        email,
        phone:        phone || undefined,
        relationship: relationship || undefined,
      });
      router.push('/(onboarding)/plan');
    } catch (err: unknown) {
      console.error('[CaregiverScreen] saveCaregiver failed:', err);
      setError(err instanceof Error ? err.message : 'Could not save caregiver. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right', 'bottom']}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.kav}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* ── Logo row ─────────────────────────────────────────────────── */}
          <View style={styles.logoRow}>
            <PearMark size={22} color={colors.brand[600]} />
            <Text style={styles.logoText}>pear tap</Text>
          </View>

          {/* ── Step header ──────────────────────────────────────────────── */}
          <View style={styles.stepHeader}>
            <View style={styles.stepMeta}>
              <Text style={styles.stepLabel}>
                <Text style={styles.stepNumber}>04 / 05</Text>
                {'  ·  YOUR CAREGIVER'}
              </Text>
              <Text style={styles.stepRight}>Sign up</Text>
            </View>
            <StepBar />
          </View>

          {/* ── Heading ──────────────────────────────────────────────────── */}
          <View style={styles.headingBlock}>
            <Text style={styles.headline}>Your trusted person</Text>
            <Text style={styles.subtitle}>
              Who would you like to look out for you? Add their details below.
            </Text>
          </View>

          {/* ── Form ─────────────────────────────────────────────────────── */}
          <View style={styles.form}>
            <Input
              label="Name"
              placeholder="Maya Morgan"
              value={name}
              onChangeText={setName}
              textContentType="name"
            />
            <Input
              label="Email"
              placeholder="maya.morgan@email.com"
              keyboardType="email-address"
              value={email}
              onChangeText={setEmail}
              textContentType="emailAddress"
              suffix={<MailIcon />}
            />
            <Input
              label="Phone number"
              labelRight="(optional)"
              placeholder="Add a phone number"
              keyboardType="phone-pad"
              value={phone}
              onChangeText={setPhone}
              textContentType="telephoneNumber"
              suffix={<PhoneIcon />}
            />

            {/* Relationship dropdown */}
            <View style={styles.dropdownContainer}>
              <Text style={styles.dropdownLabel}>Who is this to you?</Text>
              <TouchableOpacity
                style={styles.dropdown}
                onPress={() => setShowRelPicker(p => !p)}
                accessibilityLabel="Select relationship"
              >
                <Text style={relationship ? styles.dropdownSelected : styles.dropdownPlaceholder}>
                  {relationship || 'Choose one'}
                </Text>
                <Text style={styles.dropdownChevron}>{showRelPicker ? '▲' : '▼'}</Text>
              </TouchableOpacity>

              {showRelPicker && (
                <View style={styles.pickerList}>
                  {RELATIONSHIPS.map(rel => (
                    <TouchableOpacity
                      key={rel}
                      style={[styles.pickerItem, relationship === rel && styles.pickerItemActive]}
                      onPress={() => {
                        setRelationship(rel);
                        setShowRelPicker(false);
                      }}
                    >
                      <Text style={[
                        styles.pickerItemText,
                        relationship === rel && styles.pickerItemTextActive,
                      ]}>
                        {rel}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              )}
            </View>
          </View>

          {/* ── Error banner ─────────────────────────────────────────────── */}
          {error !== '' && (
            <View style={styles.errorBanner}>
              <Text style={styles.errorBannerText}>{error}</Text>
            </View>
          )}

          {/* ── Spacer ───────────────────────────────────────────────────── */}
          <View style={styles.spacer} />

          {/* ── Continue button ──────────────────────────────────────────── */}
          <TouchableOpacity
            style={[styles.btn, (!canContinue || loading) && styles.btnDisabled]}
            activeOpacity={0.88}
            onPress={handleNext}
            disabled={!canContinue || loading}
            accessibilityRole="button"
            accessibilityLabel="Continue"
          >
            <Text style={styles.btnText}>
              {loading ? 'Saving…' : 'Continue'}
            </Text>
            {!loading && <Text style={styles.btnArrow}>→</Text>}
          </TouchableOpacity>

          {/* ── Footer ───────────────────────────────────────────────────── */}
          <Text style={styles.footNote}>Next, choose your subscription.</Text>

        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.white,
  },
  kav: { flex: 1 },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: spacing[6],
    paddingTop: spacing[2],
    paddingBottom: spacing[8],
    gap: spacing[5],
  },

  // Logo
  logoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing[2],
    paddingTop: spacing[2],
  },
  logoText: {
    fontSize: fontSizes.xl,
    fontWeight: fontWeights.semibold,
    color: colors.brand[900],
    letterSpacing: -0.2,
  },

  // Step header
  stepHeader: {
    gap: spacing[2],
  },
  stepMeta: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  stepLabel: {
    fontSize: 11,
    color: colors.grey[400],
    letterSpacing: 0.4,
  },
  stepNumber: {
    fontWeight: fontWeights.bold,
    color: colors.brand[600],
  },
  stepRight: {
    fontSize: fontSizes.sm,
    color: colors.grey[400],
  },

  // Heading
  headingBlock: {
    gap: spacing[2],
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
    lineHeight: fontSizes.sm * 1.6,
  },

  // Form
  form: {
    gap: spacing[4],
  },

  // Dropdown
  dropdownContainer: { gap: spacing[2] },
  dropdownLabel: {
    fontSize: fontSizes.sm,
    fontWeight: fontWeights.bold,
    color: colors.brand[900],
  },
  dropdown: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.white,
    borderRadius: radii.lg,
    borderWidth: 1.5,
    borderColor: colors.grey[200],
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[4],
  },
  dropdownPlaceholder: {
    fontSize: fontSizes.md,
    color: colors.grey[400],
  },
  dropdownSelected: {
    fontSize: fontSizes.md,
    color: colors.brand[900],
    fontWeight: fontWeights.medium,
  },
  dropdownChevron: {
    fontSize: fontSizes.xs,
    color: colors.grey[400],
  },
  pickerList: {
    backgroundColor: colors.white,
    borderRadius: radii.lg,
    borderWidth: 1.5,
    borderColor: colors.grey[200],
    overflow: 'hidden',
    marginTop: -spacing[2],
  },
  pickerItem: {
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[4],
    borderBottomWidth: 1,
    borderBottomColor: colors.grey[100],
  },
  pickerItemActive: {
    backgroundColor: colors.brand[50],
  },
  pickerItemText: {
    fontSize: fontSizes.md,
    color: colors.brand[900],
  },
  pickerItemTextActive: {
    fontWeight: fontWeights.bold,
    color: colors.brand[700],
  },

  // Error banner
  errorBanner: {
    backgroundColor: '#FEF2F2',
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: '#FECACA',
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[3],
  },
  errorBannerText: {
    fontSize: fontSizes.sm,
    color: colors.danger,
    fontWeight: fontWeights.medium,
  },

  // Spacer
  spacer: { flex: 1, minHeight: spacing[4] },

  // Button
  btn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing[3],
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
    fontSize: fontSizes.md,
    fontWeight: fontWeights.bold,
    color: colors.white,
    letterSpacing: 0.2,
  },
  btnArrow: {
    fontSize: fontSizes.lg,
    color: colors.white,
  },

  // Footer
  footNote: {
    textAlign: 'center',
    fontSize: fontSizes.xs,
    color: colors.grey[400],
  },
});
