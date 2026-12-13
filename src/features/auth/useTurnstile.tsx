import { useCallback, useEffect, useRef, useState } from 'react';
import { Keyboard, Modal, StyleSheet, View } from 'react-native';
import { TurnstileFrame } from './TurnstileFrame';
import { getTurnstileUrl } from './turnstile';

const siteKey = process.env.EXPO_PUBLIC_TURNSTILE_SITE_KEY?.trim();
const page = process.env.EXPO_PUBLIC_TURNSTILE_PAGE_URL?.trim();
const challengeTimeoutMs = 30_000;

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

  const finish = useCallback((current: Challenge, result: string | Error) => {
    if (pending.current !== current) return;
    pending.current = null;
    setChallenge(null);
    if (typeof result === 'string') current.resolve(result);
    else current.reject(result);
  }, []);

  return {
    requestCaptchaToken,
    turnstileChallenge: challenge && <TurnstileChallenge challenge={challenge} finish={finish} />,
  };
}

function TurnstileChallenge({ challenge, finish }: {
  challenge: Challenge;
  finish: (challenge: Challenge, result: string | Error) => void;
}) {
  const fail = useCallback(() => {
    finish(challenge, new Error('The security check couldn’t finish. Check your connection and try again.'));
  }, [challenge, finish]);
  const submit = useCallback((token: string) => finish(challenge, token), [challenge, finish]);
  const cancel = () => finish(challenge, new Error('Security check canceled. Try again to continue.'));

  useEffect(() => {
    const timeout = setTimeout(fail, challengeTimeoutMs);
    return () => clearTimeout(timeout);
  }, [fail]);

  return (
    <Modal transparent onRequestClose={cancel}>
      <View style={styles.frame} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden>
        <TurnstileFrame challengeUrl={challenge.url} onToken={submit} onFailure={fail} />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  frame: { height: 146, opacity: 0 },
});
