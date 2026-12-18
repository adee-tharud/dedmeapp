/**
 * Supabase Edge Function: check-missed-checkins
 *
 * Implements Gap 1–6 of the Escalation & Notification System.
 *
 * Responsibilities:
 *  1. Redeem a short-lived, single-use token issued by the pg_cron scheduler.
 *  2. Query all users whose last check-in is overdue (Gap 1).
 *  3. For each overdue user, determine escalation stage using escalation_events (Gap 3).
 *  4. Stage 1 – Queue the first reminder and start the grace period.
 *  5. Stage 2 – Queue the second reminder after the grace period.
 *  6. Stage 3 – Open a welfare check with connected caregivers and alert them
 *               by push and email. If the whole roster disconnects, a
 *               replacement caregiver receives a fresh 36-hour window.
 *  7. processStage3Pending – On each subsequent cron tick:
 *       a. An emergency response or timeout schedules each active message.
 *          Standard messages send now; longer-wait messages send 48 hours later.
 *       b. Only a unanimous 'person_okay' response resolves the escalation.
 *       c. The deadline expires before unanimous confirmation → schedule delivery.
 *       d. While waiting, retry pending emails and send one follow-up if nobody responds.
 *  8. Process due push deliveries, push receipts and invitation reminders.
 *  9. Return JSON summary { processed, escalated }.
 *
 * Security:
 *  - Uses SERVICE_ROLE_KEY (Supabase secret) — bypasses RLS for cross-user reads.
 *  - Never exposes the service role key in logs or responses.
 *  - Incoming requests redeem a dedicated, single-use scheduler credential.
 *    The service-role key is used only by the internal database client.
 *
 * Deployment:
 *   Apply the database migrations before deploying this worker.
 *   supabase functions deploy check-missed-checkins --no-verify-jwt
 *
 * Secrets required:
 *   supabase secrets set SERVICE_ROLE_KEY=<your-service-role-key>
 *   supabase secrets set RESEND_API_KEY=<your-resend-api-key>
 *   (RESEND_FROM_EMAIL is optional; falls back to shared sender address)
 *
 * Key Gotchas (from knowledge base):
 *  - escalation_events is APPEND-ONLY — never UPDATE or DELETE rows.
 *  - grace_period_hours can be null — always null-check (defaulted to 24h here).
 *  - Message bodies are encrypted at rest. The worker releases only valid
 *    server escrow envelopes after the Stage 3 safety gate opens.
 *  - push_tokens RLS blocks anon key for other users — service role key is mandatory.
 */

// @ts-ignore: Deno npm specifier resolved by Supabase Edge Runtime
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.116.0';
// @ts-ignore: Deno npm specifier resolved by Supabase Edge Runtime
import nacl from 'npm:tweetnacl@1.0.3';

// ── Ambient Deno types (for local editor TypeScript environments) ──────────────
declare const Deno: {
  serve: (handler: (req: Request) => Promise<Response> | Response) => void;
  env: { get: (key: string) => string | undefined };
};

// ── CORS headers (keep for manual curl invocations during testing) ─────────────
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const APP_SCHEME = 'peartap';
const DELIVERY_RECLAIM_AFTER_MS = 15 * 60 * 1000;
// Resend retains an idempotency key for 24 hours. Leave a one-hour safety margin:
// after that point a worker cannot safely distinguish a crashed-before-response
// send from an unsent message, so automatic delivery stops for operator review.
const DELIVERY_IDEMPOTENCY_WINDOW_MS = 23 * 60 * 60 * 1000;

// ── Types ──────────────────────────────────────────────────────────────────────

interface OverdueUser {
  user_id: string;
  name: string | null;
  check_in_frequency_days: number;
  reminder_time: string;
  time_zone: string;
  grace_period_hours: number | null;
  last_check_in: string | null;
  due_at: string;
}

interface EscalationEvent {
  id: string;
  user_id: string;
  /**
   * stage_3          = alerts sent to caregivers; waiting for confirmation
   * stage_3_resolved = a caregiver confirmed the person is okay; no messages sent
   * stage_3_delivered = messages were sent (either caregiver confirmed not-okay
   *                     or the 36-hour auto-timeout fired)
   */
  stage: 'stage_1' | 'stage_2' | 'stage_3' | 'stage_3_resolved' | 'stage_3_delivered';
  created_at: string;
}

interface CaregiverConfirmation {
  id: string;
  monitored_user_id: string;
  caregiver_user_id: string | null;
  escalation_event_id: string;
  status: 'pending' | 'person_okay' | 'person_not_okay';
  responded_at: string | null;
  deadline_at: string;
  created_at: string;
}

interface WelfareCheckEmail {
  kind: 'initial' | 'follow_up';
  recipient_email: string;
  member_name: string;
}

interface DueInvitationReminder {
  caregiver_id: string;
  kind: 'caregiver_24h' | 'caregiver_48h' | 'inviter_48h';
}

interface InvitationReminder {
  delivery_id: string;
  recipient_email: string;
  inviter_name: string;
  caregiver_name: string;
  invite_code: string | null;
  invite_expires_at: string;
}

// ── Utility helpers ────────────────────────────────────────────────────────────

/** Returns the number of hours elapsed from `from` (ISO string) to `to`. */
function hoursDiff(from: string, to: Date): number {
  return (to.getTime() - new Date(from).getTime()) / (1000 * 60 * 60);
}

interface CalendarParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

/** Returns a validated IANA zone; invalid legacy values safely fall back to UTC. */
function safeTimeZone(value: string | null | undefined): string {
  try {
    const timeZone = value || 'UTC';
    new Intl.DateTimeFormat('en-US', { timeZone }).format();
    return timeZone;
  } catch {
    console.warn(`[check-missed-checkins] Invalid profile time zone "${value}"; using UTC.`);
    return 'UTC';
  }
}

function calendarPartsAt(date: Date, timeZone: string): CalendarParts {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    calendar: 'gregory',
    numberingSystem: 'latn',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const values = Object.fromEntries(
    parts.filter(part => part.type !== 'literal').map(part => [part.type, Number.parseInt(part.value, 10)]),
  ) as Record<string, number>;

  return {
    year: values.year,
    month: values.month,
    day: values.day,
    hour: values.hour,
    minute: values.minute,
    second: values.second,
  };
}

function addCalendarDays(parts: CalendarParts, days: number): CalendarParts {
  const date = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + days));
  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
    hour: parts.hour,
    minute: parts.minute,
    second: parts.second,
  };
}

/** Converts a local calendar date/time in an IANA zone into its UTC instant. */
function zonedDateTimeToUtc(parts: CalendarParts, timeZone: string): Date {
  const target = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
  let instant = target;

  // Repeating handles a zone-offset transition around daylight-saving changes.
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const actual = calendarPartsAt(new Date(instant), timeZone);
    const actualAsUtc = Date.UTC(
      actual.year, actual.month - 1, actual.day, actual.hour, actual.minute, actual.second,
    );
    const adjustment = target - actualAsUtc;
    if (adjustment === 0) break;
    instant += adjustment;
  }

  return new Date(instant);
}

function reminderParts(reminderTime: string): Pick<CalendarParts, 'hour' | 'minute' | 'second'> {
  const [rawHour = '20', rawMinute = '00', rawSecond = '00'] = reminderTime.split(':');
  const hour = Number.parseInt(rawHour, 10);
  const minute = Number.parseInt(rawMinute, 10);
  const second = Number.parseInt(rawSecond, 10);
  if (!Number.isInteger(hour) || hour < 0 || hour > 23 || !Number.isInteger(minute) || minute < 0 || minute > 59) {
    console.warn(`[check-missed-checkins] Invalid reminder_time "${reminderTime}"; using 20:00.`);
    return { hour: 20, minute: 0, second: 0 };
  }
  return { hour, minute, second: Number.isInteger(second) && second >= 0 && second <= 59 ? second : 0 };
}

/**
 * Calculates the next expected check-in using the member's calendar, rather
 * than elapsed 24-hour blocks. A daily 20:00 reminder is due at 20:00 local
 * time even if yesterday's tap was earlier or later in the day.
 */
function scheduledDueAt(
  lastCheckIn: string | null,
  profileCreatedAt: string,
  frequencyDays: number,
  reminderTime: string,
  profileTimeZone: string,
): Date {
  const timeZone = safeTimeZone(profileTimeZone);
  const reminder = reminderParts(reminderTime);
  const interval = Math.max(1, Math.floor(frequencyDays));
  const anchor = new Date(lastCheckIn ?? profileCreatedAt);
  const anchorParts = calendarPartsAt(anchor, timeZone);
  const dueParts = addCalendarDays({ ...anchorParts, ...reminder }, lastCheckIn ? interval : 0);
  let dueAt = zonedDateTimeToUtc(dueParts, timeZone);

  // A new account should not be overdue simply because its selected reminder
  // time passed before it completed onboarding.
  if (!lastCheckIn && dueAt.getTime() < anchor.getTime()) {
    dueAt = zonedDateTimeToUtc(addCalendarDays(dueParts, 1), timeZone);
  }
  return dueAt;
}

/** Escapes HTML special characters to prevent injection in email templates. */
function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

// ── Base64URL helpers (mirrors messages.crypto.ts — no external dep needed) ────

const B64URL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const B64_MAP: Record<string, number> = {};
for (let i = 0; i < B64URL.length; i++) B64_MAP[B64URL[i]] = i;
B64_MAP['+'] = 62;
B64_MAP['/'] = 63;

function base64UrlToBytes(str: string): Uint8Array {
  const clean = str.replace(/=+$/, '');
  const len = clean.length;
  const out = new Uint8Array(Math.floor((len * 3) / 4));
  let outIdx = 0;
  let buffer = 0;
  let bits = 0;
  for (let i = 0; i < len; i++) {
    const val = B64_MAP[clean[i]];
    if (val === undefined) throw new Error(`Invalid base64 char: ${clean[i]}`);
    buffer = (buffer << 6) | val;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[outIdx++] = (buffer >> bits) & 0xff;
    }
  }
  return out.subarray(0, outIdx);
}

// ── Escrow decryption (server-side, Stage 3 only) ─────────────────────────────

/**
 * Attempts to decrypt a v2 dual-envelope message body using the Escrow Private Key.
 *
 * Wire format: v2.<user_env>.<escrow_env>.<msg_nonce>.<msg_ciphertext>
 *   user_env    = <base64url_nonce>:<base64url_box>  (skipped server-side)
 *   escrow_env  = <base64url_eph_pubkey>:<base64url_nonce>:<base64url_box>
 *   msg_nonce   = base64url
 *   msg_ciphertext = base64url
 *
 * Steps:
 *   1. Parse the escrow envelope to get the ephemeral public key, nonce, and sealed MDK.
 *   2. Unseal the MDK using nacl.box.open(escrowBox, escrowNonce, ephPublicKey, escrowSecretKey).
 *   3. Decrypt the message ciphertext using the recovered MDK via nacl.secretbox.open.
 *
 * Returns null if decryption fails rather than throwing. The caller leaves that
 * message active for a safe retry; it never marks an unrecoverable message sent.
 *
 * Security note: The escrow private key is NEVER logged. The decrypted plaintext
 * is delivered once via Resend and never persisted by this function.
 */
function tryDecryptEscrow(ciphertext: string, escrowSecretKey: Uint8Array): string | null {
  try {
    const parts = ciphertext.split('.');
    if (parts[0] !== 'v2' || parts.length !== 5) {
      // v1 legacy format — no escrow envelope, cannot decrypt server-side
      return null;
    }

    const escrowEnvStr = parts[2];
    if (escrowEnvStr === 'none') {
      // Message was encrypted before EXPO_PUBLIC_ESCROW_PUBLIC_KEY was configured
      return null;
    }

    const escrowParts = escrowEnvStr.split(':');
    if (escrowParts.length !== 3) {
      console.error('[check-missed-checkins] Malformed escrow envelope — expected 3 colon-separated parts.');
      return null;
    }

    const ephPublicKey  = base64UrlToBytes(escrowParts[0]);
    const escrowNonce   = base64UrlToBytes(escrowParts[1]);
    const escrowBox     = base64UrlToBytes(escrowParts[2]);
    const msgNonce      = base64UrlToBytes(parts[3]);
    const msgBox        = base64UrlToBytes(parts[4]);

    // Step 1: Unseal the Message Data Key (MDK) from the escrow envelope
    const mdk = nacl.box.open(escrowBox, escrowNonce, ephPublicKey, escrowSecretKey);
    if (!mdk) {
      console.error('[check-missed-checkins] nacl.box.open failed — wrong escrow key or corrupted envelope.');
      return null;
    }

    // Step 2: Decrypt message body with recovered MDK
    const plainBytes = nacl.secretbox.open(msgBox, msgNonce, mdk);
    if (!plainBytes) {
      console.error('[check-missed-checkins] nacl.secretbox.open failed — corrupted message ciphertext.');
      return null;
    }

    return new TextDecoder().decode(plainBytes);
  } catch (err) {
    console.error('[check-missed-checkins] tryDecryptEscrow unexpected error:', err);
    return null;
  }
}

// ── Push delivery and receipt processing ────────────────────────────────────

interface PushWork {
  delivery_id: string;
  claim_id: string;
  ticket_id: string | null;
}

interface PushDestination {
  token: string;
  member_id: string;
  stage: 'stage_1' | 'stage_2' | 'stage_3';
  member_name: string;
  event_id?: string;
}

type PushOutcome =
  | { outcome: 'ticket'; ticketId: string }
  | { outcome: 'provider_accepted' }
  | { outcome: 'retry_send' | 'retry_receipt' | 'invalid_token' | 'failed'; errorCode: string };

interface ExpoPushResult {
  status?: string;
  id?: string;
  details?: { error?: unknown };
}

function pushPayload(destination: PushDestination): Record<string, unknown> {
  const payload = { to: destination.token, sound: 'default' };
  if (destination.stage === 'stage_1') {
    return { ...payload, title: 'Are you okay?', body: "You haven't checked in yet. Tap to check in.", data: {} };
  }
  if (destination.stage === 'stage_2') {
    return {
      ...payload,
      title: '⚠️ Still waiting for your check-in',
      body: "We still haven't heard from you. Tap here urgently to check in and let your circle know you're safe.",
      data: {},
    };
  }
  return {
    ...payload,
    title: '⚠️ Welfare Check Required',
    body: `${destination.member_name} has not checked in. Please check on them and confirm their status.`,
    data: {
      url: `${APP_SCHEME}://welfare-check/${destination.member_id}`,
      ...(destination.event_id ? { escalationEventId: destination.event_id } : {}),
    },
  };
}

function pushProviderError(result: ExpoPushResult): PushOutcome {
  const value = result.details?.error;
  const errorCode = typeof value === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(value)
    ? value : 'UnknownPushError';
  if (errorCode === 'DeviceNotRegistered') return { outcome: 'invalid_token', errorCode };
  if (['MessageTooBig', 'MismatchSenderId', 'InvalidCredentials'].includes(errorCode)) {
    return { outcome: 'failed', errorCode };
  }
  return { outcome: 'retry_send', errorCode };
}

async function sendExpoPush(destination: PushDestination): Promise<PushOutcome> {
  try {
    const response = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(pushPayload(destination)),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      const retryable = response.status === 408 || response.status === 429 || response.status >= 500;
      return { outcome: retryable ? 'retry_send' : 'failed', errorCode: `HTTP_${response.status}` };
    }
    const body = await response.json();
    const ticket: ExpoPushResult | undefined = Array.isArray(body?.data) ? body.data[0] : body?.data;
    if (ticket?.status === 'ok' && typeof ticket.id === 'string' && ticket.id.length > 0 && ticket.id.length <= 128) {
      return { outcome: 'ticket', ticketId: ticket.id };
    }
    if (ticket?.status === 'error') return pushProviderError(ticket);
    return { outcome: 'retry_send', errorCode: 'MissingPushTicket' };
  } catch {
    return { outcome: 'retry_send', errorCode: 'PushNetworkError' };
  }
}

async function checkExpoPushReceipt(ticketId: string): Promise<PushOutcome> {
  try {
    const response = await fetch('https://exp.host/--/api/v2/push/getReceipts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids: [ticketId] }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) return { outcome: 'retry_receipt', errorCode: `HTTP_${response.status}` };
    const body = await response.json();
    const receipt: ExpoPushResult | undefined = body?.data?.[ticketId];
    if (receipt?.status === 'ok') return { outcome: 'provider_accepted' };
    if (receipt?.status === 'error') return pushProviderError(receipt);
    return { outcome: 'retry_receipt', errorCode: 'ReceiptPending' };
  } catch {
    return { outcome: 'retry_receipt', errorCode: 'ReceiptNetworkError' };
  }
}

async function processPushWork(supabase: SupabaseClient, work: PushWork): Promise<void> {
  let result: PushOutcome;
  if (work.ticket_id) {
    result = await checkExpoPushReceipt(work.ticket_id);
  } else {
    const { data, error } = await supabase.rpc('escalation_push_destination', {
      p_delivery_id: work.delivery_id, p_claim_id: work.claim_id,
    }).maybeSingle();
    if (error) {
      console.error('[check-missed-checkins] Push destination check failed:', error.code);
      return; // The claim expires and can be retried safely.
    }
    result = data
      ? await sendExpoPush(data as PushDestination)
      : { outcome: 'failed', errorCode: 'StaleDestination' };
  }

  const { data: completed, error } = await supabase.rpc('complete_escalation_push_work', {
    p_delivery_id: work.delivery_id,
    p_claim_id: work.claim_id,
    p_outcome: result.outcome,
    p_ticket_id: 'ticketId' in result ? result.ticketId : null,
    p_error_code: 'errorCode' in result ? result.errorCode : null,
  });
  if (error || !completed) {
    console.error('[check-missed-checkins] Push work completion failed:', error?.code ?? 'ClaimExpired');
  } else if ('errorCode' in result) {
    // Provider messages may contain device tokens or private content.
    console.warn('[check-missed-checkins] Push delivery outcome:', work.delivery_id, result.errorCode);
  }
}

async function processEscalationPushes(supabase: SupabaseClient): Promise<void> {
  // Claims persist across worker invocations and prevent overlapping sends.
  const { data, error } = await supabase.rpc('claim_escalation_push_work', { p_limit: 100 });
  if (error) {
    console.error('[check-missed-checkins] Push work claim failed:', error.code);
    return;
  }
  const work = (data ?? []) as PushWork[];
  const concurrency = 20;
  for (let index = 0; index < work.length; index += concurrency) {
    const results = await Promise.allSettled(work.slice(index, index + concurrency)
      .map(item => processPushWork(supabase, item)));
    if (results.some(result => result.status === 'rejected')) {
      console.error('[check-missed-checkins] Unexpected push work failure; claims will expire.');
    }
  }
}

// ── Escalation stage handlers ─────────────────────────────────────────────────

async function advanceMemberReminder(
  supabase: SupabaseClient,
  user: OverdueUser,
  previousEventId: string | null,
): Promise<boolean> {
  // The event and its notification recipient commit in the same transaction,
  // even when no device has registered for push notifications.
  const { data: eventId, error } = await supabase.rpc('advance_member_reminder', {
    p_user_id: user.user_id,
    p_previous_event_id: previousEventId,
    p_last_check_in: user.last_check_in,
    p_due_at: user.due_at,
    p_frequency: user.check_in_frequency_days,
    p_reminder_time: user.reminder_time,
    p_time_zone: user.time_zone,
    p_grace_period: user.grace_period_hours,
  });
  if (error) {
    console.error('[check-missed-checkins] Could not advance member reminder:', error.code);
    return false;
  }
  return !!eventId;
}

/**
 * Stage 3 — Alert caregivers + open welfare-check confirmation gate.
 *
 * The database opens a single Stage 3 event with a 36-hour confirmation roster.
 * The worker starts email and push dispatch after that roster commits.
 *
 * The actual message delivery is handled on the NEXT cron tick(s) by
 * processStage3Pending(), which reads the confirmation rows and decides:
 *   - any 'person_not_okay' → schedule delivery with each message's delay
 *   - all expected caregivers confirm 'person_okay' → resolve, no delivery
 *   - deadline passed without unanimous confirmation → schedule delivery
 *
 * Security note on push_tokens: service-role key bypasses RLS — required
 * for reading caregivers' tokens (knowledge base Gotcha #3).
 */
// deno-lint-ignore no-explicit-any
async function fireStage3(
  // deno-lint-ignore no-explicit-any
  supabase: any,
  user: OverdueUser,
  previousEventId: string,
  resendApiKey: string | null,
  fromEmail: string,
): Promise<boolean> {
  // The database commits the event, caregiver roster and push recipients together.
  // A failed roster insert rolls back the event, allowing a clean retry.
  const { data: eventId, error: evtError } = await supabase.rpc('open_welfare_check_with_push', {
    p_previous_event_id: previousEventId,
  });
  if (evtError) {
    console.error(`[check-missed-checkins] Stage 3 creation failed for ${user.user_id}:`, evtError.message);
  }
  if (evtError || !eventId) return false;
  console.log(`[check-missed-checkins] Opened a welfare check for user ${user.user_id}`);

  const { data: caregivers, error: rosterError } = await supabase
    .from('caregiver_confirmations')
    .select('id, caregiver_user_id, status')
    .eq('escalation_event_id', eventId);
  if (rosterError) {
    console.error(`[check-missed-checkins] Cannot read committed caregiver roster:`, rosterError.message);
    return true;
  }

  await sendWelfareCheckEmails(supabase, caregivers ?? [], resendApiKey, fromEmail);
  const cgCount = (caregivers ?? []).length;

  console.log(
    `[check-missed-checkins] Stage 3 fired for user ${user.user_id}. ` +
    `Caregivers on roster: ${cgCount}.`,
  );
  return true;
}

async function sendWelfareCheckEmails(
  // deno-lint-ignore no-explicit-any
  supabase: any,
  caregivers: Pick<CaregiverConfirmation, 'id' | 'status' | 'caregiver_user_id'>[],
  resendApiKey: string | null,
  fromEmail: string,
): Promise<void> {
  if (!resendApiKey) return;

  for (const caregiver of caregivers) {
    if (!caregiver.caregiver_user_id || caregiver.status !== 'pending') continue;

    try {
      // Recheck the current safety cycle and the recipient's eligibility just
      // before contacting Resend. A short DB claim prevents overlapping sends.
      const { data, error } = await supabase.rpc('claim_welfare_check_email', {
        p_confirmation_id: caregiver.id,
        p_sender: fromEmail,
      }).maybeSingle();
      if (error) {
        console.error('[check-missed-checkins] Welfare-check email claim failed:', error.message);
        continue;
      }
      const email = data as WelfareCheckEmail | null;
      if (!email) continue;

      const followUp = email.kind === 'follow_up';
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendApiKey}`,
          'Content-Type': 'application/json',
          'Idempotency-Key': `welfare-check/${caregiver.id}/${email.kind}`,
        },
        signal: AbortSignal.timeout(10_000),
        body: JSON.stringify({
          from: fromEmail,
          to: [email.recipient_email],
          subject: followUp ? 'PearTap welfare check still pending' : 'PearTap welfare check requested',
          text: `${followUp ? 'A PearTap welfare check is still pending for' : 'PearTap is asking you to check on'} ${email.member_name} after a missed check-in.\n\n` +
            'Please try to reach them now. Open PearTap and go to Alerts to report what you find.\n\n' +
            'If you believe they are in immediate danger, call local emergency services.',
        }),
      });
      if (!response.ok) {
        console.error('[check-missed-checkins] Welfare-check email rejected by Resend:', response.status);
        continue;
      }

      const { error: completionError } = await supabase.rpc('complete_welfare_check_email', {
        p_confirmation_id: caregiver.id,
        p_kind: email.kind,
      });
      if (completionError) {
        console.error('[check-missed-checkins] Welfare-check email completion failed:', completionError.message);
      }
    } catch (error) {
      console.error('[check-missed-checkins] Welfare-check email attempt failed:', error instanceof Error ? error.name : 'UnknownError');
    }
  }
}

const inviteExpiryFormatter = new Intl.DateTimeFormat('en-US', {
  month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit',
  timeZone: 'UTC', timeZoneName: 'short',
});

async function sendInvitationReminders(
  supabase: SupabaseClient,
  resendApiKey: string | null,
  fromEmail: string,
): Promise<void> {
  if (!resendApiKey) return;

  const { data, error } = await supabase.rpc('list_due_invitation_reminders', { p_sender: fromEmail });
  if (error) {
    console.error('[check-missed-checkins] Invitation reminder list failed:', error.code);
    return;
  }

  const send = async ({ caregiver_id, kind }: DueInvitationReminder) => {
    try {
      // Accepting, canceling, or manually resending the invite can invalidate
      // a candidate picked earlier in the tick. Claim again just before send.
      const { data: claimed, error: claimError } = await supabase.rpc('claim_invitation_reminder', {
        p_caregiver_id: caregiver_id, p_kind: kind, p_sender: fromEmail,
      }).maybeSingle<InvitationReminder>();
      if (claimError) {
        console.error('[check-missed-checkins] Invitation reminder claim failed:', claimError.code);
        return;
      }
      if (!claimed) return;

      const expires = inviteExpiryFormatter.format(new Date(claimed.invite_expires_at));
      const isInviterUpdate = kind === 'inviter_48h';
      const subject = isInviterUpdate
        ? 'Your PearTap invitation is still pending'
        : kind === 'caregiver_24h' ? 'Reminder: Your PearTap invitation' : 'Final reminder: Your PearTap invitation';
      const body = isInviterUpdate
        ? `Your invitation to ${claimed.caregiver_name} is still pending and expires on ${expires}.\n\n` +
          'You can view or manage the invitation in the Circle tab in PearTap.'
        : `${claimed.inviter_name} invited you to join their PearTap circle. If you’d like to accept, open PearTap, ` +
          `choose Join as a Caregiver, and enter your invite code before ${expires}.\n\n` +
          `Invite code: ${claimed.invite_code}\n\nIf you weren’t expecting this invitation, you can ignore this email.`;

      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendApiKey}`,
          'Content-Type': 'application/json',
          'Idempotency-Key': `caregiver-invitation-reminder/${claimed.delivery_id}`,
        },
        signal: AbortSignal.timeout(8_000),
        body: JSON.stringify({ from: fromEmail, to: [claimed.recipient_email], subject, text: body }),
      });
      if (!response.ok) {
        console.error('[check-missed-checkins] Invitation reminder rejected by Resend:', response.status);
        return;
      }

      const { error: completionError } = await supabase.rpc('complete_invitation_reminder', {
        p_delivery_id: claimed.delivery_id,
      });
      if (completionError) {
        console.error('[check-missed-checkins] Invitation reminder completion failed:', completionError.code);
      }
    } catch (error) {
      console.error('[check-missed-checkins] Invitation reminder attempt failed:', error instanceof Error ? error.name : 'UnknownError');
    }
  };

  const due = (data ?? []) as DueInvitationReminder[];
  for (let offset = 0; offset < due.length; offset += 5) {
    await Promise.all(due.slice(offset, offset + 5).map(send));
  }
}

/**
 * processStage3Pending — called each cron tick for users whose latest
 * escalation_events row is 'stage_3' (confirmation gate open).
 *
 * Decision logic (checked in priority order):
 *   1. Any 'person_not_okay' response? → process due messages
 *   2. Every caregiver said 'person_okay' → resolve + insert stage_3_resolved
 *   3. Deadline reached before unanimous confirmation → process due messages
 *   4. Otherwise → still waiting; do nothing this tick.
 *
 * Returns true if a terminal action was taken (delivery or resolution).
 */
// deno-lint-ignore no-explicit-any
async function processStage3Pending(
  // deno-lint-ignore no-explicit-any
  supabase: any,
  user: OverdueUser,
  stage3Event: EscalationEvent,
  resendApiKey: string | null,
  fromEmail: string,
  escrowSecretKey: Uint8Array | null,
): Promise<boolean> {
  // Fetch all confirmation rows for this stage_3 event
  const { data: confirmations, error: confError } = await supabase
    .from('caregiver_confirmations')
    .select('id, status, deadline_at, caregiver_user_id')
    .eq('monitored_user_id', user.user_id)
    .eq('escalation_event_id', stage3Event.id);

  if (confError) {
    console.error(
      `[check-missed-checkins] Failed to fetch confirmations for ${user.user_id}:`,
      confError.message,
    );
    return false;
  }

  const rows = (confirmations ?? []) as CaregiverConfirmation[];
  // An older event may have opened without a roster. A connected caregiver
  // must be assigned a new welfare check before it can advance.
  if (rows.length === 0) return false;

  const now  = new Date();

  const hasNotOkay = rows.some(r => r.status === 'person_not_okay');
  const allOkay = rows.every(r => r.status === 'person_okay');
  const deadline = new Date(Math.min(...rows.map(r => new Date(r.deadline_at).getTime())));

  const claimOutcome = async (intendedOutcome: 'delivered' | 'resolved'): Promise<boolean> => {
    const { data, error } = await supabase.rpc('claim_stage_3_outcome', {
      p_escalation_event_id: stage3Event.id,
      p_intended_outcome: intendedOutcome,
    });
    if (error) {
      console.error(
        `[check-missed-checkins] Failed to claim Stage 3 outcome for ${user.user_id}:`,
        error.message,
      );
      return false;
    }
    return data === true;
  };

  const completeOutcome = async (outcome: 'delivered' | 'resolved' | 'failed'): Promise<boolean> => {
    const { data, error } = await supabase.rpc('complete_stage_3_outcome', {
      p_escalation_event_id: stage3Event.id,
      p_outcome: outcome,
    });
    if (error) {
      console.error(
        `[check-missed-checkins] Failed to complete Stage 3 outcome for ${user.user_id}:`,
        error.message,
      );
      return false;
    }
    return data === true;
  };

  const deliverClaimedMessages = async (): Promise<boolean> => {
    if (!await claimOutcome('delivered')) return false;

    const delivered = await deliverMessages(
      supabase,
      user,
      stage3Event.id,
      resendApiKey,
      fromEmail,
      escrowSecretKey,
    );
    await completeOutcome(delivered ? 'delivered' : 'failed');
    return delivered;
  };

  // ── Priority 1: Emergency response → process per-message schedules ─────────
  if (hasNotOkay) {
    const responder = rows.find(r => r.status === 'person_not_okay')!;
    console.log(
      `[check-missed-checkins] Caregiver ${responder.caregiver_user_id} confirmed NOT okay ` +
      `for ${user.user_id} — evaluating scheduled message delivery.`,
    );
    return await deliverClaimedMessages();
  }

  // ── Priority 2: unanimous 'okay' resolves the escalation ──────────────────
  // A single early response must never prevent a later caregiver from reporting
  // an emergency. The claim RPC rechecks that every accepted caregiver has a
  // row and that all rows are okay while holding the required locks.
  if (allOkay) {
    if (!await claimOutcome('resolved')) return false;

    console.log(
      `[check-missed-checkins] All caregivers confirmed OKAY for ${user.user_id}; resolving escalation.`,
    );

    // The RPC records the safety check-in and terminal event atomically.
    return await completeOutcome('resolved');
  }

  // ── Priority 3: deadline reached without unanimous confirmation ────────────
  if (now >= deadline) {
    console.log(
      `[check-missed-checkins] 36-hour caregiver timeout reached for ${user.user_id} ` +
      '— evaluating scheduled message delivery.',
    );
    return await deliverClaimedMessages();
  }

  await sendWelfareCheckEmails(supabase, rows, resendApiKey, fromEmail);

  // Still waiting — log remaining time
  const hoursLeft = Math.max(0, (deadline.getTime() - now.getTime()) / (1000 * 60 * 60));
  console.log(
    `[check-missed-checkins] Stage 3 pending for ${user.user_id}. ` +
    `Awaiting caregiver response. Auto-deliver in ${hoursLeft.toFixed(1)}h.`,
  );
  return false;
}

// ── Message delivery (Gap 5) ──────────────────────────────────────────────────

/**
 * Delivers only due active messages for this Stage 3 event via Resend email.
 *
 * Each message is atomically claimed as `sending` before a provider request. It
 * carries a stable Resend idempotency key, so a worker that crashes after sending
 * cannot duplicate the email when the claim is later reclaimed. A message that
 * cannot be escrow-decrypted is never replaced with an unauthenticated fallback:
 * it stays active and the Stage 3 outcome remains retryable for operator recovery.
 */
// deno-lint-ignore no-explicit-any
async function deliverMessages(
  // deno-lint-ignore no-explicit-any
  supabase: any,
  user: OverdueUser,
  escalationEventId: string,
  resendApiKey: string | null,
  fromEmail: string,
  escrowSecretKey: Uint8Array | null,
): Promise<boolean> {
  if (!resendApiKey) {
    console.error('[check-missed-checkins] RESEND_API_KEY is not configured; final-message delivery remains pending.');
    return false;
  }

  const now = new Date().toISOString();
  const reclaimBefore = new Date(Date.now() - DELIVERY_RECLAIM_AFTER_MS).toISOString();
  const idempotencyWindowStart = new Date(
    Date.now() - DELIVERY_IDEMPOTENCY_WINDOW_MS,
  ).toISOString();

  // A previous worker may have stopped after claiming the record but before
  // completion. Releasing only stale, provider-idempotent claims keeps
  // concurrent workers isolated without risking a duplicate after Resend's
  // idempotency retention window has elapsed.
  const { error: reclaimError } = await supabase
    .from('messages')
    .update({ status: 'active', delivery_started_at: null, updated_at: now })
    .eq('user_id', user.user_id)
    .eq('status', 'sending')
    .eq('delivery_escalation_event_id', escalationEventId)
    .lt('delivery_started_at', reclaimBefore)
    .gt('delivery_started_at', idempotencyWindowStart);

  if (reclaimError) {
    console.error(
      `[check-missed-checkins] Failed to reclaim stale delivery claims for ${user.user_id}:`,
      reclaimError.message,
    );
    return false;
  }

  // Do not declare the Stage 3 outcome complete while another worker still
  // owns a message claim. This also covers the narrow case where a provider
  // accepted an email but the subsequent `sent` status update failed. A claim
  // older than the provider's idempotency window deliberately remains here for
  // manual recovery rather than risking duplicate delivery.
  const { count: inFlightCount, error: inFlightError } = await supabase
    .from('messages')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', user.user_id)
    .eq('status', 'sending')
    .eq('delivery_escalation_event_id', escalationEventId);

  if (inFlightError) {
    console.error(
      `[check-missed-checkins] Failed to inspect in-flight deliveries for ${user.user_id}:`,
      inFlightError.message,
    );
    return false;
  }
  if ((inFlightCount ?? 0) > 0) {
    console.warn(
      `[check-missed-checkins] Waiting for ${(inFlightCount ?? 0)} in-flight message delivery claim(s) for ${user.user_id}.`,
    );
    return false;
  }

  // Fetch active messages including the encrypted body and immutable sender
  // snapshot. The snapshot also makes the provider request deterministic.
  const { data: messages, error: msgError } = await supabase
    .from('messages')
    .select('id, recipient_name, recipient_email, body, sender_name, delivery_idempotency_key')
    .eq('user_id', user.user_id)
    .eq('status', 'active')
    .eq('delivery_escalation_event_id', escalationEventId)
    .lte('delivery_due_at', now);

  if (msgError) {
    console.error(
      `[check-missed-checkins] Failed to fetch messages for ${user.user_id}:`,
      msgError.message,
    );
    return false;
  }

  let failedDeliveries = 0;

  for (const msg of messages ?? []) {
    const { data: claimedMessage, error: claimError } = await supabase
      .rpc('claim_scheduled_message', {
        p_escalation_event_id: escalationEventId,
        p_message_id: msg.id,
      })
      .maybeSingle();

    if (claimError) {
      console.error(`[check-missed-checkins] Failed to claim message ${msg.id}:`, claimError.message);
      failedDeliveries += 1;
      continue;
    }
    if (!claimedMessage) {
      // Another worker claimed it, or safety was confirmed since the fetch.
      continue;
    }

    const releaseClaim = async (reason: string): Promise<void> => {
      const { error } = await supabase
        .from('messages')
        .update({ status: 'active', delivery_started_at: null, updated_at: new Date().toISOString() })
        .eq('id', claimedMessage.id)
        .eq('status', 'sending');
      if (error) {
        console.error(`[check-missed-checkins] Failed to release message ${claimedMessage.id} (${reason}):`, error.message);
      }
    };

    if (!claimedMessage.recipient_email) {
      console.error(`[check-missed-checkins] Message ${claimedMessage.id} has no recipient email.`);
      await releaseClaim('recipient email missing');
      failedDeliveries += 1;
      continue;
    }

    if (!escrowSecretKey || !claimedMessage.body) {
      console.error(
        `[check-missed-checkins] Cannot decrypt message ${claimedMessage.id}: server escrow key or ciphertext is absent.`,
      );
      await releaseClaim('escrow key or ciphertext missing');
      failedDeliveries += 1;
      continue;
    }

    const decryptedBody = tryDecryptEscrow(claimedMessage.body, escrowSecretKey);
    if (!decryptedBody) {
      console.error(`[check-missed-checkins] Cannot decrypt message ${claimedMessage.id}; retaining it for recovery.`);
      await releaseClaim('escrow decryption failed');
      failedDeliveries += 1;
      continue;
    }

    const displayName = claimedMessage.sender_name?.trim() || 'Someone important to you';
    const safeRecipientName = escapeHtml(claimedMessage.recipient_name?.trim() || 'Friend');
    const safeSenderName = escapeHtml(displayName);
    const emailSubject = `An important message from ${displayName}`;

    const safeBody = escapeHtml(decryptedBody).replace(/\n/g, '<br>');
    const messageSection = `
    <p class="text">
      Hello ${safeRecipientName},<br><br>
      <strong>${safeSenderName}</strong> has left you a personal message through PearTap.
      This message was scheduled to reach you if they missed their regular check-in —
      which has now occurred. Please read their words carefully.
    </p>
    <div class="message-card">
      <div class="message-label">✉️ Message from ${safeSenderName}</div>
      <div class="message-body">${safeBody}</div>
    </div>
    <p class="text">
      If you are concerned about their wellbeing, please try to reach them directly
      or contact emergency services if necessary.
    </p>`;

    const textFallback = `Hello ${claimedMessage.recipient_name?.trim() || 'Friend'},

${displayName} has left you an important message:

"${decryptedBody}"

If you are concerned about their wellbeing, please try to reach them directly or contact emergency services if necessary.

— PearTap (sent automatically because ${displayName} missed their scheduled check-in)`.trim();

    const htmlBody = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1.0">
  <title>${emailSubject}</title>
  <style>
    body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;background:#F8FAFC;margin:0;padding:24px;color:#0F172A}
    .card{background:#fff;border-radius:16px;border:1px solid #E2E8F0;max-width:520px;margin:0 auto;padding:36px 32px;box-shadow:0 4px 6px -1px rgba(0,0,0,.05)}
    .brand{font-size:20px;font-weight:800;color:#1E293B;margin-bottom:24px;letter-spacing:-.5px}
    .title{font-size:22px;font-weight:700;color:#0F172A;margin:0 0 16px}
    .text{font-size:15px;line-height:1.6;color:#475569;margin:0 0 20px}
    .message-card{background:#F0FDF4;border:1.5px solid #86EFAC;border-radius:12px;padding:20px 22px;margin:24px 0}
    .message-label{font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:1px;color:#16A34A;margin-bottom:12px}
    .message-body{font-size:15px;color:#14532D;line-height:1.75;white-space:pre-wrap;word-break:break-word}
    .footer{font-size:12px;color:#94A3B8;margin-top:28px;line-height:1.5;border-top:1px solid #F1F5F9;padding-top:20px}
  </style>
</head>
<body>
  <div class="card">
    <div class="brand">PearTap</div>
    <h1 class="title">A message has been released to you</h1>
    ${messageSection}
    <div class="footer">
      This email was sent automatically by PearTap because ${safeSenderName} missed
      their scheduled check-in. If you have questions, please contact support.
    </div>
  </div>
</body>
</html>`;

    // ── Send via Resend ────────────────────────────────────────────────────────
    try {
      const resendResponse = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${resendApiKey}`,
          'Idempotency-Key': `final-message/${claimedMessage.delivery_idempotency_key}`,
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [claimedMessage.recipient_email],
          subject: emailSubject,
          html: htmlBody,
          text: textFallback,
        }),
      });

      const resendData = await resendResponse.json().catch(() => ({}));

      if (!resendResponse.ok) {
        console.error(
          `[check-missed-checkins] Resend failed for message ${claimedMessage.id}:`,
          resendResponse.status,
          resendData?.message,
        );
        await releaseClaim('Resend rejected delivery');
        failedDeliveries += 1;
        continue;
      }

      console.log(
        `[check-missed-checkins] Message ${claimedMessage.id} delivered via Resend ` +
        `(resendId: ${resendData?.id})`,
      );
    } catch (err) {
      console.error(
        `[check-missed-checkins] Resend network error for message ${claimedMessage.id}:`,
        err,
      );
      await releaseClaim('Resend network error');
      failedDeliveries += 1;
      continue;
    }

    // Mark as sent only after confirmed delivery
    const { error: updateError } = await supabase
      .from('messages')
      .update({ status: 'sent', delivery_started_at: null, updated_at: new Date().toISOString() })
      .eq('id', claimedMessage.id)
      .eq('status', 'sending');

    if (updateError) {
      console.error(
        `[check-missed-checkins] Failed to mark message ${claimedMessage.id} as sent:`,
        updateError.message,
      );
      failedDeliveries += 1;
    }
  }

  return failedDeliveries === 0;
}

// ── Escalation state machine (Gap 3) ─────────────────────────────────────────

/**
 * Determines the next escalation stage for a given overdue user and fires it.
 *
 * State machine rules:
 *   No event              → record Stage 1
 *   stage_1 + elapsed >= grace_period_hours → record Stage 2
 *   stage_2 + elapsed >= grace_period_hours → fire Stage 3 (alerts + open confirmation gate)
 *   stage_3               → check caregiver_confirmations via processStage3Pending()
 *   stage_3_resolved      → terminal (person okay; no further action)
 *   stage_3_delivered     → terminal (messages sent; no further action)
 *
 * grace_period_hours null-check (knowledge base Gotcha #8):
 *   If the user hasn't completed onboarding, grace_period_hours may be null.
 *   We default to 24 hours rather than proceeding immediately.
 *
 * Returns true if an action was taken this tick.
 */
// deno-lint-ignore no-explicit-any
async function processOverdueUser(
  // deno-lint-ignore no-explicit-any
  supabase: any,
  user: OverdueUser,
  resendApiKey: string | null,
  fromEmail: string,
  escrowSecretKey: Uint8Array | null,
): Promise<boolean> {
  let eventsQuery = supabase
    .from('escalation_events')
    .select('id, user_id, stage, created_at')
    .eq('user_id', user.user_id);

  // Escalation rows are append-only. A new check-in begins a fresh safety
  // cycle, so an old Stage 1 must never turn tomorrow's missed reminder into
  // Stage 2.
  if (user.last_check_in) {
    eventsQuery = eventsQuery.gt('created_at', user.last_check_in);
  }

  const { data: events, error: evtError } = await eventsQuery
    .order('created_at', { ascending: false })
    .limit(1);

  if (evtError) {
    console.error(
      `[check-missed-checkins] Failed to fetch escalation_events for ${user.user_id}:`,
      evtError.message,
    );
    return false;
  }

  const latestEvent: EscalationEvent | null = events?.[0] ?? null;

  // Null-check grace_period_hours — default 24h if profile incomplete (Gotcha #8)
  const gracePeriod = user.grace_period_hours ?? 24;
  const now = new Date();

  if (!latestEvent) {
    return advanceMemberReminder(supabase, user, null);
  }

  if (latestEvent.stage === 'stage_1') {
    const elapsed = hoursDiff(latestEvent.created_at, now);
    if (elapsed >= gracePeriod) {
      return advanceMemberReminder(supabase, user, latestEvent.id);
    }
    // Still within grace period — wait for next cron tick
    return false;
  }

  if (latestEvent.stage === 'stage_2') {
    const elapsed = hoursDiff(latestEvent.created_at, now);
    if (elapsed >= gracePeriod) {
      // Stage 3: send alerts + open confirmation gate (no message delivery yet)
      return await fireStage3(supabase, user, latestEvent.id, resendApiKey, fromEmail);
    }
    return false;
  }

  // stage_3 = confirmation gate open — delegate to processStage3Pending each tick
  if (latestEvent.stage === 'stage_3') {
    if (await fireStage3(supabase, user, latestEvent.id, resendApiKey, fromEmail)) return true;
    return await processStage3Pending(
      supabase,
      user,
      latestEvent,
      resendApiKey,
      fromEmail,
      escrowSecretKey,
    );
  }

  // Terminal stages — nothing more to do
  if (latestEvent.stage === 'stage_3_resolved' || latestEvent.stage === 'stage_3_delivered') {
    return false;
  }

  console.warn(
    `[check-missed-checkins] Unknown stage "${latestEvent.stage}" for user ${user.user_id} — skipping.`,
  );
  return false;
}

// ── Main handler ──────────────────────────────────────────────────────────────

Deno.serve(async (req) => {
  // Handle CORS preflight (for manual testing convenience)
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed.' }), {
      status: 405, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const invocationToken = req.headers.get('X-PearTap-Worker-Token');
  if (!invocationToken || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(invocationToken)) {
    return new Response(JSON.stringify({ error: 'Unauthorized.' }), {
      status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const startTime = Date.now();
  console.log('[check-missed-checkins] Invoked at', new Date().toISOString());

  try {
    // ── 1. Validate required secrets ──────────────────────────────────────────
    const serviceRoleKey = Deno.env.get('SERVICE_ROLE_KEY') ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!serviceRoleKey) {
      console.error('[check-missed-checkins] SERVICE_ROLE_KEY secret is not configured.');
      return new Response(
        JSON.stringify({ error: 'SERVICE_ROLE_KEY secret is not configured.' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
    const supabase = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    // Authorize before loading other secrets or doing any escalation work.
    const { data: authorized, error: authorizationError } = await supabase.rpc('consume_safety_worker_invocation', {
      p_token: invocationToken,
    });
    if (authorizationError) {
      console.error('[check-missed-checkins] Scheduler authorization unavailable:', authorizationError.code);
      return new Response(JSON.stringify({ error: 'Scheduler authorization unavailable.' }), {
        status: 503, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    if (authorized !== true) {
      return new Response(JSON.stringify({ error: 'Unauthorized.' }), {
        status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const resendApiKey = Deno.env.get('RESEND_API_KEY') ?? null;
    if (!resendApiKey) {
      // Stage 1 and Stage 2 are push-only. Do not suppress a safety reminder
      // merely because the final-message email provider is not configured.
      console.error('[check-missed-checkins] RESEND_API_KEY is not configured; email delivery is disabled.');
    }

    const fromEmail = Deno.env.get('RESEND_FROM_EMAIL') || 'PearTap <noreply@qrmint.online>';

    // ── Load Escrow Private Key ──────────────────────────────────────────────
    // The key is a base64url-encoded 32-byte X25519 private key stored as a
    // Supabase secret. It MUST NOT be logged or included in any response.
    let escrowSecretKey: Uint8Array | null = null;
    const escrowKeyStr = Deno.env.get('ESCROW_PRIVATE_KEY');
    if (escrowKeyStr) {
      try {
        const keyBytes = base64UrlToBytes(escrowKeyStr);
        if (keyBytes.length !== nacl.box.secretKeyLength) {
          console.error(
            `[check-missed-checkins] ESCROW_PRIVATE_KEY has wrong length: ` +
            `expected ${nacl.box.secretKeyLength} bytes, got ${keyBytes.length}. ` +
            'Messages requiring escrow decryption will remain active for recovery.',
          );
        } else {
          escrowSecretKey = keyBytes;
          console.log('[check-missed-checkins] Escrow private key loaded — real message bodies will be decrypted.');
        }
      } catch (err) {
        console.error('[check-missed-checkins] Failed to decode ESCROW_PRIVATE_KEY:', err, '— delivery will remain retryable.');
      }
    } else {
      console.error('[check-missed-checkins] ESCROW_PRIVATE_KEY not configured — encrypted messages cannot be released.');
    }

    // The database returns one latest check-in per enrolled member. Keyset
    // pages remain complete even when the history exceeds PostgREST's row cap.
    // Caregiver membership is independent of a member's own monitoring plan.
    const monitoredProfiles: Array<{
      id: string; name: string | null; check_in_frequency_days: number;
      reminder_time: string; time_zone: string; grace_period_hours: number | null;
      created_at: string; last_check_in: string | null;
    }> = [];
    let afterId: string | null = null;
    for (;;) {
      const { data: page, error }: {
        data: typeof monitoredProfiles | null;
        error: { message: string } | null;
      } = await supabase.rpc('list_monitored_members', {
        p_after_id: afterId, p_limit: 200,
      });
      if (error) {
        console.error('[check-missed-checkins] Member page failed:', error.message);
        return new Response(JSON.stringify({ error: 'Failed to read monitoring state.' }), {
          status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      if (!page?.length) break;
      monitoredProfiles.push(...page);
      afterId = page[page.length - 1].id;
    }
    const lastCheckInMap = new Map(monitoredProfiles.map(p => [p.id, p.last_check_in]));

    // ── 6. Gap 1: Determine overdue users ─────────────────────────────────────
    const now = new Date();
    const overdueUsers: OverdueUser[] = [];

    for (const profile of monitoredProfiles) {
      const lastCheckIn = lastCheckInMap.get(profile.id) ?? null;

      const dueAt = scheduledDueAt(
        lastCheckIn,
        profile.created_at,
        profile.check_in_frequency_days,
        profile.reminder_time,
        profile.time_zone,
      );

      if (now < dueAt) {
        continue;
      }

      if (!lastCheckIn) {
        // A never-checked-in account becomes due at its first configured
        // reminder time, not immediately when the account is created.
        overdueUsers.push({
          user_id: profile.id,
          name: profile.name,
          check_in_frequency_days: profile.check_in_frequency_days,
          reminder_time: profile.reminder_time,
          time_zone: profile.time_zone,
          grace_period_hours: profile.grace_period_hours,
          last_check_in: null,
          due_at: dueAt.toISOString(),
        });
        continue;
      }

      overdueUsers.push({
        user_id: profile.id,
        name: profile.name,
        check_in_frequency_days: profile.check_in_frequency_days,
        reminder_time: profile.reminder_time,
        time_zone: profile.time_zone,
        grace_period_hours: profile.grace_period_hours,
        last_check_in: lastCheckIn,
        due_at: dueAt.toISOString(),
      });
    }

    console.log(
      `[check-missed-checkins] Monitored persons: ${monitoredProfiles.length}, Overdue: ${overdueUsers.length}`,
    );

    // ── 7. Process each overdue user through the escalation state machine ─────
    let escalatedCount = 0;

    for (const user of overdueUsers) {
      try {
        const escalated = await processOverdueUser(supabase, user, resendApiKey, fromEmail, escrowSecretKey);
        if (escalated) escalatedCount++;
      } catch (err) {
        // Per-user isolation: one bad user should NOT crash the whole batch
        console.error(
          `[check-missed-checkins] Unhandled error for user ${user.user_id}:`,
          err,
        );
      }
    }

    // Process receipts even after a safety cycle resolves. New sends are
    // revalidated against the current cycle by the database.
    try {
      await processEscalationPushes(supabase);
    } catch (error) {
      console.error('[check-missed-checkins] Push processing failed:', error instanceof Error ? error.name : 'UnknownError');
    }

    // Invitation reminders are ancillary to the safety workflow. Preserve the
    // cron result even if its reminder query fails unexpectedly.
    try {
      await sendInvitationReminders(supabase, resendApiKey, fromEmail);
    } catch (error) {
      console.error('[check-missed-checkins] Invitation reminders failed:', error instanceof Error ? error.name : 'UnknownError');
    }

    const durationMs = Date.now() - startTime;
    console.log(
      `[check-missed-checkins] Complete. Processed=${overdueUsers.length}, Escalated=${escalatedCount}, Duration=${durationMs}ms`,
    );

    // ── 9. Return summary ─────────────────────────────────────────────────────
    return new Response(
      JSON.stringify({ processed: overdueUsers.length, escalated: escalatedCount, durationMs }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Internal Server Error';
    console.error('[check-missed-checkins] Top-level error:', message);
    return new Response(
      JSON.stringify({ error: message }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  }
});
