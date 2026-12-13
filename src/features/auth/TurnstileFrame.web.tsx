import { useEffect, useRef } from 'react';
import { handleTurnstileMessage, type TurnstileFrameProps } from './turnstile';

export function TurnstileFrame({ challengeUrl, onToken, onFailure }: TurnstileFrameProps) {
  const frame = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    const element = frame.current;
    if (!element) return;
    const url = new URL(challengeUrl);
    const fragment = new URLSearchParams(url.hash.slice(1));
    fragment.set('parent', window.location.origin);
    url.hash = fragment.toString();

    function receive(event: MessageEvent) {
      if (event.origin === url.origin && event.source === element?.contentWindow) {
        handleTurnstileMessage(event.data, onToken, onFailure);
      }
    }
    window.addEventListener('message', receive);
    element.src = url.href;
    return () => window.removeEventListener('message', receive);
  }, [challengeUrl, onToken, onFailure]);

  return <iframe
    ref={frame}
    title="Security check"
    sandbox="allow-scripts allow-same-origin"
    referrerPolicy="no-referrer"
    onError={onFailure}
    style={{ border: 0, width: '100%', height: '100%' }}
  />;
}
