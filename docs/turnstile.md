# PearTap Turnstile rollout

1. Host the contents of `web/turnstile/` on a dedicated HTTPS hostname. Keep `index.html` and `challenge.js` together. If you use the Expo web client, allow it to embed the page in an iframe.
2. Create a **Managed** Turnstile widget in Cloudflare and allow the challenge hostname. Set `EXPO_PUBLIC_TURNSTILE_PAGE_URL` and `EXPO_PUBLIC_TURNSTILE_SITE_KEY` in the build environment. Keep credentials and verification codes in the app. The challenge page receives the public site key and returns a short-lived token.
3. Use a separate Supabase project for staging. The repository's default `preview` profile points at production, so set the staging Supabase URL and matching publishable key for the test build. Build fresh iOS and Android binaries so they include `react-native-webview`.
4. In staging Supabase, under Authentication → Bot and Abuse Protection, enable CAPTCHA, choose Turnstile, and save the matching secret there. Supabase verifies the tokens. Use Cloudflare's [test keys](https://developers.cloudflare.com/turnstile/troubleshooting/testing/) with isolated test environments.
5. Test successful sign-in, wrong-password retry, new signup, code verification, resend, challenge cancellation, and challenge failure on iOS and Android. Verify that staging rejects protected auth requests that lack a valid token. Check session refresh and recovery as well.

Enable production enforcement after users have a supported client and the full staging test passes. Older builds send no Turnstile token, so enabling the Supabase setting can block their sign-in, signup, and resend requests. PearTap's custom password reset functions use their own controls outside Supabase Auth's CAPTCHA setting.
