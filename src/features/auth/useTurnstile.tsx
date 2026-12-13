import { useCallback, useEffect, useRef, useState } from 'react';
import { Keyboard, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, fontSizes, fontWeights, radii, spacing } from '@/theme/tokens';
import { TurnstileFrame } from './TurnstileFrame';
import { getTurnstileUrl } from './turnstile';

const siteKey = process.env.EXPO_PUBLIC_TURNSTILE_SITE_KEY?.trim();
const page = process.env.EXPO_PUBLIC_TURNSTILE_PAGE_URL?.trim();
const challengeTimeoutMs = 120_000;

interface Challenge {
  url: string;
  resolve: (token: string) => void;
  reject: (error: Error) => void;
}

export function useTurnstile() {
  const pending = useRef<Challenge | null>(null);
  const [challenge, setChallenge] = useState<Challenge | null>(null);

  useEffect(() => () => {
    pending.current?.reject(new Error('Security check canceled.'));
    pending.current = null;
  }, []);

  const requestCaptchaToken = useCallback(async (): Promise<string | undefined> => {
    if (!siteKey && !page) return undefined;
    if (!siteKey || !page) throw new Error('Security check is unavailable. Please try again later.');
    if (pending.current) throw new Error('A security check is already in progress.');
    const url = getTurnstileUrl(page, siteKey);
    Keyboard.dismiss();

    return new Promise<string>((resolve, reject) => {
      const next = { url, resolve, reject };
      pending.current = next;
      setChallenge(next);
    });
  }, []);

  const finish = useCallback((current: Challenge, token?: string) => {
    if (pending.current !== current) return;
    pending.current = null;
    setChallenge(null);
    if (token) current.resolve(token);
    else current.reject(new Error('Security check canceled. Try again to continue.'));
  }, []);

  return {
    requestCaptchaToken,
    turnstileChallenge: challenge && <TurnstileChallenge challenge={challenge} finish={finish} />,
  };
}

function TurnstileChallenge({ challenge, finish }: {
  challenge: Challenge;
  finish: (challenge: Challenge, token?: string) => void;
}) {
  const [failed, setFailed] = useState(false);
  const fail = useCallback(() => setFailed(true), []);
  const submit = useCallback((token: string) => finish(challenge, token), [challenge, finish]);
  const cancel = () => finish(challenge);

  useEffect(() => {
    if (failed) return;
    const timeout = setTimeout(fail, challengeTimeoutMs);
    return () => clearTimeout(timeout);
  }, [fail, failed]);

  return (
    <Modal transparent animationType="fade" onRequestClose={cancel}>
      <View style={styles.backdrop}>
        <View style={styles.panel} accessibilityViewIsModal onAccessibilityEscape={cancel}>
          <Text style={styles.title} accessibilityRole="header">Security check</Text>
          {failed ? (
            <Text accessibilityRole="alert" style={styles.body}>The security check couldn’t finish. Check your connection and try again.</Text>
          ) : (
            <View style={styles.frame}>
              <TurnstileFrame challengeUrl={challenge.url} onToken={submit} onFailure={fail} />
            </View>
          )}
          <View style={styles.actions}>
            <Pressable accessibilityRole="button" onPress={cancel} style={styles.button}>
              <Text style={styles.buttonText}>Cancel</Text>
            </Pressable>
            {failed && (
              <Pressable accessibilityRole="button" style={styles.button} onPress={() => setFailed(false)}>
                <Text style={styles.buttonText}>Try again</Text>
              </Pressable>
            )}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: colors.overlay, justifyContent: 'center', padding: spacing[4] },
  panel: {
    width: '100%', maxWidth: 384, alignSelf: 'center', backgroundColor: colors.white,
    borderRadius: radii.xl, padding: spacing[4], gap: spacing[3],
  },
  title: { fontSize: fontSizes.lg, fontWeight: fontWeights.bold, color: colors.brand[900] },
  body: { fontSize: fontSizes.sm, color: colors.brand[900] },
  frame: { height: 146 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: spacing[2] },
  button: { minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing[3] },
  buttonText: { color: colors.brand[900], fontSize: fontSizes.sm, fontWeight: fontWeights.semibold },
});
