This private CommonJS bridge lets Expo Router 57's `query-string@7.1.3` consume
upstream `decode-uri-component@0.5.1`, whose package is ESM. It forwards the
upstream implementation without changing decoding behavior. The patched module
is installed under the alias `safe-uri-decoder`.

The application declares this file dependency explicitly, and the npm override
uses `$decode-uri-component`, so clean installs include its dependency correctly.
The repository's `.npmrc` must accompany `package.json`/`package-lock.json` in CI.

Verified through real Router path/query parsing, repeated parameters, UTF-8,
serialization, a long malformed percent run, clean `npm ci`, and iOS/Android
Metro/Hermes exports. Native-device navigation still needs a release smoke test.
Remove the bridge when the supported Expo Router version consumes the patched
upstream decoder directly or stops using that dependency.

Upstream: https://github.com/SamVerschueren/decode-uri-component
Advisories: https://github.com/advisories/GHSA-vcc3-ghjq-m6fr and
https://github.com/advisories/GHSA-qr28-fpjm-wq7f.
