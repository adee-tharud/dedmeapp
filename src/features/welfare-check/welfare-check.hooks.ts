/**
 * Welfare-check React Query hooks.
 *
 * Security (§6): query keys live here, never in the screen.
 * The userId from AuthContext is passed in; never fetched inside the hook.
 */
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  getPendingWelfareCheck,
  submitWelfareCheck,
  type WelfareDecision,
} from './welfare-check.service';
import { caregiverKeys } from '@/features/contacts/caregivers.hooks';
import { checkInKeys } from '@/features/checkin/checkin.service';

// ── Query keys ─────────────────────────────────────────────────────────────────

export const welfareCheckKeys = {
  all: ['welfare-check'] as const,
  pending: (monitoredUserId: string, caregiverUserId: string, escalationEventId?: string) =>
    ['welfare-check', 'pending', monitoredUserId, caregiverUserId, escalationEventId ?? null] as const,
};

// ── Hooks ──────────────────────────────────────────────────────────────────────

/**
 * Fetches the open welfare-check confirmation for the given pair.
 * Returns null (not an error) if there is no pending row.
 */
export function usePendingWelfareCheck(
  monitoredUserId: string,
  caregiverUserId: string,
  escalationEventId?: string,
) {
  return useQuery({
    queryKey: welfareCheckKeys.pending(monitoredUserId, caregiverUserId, escalationEventId),
    queryFn:  () => getPendingWelfareCheck(monitoredUserId, caregiverUserId, escalationEventId),
    // Disable if either ID is missing (screen has not mounted yet)
    enabled:  Boolean(monitoredUserId && caregiverUserId),
    // Detect a new member check-in or resolution even while this screen is open.
    staleTime: 0,
    refetchInterval: 15_000,
    refetchOnMount: 'always',
  });
}

/**
 * Submits the caregiver's welfare-check decision.
 *
 * Usage:
 *   const { mutate, isPending } = useSubmitWelfareCheck(caregiverUserId);
 *   mutate({ confirmationId, decision: 'person_okay' });
 */
export function useSubmitWelfareCheck(caregiverUserId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      confirmationId,
      decision,
    }: {
      confirmationId: string;
      decision: WelfareDecision;
    }) => submitWelfareCheck(caregiverUserId, confirmationId, decision),
    onSettled: () => {
      // A late response can be rejected because the member has already checked in. Refresh in either case.
      queryClient.invalidateQueries({ queryKey: caregiverKeys.all });
      queryClient.invalidateQueries({ queryKey: checkInKeys.all });
      queryClient.invalidateQueries({ queryKey: welfareCheckKeys.all });
    },
  });
}
