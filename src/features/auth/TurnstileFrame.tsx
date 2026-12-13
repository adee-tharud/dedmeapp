import { StyleSheet } from 'react-native';
import { WebView } from 'react-native-webview';
import { handleTurnstileMessage, type TurnstileFrameProps } from './turnstile';

export function TurnstileFrame({ challengeUrl, onToken, onFailure }: TurnstileFrameProps) {
  const page = new URL(challengeUrl);
  page.hash = '';
  const isChallengePage = (url: string) => url === challengeUrl || url === page.href;

  return (
    <WebView
      source={{ uri: challengeUrl }}
      originWhitelist={['*']}
      onShouldStartLoadWithRequest={({ url, isTopFrame }) => (
        isChallengePage(url) || (isTopFrame !== true && (
          url === 'about:blank' || url === 'about:srcdoc' || url.startsWith('https://challenges.cloudflare.com/')
        ))
      )}
      onMessage={({ nativeEvent }) => {
        // Modern Android WebViews report the sender's origin. iOS reports the page URL.
        if (!isChallengePage(nativeEvent.url) && nativeEvent.url !== page.origin) return;
        let message: unknown;
        try {
          message = JSON.parse(nativeEvent.data);
        } catch {
          return;
        }
        handleTurnstileMessage(message, onToken, onFailure);
      }}
      onError={onFailure}
      onHttpError={({ nativeEvent }) => {
        if (isChallengePage(nativeEvent.url)) onFailure();
      }}
      onContentProcessDidTerminate={onFailure}
      onRenderProcessGone={onFailure}
      javaScriptEnabled
      domStorageEnabled
      allowsInlineMediaPlayback
      mediaPlaybackRequiresUserAction={false}
      allowFileAccess={false}
      mixedContentMode="never"
      style={styles.frame}
    />
  );
}

const styles = StyleSheet.create({ frame: { backgroundColor: 'transparent' } });
