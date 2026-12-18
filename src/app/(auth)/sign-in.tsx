/**
 * Sign-in screen — existing users re-enter the app here.
 *
 * Security Guide §4: surface real Supabase errors ("Invalid login
 * credentials") instead of always navigating forward on submit.
 * Security Guide §7: validate email with Zod, not .length > 0.
 */
import React, { useRef, useState } from 'react';
import {
  View,
  Text,
  Image,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  Dimensions,
} from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Input } from '../../components/ui/Input';
import { ButtonSpinner } from '@/components/ui/ButtonSpinner';
import { colors, fontSizes, fontWeights, radii, spacing } from '../../theme/tokens';
import {
  passwordResetRequestSchema,
  requestPasswordReset,
  signInSchema,
  signIn,
  useAuth,
  setHasRegistered,
} from '@/features/auth';
import { AuthLegalNotice } from '@/features/auth/AuthLegalNotice';
import { useTurnstile } from '@/features/auth/useTurnstile';

const { width } = Dimensions.get('window');
const IMAGE_W = width - spacing[6] * 2;
const IMAGE_H = IMAGE_W * (200 / 390); // shorter crop for sign-in

export default function SignInScreen() {
  const { session, pendingCaregiverInvite, requiresSafetySignIn } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isResettingPassword, setIsResettingPassword] = useState(false);
  const [error, setError] = useState('');
  const requestInFlight = useRef(false);
  const { requestCaptchaToken, turnstileChallenge } = useTurnstile();

  const parseResult = signInSchema.safeParse({ email, password });
  const isSignInDisabled = !parseResult.success || isLoading || isResettingPassword;
  const signInLabel = isLoading ? 'Signing in…' : 'Sign in';

  const handleSignIn = async () => {
    if (requestInFlight.current) return;
    setError('');

    const result = signInSchema.safeParse({ email, password });
    if (!result.success) {
      setError(result.error.issues[0].message);
      return;
    }

    requestInFlight.current = true;
    setIsLoading(true);
    try {
      const captchaToken = await requestCaptchaToken();
      await signIn({ ...result.data, captchaToken });
      await setHasRegistered(true);
      if (!pendingCaregiverInvite) router.replace('/(tabs)');
    } catch (err: unknown) {
      if (err instanceof Error) {
        setError(err.message);
      } else {
        setError('Something went wrong. Please try again.');
      }
    } finally {
      requestInFlight.current = false;
      setIsLoading(false);
    }
  };

  const handleForgotPassword = async () => {
    if (requestInFlight.current) return;
    setError('');
    const result = passwordResetRequestSchema.safeParse({ email });
    if (!result.success) {
      setError('Enter the email address for the account you want to reset.');
      return;
    }

    requestInFlight.current = true;
    setIsResettingPassword(true);
    try {
      const captchaToken = await requestCaptchaToken();
      await requestPasswordReset({ ...result.data, captchaToken });
      router.push({
        pathname: '/(auth)/verify-otp',
        params: { email: result.data.email, context: 'recovery' },
      });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not start password reset. Please try again.');
    } finally {
      requestInFlight.current = false;
      setIsResettingPassword(false);
    }
  };

  if (session) {
    return <View style={styles.safe} />;
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right', 'bottom']}>
      {turnstileChallenge}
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
            <Text style={styles.logoText}>PearTap</Text>
          </View>

          {/* ── Hero image ───────────────────────────────────────────────── */}
          {!pendingCaregiverInvite && (
            <View style={styles.heroWrap}>
              <Image
                source={require('../../../assets/visual-story.jpg')}
                style={styles.heroImage}
                resizeMode="cover"
              />
            </View>
          )}

          {/* ── Heading ──────────────────────────────────────────────────── */}
          <View style={styles.headingBlock}>
            <Text style={styles.headline}>{pendingCaregiverInvite ? 'Continue your invite' : 'A familiar place.'}</Text>
            <Text style={styles.subtitle}>
              {pendingCaregiverInvite
                ? 'Sign in or sign up using the email address that received the invite.'
                : requiresSafetySignIn ? 'Please sign in again for your security.' : 'Welcome back. Sign in for a little more peace of mind.'}
            </Text>
          </View>

          {/* ── Form ─────────────────────────────────────────────────────── */}
          <View style={styles.form}>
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
              textContentType="password"
            />

            {/* Forgot password */}
            <TouchableOpacity
              onPress={handleForgotPassword}
              style={styles.forgotRow}
              accessibilityLabel="Forgot password"
              accessibilityRole="button"
              accessibilityState={{ disabled: isResettingPassword || isLoading, busy: isResettingPassword }}
              disabled={isResettingPassword || isLoading}
            >
              <Text style={[styles.forgotText, isResettingPassword && { opacity: 0 }]} aria-hidden={isResettingPassword}>Forgot password?</Text>
              {isResettingPassword && <ButtonSpinner color={colors.brand[600]} overlay />}
            </TouchableOpacity>
          </View>

          {/* ── Error banner ─────────────────────────────────────────────── */}
          {error !== '' && (
            <View style={styles.errorBanner}>
              <Text style={styles.errorBannerText}>{error}</Text>
            </View>
          )}

          {/* ── Sign in button ───────────────────────────────────────────── */}
          <TouchableOpacity
            style={[styles.btn, isSignInDisabled && styles.btnDisabled]}
            activeOpacity={0.88}
            onPress={handleSignIn}
            disabled={isSignInDisabled}
            accessibilityRole="button"
            accessibilityLabel={signInLabel}
            accessibilityState={{ busy: isLoading, disabled: isSignInDisabled }}
          >
            <Text style={[styles.btnText, isLoading && { opacity: 0 }]} aria-hidden={isLoading}>Sign in</Text>
            {isLoading && <ButtonSpinner color={colors.white} overlay />}
          </TouchableOpacity>

          <AuthLegalNotice />

          {/* ── Footer ───────────────────────────────────────────────────── */}
          <Text style={styles.footNote}>
            New to PearTap?{' '}
            <Text
              style={styles.footNoteLink}
              onPress={() => router.replace('/(auth)/')}
              accessibilityRole="link"
            >
              {pendingCaregiverInvite ? 'Create an account' : 'Sign up'}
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
    paddingBottom: spacing[10],
    gap: spacing[6],
  },

  // Logo
  logoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing[2],
    paddingTop: spacing[2],
    paddingBottom: spacing[1],
  },
  logoText: {
    fontSize: fontSizes.xl,
    fontWeight: fontWeights.semibold,
    color: colors.brand[900],
    letterSpacing: -0.2,
  },

  // Hero
  heroWrap: {
    width: IMAGE_W,
    height: IMAGE_H,
    borderRadius: radii['2xl'],
    overflow: 'hidden',
    alignSelf: 'center',
  },
  heroImage: {
    width: '100%',
    height: '100%',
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
  forgotRow: {
    alignSelf: 'flex-end',
  },
  forgotText: {
    fontSize: fontSizes.sm,
    fontWeight: fontWeights.medium,
    color: colors.brand[600],
  },

  // Error banner
  errorBanner: {
    backgroundColor: '#FEF2F2',
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: '#FECACA',
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[3],
    marginTop: -spacing[2],
  },
  errorBannerText: {
    fontSize: fontSizes.sm,
    color: colors.danger,
    fontWeight: fontWeights.medium,
  },

  // Button
  btn: {
    flexDirection: 'row',
    gap: spacing[2],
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
    fontSize: fontSizes.sm,
    color: colors.grey[500],
  },
  footNoteLink: {
    fontWeight: fontWeights.bold,
    color: colors.brand[600],
  },
});
