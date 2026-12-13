(() => {
  const fragment = new URLSearchParams(window.location.hash.slice(1));
  const siteKey = fragment.get('sitekey');
  const parentOrigin = fragment.get('parent');

  function send(message) {
    if (window.ReactNativeWebView) {
      window.ReactNativeWebView.postMessage(JSON.stringify(message));
    } else if (parentOrigin && window.parent !== window) {
      window.parent.postMessage(message, parentOrigin);
    }
  }

  function fail() {
    send({ type: 'peartap.turnstile.error' });
  }

  if (!siteKey || !window.turnstile) {
    fail();
    return;
  }

  try {
    window.turnstile.render('#widget', {
      sitekey: siteKey,
      size: window.innerWidth < 300 ? 'compact' : 'normal',
      theme: 'light',
      retry: 'never',
      'response-field': false,
      callback: (token) => send({ type: 'peartap.turnstile.token', token }),
      'error-callback': fail,
      'timeout-callback': fail,
      'expired-callback': fail,
    });
  } catch {
    fail();
  }
})();
