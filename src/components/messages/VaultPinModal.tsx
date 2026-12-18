import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Button } from '@/components/ui/Button';
import { ButtonSpinner } from '@/components/ui/ButtonSpinner';
import { useTurnstile } from '@/features/auth/useTurnstile';
import { acceptVaultGrant, lockVault, useVaultStore, vaultRequest } from '@/features/messages/vault.service';
import { colors, fontSizes, fontWeights, radii, spacing } from '@/theme/tokens';

type Mode = 'setup' | 'unlock' | 'change' | 'reset';

const KEYPAD_ROWS = [[1, 2, 3], [4, 5, 6], [7, 8, 9]] as const;

function VaultBack({ onPress, management = false }: { onPress: () => void; management?: boolean }) {
  return (
    <TouchableOpacity style={styles.back} onPress={onPress} activeOpacity={0.7}
      accessibilityRole="button" accessibilityLabel={management ? 'Back to Privacy and Security' : 'Back to Home'}>
      <Ionicons name="chevron-back" size={20} color={colors.brand[700]} aria-hidden />
      <Text style={styles.backLabel}>Back</Text>
    </TouchableOpacity>
  );
}

function UnlockPinScreen({ pin, busy, error, onDigit, onDelete, onForgot, onBack }: {
  pin: string;
  busy: boolean;
  error: string;
  onDigit: (digit: number) => void;
  onDelete: () => void;
  onForgot: () => void;
  onBack: () => void;
}) {
  const digitKey = (digit: number) => (
    <TouchableOpacity key={digit} style={styles.key} activeOpacity={0.7}
      accessibilityRole="button" accessibilityLabel={String(digit)} accessibilityState={{ disabled: busy }}
      disabled={busy} onPress={() => onDigit(digit)}>
      <Text style={styles.keyLabel}>{digit}</Text>
    </TouchableOpacity>
  );

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.unlockContent} showsVerticalScrollIndicator={false}>
        <VaultBack onPress={onBack} />
        <View style={styles.unlockCard}>
          <View style={styles.unlockIcon}>
            <Ionicons name="lock-closed-outline" color={colors.brand[700]} size={26} aria-hidden />
          </View>
          <Text style={styles.unlockTitle} accessibilityRole="header">Enter your PIN</Text>
          <Text style={styles.unlockDescription}>Your secret messages are encrypted and protected by your PIN.</Text>
          <View style={styles.dots} accessible accessibilityLabel={`${pin.length} of 4 PIN digits entered`}>
            {Array.from({ length: 4 }, (_, index) => (
              <View key={index} style={[styles.dot, index < pin.length && styles.dotFilled]} />
            ))}
          </View>
          <View style={styles.unlockStatus}>
            {busy ? (
              <View accessible accessibilityRole="progressbar" accessibilityLabel="Verifying PIN" style={styles.verifying}>
                <ButtonSpinner color={colors.brand[700]} />
              </View>
            ) : error ? <Text style={styles.unlockError} accessibilityRole="alert">{error}</Text> : null}
          </View>
          <TouchableOpacity style={styles.forgot} disabled={busy} onPress={onForgot} activeOpacity={0.7}
            accessibilityRole="button" accessibilityState={{ disabled: busy }}>
            <Text style={styles.forgotLabel}>Forgot PIN?</Text>
          </TouchableOpacity>
        </View>
        <View style={styles.keypad}>
          {KEYPAD_ROWS.map(row => (
            <View key={row[0]} style={styles.keyRow}>{row.map(digitKey)}</View>
          ))}
          <View style={styles.keyRow}>
            <View style={styles.emptyKey} />
            {digitKey(0)}
            <TouchableOpacity style={styles.deleteKey} disabled={busy || pin.length === 0} onPress={onDelete}
              activeOpacity={0.7} accessibilityRole="button" accessibilityLabel="Delete last digit"
              accessibilityState={{ disabled: busy || pin.length === 0 }}>
              <Ionicons name="backspace-outline" size={26} color={colors.brand[900]} aria-hidden />
            </TouchableOpacity>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function PinField({ label, value, onChange, disabled }: { label: string; value: string; onChange: (value: string) => void; disabled: boolean }) {
  return <View style={styles.field}>
    <Text style={styles.label}>{label}</Text>
    <TextInput style={styles.pin} accessibilityLabel={label} value={value} onChangeText={text => onChange(text.replace(/[^0-9]/g, '').slice(0, 4))}
      keyboardType="number-pad" secureTextEntry maxLength={4} placeholder="••••" placeholderTextColor={colors.grey[400]}
      autoCorrect={false} autoComplete="off" contextMenuHidden editable={!disabled} />
  </View>;
}

export function VaultPinModal({ userId, management = false, onCancel, onUnlocked }: { userId: string; management?: boolean; onCancel: () => void; onUnlocked?: () => void }) {
  const [mode, setMode] = useState<Mode | null>(null);
  const [enrolled, setEnrolled] = useState<boolean | null>(null);
  const [pin, setPin] = useState('');
  const [nextPin, setNextPin] = useState('');
  const [confirm, setConfirm] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [statusRetry, setStatusRetry] = useState(0);
  const currentPin = useRef('');
  const pending = useRef(false);
  const mounted = useRef(true);
  const { requestCaptchaToken, turnstileChallenge } = useTurnstile();

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  useEffect(() => {
    let current = true;
    vaultRequest({ action: 'status' }).then(result => {
      if (!current) return;
      if (result.status !== 'ok' || typeof result.enrolled !== 'boolean') throw new Error('Could not check your vault.');
      setEnrolled(result.enrolled);
      setMode(result.enrolled ? (management ? 'change' : 'unlock') : 'setup');
      setError('');
    }).catch(e => { if (current) setError(e instanceof Error ? e.message : 'Could not check your vault.'); });
    return () => { current = false; };
  }, [management, statusRetry, userId]);

  const updatePin = (value: string) => {
    currentPin.current = value;
    setPin(value);
  };
  const choose = (next: Mode) => {
    setMode(next); updatePin(''); setNextPin(''); setConfirm(''); setPassword(''); setError(''); setNotice('');
  };
  const needsPassword = mode === 'setup' || mode === 'reset';
  const needsCurrent = mode === 'unlock' || mode === 'change';
  const needsNew = mode !== null && mode !== 'unlock';
  const valid = !!mode && (!needsPassword || !!password) && (!needsCurrent || pin.length === 4) && (!needsNew || (nextPin.length === 4 && confirm.length === 4));

  const submit = async (enteredPin = pin) => {
    const ready = mode === 'unlock' ? enteredPin.length === 4 : valid;
    if (!mode || !ready || pending.current) return;
    if (needsNew && nextPin !== confirm) { setError('Your PINs do not match.'); return; }
    pending.current = true;
    setBusy(true); setError(''); setNotice('');
    const generation = useVaultStore.getState().generation;
    try {
      const captchaToken = needsPassword ? await requestCaptchaToken() : undefined;
      if (!mounted.current || useVaultStore.getState().generation !== generation) return;
      const result = await vaultRequest({ action: mode, pin: needsCurrent ? enteredPin : undefined, newPin: needsNew ? nextPin : undefined, password: needsPassword ? password : undefined, captchaToken });
      if (!mounted.current || useVaultStore.getState().generation !== generation) {
        if (result.token) void vaultRequest({ action: 'lock', token: result.token }).catch(() => {});
        return;
      }
      if (result.status === 'incorrect') throw new Error('Incorrect PIN. Please try again.');
      if (result.status === 'locked') throw new Error('Too many incorrect attempts. Wait five minutes or reset your PIN with your account password.');
      if (result.status === 'already_enrolled' || result.status === 'not_enrolled') {
        setMode(null); setEnrolled(null); setStatusRetry(value => value + 1);
        throw new Error('Your vault settings changed. Please try again.');
      }
      if (result.status !== 'ok') throw new Error('Could not complete the vault request. Please try again.');
      if (management) {
        if (result.token) void vaultRequest({ action: 'lock', token: result.token }).catch(() => {});
        choose('change'); setEnrolled(true); setNotice('Your vault PIN has been saved.');
      } else {
        onUnlocked?.();
        acceptVaultGrant(userId, generation, result);
      }
    } catch (e) {
      if (mounted.current) { updatePin(''); setPassword(''); setError(e instanceof Error ? e.message : 'Could not access the vault.'); }
    } finally {
      pending.current = false;
      if (mounted.current) setBusy(false);
    }
  };

  const leave = () => { lockVault(); onCancel(); };

  const enterDigit = (digit: number) => {
    if (pending.current || currentPin.current.length >= 4) return;
    const next = currentPin.current + digit;
    setError('');
    updatePin(next);
    if (next.length === 4) void submit(next);
  };
  const deleteDigit = () => {
    if (pending.current) return;
    setError('');
    updatePin(currentPin.current.slice(0, -1));
  };

  if (mode === 'unlock') {
    return <UnlockPinScreen pin={pin} busy={busy} error={error} onDigit={enterDigit} onDelete={deleteDigit}
      onForgot={() => choose('reset')} onBack={leave} />;
  }

  const title = mode === 'setup' ? 'Create your vault PIN' : mode === 'change' ? 'Change your vault PIN' : 'Reset your vault PIN';
  return <SafeAreaView style={styles.safe}>
    <KeyboardAvoidingView style={styles.safe} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
        <VaultBack onPress={leave} management={management} />
        <View style={styles.card} accessibilityViewIsModal>
          {turnstileChallenge}
          <View style={styles.icon}><Ionicons name="lock-closed-outline" color={colors.brand[700]} size={30} /></View>
          <Text style={styles.title} accessibilityRole="header">{mode ? title : 'Secret Message Vault'}</Text>
          {mode ? <>
            <Text style={styles.description}>{mode === 'setup' ? 'Choose four digits to protect your drafts and active messages. Verify your account password to get started.' : mode === 'reset' ? 'Verify your account password and choose a new PIN. Your saved messages will be kept.' : 'Enter your current PIN and choose a new four-digit PIN.'}</Text>
            {needsPassword && <View style={styles.field}>
              <Text style={styles.label}>Account password</Text>
              <TextInput style={styles.password} accessibilityLabel="Account password" secureTextEntry autoCapitalize="none" autoCorrect={false} autoComplete="off" value={password} onChangeText={setPassword} editable={!busy} />
            </View>}
            {needsCurrent && <PinField label={mode === 'change' ? 'Current PIN' : 'PIN'} value={pin} onChange={updatePin} disabled={busy} />}
            {needsNew && <><PinField label="New PIN" value={nextPin} onChange={setNextPin} disabled={busy} /><PinField label="Confirm PIN" value={confirm} onChange={setConfirm} disabled={busy} /></>}
            {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}
            {notice ? <Text style={styles.success} accessibilityRole="alert">{notice}</Text> : null}
            <Button label="Save PIN" onPress={() => void submit()} loading={busy} disabled={!valid} />
            {enrolled && mode !== 'reset' && <Button label="Forgot PIN?" variant="ghost" size="sm" disabled={busy} onPress={() => choose('reset')} />}
            {mode === 'reset' && <Button label={management ? 'Back to change PIN' : 'Back to PIN entry'} variant="ghost" size="sm" disabled={busy} onPress={() => choose(management ? 'change' : 'unlock')} />}
          </> : error ? <><Text style={styles.error} accessibilityRole="alert">{error}</Text><Button label="Try again" onPress={() => { setError(''); setStatusRetry(value => value + 1); }} /></> : <ActivityIndicator accessibilityLabel="Checking your vault" color={colors.brand[700]} />}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.sky.bg },
  content: { flexGrow: 1, alignItems: 'center', padding: spacing[5], gap: spacing[4] },
  unlockContent: { flexGrow: 1, width: '100%', maxWidth: 440, alignSelf: 'center', paddingHorizontal: spacing[5], paddingTop: spacing[2], paddingBottom: spacing[6], gap: spacing[3] },
  back: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: spacing[1], minHeight: 44 },
  backLabel: { color: colors.brand[700], fontSize: fontSizes.md, fontWeight: fontWeights.semibold },
  unlockCard: { alignItems: 'center', paddingHorizontal: spacing[6], paddingTop: spacing[6], paddingBottom: spacing[3], borderRadius: 28, backgroundColor: colors.white },
  unlockIcon: { width: 64, height: 64, borderRadius: radii.full, backgroundColor: colors.sky.bg, alignItems: 'center', justifyContent: 'center', marginBottom: spacing[4] },
  unlockTitle: { fontSize: fontSizes['2xl'], fontWeight: fontWeights.bold, color: colors.brand[900], textAlign: 'center' },
  unlockDescription: { marginTop: spacing[2], color: colors.grey[600], fontSize: fontSizes.md, lineHeight: 22, textAlign: 'center' },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: spacing[5], marginTop: spacing[6], marginBottom: spacing[2] },
  dot: { width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: colors.grey[500] },
  dotFilled: { backgroundColor: colors.brand[700], borderColor: colors.brand[700] },
  unlockStatus: { minHeight: 32, alignItems: 'center', justifyContent: 'center', width: '100%' },
  verifying: { alignItems: 'center', justifyContent: 'center' },
  unlockError: { color: colors.surface.dangerText, fontSize: fontSizes.sm, textAlign: 'center', paddingVertical: spacing[1] },
  forgot: { minHeight: 44, justifyContent: 'center', alignItems: 'center', paddingHorizontal: spacing[3] },
  forgotLabel: { color: colors.brand[700], fontSize: fontSizes.md, fontWeight: fontWeights.semibold },
  keypad: { gap: 10, marginTop: spacing[1], paddingHorizontal: spacing[1] },
  keyRow: { flexDirection: 'row', gap: spacing[3] },
  key: { flex: 1, minHeight: 62, borderRadius: 18, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' },
  keyLabel: { color: colors.brand[900], fontSize: 28, fontWeight: fontWeights.bold },
  emptyKey: { flex: 1 },
  deleteKey: { flex: 1, minHeight: 62, alignItems: 'center', justifyContent: 'center' },
  card: { width: '100%', maxWidth: 440, borderRadius: radii.xl, padding: spacing[5], backgroundColor: colors.white, gap: spacing[4] },
  icon: { alignSelf: 'center', backgroundColor: colors.sky.bg, borderRadius: radii.full, width: 60, height: 60, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: fontSizes.xl, fontWeight: fontWeights.bold, color: colors.brand[900], textAlign: 'center' },
  description: { fontSize: fontSizes.md, lineHeight: 23, color: colors.grey[600], textAlign: 'center' },
  field: { gap: spacing[2] },
  label: { fontSize: fontSizes.sm, fontWeight: fontWeights.bold, color: colors.brand[900] },
  pin: { minHeight: 54, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.grey[200], color: colors.brand[900], fontSize: 25, letterSpacing: 12, textAlign: 'center', paddingHorizontal: spacing[4] },
  password: { minHeight: 54, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.grey[200], color: colors.brand[900], fontSize: fontSizes.md, paddingHorizontal: spacing[4] },
  error: { color: colors.surface.dangerText, fontSize: fontSizes.sm },
  success: { color: colors.surface.successDark, fontSize: fontSizes.sm },
});
