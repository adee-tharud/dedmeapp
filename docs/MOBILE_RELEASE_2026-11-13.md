# PearTap 1.0.1 — internal testing release

Built and installed on the two running emulators on **13 November 2026**.
Distribution is through the existing Expo project `@adeesha21/deadme`, using
profile `internal-testing` and the existing Android signing credentials.

| Platform | Internal build | Installation verified |
| --- | --- | --- |
| Android | [Download APK / build page](https://expo.dev/accounts/adeesha21/projects/deadme/builds/363c5d2e-d9b2-4ed6-b7c6-2f4adb4d2489) | Pixel 8 Pro, Android 17, `com.peartap.app`, version **1.0.1**, versionCode **2**, ARM64 |
| iOS Simulator | [Download simulator app / build page](https://expo.dev/accounts/adeesha21/projects/deadme/builds/e5267004-54dd-4bbf-b9ff-72b24910a548) | iPhone 16 Pro, iOS 18.6, `com.peartap.app`, version **1.0.1**, native CFBundleVersion **1** |

The iOS artifact is for a Mac's iOS Simulator. Both apps run standalone with
bundled JavaScript. The iOS simulator archive and Android APK are available from
the linked build pages for further internal testing.

## Checks and outcomes

- Both EAS native builds completed successfully. The exact build IDs above were
  used for installation; downloaded artifacts were hashed and native installed
  version metadata was read back.
- Expo Doctor: **21/21 checks passed**.
- Local UI/navigation regression suite: **23 passed**, zero failures/skips.
- Expo lint, application typecheck, and patch whitespace checks passed.
- iPhone observations: app launched into sign-in, empty form kept sign-in disabled,
  and an empty-email recovery request displayed the expected validation message.
- iPhone desktop automation could not reliably focus input and subsequently timed
  out. At your request, further iPhone UI checks were left for manual testing.
- Android observations: cold launch rendered the welcome screen. Android reported
  1,181 ms for cold activity launch; this is an activity-start measurement, not a
  complete performance benchmark. The app returned to the foreground and rendered
  its UI after a Home/resume check. A stricter unchanged-screen assertion was
  inconclusive because the current screen was outside the predefined logged-out
  heading list.
- Android automated navigation was paused when you began entering signup details,
  preserving your input. The interrupted screenshot containing those entries was
  discarded rather than included in this report.
- You subsequently reported that you had finished on **both emulators**. Manual
  testing is recorded as user-reported completion; a detailed pass/fail result for
  each checklist item was not separately supplied.

No accounts were created and no credentials were entered by the assistant.
Account-dependent sign-in success, recovery completion, deletion, caregiver
revocation, message delivery and cross-account draft isolation were not exercised
by the assistant on these emulators. No real-device, store-submission, or broad
performance certification is implied by this internal release.

## Release preparation

- Set app/package release version to **1.0.1**.
- Added an `internal-testing` EAS profile extending `preview`, with iOS simulator
  output and Android APK output.
- Removed the stray `undefined` dependency and refreshed the lockfile.
- Matched all three public cloud-build configuration values to the working local
  app configuration, including the message-encryption public key.
- Excluded local environment files, private database archives/keys, and operator
  artifacts from the source upload. The archive was inspected before upload.
- Added a further exclusion for `.git` metadata for subsequent uploads. Existing
  binaries were inspected and contain no Git metadata, private backup paths, or
  signing-key files. Application source files remain unchanged from the uploaded
  snapshot; this later ignore-file tightening does not alter the built apps.

Version-display details for this internal release: EAS records the iOS remote
counter as 2, while both its downloaded simulator binary and installed app have
CFBundleVersion 1. The native binary is the authoritative read-back above. The
existing Settings footer is also hardcoded to `v1.0.0`; OS metadata confirms the
installed release is 1.0.1. Review these display/version-management details before
a subsequent store release.

SHA-256:

```text
Android APK:
56628d327a20abed89c5c9d34feac8f46fbc3d85417b812f6d33c918f1eebc7e

iOS Simulator archive:
5f4edf4c15266845cb27c013f76098c5221b4b45c7ed10c6322a6bf5316e06f9
```

Evidence: [mobile-release-2026-11-13/](mobile-release-2026-11-13/).

![Installed PearTap on iPhone 16 Pro](mobile-release-2026-11-13/ios-sign-in.png)
