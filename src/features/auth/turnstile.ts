export type TurnstileFrameProps = {
  challengeUrl: string;
  onToken: (token: string) => void;
  onFailure: () => void;
};

export function getTurnstileUrl(page: string, siteKey: string): string {
  let url: URL;
  try {
    url = new URL(page);
  } catch {
    throw new Error('Security check is unavailable. Please try again later.');
  }

  if (url.protocol !== 'https:' || url.username || url.password || !/^[A-Za-z0-9_-]+$/.test(siteKey)) {
    throw new Error('Security check is unavailable. Please try again later.');
  }

  url.hash = new URLSearchParams({ sitekey: siteKey }).toString();
  return url.href;
}

export function handleTurnstileMessage(message: unknown, onToken: TurnstileFrameProps['onToken'], onFailure: TurnstileFrameProps['onFailure']) {
  if (typeof message !== 'object' || message === null || !('type' in message)) return;
  if (message.type === 'peartap.turnstile.error') {
    onFailure();
  } else if (message.type === 'peartap.turnstile.token' && 'token' in message &&
    typeof message.token === 'string' && message.token.length > 0 && message.token.length <= 2048) {
    onToken(message.token);
  }
}
