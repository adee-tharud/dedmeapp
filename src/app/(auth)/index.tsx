/**
 * Sign-up screen — step 1 of account creation.
 *
 * Security Guide §4: surface real Supabase errors (weak password, email
 * already registered) instead of always navigating forward on submit.
 * Security Guide §7: validate email properly with Zod, not .length > 0.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { Input } from '../../components/ui/Input';
import { colors, fontSizes, fontWeights, radii, spacing } from '../../theme/tokens';
import { getPendingSignup, savePendingSignup, signUpSchema, signUp, useAuth } from '@/features/auth';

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

export default function SignUpScreen() {
  const { session } = useAuth();
  const [name, setName]         = useState('');
  const [email, setEmail]       = useState('');
  const [password, setPassword] = useState('');
  const [error, setError]       = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [pendingEmail, setPendingEmail] = useState<string>();
  const submission = useRef<'idle' | 'creating' | 'openingOtp'>('idle');
  const normalizedEmail = email.trim().toLowerCase();
  const isResuming = pendingEmail === normalizedEmail;

  useEffect(() => {
    if (!signUpSchema.shape.email.safeParse(normalizedEmail).success) return;
    let active = true;
    void getPendingSignup(normalizedEmail).then(pending => {
      if (active) setPendingEmail(pending?.email);
    }).catch(() => {
      if (active) setPendingEmail(undefined);
    });
    return () => { active = false; };
  }, [normalizedEmail]);

  useFocusEffect(useCallback(() => {
    // Returning from verification should restore the button for another try.
    if (submission.current === 'openingOtp') {
      submission.current = 'idle';
      setIsLoading(false);
    }
  }, []));

  /** Derive the disabled state from Zod so the button rule matches the submit rule. */
  const parseResult = signUpSchema.safeParse({ name, email, password });
  const nameResult = name.trim() ? signUpSchema.shape.name.safeParse(name) : undefined;
  const isFormValid = isResuming ? (nameResult?.success ?? true) : parseResult.success;

  const handleCreate = async () => {
    if (submission.current !== 'idle') return;
    setError('');

    submission.current = 'creating';
    setIsLoading(true);
    try {
      const pending = await getPendingSignup(normalizedEmail);
      let userId: string | undefined;
      if (pending) {
        if (nameResult?.success === false) throw new Error(nameResult.error.issues[0].message);
        if (nameResult?.success && nameResult.data !== pending.editedName) {
          await savePendingSignup({ ...pending, editedName: nameResult.data });
        }
        userId = pending.userId;
      } else {
        const result = signUpSchema.safeParse({ name, email, password });
        if (!result.success) throw new Error(result.error.issues[0].message);
        userId = (await signUp(result.data)).user?.id;
      }
      if (!userId) throw new Error('Account could not be created. Please try again.');

      submission.current = 'openingOtp';
      router.push({
        pathname: '/(auth)/verify-otp',
        params: { email: normalizedEmail, context: 'signup', userId, ...(pending && { resumed: '1' }) },
      });
    } catch (err: unknown) {
      submission.current = 'idle';
      setIsLoading(false);
      // Surface the real Supabase error message (§4: never fake success on failure)
      if (err instanceof Error) {
        setError(err.message);
      } else {
        setError('Something went wrong. Please try again.');
      }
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

          <View style={styles.sectionMeta}>
            <Text style={styles.sectionLabel}>YOUR ACCOUNT</Text>
            <Text style={styles.sectionContext}>Sign up</Text>
          </View>

          {/* ── Heading ──────────────────────────────────────────────────── */}
          <View style={styles.headingBlock}>
            <Text style={styles.headline}>{isResuming ? 'Continue verification' : 'Create an account'}</Text>
            <Text style={styles.subtitle}>
              {isResuming ? 'Your signup is waiting for email verification. You can update your name here.' : 'A few details to get you started.'}
            </Text>
          </View>

          {/* ── Form ─────────────────────────────────────────────────────── */}
          <View style={styles.form}>
            <Input
              label={isResuming ? 'Name (optional)' : 'Username'}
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
            {!isResuming && <Input
              label="Password"
              placeholder="••••••••••••"
              secureTextEntry
              value={password}
              onChangeText={(v) => { setPassword(v); setError(''); }}
              textContentType="newPassword"
            />}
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
            accessibilityLabel={isResuming ? 'Continue verification' : 'Create account'}
            accessibilityState={{ busy: isLoading, disabled: !isFormValid || isLoading }}
          >
            {isLoading && <ActivityIndicator size="small" color={colors.white} />}
            <Text style={styles.btnText}>
              {isResuming
                ? (isLoading ? 'Opening verification…' : 'Continue verification')
                : (isLoading ? 'Creating account…' : 'Create account')}
            </Text>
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

  sectionMeta: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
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
