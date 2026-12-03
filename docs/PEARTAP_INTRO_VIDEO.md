# PearTap — Someone in your corner

27 seconds · 9:16 · 1080 × 1920 · 30 fps

## Creative direction

A warm, simple animated introduction for people who live independently. Lead with the comfort of having someone in your corner. Demonstrate the daily tap and accurately explain the reminder-to-contact sequence. Scene-aligned narration carries the story, supported by large on-screen copy, quieter original music, and subtle notification notes. The opening headline is visible immediately, and title entrances are quicker.

Use the app's sky blue, navy, and white, with mint and peach accents. Use the PearTap wordmark; icon exploration is deferred. No fruit imagery, fear-based emergencies, or unverified app-store badges. Interface shots are simplified illustrations of the experience.

## Script and storyboard

| Time | On-screen script | Animation |
| --- | --- | --- |
| 0–4s | **Your own space.** / **Your own pace.** | A warm apartment illustration assembles: window, armchair, plant, and lamp. A small sun moves gently across the window. |
| 4–7.5s | **And someone** / **in your corner.** | The apartment gives way to two friendly message cards: “You okay?” and “Just checking in.” Simple avatar shapes introduce the people who care. |
| 7.5–12.5s | **One tap.** / **“I'm okay.”** | PearTap's simplified check-in screen rises into view. A tap ripple lands on the daily check-in button, which becomes a checkmark. Supporting line: “Your daily check-in, done.” |
| 12.5–17.5s | **Miss a check-in?** / **Reminders come first.** | A calm three-step timeline builds: Check-in due → Gentle reminders → Time to respond. A small “Time to check in” notification appears. |
| 17.5–22s | **Still no response?** / **Your people get an alert.** | A central person connects to two trusted contacts. A notification card reads: “A check-in was missed. Please reach out.” Supporting line: “After your reminder windows.” |
| 22–27s | **PearTap** / **Your independence.** / **A little reassurance.** / **Download PearTap.** | The scene resolves to the wordmark and a simple check-in motif. CTA pill: “Get started free”. Hold the final card for readability. Footer: “Daily check-ins. Trusted people.” |

## Voiceover script

> Love having your own space? Keep it that way. Just keep someone in your corner. With PearTap, check in with one tap. I'm okay. Miss a check-in? Gentle reminders give you time to respond. Still no response? Your trusted people get an alert. Your independence. A little reassurance. Download PearTap. It's free.

The preview uses the installed macOS Samantha English (US) synthetic narrator, generated locally without an API key. This is an on-device voice, not an export of the assistant's chat voice. The name is written “Pear Tap” in the synthesis inputs for pronunciation. Six separately editable audio layers start at 0.2, 4.2, 7.7, 12.7, 17.7, and 22.2 seconds; the last line ends at about 26.5 seconds. Music is reduced beneath the narration. `public/voiceover/manifest.json` records the exact audio durations.

## Product accuracy

- A successful check-in does not send a routine “I'm okay” message to contacts.
- Contact alerts follow unanswered reminders and the configured windows; the video does not promise immediate emergency response.
- This video focuses on daily check-ins and trusted contacts, not private-message release or encryption claims.
- No store URLs or badges are included because public listings have not been supplied.

## Editing

The editable Remotion project is in `marketing/peartap-intro/`. Each scene is registered separately in Studio. The main composition is `PearTap-Intro`.

Run `npm run dev -- --no-open` from the video project directory to reopen Studio. Run `npm run lint` there for its lint and TypeScript checks.
