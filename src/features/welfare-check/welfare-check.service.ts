/**
 * Welfare-check service — caregiver-side API for the Stage 3 confirmation gate.
 *
 * Functions:
 *   getPendingWelfareCheck — reads the effective status of the selected
 *     safety cycle, including resolution by a member check-in.
 *
 *   submitWelfareCheck — updates the caregiver's confirmation row to
 *     'person_okay' or 'person_not_okay'. The Edge Function processes
 *     this on its next cron tick.
 *
 * Security (§5): all Supabase calls are isolated here. A SECURITY DEFINER RPC
 * derives the caregiver identity from the authenticated JWT and permits one
 * pending-to-decision transition; there is intentionally no table-update fallback.
 */
import { supabase } from '@/lib/supabase';
import type { Database } from '@/types/database';

// ── Types ──────────────────────────────────────────────────────────────────────

export type WelfareDecision = 'person_okay' | 'person_not_okay';

export interface PendingConfirmation {
  id: string;
  monitored_user_id: string;
  /** Name from the monitored person's profile — joined by the service */
  monitored_person_name: string | null;
  status: 'pending';
  deadline_at: string;
  created_at: string;
}

type CaregiverWelfareStatus = Database['public']['Functions']['caregiver_welfare_status']['Returns'][number];
export type WelfareCheckState = CaregiverWelfareStatus['state'];

export interface WelfareCheckResult {
  confirmation: PendingConfirmation | null;
  state: WelfareCheckState;
  monitored_person_name: string | null;
}

// ── Queries ────────────────────────────────────────────────────────────────────

/** Read the effective state of the caregiver's linked safety cycles in one server snapshot. */
export async function getCaregiverWelfareStatuses(monitoredUserId?: string, escalationEventId?: string): Promise<CaregiverWelfareStatus[]> {
  const { data, error } = await supabase.rpc('caregiver_welfare_status', {
    p_monitored_user_id: monitoredUserId,
    p_escalation_event_id: escalationEventId,
  });
  if (error) throw new Error(error.message);
  return data ?? [];
}

/** Return a current welfare request, or its effective resolution for an older notification. */
export async function getPendingWelfareCheck(
  monitoredUserId: string,
  caregiverUserId: string,
  escalationEventId?: string,
): Promise<WelfareCheckResult | null> {
  if (!monitoredUserId || !caregiverUserId) return null;

  const [welfare] = await getCaregiverWelfareStatuses(monitoredUserId, escalationEventId);
  if (!welfare) return null;

  if (welfare.state !== 'pending') {
    return { confirmation: null, state: welfare.state, monitored_person_name: welfare.monitored_person_name };
  }
  if (!welfare.confirmation_id || !welfare.deadline_at || !welfare.confirmation_created_at) {
    throw new Error('The welfare check could not be loaded.');
  }

  return {
    state: 'pending',
    monitored_person_name: welfare.monitored_person_name,
    confirmation: {
      id: welfare.confirmation_id,
      monitored_user_id: welfare.monitored_user_id,
      monitored_person_name: welfare.monitored_person_name,
      status: 'pending',
      deadline_at: welfare.deadline_at,
      created_at: welfare.confirmation_created_at,
    },
  };
}

// ── Mutations ──────────────────────────────────────────────────────────────────

/**
 * Records the caregiver's welfare-check decision.
 *
 * Records one immutable caregiver decision. The Edge Function reads all
 * decisions on its next cron tick (within 15 min): any emergency response
 * allows delivery using each message’s delay, while only unanimous safe
 * responses resolve the event.
 */
export async function submitWelfareCheck(
  caregiverUserId: string,
  confirmationId: string,
  decision: WelfareDecision,
): Promise<void> {
  if (!caregiverUserId || !confirmationId) {
    throw new Error('Missing required parameters for welfare check submission.');
  }

  const { error } = await (supabase.rpc as any)('confirm_welfare_check', {
    p_confirmation_id: confirmationId,
    p_decision: decision,
  });

  if (error) {
    console.error('[WelfareCheckService] submitWelfareCheck error:', error.message);
    throw new Error(error.message || 'Failed to submit welfare check response.');
  }
}
