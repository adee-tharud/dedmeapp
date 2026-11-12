# PearTap UI, UX, accessibility, and performance audit

**Reviewed:** 6 November 2026 · **App:** 1.0.0 · **Expo:** 57 · **Scope:** 27 screen files, navigation layouts, shared UI, theme, feature hooks/services, and relevant backend delivery logic.

## Assessment

PearTap has a coherent visual foundation: soft blue surfaces, rounded cards, a prominent daily check-in action, and supportive language. Role-specific navigation, loading states, retry controls in several lists, OTP paste support, and mutation feedback are useful foundations.

The main problems are **incorrect promises, unreliable status communication, and incomplete flows**. Several screens imply that something has been activated, saved, delivered, or verified when the implementation does not establish that outcome. For a product built around reassurance and sensitive messages, these deserve attention before decorative redesign.

**Recommendation:** resolve the high-priority findings before a public release. Then improve readability, small-screen layouts, accessibility, and data refresh behavior. Preserve the overall visual direction while simplifying repeated introductory content.

### Evidence and limits

- **Source-confirmed:** directly identifiable in the current implementation. These are not claims of successful device reproduction.
- **Reproduced:** the actual pure date helpers were executed with controlled dates; color contrast was calculated from theme values.
- **Risk:** likely UX or performance impact requiring device validation; no measured slowdown or clipping is claimed.
- All 27 screen files were reviewed at source level. An iPhone 16 Pro simulator was detected, but the computer-use connection to Device Hub repeatedly timed out. **No complete rendered-screen walkthrough was possible.** Pixel alignment, keyboard behavior, screen-reader operation, touch response, and Android appearance remain unverified.
- No authenticated backend scenarios, invitation emails, welfare decisions, payments, deletions, or message deliveries were executed. Deployed database state and scheduled jobs were not verified.
- **Checks passed:** `npx expo lint` and `npx tsc --noEmit`, both exit code 0.
- No application code was changed. The existing Settings email-layout changes were left intact.

Priority: **P1** = fix before release because a core task or material promise is wrong; **P2** = next usability/reliability work; **P3** = polish. These priorities express product impact, not a formal security rating.

## Findings to fix before release

### F01 · P1 · “Save and activate” only creates a draft

**Source-confirmed.** The review screen calls `useCreateMessage` and navigates to the success screen. `createMessage` explicitly inserts `status: 'draft'`; this path never calls activation. The delivery worker selects active messages. A user can finish the wizard believing their message is ready for release while it remains excluded from delivery.

**Change:** either complete and verify activation before showing success, or explicitly call the action “Save draft” and present activation as a separate step. The resulting persisted status must drive the confirmation screen.

**Accept when:** completing “Save and activate” produces an active message; activation failure retains the draft and explains the next action.

Evidence: [Review action](/Users/adeeshatharud/myworks/deadme/src/app/message/new/step-4.tsx:60), [draft insert](/Users/adeeshatharud/myworks/deadme/src/features/messages/messages.service.ts:125), [active-only delivery](/Users/adeeshatharud/myworks/deadme/supabase/functions/check-missed-checkins/index.ts:837).

### F02 · P1 · Welfare-check failures become reassuring messages

**Source-confirmed.** `isError` shares the “No welfare check needed” branch with `not_requested`. That branch asserts that a reminder was sent. A connection or server failure cannot establish either fact. Even a successful `not_requested` result only establishes the absence of a matching request; it does not prove the person is in an initial reminder window.

**Change:** show “We couldn’t verify the current status” with Retry and an exit to Alerts. Keep confirmed absence, resolved requests, and fetch errors separate. Describe reminders as sent only when delivery evidence exists.

**Accept when:** an offline or failed request never produces a safe/no-action-needed interpretation.

Evidence: [Combined error branch](/Users/adeeshatharud/myworks/deadme/src/app/welfare-check/[userId].tsx:166).

### F03 · P1 · “Invite someone” conflicts with the navigation guard

**Source-confirmed.** Circle routes an existing member to `/(onboarding)/caregiver`. The root guard redirects completed accounts away from every onboarding route to their home screen. The form also continues into plan selection, rather than returning to Circle.

**Change:** expose a normal authenticated Add caregiver route and reuse the form outside onboarding. Return to Circle and invalidate its data after saving.

**Accept when:** a completed member can add another person without being redirected home or entering signup/plan selection.

Evidence: [Invite destination](/Users/adeeshatharud/myworks/deadme/src/app/(tabs)/contacts.tsx:273), [guard](/Users/adeeshatharud/myworks/deadme/src/app/_layout.tsx:131).

### F04 · P1 · Draft-saving and autosave promises are not durable

**Source-confirmed.** The wizard’s “Save as draft” actions update an in-memory Zustand store and navigate away. They do not create a database draft or durable encrypted local draft. “Saved automatically” is shown as soon as text exists, including before the 600 ms store update. The message list reads server records, so this saved content does not appear there and is lost on process restart. The shared draft is also not scoped to an account or reset by the sign-out path.

**Change:** persist an encrypted, account-scoped draft; expose Resume draft in Messages; show Saving/Saved/Save failed from actual persistence. Flush pending text on exit and reset confirmation after content changes.

**Accept when:** a saved draft survives restart, is visible to its owner, and cannot appear in another account’s composer.

Evidence: [Memory-only store](/Users/adeeshatharud/myworks/deadme/src/features/messages/messages.draft.store.ts:31), [draft exit](/Users/adeeshatharud/myworks/deadme/src/app/message/new/step-1.tsx:33), [autosave label](/Users/adeeshatharud/myworks/deadme/src/app/message/new/step-2.tsx:83).

### F05 · P1 · The longer-wait option does not control delivery

**Source-confirmed.** Step 3 offers an additional 24 or 48 hours, but has no duration selector. It stores `longer_wait`; detail checks the different value `wait_longer`. More materially, the delivery worker does not read `timing_type` or apply a per-message delay before releasing active messages.

**Change:** remove this option until the full delivery path supports it, or implement a validated duration with a consistent value and effective release time across composer, review, detail, and worker.

**Accept when:** a selected extra delay demonstrably prevents earlier delivery in a controlled backend test.

Evidence: [Timing choices](/Users/adeeshatharud/myworks/deadme/src/app/message/new/step-3.tsx:24), [detail comparison](/Users/adeeshatharud/myworks/deadme/src/app/message/[id].tsx:208), [delivery selection](/Users/adeeshatharud/myworks/deadme/supabase/functions/check-missed-checkins/index.ts:837).

### F06 · P1 · Active messages cannot be managed as promised

**Source-confirmed.** Composer and success copy say messages can be edited or deactivated before sending. Detail provides Activate/Delete only for drafts, and no Edit or Deactivate control. The database policies also limit owner updates to existing drafts, so adding buttons alone would not satisfy the promise.

**Change:** make the product rule explicit. Either implement carefully authorized editing/deactivation before delivery, including concurrent-delivery handling, or remove the promise and explain the restriction before activation. Show separate active, sending, and sent states: currently every non-draft detail receives the “active and armed” notice.

**Accept when:** the offered controls work for every supported status and match the consent text.

Evidence: [Promise](/Users/adeeshatharud/myworks/deadme/src/app/message/new/step-3.tsx:99), [detail controls](/Users/adeeshatharud/myworks/deadme/src/app/message/[id].tsx:324), [owner update policy](/Users/adeeshatharud/myworks/deadme/supabase/migrations/20261020000000_enforce_email_confirmation_and_onboarding.sql:203).

### F07 · P1 · Caregiver alert timing disagrees with the safety schedule

**Reproduced + source-confirmed.** Caregiver alerts use elapsed hours since the last tap, including a four-hour early “due” threshold and a fixed two-hour overdue allowance. The worker uses the member’s calendar reminder, time zone, frequency, and staged grace periods. The caregiver query does not even fetch all those settings. An “overdue” card then states that a reminder has been sent without reading escalation/delivery evidence.

At **6 November 2026, 7:00 p.m. Asia/Colombo**, with a daily **8:00 p.m.** reminder and last tap **5 November, 8:00 a.m.**, the actual helpers return:

| Member helper | Caregiver helper |
|---|---|
| `isCheckInDue = false` | `computeWatchStatus = overdue` |

**Change:** use an authoritative server-provided due time, escalation stage, and freshness timestamp across both roles. Derive the alert badge from the same data as the alert screen.

**Accept when:** early/late taps, differing time zones, configured grace periods, and no-history accounts produce consistent statuses.

Evidence: [Caregiver calculation](/Users/adeeshatharud/myworks/deadme/src/utils/date.utils.ts:75), [Alerts](/Users/adeeshatharud/myworks/deadme/src/app/(tabs)/alerts.tsx:108), [worker schedule](/Users/adeeshatharud/myworks/deadme/supabase/functions/check-missed-checkins/index.ts:205).

### F08 · P1 · Reminder readiness is invisible

**Source-confirmed.** Notification permission/token registration begins when a session exists, before completed setup. Denial or registration failure returns `null` and is only logged; the root ignores the returned registration state. The UI still says a reminder will be sent. Early escalation stages are push-only in the worker.

**Change:** explain the purpose before requesting permission, then show Enabled, Permission needed, or Setup failed. Offer a system-settings recovery action and retry registration when appropriate. Distinguish saving a reminder time from establishing a working delivery channel.

**Accept when:** denied permission and failed registration are visible and recoverable on both platforms. Validate delivery with the SDK-compatible build/device setup described in [Expo Notifications documentation](https://docs.expo.dev/versions/v57.0.0/sdk/notifications/).

Evidence: [Registration at session start](/Users/adeeshatharud/myworks/deadme/src/app/_layout.tsx:83), [registration failure behavior](/Users/adeeshatharud/myworks/deadme/src/features/notifications/notifications.service.ts:69).

### F09 · P1 · Network-dependent startup has no recovery screen

**Source-confirmed risk.** Startup waits for server-backed onboarding and role checks before applying the session. Failed role resolution returns `null`, while the root returns before hiding the splash if an authenticated role remains null. There is no explicit retry/error state. Failed onboarding reads become “incomplete,” potentially sending returning users back into setup.

**Change:** introduce a bounded startup state with connection status, Retry, and appropriate sign-in recovery. Preserve authorization restrictions while clearly explaining that account state could not be verified. Reuse a successful profile read rather than fetching it again for the screen.

**Accept when:** offline launch, timeout, and failed role/profile requests always reach an understandable recovery state.

Evidence: [Role failure](/Users/adeeshatharud/myworks/deadme/src/features/auth/AuthContext.tsx:70), [hydration](/Users/adeeshatharud/myworks/deadme/src/features/auth/AuthContext.tsx:133), [splash gate](/Users/adeeshatharud/myworks/deadme/src/app/_layout.tsx:111).

### F10 · P1 · Privacy and recipient-verification claims conflict with delivery

**Source-confirmed.** The introduction says “end-to-end encrypted,” the list says “Even we can’t read them,” and the privacy dialog explains that the delivery service decrypts messages. The architecture intentionally includes a server escrow envelope. Step 1 additionally promises identity verification before sharing; the reviewed delivery path sends to the supplied email without a recipient-verification flow.

**Change:** use one accurate explanation before sensitive content is entered: encrypted before storage, with authorized server-side decryption for release. Remove identity-verification claims until implemented. Explain who receives content and through which channel.

**Accept when:** walkthrough, composer, list, detail, privacy explanation, and delivery behavior make the same claims.

Evidence: [Introduction](/Users/adeeshatharud/myworks/deadme/src/components/onboarding/FeatureWalkthrough.tsx:67), [privacy dialog/footer](/Users/adeeshatharud/myworks/deadme/src/app/(tabs)/messages.tsx:61), [identity promise](/Users/adeeshatharud/myworks/deadme/src/app/message/new/step-1.tsx:98), [escrow decryption](/Users/adeeshatharud/myworks/deadme/src/features/messages/messages.crypto.ts:356).

### F11 · P1 · Account deletion, privacy, legal, and support controls are dead ends

**Source-confirmed.** Confirming Delete account invokes an empty function. Privacy and security, Terms, Privacy policy, and Help & support also have empty handlers. The appearance of available recovery and privacy controls is misleading.

**Change:** implement real destinations and verified deletion behavior, or remove unavailable actions until usable. Provide a working support route and accessible privacy information before collecting sensitive messages.

**Accept when:** every visible Settings row produces its described outcome; deletion has accurate progress, success, and failure states.

Evidence: [Delete handler](/Users/adeeshatharud/myworks/deadme/src/app/(tabs)/settings.tsx:135), [empty row handlers](/Users/adeeshatharud/myworks/deadme/src/app/(tabs)/settings.tsx:226).

### F12 · P1 · Subscription screens display unsupported account state

**Resolution (11 November 2026):** The free-launch work removes plan selection from registration, the Settings badge and billing row, and the Circle membership promotion. The current [presentation cleanup](SUBSCRIPTION_PRESENTATION_REMOVAL.md) and [free-launch plan](FREE_LAUNCH_PLAN.md) document the change. This finding and its original evidence are retained as the historical review record.

**Source-confirmed.** Plan selection offers a two-week free trial or $4.99 monthly option, but selection only affects UI text; both choices call the same onboarding RPC without persisting a plan or purchasing anything. The monthly option uses the internal ID `yearly`. Settings always displays “Yearly” and “Renews Jan 2026,” a past date at review time, and billing does nothing. Circle separately describes a free caregiver allowance.

**Change:** agree on actual plans and entitlements. Display server/store-confirmed state and dates; show a clear non-billing setup screen while purchasing is unavailable. Restore/manage subscription controls belong with a real purchase implementation.

**Accept when:** trial, free, paid, expired, and caregiver accounts show accurate access and billing information. No purchase or charge was observed in this review.

Evidence: [Plans and completion](/Users/adeeshatharud/myworks/deadme/src/app/(onboarding)/plan.tsx:56), [Settings plan badge](/Users/adeeshatharud/myworks/deadme/src/app/(tabs)/settings.tsx:184), [renewal label](/Users/adeeshatharud/myworks/deadme/src/app/(tabs)/settings.tsx:241).

## Usability, UI, and accessibility improvements

| ID / priority | Finding and evidence | Recommended outcome |
|---|---|---|
| **F13 · P2** | **Home can hide an existing overdue condition before today’s reminder.** `isCheckInDue` returns false whenever the current clock is earlier than today’s reminder, even if the previous due date was missed. Reproduced at 6 November, 10 a.m., last tap 4 November, 8 a.m., daily reminder 8 p.m. Home also ignores initial query errors and has no last-synced indicator. [Helper](/Users/adeeshatharud/myworks/deadme/src/features/checkin/checkin.utils.ts:77), [Home](/Users/adeeshatharud/myworks/deadme/src/app/(tabs)/index.tsx:44). | Compare against the actual next due date; show overdue stage, last confirmed check-in, and data freshness. Keep “not recorded” separate from “could not load.” |
| **F14 · P2** | **Delivery copy promises immediate execution without confirmation.** Welfare decisions are processed on the next worker tick; repository cron is every 15 minutes. The screen says “immediate delivery” and “Auto-sending now…” based on the local clock. After submitting it returns to Alerts without a decision receipt. [Welfare](/Users/adeeshatharud/myworks/deadme/src/app/welfare-check/[userId].tsx:95), [schedule](/Users/adeeshatharud/myworks/deadme/supabase/migrations/20261016000000_add_pg_cron_job.sql:48). | Show “Response recorded,” processing/delivery status, and an absolute deadline with time zone. Reserve “sent” for confirmed status. Show whether other caregivers still need to respond. |
| **F15 · P2** | **Decryption failure is mislabelled as missing content.** List fetch catches decryption errors; single-message fetch throws them. Detail routes any query error to “Message not found,” so its later special decryption explanation is not reached for the normal thrown error. There is no device-transfer/recovery journey. [Fetch](/Users/adeeshatharud/myworks/deadme/src/features/messages/messages.service.ts:90), [detail](/Users/adeeshatharud/myworks/deadme/src/app/message/[id].tsx:177). | Separate unavailable network, missing record, and missing device key. Explain access on the original device and supported recovery limits before users rely on the vault. |
| **F16 · P2** | **Disabled forms do not explain what is missing.** Signup disables submission using the schema, but does not show the password minimum or per-field validation. Some other steps accept any non-empty email. Name is called “Username” at signup and “Full name” in Settings. The shared Input defaults to no capitalization for names. [Signup](/Users/adeeshatharud/myworks/deadme/src/app/(auth)/index.tsx:63), [recipient](/Users/adeeshatharud/myworks/deadme/src/app/message/new/step-1.tsx:26), [Input](/Users/adeeshatharud/myworks/deadme/src/components/ui/Input.tsx:47). | Show password rules and inline errors before disabling progression; use one validation contract per field; label names consistently; support appropriate keyboard Next/Done and name capitalization. |
| **F17 · P2** | **Compact-screen and large-text layouts need validation.** FeatureWalkthrough, role selection, and message success use non-scrolling layouts with large content. Message recipient/status rows lack wrapping/shrink treatment. Tab bar height/padding are fixed; Home and welcome dimensions are captured at module load. These are source-level risks, not observed clipping. [Walkthrough](/Users/adeeshatharud/myworks/deadme/src/components/onboarding/FeatureWalkthrough.tsx:131), [role](/Users/adeeshatharud/myworks/deadme/src/app/(onboarding)/role-select.tsx:143), [tabs](/Users/adeeshatharud/myworks/deadme/src/app/(tabs)/_layout.tsx:120). | Ensure vertical scrolling and reachable CTAs at 320–360 logical-pixel widths and large system text. Allow recipient/status rows to wrap. Size bottom navigation using device insets. |
| **F18 · P2** | **Secondary text has low contrast and is often very small.** Tabs use 10-point labels; badge/eyebrow text reaches 9–11. Muted text frequently uses grey 400. Calculations below show several combinations below a 4.5:1 normal-text benchmark. [Theme](/Users/adeeshatharud/myworks/deadme/src/theme/tokens.ts:30), [tab labels](/Users/adeeshatharud/myworks/deadme/src/app/(tabs)/_layout.tsx:73). | Darken meaningful secondary text, increase status/navigation readability, and verify scaled text. Keep pale colors for surfaces and decoration. |
| **F19 · P2** | **Accessibility support is partial.** Shared Input does not associate its visual label/error with the native input. Shared Button removes its label while loading and does not explicitly expose busy/disabled accessibility state. Welfare decision controls lack explicit roles/labels; modal focus handling and reduced-motion handling are absent from the reviewed code. Several close/edit/show-password targets have no minimum touch area. [Input](/Users/adeeshatharud/myworks/deadme/src/components/ui/Input.tsx:43), [Button](/Users/adeeshatharud/myworks/deadme/src/components/ui/Button.tsx:67), [welfare actions](/Users/adeeshatharud/myworks/deadme/src/app/welfare-check/[userId].tsx:251). | Provide input labels/errors, stable action names, busy states, outcome announcements, logical focus, and generous touch areas. Test with VoiceOver and TalkBack; respect reduced motion. |
| **F20 · P2** | **Invitations lack trustworthy lifecycle feedback and management.** Initial email failure is swallowed by `saveCaregiver`, letting onboarding continue. Expired invitations remain “PENDING”; Circle lacks edit/remove/revoke controls. Join requires manual entry/paste of a 36-character token, and “I don’t have a code” merely goes back. [Save](/Users/adeeshatharud/myworks/deadme/src/features/contacts/caregivers.service.ts:125), [status](/Users/adeeshatharud/myworks/deadme/src/app/(tabs)/contacts.tsx:26), [join](/Users/adeeshatharud/myworks/deadme/src/app/(onboarding)/caregiver-join.tsx:151). | Distinguish saved, sent, failed, expired, and linked; provide resend and correction/revocation. Offer an invite-link journey and useful no-code guidance. |
| **F21 · P2** | **Settings changes have inconsistent feedback and schedule clarity.** Name-save errors have no visible error UI. Reminder save has no explicit success receipt; Android saves on selection while iOS uses Save. “Uses your current time zone” overstates synchronization: the server zone is updated on session-user change, not on every foreground/time-zone change. Safety Plan describes a daily cadence even if profile frequency differs. [Name save](/Users/adeeshatharud/myworks/deadme/src/app/(tabs)/settings.tsx:103), [reminder](/Users/adeeshatharud/myworks/deadme/src/app/settings/rhythm.tsx:46), [zone sync](/Users/adeeshatharud/myworks/deadme/src/features/auth/AuthContext.tsx:266). | Show saved/failed feedback and the effective next reminder with time zone. Reconcile device and server zones after travel. Present the actual supported cadence and grace settings. |
| **F22 · P2** | **Progress indicators describe different journeys.** Intro shows a five-part sequence, but registration begins after the third intro; parts four/five appear later. Recovery OTP still displays “02 / 05,” “VERIFY EMAIL,” and “Sign up.” Reset password uses `current={2}` for a two-item zero-indexed indicator, selecting no item. [Intro](/Users/adeeshatharud/myworks/deadme/src/app/intro/[step].tsx:7), [recovery header](/Users/adeeshatharud/myworks/deadme/src/app/(auth)/verify-otp.tsx:363), [reset](/Users/adeeshatharud/myworks/deadme/src/app/(auth)/reset-password.tsx:63). | Give signup, caregiver join, recovery, and message creation their own accurate progress models; avoid implying five contiguous introductory pages. |
| **F23 · P2** | **Urgent actions and copy need greater clarity.** Caregiver Watching cards show a timestamp but no explicit current status or “No check-in yet”; urgent work lives in another tab. Welfare tells the caregiver to contact the person without a direct contact action. “Please hurry,” “armed for posthumous delivery,” and encryption implementation details clash with the calm, practical tone. [Watching card](/Users/adeeshatharud/myworks/deadme/src/app/(tabs)/caregiver-home.tsx:200), [Home copy](/Users/adeeshatharud/myworks/deadme/src/app/(tabs)/index.tsx:191), [detail copy](/Users/adeeshatharud/myworks/deadme/src/app/message/[id].tsx:279). | Add a clear status/action summary and route to the corresponding alert. Offer contact actions where available. Prefer concrete language such as “Check-in overdue” and “Ready for release under your safety plan.” Keep technical details behind an optional explanation. |

### Calculated contrast

These are opaque token-pair calculations, not screenshot measurements. Actual compositing and font size should also be verified on devices. The reference benchmark is [WCAG contrast guidance](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html): 4.5:1 for normal text and 3:1 for qualifying large text. This is a useful audit benchmark, not a claim of full native-app WCAG certification.

| Foreground / background | Ratio | Relevant use |
|---|---:|---|
| Grey 400 `#94A3B8` / white | **2.56:1** | Muted labels, tab labels, timestamps |
| Grey 400 / sky `#E8F4FE` | **2.30:1** | Footnotes, helper text |
| Grey 500 `#64748B` / sky | **4.26:1** | Some small body/caption text |
| White / brand 700 `#1A5FD5` | **5.77:1** | Primary button: a useful stronger pairing |

## Performance and perceived responsiveness

No startup milliseconds, FPS, memory, energy, or network percentiles were captured. It would be misleading to give a performance score from this review. The following are identifiable costs and risks to profile.

| ID / priority | Source finding | Improvement and verification |
|---|---|---|
| **F24 · P2** | **Watch-list loading retrieves history and performs dependent requests serially.** After caregivers, it loads all matching check-ins to pick one per person locally, then profiles, then confirmations. Profile/confirmation errors are ignored and become defaults, potentially hiding welfare requests. [Watch service](/Users/adeeshatharud/myworks/deadme/src/features/contacts/caregivers.service.ts:206). | Return one latest check-in per person from a bounded server query/view/RPC. Fetch independent profile/confirmation data concurrently after IDs are known. Expose partial failures instead of a reassuring default. Compare request count, bytes, and load time with small and long histories. |
| **F25 · P2** | **Message list loads and decrypts every body before display, then mounts every card.** Full rows are fetched without pagination, each body is decrypted sequentially, and `ScrollView.map` renders all results. Opening detail decrypts the message again. [Fetch loop](/Users/adeeshatharud/myworks/deadme/src/features/messages/messages.service.ts:60), [render](/Users/adeeshatharud/myworks/deadme/src/app/(tabs)/messages.tsx:136). | Page results, use a virtualized list when scale warrants it, and defer full-body decryption to visible/selected content. Preserve key-handling safeguards. Profile 1, 50, and 200 messages and large bodies before deciding on optimization depth. |
| **F26 · P2** | **Safety freshness and animation work are not tied to screen/app lifecycle.** No Query `focusManager`/`onlineManager` integration exists; the AppState listener checks session expiry only. Watch queries have no interval. Home derives dates/due state during renders without a clock update, so midnight/reminder crossings may stay stale. Pulse animations are not screen-focus gated. [Query defaults](/Users/adeeshatharud/myworks/deadme/src/lib/queryClient.ts:12), [AppState](/Users/adeeshatharud/myworks/deadme/src/features/auth/AuthContext.tsx:236), [Home pulse](/Users/adeeshatharud/myworks/deadme/src/app/(tabs)/index.tsx:80). | Revalidate safety data on foreground, reconnect, relevant notification, and screen focus; use bounded polling only where useful. Update clock-dependent UI and pause decorative motion when unfocused/inactive. Follow [TanStack’s React Native lifecycle guidance](https://tanstack.com/query/latest/docs/framework/react/react-native). |
| **F27 · P2** | **Walkthrough artwork and SVG handling need inspection.** Five imported illustrations total **726,024 bytes (~709 KiB)** of SVG source. The largest is **404,751 bytes (~395 KiB)** and contains two embedded images. All five are imported by the shared walkthrough. Messages also passes an SVG `require` to native `Image`, while Metro transforms SVGs into components. [Shared imports](/Users/adeeshatharud/myworks/deadme/src/components/onboarding/FeatureWalkthrough.tsx:5), [Image usage](/Users/adeeshatharud/myworks/deadme/src/app/(tabs)/messages.tsx:178), [transformer](/Users/adeeshatharud/myworks/deadme/metro.config.js:8). | Inspect production bundle and image decode cost; simplify embedded imagery or use appropriately sized raster assets where suitable. Render the pear SVG as a component with the configured transformer. Verify the actual image path on iOS and Android. Source size is not compressed bundle size or proof of slow rendering. |

**Existing strengths:** centralized QueryClient, per-feature query keys, finite query retries, loading/disabled mutation states, locally cached check-in hydration, and native-driver transforms/opacity animations. The large check-in target and direct cache update on success support a responsive main task.

**Check-in network path:** a normal first check-in performs a lookup, insert, local cache write, then invalidates/refetches latest check-in. Measure this path on slow networks. A server-idempotent operation may reduce round trips; confirmation must still represent a server-recorded check-in.

### Proposed performance acceptance targets

These are suggested product targets to agree on, **not measured results or universal standards**. Record device, OS, release build, dataset, and network conditions for every run.

| Task | Proposed target / measurement |
|---|---|
| Warm launch to usable Home | p95 under 1.5 seconds on agreed reference devices; separately record offline recovery time |
| Cold launch to usable screen | p95 under 3 seconds; inspect auth/network contribution |
| Check-in press | Pending feedback in the next rendered frame; no unexplained frozen state |
| Check-in confirmation | Measure end-to-end p50/p95 under normal and poor connections; show explicit failure/retry |
| Lists and transitions | No sustained visible stutter at the agreed dataset; profile frame timing and memory |
| Foreground/reconnect | Show cached data with freshness, then refresh safety state promptly |
| Long session | Compare memory and energy with animation visible, hidden tab, and app backgrounded |

Use release builds for production performance conclusions. Expo specifically recommends release-build verification for [splash-screen appearance](https://docs.expo.dev/versions/v57.0.0/sdk/splash-screen/).

## Visual consistency and product structure

### F28 · P3 · Consolidate recurring patterns after correcting behavior

The token system already supplies a useful palette, spacing, typography, radii, and shadows. Screens nevertheless repeat their own brand mark, step bars, buttons, error banners, headings, and form arrangements. Some CTAs are pill-shaped, others rectangular; headings range between centered utility titles and large editorial introductions. Branding appears as “pear tap,” “PearTap,” and “Secure/Secret messages.” Light mode is explicit in configuration; dark mode is an optional future improvement, not a defect by itself.

Standardize a small set of patterns: primary/secondary/destructive actions, screen headers, form fields and errors, loading/empty/error containers, status badges, and confirmation receipts. Keep a consistent accessible text hierarchy. Reuse these across roles while allowing blue member and teal caregiver accents. Prefer concise task content on repeat visits; keep large explanatory artwork in first-use help.

## Coverage of every screen file

All entries below have **source review only**. Repeated dynamic intro steps share one screen file; navigator layout files were also reviewed but are not counted as screens.

| Screen / route | Principal review result |
|---|---|
| `/` · Welcome | Clear core proposition; large image/animation and small footer need compact-device checks; branding consistency |
| `/intro/[step]` | Skippable guide; progress sequence, fixed layout, encryption wording (F10, F17, F22) |
| `/(auth)/` · Signup | Password-rule discoverability, naming, field validation (F16, F19) |
| `/(auth)/sign-in` | Keyboard-aware form and reset entry; explain invalid fields; validate return to original notification destination |
| `/(auth)/verify-otp` | Paste/autosubmit and resend feedback are strengths; recovery labels and accessible error announcements (F19, F22) |
| `/(auth)/reset-password` | Confirmation field present; incorrect progress index and silent disabled validation (F16, F22) |
| `/(onboarding)/role-select` | Clear selected state; compact layout and exclusive-role model need validation |
| `/(onboarding)/trusted-circle` | Shared guide; “Skip” advances into required caregiver setup; progress explanation (F17, F22) |
| `/(onboarding)/caregiver` | Required contact form; save/send distinction; misuse as post-onboarding invite route (F03, F20) |
| `/(onboarding)/caregiver-join` | Paste guidance and errors; long-token friction and weak no-code recovery (F20) |
| `/(onboarding)/plan` | Plan selection does not establish subscription state (F12) |
| `/(tabs)/` · Home | Strong primary action; stale/overdue/error state and pressure-inducing copy (F07, F13, F23, F26) |
| `/(tabs)/caregiver-home` | Refresh and add-person sheet; missing status summary, history query costs (F23, F24) |
| `/(tabs)/alerts` | Central urgent destination and retries; inaccurate due/overdue rules and unproven reminder copy (F07) |
| `/(tabs)/contacts` | Good loading/error/empty patterns and resend cooldown; blocked add route, lifecycle and management gaps (F03, F20) |
| `/(tabs)/messages` | Useful states/badges; privacy contradiction, SVG usage, all-body decryption/rendering (F10, F25, F27) |
| `/(tabs)/settings` | Organized groups and editable name; empty controls, invented billing, save-error feedback (F11, F12, F21) |
| `/settings/rhythm` | Platform time picker and pending action; delivery readiness, time-zone fidelity, saved feedback (F08, F21) |
| `/safety-plan` | Helpful escalation timeline; daily wording may disagree with profile; caregiver view uses caregiver’s own reminder profile |
| `/welfare-check/[userId]` | Clear decision consequences in confirmation; false reassurance, processing receipts, accessible urgent actions (F02, F14, F19, F23) |
| `/message/new/vault-intro` | Contextual explanation; encryption claim and shared fixed layout (F10, F17) |
| `/message/new/step-1` | Recipient form; memory-only draft, weak email validation, unimplemented verification promise (F04, F10, F16) |
| `/message/new/step-2` | Focused editor; misleading autosave; minimum content rule not explained (F04, F16) |
| `/message/new/step-3` | Clear choice cards; longer-wait behavior and editing promise unsupported (F05, F06) |
| `/message/new/step-4` | Review and consent checkbox useful; creation does not activate; preview truncates body and edit navigation re-enters wizard (F01) |
| `/message/new/step-5` | Clear completion destination; success overstates state and management options; non-scrolling layout (F01, F06, F17) |
| `/message/[id]` | Copy action and draft controls; decryption recovery, absent editing/deactivation, technical/status copy (F06, F15, F23) |

**Additional navigation validation:** account roles are inferred from accepted caregiver links and currently select one navigation set; clarify whether someone may both check in and watch another person. Test cold/warm notification entry through authentication, setup, and the automatic reminder tour. These paths have competing redirects; destination preservation was not device-verified.

## Recommended work order

1. **Correct message lifecycle:** F01, F04, F05, F06. Make saved, active, sending, and sent real and distinguishable; make draft survival dependable.
2. **Correct safety communication:** F02, F07–F09, F13–F14, F26. One schedule/status model, explicit unknown/offline states, visible reminder readiness, recoverable startup.
3. **Complete account and trust flows:** F03, F10–F12, F15, F20–F21. Working invites, accurate privacy/billing, support and deletion, usable key-loss explanations.
4. **Improve accessibility and layout:** F16–F19, F22–F23, F28. Readable text, reachable controls, correct progress, practical language, consistent patterns.
5. **Profile and optimize:** F24–F27. Capture release-build baselines first, then bound queries, reduce unnecessary decryption/rendering, and optimize assets based on measurements.

## Device and scenario validation still required

| Area | Required scenarios |
|---|---|
| Devices/layout | Small iPhone, current iPhone, small Android, low/mid-range Android; home indicator/gesture navigation; large system text and display scaling; long names and email addresses |
| Accessibility | VoiceOver/TalkBack input labels, loading states, OTP entry, error announcements, modal focus/escape, urgent decision controls, reduced motion |
| Auth/startup | First launch, returning session, expired session, offline launch, slow/failed profile and role checks, signup interrupted at each step, recovery OTP |
| Main check-in | Before reminder, due, missed yesterday, multiple missed days, midnight while open, slow request, failed request, repeat tap, multi-device state |
| Caregiver | Zero/one/many people; never checked in; due versus active welfare request; different time zones; partial backend failure; competing caregiver responses |
| Invitations | Saved but email failed, invalid/expired/reused token, resend cooldown, corrected email, accepted invite, additional invite after setup |
| Messages | Draft restart/account switch, activation failure, longer-wait timing, missing device key, long body, large list, sending/sent views, edit/deactivation policy |
| Notifications | Permission grant/deny/revoke, token registration failure, foreground/background delivery, app killed, notification opened signed out, restored original destination |
| Schedule | Configured grace periods/frequency, travel/time-zone change, daylight-saving transition, actual deployed cron timing and delivery delay |
| Settings/account | Name save failure, reminder save confirmation, accurate billing states, every help/legal link, controlled deletion test in a disposable environment |

The next review should attach rendered-screen evidence and release-build measurements to these scenarios. Until then, this report supports implementation prioritization but does not certify visual polish, runtime performance, notification reliability, or production readiness.
