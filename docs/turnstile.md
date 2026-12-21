# PearTap Turnstile rollout

1. Publish the contents of `web/turnstile/` at `https://turnstile.peartap.com/turnstile/`. The existing PearTap website Worker serves this hostname. Keep `index.html` and `challenge.js` together. If you use the Expo web client, allow it to embed the page in an iframe.
2. Use the **PearTap Production** widget configured in Cloudflare in **Invisible** mode. For production builds, set `EXPO_PUBLIC_TURNSTILE_PAGE_URL` to `https://turnstile.peartap.com/turnstile/` and `EXPO_PUBLIC_TURNSTILE_SITE_KEY` to `0x4AAAAAAGtKpAI9LRPltOsX`. Keep credentials and verification codes in the app. The challenge page receives the public site key and returns a short-lived token.
3. Use a separate Supabase project for staging. The repository's default `preview` profile points at production, so set the staging Supabase URL and matching publishable key for the test build. Build fresh iOS and Android binaries so they include `react-native-webview`.
4. In staging Supabase, under Authentication → Bot and Abuse Protection, enable CAPTCHA, choose Turnstile, and save the matching secret there. Supabase verifies the tokens. Use Cloudflare's [invisible test keys](https://developers.cloudflare.com/turnstile/troubleshooting/testing/) with isolated test environments.
5. Test successful sign-in, wrong-password retry, new signup, code verification, resend, challenge failure, and retry on iOS and Android. Verify that staging rejects protected auth requests that lack a valid token. Check session refresh and recovery as well.
6. Publish the Turnstile Privacy Addendum link in PearTap's live privacy policy before activating Invisible mode for users. [Cloudflare Invisible mode requirements](https://developers.cloudflare.com/turnstile/concepts/widget/#invisible-mode)

Enable production enforcement after users have a supported client and the full staging test passes. Older builds send no Turnstile token, so enabling the Supabase setting can block their sign-in, signup, and resend requests. PearTap's custom password reset functions use their own controls outside Supabase Auth's CAPTCHA setting.

## Custom password recovery

Set `TURNSTILE_SECRET_KEY` in **Supabase Edge Function secrets** to the secret for the existing production Turnstile widget. Supabase Auth's CAPTCHA configuration does not supply this secret to custom Edge Functions. The default expected verification hostname is `turnstile.peartap.com`; a staging widget can override it using `TURNSTILE_EXPECTED_HOSTNAME` (the Cloudflare test secret returns `example.com`). Use test keys only in staging.

The initial recovery request and every resend require a fresh token. The server checks the token with Cloudflare before processing an account lookup, and applies the following atomic database quotas:

| Scope | Limit |
| --- | --- |
| CAPTCHA validation | 120/minute globally, 20/minute per IP, one attempt per token within five minutes |
| Validated reset requests | 100/15 minutes globally, 10/15 minutes per IP, 3/15 minutes and one/minute per email |

The IP limit uses the Cloudflare address header as a secondary signal. Missing or malformed values share a bucket. The global and email limits apply independently of the IP header. Keys are HMAC-protected; expired buckets are removed during subsequent requests. A rejected request preserves the existing saved challenge.

Apply the rate-limit migration and deploy `request-password-reset` after configuring the secret. Distribute a build that includes the recovery CAPTCHA changes. Test both initial requests and resends, wrong, expired and reused tokens, throttling and provider failure with disposable accounts. Review `request-password-reset` invocation statuses for unusually high volumes of 403 (challenge rejection), 429 (rate limiting) and 503 (dependency or configuration failure).
