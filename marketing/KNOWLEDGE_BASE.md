# PearTap marketing knowledge base

## Post colors and layout

Use the app’s blues throughout the feed. Give post backgrounds a subtle dark-blue element. On a photograph, fade navy `#152852` in from the edge behind the headline and keep faces naturally lit. On a graphic, use sky blue `#E8F4FE` for the main field and a deep-blue `#1C4287` band for the question. Use white type on the dark area, navy type on sky-blue cards, and cobalt `#1A5FD5` to draw attention to the action. Preserve the colors in actual app recordings. [PearTap theme tokens](../src/theme/tokens.ts)

Design portrait feed posts at 4:5. Give each post one clear question, one visual focus, and one next action. Keep the headline large, left-aligned, and readable at feed size. Use words alongside color to distinguish the member from their contact. Write alt text that includes the essential on-image wording. For Reel covers, keep the question near the center and check the profile crop.

## Audience and message

Lead with the person who lives alone choosing someone they trust. The campaign opens with a question a viewer could send to a friend, sibling, or neighbor: “If I miss my check-in, will you give me a call?” Bring three details into the first campaign: the check-in is daily, the member chooses the time, and their contact accepts an invitation.

AARP found that 67% of U.S. adults over 50 wanted ads to depict people their age more realistically. In a separate survey, 75% wanted to stay in their current home as long as possible. Cast people with recognizable routines and give the member the opening line and decision. Try a younger solo resident in a second cut. These U.S. findings inform casting. Audience fit in each launch market still needs testing. [Advertising research](https://www.aarp.org/pri/topics/aging-experience/demographics/ageism-online-media/) · [Home preferences research](https://www.aarp.org/pri/topics/livable-communities/housing/2024-home-community-preferences/)

Snug already promotes a daily check-in for people living alone, while Apple uses “Check In” for journeys and timers. Show the recurring agreement between two people so viewers can recognize PearTap’s use case. [Snug positioning](https://www.snugsafe.com/how-snug-works-for-people-who-live-alone) · [Snug campaign](https://www.youtube.com/watch?v=ojhUEEXSCcc) · [Apple Check In](https://support.apple.com/en-ca/guide/iphone/iphc143bb7e9/26/ios/26)

## First three films, in release order

1. **Will you be my person? · 20–25 seconds.** Two sisters clear the table. One asks, “If I miss my check-in, will you give me a call?” The other asks, “How will I know?” Show the invitation, acceptance, and next morning’s check-in. Try a closing exchange about calling while the sister is out buying bread: “Then get me some, too.” End with “Who would you ask?” The intended action is sharing the film with a potential contact.
2. **While the kettle boils · 8–12 seconds.** A kettle clicks on. In one kitchen shot, the member opens PearTap, taps “I’m okay,” and reaches for a mug. Insert a readable recording of the tap and confirmation. Viewers should understand what they would actually do each day.
3. **What if I forget? · 20–30 seconds.** Open with “If I forget, does my brother hear about it straight away?” Show the first reminder going to the member, then the second after the grace window. If the member is still overdue after the next window, an accepted caregiver gets a request to check on them. Use elapsed-time cards, then show the brother choosing to call. Timing follows the member’s plan. [Safety plan](../src/app/safety-plan.tsx)

Introduce Secret Messages in a later explainer. Show when an active note can be sent using its own delivery conditions and timing. [Message delivery timing](../docs/MESSAGE_DELIVERY_TIMING.md)

## Production

Shoot one home and two people for the pilot. Record the conversation as a two-shot, capture each person listening, and record two alternate opening lines. Use demo accounts to capture invitations, acceptance, check-ins, and confirmations. Cut from the actor’s hand to a legible screen recording and hold the result long enough to read.

Master vertical video at 1080 × 1920. Open on dialogue or an action and bring the product on screen in the first few seconds. Record room sounds, caption speech, and keep faces, captions, and essential UI clear of placement controls. Review muted, on a phone speaker, and in each placement preview. Use a sharing prompt for discovery, a setup prompt when the download destination is verified, and an explanation of the commitment for invite recipients. [TikTok creative guidance](https://ads.tiktok.com/resources/help/article/creative-best-practices) · [Meta Reels guidance](https://business-auth.facebook.com/business/ads/facebook-instagram-reels-ads) · [W3C accessible media guidance](https://www.w3.org/WAI/media/av/)

## Companion posts

| Format | Design and copy |
| --- | --- |
| Shareable portrait | Use a candid photo of two people and the headline “Would you be my check-in person?” Put the question over the dark-blue edge. Caption: “I’d check in on PearTap each day. If I’m still overdue after my reminders, it can ask you to check on me. Would you be up for that?” |
| Five-slide explainer | Open with “What happens if I miss my check-in?” Then show the first reminder to me, the second reminder to me after my grace window, and the request to my accepted contact if I remain overdue after another window. Close with “We can decide together what they’ll do.” Carry one timeline through the slides and label each recipient. |
| Product demonstration | Pair “My check-in, while the kettle boils” with a large crop of the real “I’m okay” button. Use slide two for the confirmation. |
| Reel cover | Use one face or screen detail with a centered title such as “Who gets asked?”, “What do I tap?”, or “What if I forget?” Preview the crop on the profile grid. |

## Validation and measurement

Show rough cuts individually to five people who live alone and five potential invitees. After one viewing, ask “Who gets reminded first?”, “When does the other person hear from PearTap?”, and “Who would you send this to, if anyone?” If several viewers expect an immediate emergency response, revise the edit before paid distribution.

Test “Will you be my check-in person?” against “If I forget, how will you know?” Keep the rest of the edit, audience, placement, and call to action consistent. Compare early retention, shares per reach, and completed first check-ins or accepted invitations where attribution is available. Treat the release order as a pilot hypothesis until PearTap has its own audience and conversion results.

## Product-led video production

For the Welvin-inspired format, start with a readable hook and a tangible object on frame one. Source UI from the current app or a verified demo capture. Before animating, lay out the opening, the tap confirmation, the caregiver request, and the message timing choice at feed size. Let viewers see who acts and who receives each update. [Guizang product video workflow](https://github.com/op7418/guizang-product-video-skill/blob/main/SKILL.md)

Storyboard the transition as well as the shot. For example, the coffee cup rim can become the check-in ring. The confirmation can then shrink into the last-check-in row visible to Jo. Hold that row still while the audience reads it. Use the existing Remotion project and time the press, response, and optional feedback sound to Alice’s recorded line. [OneTake motion continuity](https://github.com/feitangyuan/onetake)

Review the exported cut at phone size, muted and with sound. Sample a frame every half-second for missing or clipped copy, then play through the tap and the reminder-to-caregiver handoff at full speed. Verify that Ben’s draft ends on the selected delivery timing. The directory’s shared promo benchmark covers export basics; use PearTap’s own comprehension and retention results to judge creative choices. [Video skills directory and benchmark](https://github.com/zhuyansen/awesome-claude-video-skills#-tested-end-to-end)
