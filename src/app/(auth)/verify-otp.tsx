/**
 * OTP Verification screen — shown after sign-up so the user can enter the
 * 6-digit code Supabase emailed them.
 *
 * Design decisions:
 * - 6 individual TextInput boxes (ref-managed) with auto-advance focus.
 * - Paste detection: pasting anywhere distributes the 6 digits and auto-submits.
 * - 60-second client-side cooldown before "Resend" is active.
 * - Shake animation on wrong code / expired code (using Animated).
 * - Auto-submits as soon as the 6th digit is entered.
 *
 * Security Guide §4: real Supabase errors are surfaced; we never navigate
 * forward on a failed verify.
 */
import React, { useRef, useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Animated,
  Platform,
  KeyboardAvoidingView,
  ActivityIndicator,
  ScrollView,
  NativeSyntheticEvent,
  TextInputKeyPressEventData,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { colors, fontSizes, fontWeights, radii, spacing } from '../../theme/tokens';
import {
  requestPasswordReset,
  resendOtp,
  setHasRegistered,
  verifyOtp,
  verifyPasswordResetOtp,
} from '@/features/auth';

const OTP_LENGTH = 6;
const RESEND_COOLDOWN_SECONDS = 60;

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

// ── Email illustration card ───────────────────────────────────────────────────
function EmailIllustration() {
  return (
    <View style={illustrationStyles.card}>
      {/* Outer pale ring */}
      <View style={illustrationStyles.ringOuter}>
        {/* Inner ring */}
        <View style={illustrationStyles.ringInner}>
          {/* Envelope icon */}
          <Svg width={36} height={36} viewBox="0 0 24 24" fill="none">
            <Path
              d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"
              stroke={colors.brand[600]}
              strokeWidth={1.5}
              fill="none"
            />
            <Path
              d="M22 6L12 13 2 6"
              stroke={colors.brand[600]}
              strokeWidth={1.5}
              strokeLinecap="round"
              fill="none"
            />
          </Svg>
        </View>
      </View>
    </View>
  );
}
const illustrationStyles = StyleSheet.create({
  card: {
    width: '100%',
    height: 180,
    backgroundColor: colors.brand[50],
    borderRadius: radii['2xl'],
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringOuter: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: colors.brand[100],
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringInner: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

// ── Step bar ──────────────────────────────────────────────────────────────────
function StepBar({ isPasswordRecovery }: { isPasswordRecovery: boolean }) {
  const total = isPasswordRecovery ? 2 : 4;
  return (
    <View style={stepStyles.row}>
      {Array.from({ length: total }).map((_, i) => (
        <View
          key={i}
          style={[stepStyles.pill, i <= (isPasswordRecovery ? 0 : 1) ? stepStyles.active : stepStyles.inactive]}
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

// ── Mask email helper ─────────────────────────────────────────────────────────
function maskEmail(email?: string): string {
  if (!email) return 'your email';
  const [local, domain] = email.split('@');
  if (!domain) return email;
  const visible = local.slice(0, 2);
  return `${visible}***@${domain}`;
}

export default function VerifyOtpScreen() {
  const { email, userId, context } = useLocalSearchParams<{
    email?: string;
    userId?: string;
    context?: 'signup' | 'email' | 'magiclink' | 'recovery';
  }>();
  const isPasswordRecovery = context === 'recovery';

  // ── OTP digit state ────────────────────────────────────────────────────────
  const [digits, setDigits] = useState<string[]>(Array(OTP_LENGTH).fill(''));
  const [focusedIndex, setFocusedIndex] = useState<number>(0);
  const inputRefs = useRef<(TextInput | null)[]>([]);

  // ── UI state ───────────────────────────────────────────────────────────────
  const [isVerifying, setIsVerifying] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [error, setError] = useState('');
  const [infoMessage, setInfoMessage] = useState('');
  const [secondsLeft, setSecondsLeft] = useState(RESEND_COOLDOWN_SECONDS);

  // ── Animation ──────────────────────────────────────────────────────────────
  const [shakeAnim] = useState(() => new Animated.Value(0));

  // Auto-focus first input on mount
  useEffect(() => {
    const timer = setTimeout(() => {
      inputRefs.current[0]?.focus();
    }, 150);
    return () => clearTimeout(timer);
  }, []);

  // ── Resend cooldown timer ──────────────────────────────────────────────────
  useEffect(() => {
    if (secondsLeft <= 0) return;
    const interval = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [secondsLeft]);

  // ── Trigger shake animation ────────────────────────────────────────────────
  const triggerShake = useCallback(() => {
    Animated.sequence([
      Animated.timing(shakeAnim, { toValue: 12, duration: 50, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: -12, duration: 50, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: 8, duration: 50, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: -8, duration: 50, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: 0, duration: 50, useNativeDriver: true }),
    ]).start();
  }, [shakeAnim]);

  // ── Verification handler ───────────────────────────────────────────────────
  const handleVerify = useCallback(
    async (codeToVerify?: string) => {
      const code = codeToVerify ?? digits.join('');
      if (code.length !== OTP_LENGTH) {
        setError('Please enter all 6 digits of the code.');
        return;
      }
      if (!email) {
        setError('Email address is missing. Please go back and sign up again.');
        return;
      }

      setIsVerifying(true);
      setError('');
      setInfoMessage('');

      try {
        if (isPasswordRecovery) {
          await verifyPasswordResetOtp(email, code);
          router.replace({
            pathname: '/(auth)/reset-password',
            params: { email },
          });
          return;
        }

        const data = await verifyOtp({
          email,
          token: code,
          type: context || 'signup',
        });

        // Verification successful! Supabase session is now established.
        await setHasRegistered(true);
        // Navigate forward into onboarding.
        router.replace({
          pathname: '/(onboarding)/role-select',
          params: { userId: data.user?.id ?? userId },
        });
      } catch (err: unknown) {
        triggerShake();
        setDigits(Array(OTP_LENGTH).fill(''));
        inputRefs.current[0]?.focus();

        if (err instanceof Error) {
          setError(err.message);
        } else {
          setError('Invalid or expired code. Please try again.');
        }
      } finally {
        setIsVerifying(false);
      }
    },
    [digits, email, context, isPasswordRecovery, userId, triggerShake],
  );

  // ── Text input changes (including paste) ────────────────────────────────────
  const handleChangeText = (text: string, index: number) => {
    setError('');
    setInfoMessage('');

    const numeric = text.replace(/[^0-9]/g, '');

    // Handle paste of multiple digits
    if (numeric.length > 1) {
      const pasted = numeric.slice(0, OTP_LENGTH).split('');
      const newDigits = Array(OTP_LENGTH).fill('');
      for (let i = 0; i < pasted.length; i++) {
        newDigits[i] = pasted[i];
      }
      setDigits(newDigits);

      if (pasted.length === OTP_LENGTH) {
        inputRefs.current[OTP_LENGTH - 1]?.blur();
        handleVerify(newDigits.join(''));
      } else {
        const nextIndex = Math.min(pasted.length, OTP_LENGTH - 1);
        inputRefs.current[nextIndex]?.focus();
      }
      return;
    }

    // Single digit entry or removal
    const newDigits = [...digits];
    newDigits[index] = numeric;
    setDigits(newDigits);

    if (numeric) {
      if (index < OTP_LENGTH - 1) {
        inputRefs.current[index + 1]?.focus();
      } else {
        const fullCode = newDigits.join('');
        if (fullCode.length === OTP_LENGTH) {
          inputRefs.current[index]?.blur();
          handleVerify(fullCode);
        }
      }
    }
  };

  // ── Key press (for backspace navigation) ───────────────────────────────────
  const handleKeyPress = (
    e: NativeSyntheticEvent<TextInputKeyPressEventData>,
    index: number,
  ) => {
    if (e.nativeEvent.key === 'Backspace') {
      if (!digits[index] && index > 0) {
        const newDigits = [...digits];
        newDigits[index - 1] = '';
        setDigits(newDigits);
        inputRefs.current[index - 1]?.focus();
      }
    }
  };

  // ── Resend OTP ─────────────────────────────────────────────────────────────
  const handleResend = async () => {
    if (secondsLeft > 0 || isResending) return;
    if (!email) {
      setError('Cannot resend without an email address. Please go back.');
      return;
    }

    setIsResending(true);
    setError('');
    setInfoMessage('');

    try {
      if (isPasswordRecovery) {
        await requestPasswordReset({ email });
      } else {
        await resendOtp(email);
      }
      setSecondsLeft(RESEND_COOLDOWN_SECONDS);
      setInfoMessage('A new code has been sent to your inbox.');
      setDigits(Array(OTP_LENGTH).fill(''));
      inputRefs.current[0]?.focus();
    } catch (err: unknown) {
      if (err instanceof Error) {
        setError(err.message);
      } else {
        setError('Could not resend code. Please try again.');
      }
    } finally {
      setIsResending(false);
    }
  };

  const formattedCooldown = `00:${secondsLeft < 10 ? '0' : ''}${secondsLeft}`;
  const isCodeFull = digits.every((d) => d !== '');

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
                <Text style={styles.stepNumber}>{isPasswordRecovery ? '01 / 02' : '02 / 04'}</Text>
                {isPasswordRecovery ? '  ·  VERIFY CODE' : '  ·  VERIFY EMAIL'}
              </Text>
              <Text style={styles.stepRight}>{isPasswordRecovery ? 'Password reset' : 'Sign up'}</Text>
            </View>
            <StepBar isPasswordRecovery={isPasswordRecovery} />
          </View>

          {/* ── Email illustration ───────────────────────────────────────── */}
          <EmailIllustration />

          {/* ── Heading ──────────────────────────────────────────────────── */}
          <View style={styles.headingBlock}>
            <Text style={styles.headline}>
              {isPasswordRecovery ? 'Reset your password.' : 'Check your inbox.'}
            </Text>
            <Text style={styles.subtitle}>
              We sent a 6-digit code to{'\n'}
              <Text style={styles.emailBold}>{maskEmail(email)}</Text>
            </Text>

            {/* Change email / go back */}
            <TouchableOpacity
              onPress={() => router.back()}
              accessibilityLabel="Go back to change email"
              style={styles.changeEmailBtn}
            >
              <Text style={styles.changeEmailText}>Change email</Text>
            </TouchableOpacity>
          </View>

          {/* ── OTP boxes ────────────────────────────────────────────────── */}
          <View style={styles.otpSection}>
            <Text style={styles.otpLabel}>Verification code</Text>
            <Animated.View
              style={[styles.otpRow, { transform: [{ translateX: shakeAnim }] }]}
            >
              {digits.map((digit, i) => (
                <TextInput
                  key={i}
                  ref={(ref) => {
                    inputRefs.current[i] = ref;
                  }}
                  style={[
                    styles.box,
                    focusedIndex === i && styles.boxFocused,
                    digit !== '' && styles.boxFilled,
                    error !== '' && styles.boxError,
                  ]}
                  value={digit}
                  onChangeText={(text) => handleChangeText(text, i)}
                  onKeyPress={(e) => handleKeyPress(e, i)}
                  onFocus={() => setFocusedIndex(i)}
                  onBlur={() => setFocusedIndex(-1)}
                  keyboardType="number-pad"
                  maxLength={OTP_LENGTH}
                  selectTextOnFocus
                  editable={!isVerifying}
                  textContentType={i === 0 ? 'oneTimeCode' : 'none'}
                  autoComplete={i === 0 ? 'sms-otp' : 'off'}
                  textAlign="center"
                  accessibilityLabel={`Digit ${i + 1} of 6`}
                />
              ))}
            </Animated.View>
          </View>

          {/* ── Resend row ───────────────────────────────────────────────── */}
          <View style={styles.resendRow}>
            <Text style={styles.resendPrompt}>Didn&apos;t get an email?{' '}</Text>
            {secondsLeft > 0 ? (
              <Text style={styles.cooldownText}>
                Resend in <Text style={styles.cooldownTimer}>{formattedCooldown}</Text>
              </Text>
            ) : (
              <TouchableOpacity
                onPress={handleResend}
                disabled={isResending}
                accessibilityLabel="Resend verification code"
              >
                {isResending ? (
                  <ActivityIndicator size="small" color={colors.brand[600]} />
                ) : (
                  <Text style={styles.resendLink}>Resend code</Text>
                )}
              </TouchableOpacity>
            )}
          </View>

          {/* ── Error banner ─────────────────────────────────────────────── */}
          {error !== '' && (
            <View style={styles.errorBanner}>
              <Text style={styles.errorBannerText}>{error}</Text>
            </View>
          )}

          {/* ── Info banner ──────────────────────────────────────────────── */}
          {infoMessage !== '' && (
            <View style={styles.infoBanner}>
              <Text style={styles.infoBannerText}>{infoMessage}</Text>
            </View>
          )}

          {/* ── Spacer ───────────────────────────────────────────────────── */}
          <View style={styles.spacer} />

          {/* ── Verifying spinner inline ──────────────────────────────────── */}
          {isVerifying && (
            <View style={styles.spinnerRow}>
              <ActivityIndicator size="small" color={colors.brand[600]} />
              <Text style={styles.spinnerText}>Verifying code…</Text>
            </View>
          )}

          {/* ── Verify button ────────────────────────────────────────────── */}
          <TouchableOpacity
            style={[styles.btn, (!isCodeFull || isVerifying) && styles.btnDisabled]}
            activeOpacity={0.88}
            onPress={() => handleVerify()}
            disabled={!isCodeFull || isVerifying}
            accessibilityRole="button"
            accessibilityLabel="Verify and continue"
          >
            <Text style={styles.btnText}>Verify &amp; continue</Text>
            {!isVerifying && <Text style={styles.btnArrow}>→</Text>}
          </TouchableOpacity>

          {/* ── Footer hint ──────────────────────────────────────────────── */}
          <Text style={styles.footNote}>
            {isPasswordRecovery
              ? "Next, you'll set a new password."
              : "Next, choose how you'll use pear tap."}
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
  emailBold: {
    fontWeight: fontWeights.bold,
    color: colors.brand[900],
  },
  changeEmailBtn: {
    alignSelf: 'flex-start',
    marginTop: spacing[1],
  },
  changeEmailText: {
    fontSize: fontSizes.sm,
    fontWeight: fontWeights.medium,
    color: colors.brand[600],
  },

  // OTP
  otpSection: {
    gap: spacing[3],
  },
  otpLabel: {
    fontSize: fontSizes.sm,
    fontWeight: fontWeights.semibold,
    color: colors.brand[900],
  },
  otpRow: {
    flexDirection: 'row',
    gap: spacing[2],
  },
  box: {
    flex: 1,
    height: 60,
    borderRadius: radii.lg,
    backgroundColor: colors.white,
    borderWidth: 1.5,
    borderColor: colors.grey[200],
    fontSize: fontSizes['2xl'],
    fontWeight: fontWeights.bold,
    color: colors.brand[900],
  },
  boxFocused: {
    borderColor: colors.brand[600],
    borderWidth: 2,
  },
  boxFilled: {
    borderColor: colors.brand[400],
  },
  boxError: {
    borderColor: colors.danger,
  },

  // Resend row
  resendRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  resendPrompt: {
    fontSize: fontSizes.sm,
    color: colors.grey[500],
  },
  cooldownText: {
    fontSize: fontSizes.sm,
    color: colors.grey[400],
  },
  cooldownTimer: {
    fontWeight: fontWeights.bold,
    color: colors.brand[600],
  },
  resendLink: {
    fontSize: fontSizes.sm,
    fontWeight: fontWeights.bold,
    color: colors.brand[600],
  },

  // Banners
  errorBanner: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: radii.lg,
    paddingVertical: spacing[3],
    paddingHorizontal: spacing[4],
  },
  errorBannerText: {
    fontSize: fontSizes.sm,
    color: colors.danger,
    fontWeight: fontWeights.medium,
  },
  infoBanner: {
    backgroundColor: colors.brand[50],
    borderWidth: 1,
    borderColor: colors.brand[200],
    borderRadius: radii.lg,
    paddingVertical: spacing[3],
    paddingHorizontal: spacing[4],
  },
  infoBannerText: {
    fontSize: fontSizes.sm,
    color: colors.brand[800],
    fontWeight: fontWeights.medium,
  },

  // Spinner
  spinnerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing[2],
  },
  spinnerText: {
    fontSize: fontSizes.sm,
    color: colors.brand[600],
    fontWeight: fontWeights.medium,
  },

  // Spacer
  spacer: {
    flex: 1,
    minHeight: spacing[4],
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
    fontSize: fontSizes.xs,
    color: colors.grey[400],
  },
});
