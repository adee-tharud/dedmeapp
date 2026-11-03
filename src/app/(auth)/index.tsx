/**
 * Sign-up screen — step 1 of account creation.
 *
 * Security Guide §4: surface real Supabase errors (weak password, email
 * already registered) instead of always navigating forward on submit.
 * Security Guide §7: validate email properly with Zod, not .length > 0.
 */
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
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { Input } from '../../components/ui/Input';
import { colors, fontSizes, fontWeights, radii, spacing } from '../../theme/tokens';
import { getPendingSignup, signUpSchema, signUp, useAuth } from '@/features/auth';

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

// ── Step bar (5 pills matching the reference) ─────────────────────────────────
function StepBar() {
  return (
    <View style={stepStyles.row}>
      {[0, 1, 2, 3, 4].map((i) => (
        <View
          key={i}
          style={[stepStyles.pill, i === 0 ? stepStyles.active : stepStyles.inactive]}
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

export default function SignUpScreen() {
  const { session } = useAuth();
  const [name, setName]         = useState('');
  const [email, setEmail]       = useState('');
  const [password, setPassword] = useState('');
  const [error, setError]       = useState('');
  const [isLoading, setIsLoading] = useState(false);

  /** Derive the disabled state from Zod so the button rule matches the submit rule. */
  const parseResult = signUpSchema.safeParse({ name, email, password });
  const isFormValid = parseResult.success;

  const handleCreate = async () => {
    setError('');

    // Client-side Zod validation (UX convenience — server also validates)
    const result = signUpSchema.safeParse({ name, email, password });
    if (!result.success) {
      setError(result.error.issues[0].message);
      return;
    }

    setIsLoading(true);
    try {
      // If this device already has a valid unconfirmed registration for the
      // same address, resume it instead of issuing another signup request.
      // That keeps the original OTP usable after an interrupted flow.
      const pendingSignup = await getPendingSignup(result.data.email);
      if (pendingSignup) {
        router.push({
          pathname: '/(auth)/verify-otp',
          params: {
            email: result.data.email,
            context: 'signup',
            userId: pendingSignup.userId,
          },
        });
        return;
      }

      const data = await signUp(result.data);

      if (data.user) {
        // Navigate to OTP verification screen so the user enters the 6-digit code
        router.push({
          pathname: '/(auth)/verify-otp',
          params: {
            email: result.data.email,
            context: 'signup',
            userId: data.user.id,
          },
        });
      } else {
        // Unexpected: no user and no error — surface clearly.
        setError('Account could not be created. Please try again.');
      }
    } catch (err: unknown) {
      // Surface the real Supabase error message (§4: never fake success on failure)
      if (err instanceof Error) {
        setError(err.message);
      } else {
        setError('Something went wrong. Please try again.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  if (session) {
    return <View style={styles.safe} />;
  }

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
                <Text style={styles.stepNumber}>01 / 05</Text>
                {'  ·  YOUR ACCOUNT'}
              </Text>
              <Text style={styles.stepSignUp}>Sign up</Text>
            </View>
            <StepBar />
          </View>

          {/* ── Heading ──────────────────────────────────────────────────── */}
          <View style={styles.headingBlock}>
            <Text style={styles.headline}>Create an account</Text>
            <Text style={styles.subtitle}>A few details to get you started.</Text>
          </View>

          {/* ── Form ─────────────────────────────────────────────────────── */}
          <View style={styles.form}>
            <Input
              label="Username"
              placeholder="alexmorgan"
              autoCapitalize="none"
              autoCorrect={false}
              value={name}
              onChangeText={(v) => { setName(v); setError(''); }}
              textContentType="name"
            />
            <Input
              label="Email"
              placeholder="alex.morgan@email.com"
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              value={email}
              onChangeText={(v) => { setEmail(v); setError(''); }}
              textContentType="emailAddress"
            />
            <Input
              label="Password"
              placeholder="••••••••••••"
              secureTextEntry
              value={password}
              onChangeText={(v) => { setPassword(v); setError(''); }}
              textContentType="newPassword"
            />
          </View>

          {/* ── Email verification hint ───────────────────────────────────── */}
          <View style={styles.hint}>
            <View style={styles.hintIcon}>
              <Text style={styles.hintIconText}>✉</Text>
            </View>
            <Text style={styles.hintText}>Next, we&apos;ll verify your email.</Text>
          </View>

          {/* ── Error banner ─────────────────────────────────────────────── */}
          {error !== '' && (
            <View style={styles.errorBanner}>
              <Text style={styles.errorBannerText}>{error}</Text>
            </View>
          )}

          {/* ── Spacer pushes button toward bottom ───────────────────────── */}
          <View style={styles.spacer} />

          {/* ── Create account button ────────────────────────────────────── */}
          <TouchableOpacity
            style={[styles.btn, (!isFormValid || isLoading) && styles.btnDisabled]}
            activeOpacity={0.88}
            onPress={handleCreate}
            disabled={!isFormValid || isLoading}
            accessibilityRole="button"
            accessibilityLabel="Create account"
          >
            <Text style={styles.btnText}>
              {isLoading ? 'Creating account…' : 'Create account'}
            </Text>
            {!isLoading && <Text style={styles.btnArrow}>→</Text>}
          </TouchableOpacity>

          {/* ── Footer ───────────────────────────────────────────────────── */}
          <Text style={styles.footNote}>
            Already have an account?{' '}
            <Text
              style={styles.footNoteLink}
              onPress={() => router.push('/(auth)/sign-in')}
              accessibilityRole="link"
            >
              Sign in
            </Text>
          </Text>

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
  kav: {
    flex: 1,
  },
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
  stepSignUp: {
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
    lineHeight: fontSizes.sm * 1.5,
  },

  // Form
  form: {
    gap: spacing[4],
  },

  // Email hint
  hint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
  },
  hintIcon: {
    width: 30,
    height: 30,
    borderRadius: radii.md,
    borderWidth: 1.5,
    borderColor: colors.brand[200],
    alignItems: 'center',
    justifyContent: 'center',
  },
  hintIconText: {
    fontSize: 14,
    color: colors.brand[600],
  },
  hintText: {
    fontSize: fontSizes.sm,
    color: colors.grey[500],
  },

  // Error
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
  spacer: {
    flex: 1,
    minHeight: spacing[6],
  },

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
    fontSize: fontSizes.sm,
    color: colors.grey[500],
  },
  footNoteLink: {
    fontWeight: fontWeights.bold,
    color: colors.brand[600],
  },
});
