/**
 * Caregivers hooks — React Query wrappers over caregivers.service.ts.
 *
 * Screens import these hooks; they never call service functions directly.
 *
 * Query key namespaces:
 *   caregiverKeys.byUser(userId)  → caregivers the MONITORED PERSON added
 *   caregiverKeys.watch(userId)   → people the CAREGIVER is watching over
 *
 * ⚠️ These two are completely different data sets. Never mix the keys.
 */
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  getCaregivers,
  saveCaregiver,
  acceptCaregiverInvite,
  getCaregiverWatch,
  sendCaregiverInvite,
  cancelCaregiverInvite,
  revokeCaregiver,
} from './caregivers.service';
import type { SaveCaregiverInput } from './caregivers.service';
import { AccountLimitError } from '@/features/limits/account-limits';
import { messageReadinessKey } from '@/features/messages/message-readiness';
import { messageKeys } from '@/features/messages/messages.service';

// ── Query key namespace ───────────────────────────────────────────────────────

export const caregiverKeys = {
  all:    ['caregivers'] as const,
  byUser: (userId: string) => [...caregiverKeys.all, userId] as const,
  watch:  (userId: string) => [...caregiverKeys.all, 'watch', userId] as const,
};

// ── Queries ───────────────────────────────────────────────────────────────────

/**
 * Fetches all caregivers for the current user (monitored-person view).
 * Used on: Circle / Contacts tab.
 */
export function useCaregivers(userId: string, staleTime = 5 * 60 * 1000) {
  return useQuery({
    queryKey: caregiverKeys.byUser(userId),
    queryFn: () => getCaregivers(userId),
    enabled: !!userId,
    staleTime,
  });
}

/**
 * Fetches all monitored people this user is watching over (caregiver view).
 * Used on: Caregiver Home tab.
 *
 * Keep the caregiver alert list and badge current while the app is open.
 */
export function useCaregiverWatch(userId: string, enabled = true) {
  return useQuery({
    queryKey: caregiverKeys.watch(userId),
    queryFn: () => getCaregiverWatch(userId),
    enabled: !!userId && enabled,
    staleTime: 0,
    refetchInterval: 15_000,
    refetchOnMount: 'always',
  });
}

// ── Mutations ─────────────────────────────────────────────────────────────────

/**
 * Saves a new caregiver and invalidates the caregivers list.
 * Used on: (onboarding)/caregiver.tsx and invite-caregiver.tsx
 */
export function useSaveCaregiver(userId: string) {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: (input: SaveCaregiverInput) => saveCaregiver(input),
    onError: (error) => {
      if (error instanceof AccountLimitError) {
        void qc.invalidateQueries({ queryKey: caregiverKeys.byUser(userId) });
      }
    },
    onSuccess: (saved) => {
      qc.setQueryData<Awaited<ReturnType<typeof getCaregivers>>>(caregiverKeys.byUser(userId), previous => [
        ...(previous ?? []).filter(caregiver => caregiver.id !== saved.id), saved,
      ]);
      void qc.invalidateQueries({ queryKey: caregiverKeys.byUser(userId) });
      void qc.invalidateQueries({ queryKey: messageReadinessKey(userId) });
    },
  });
}

/** Pending invitations can be cancelled by their owner without changing accepted links. */
export function useCancelCaregiverInvite(userId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (caregiverId: string) => cancelCaregiverInvite(caregiverId, userId),
    onSuccess: (_, caregiverId) => {
      qc.setQueryData<Awaited<ReturnType<typeof getCaregivers>>>(caregiverKeys.byUser(userId), previous =>
        previous?.filter(caregiver => caregiver.id !== caregiverId));
      void qc.invalidateQueries({ queryKey: caregiverKeys.byUser(userId) });
      void qc.invalidateQueries({ queryKey: messageReadinessKey(userId) });
    },
    onError: () => {
      void qc.invalidateQueries({ queryKey: caregiverKeys.byUser(userId) });
    },
  });
}

export function useRevokeCaregiver(userId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: revokeCaregiver,
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: caregiverKeys.byUser(userId) }),
        qc.invalidateQueries({ queryKey: ['check_ins', userId] }),
        qc.invalidateQueries({ queryKey: messageReadinessKey(userId) }),
        qc.invalidateQueries({ queryKey: messageKeys.byUser(userId) }),
      ]);
    },
  });
}

/**
 * Accepts an invite token and links the signed-in user as a caregiver.
 * Used on: (onboarding)/caregiver-join.tsx  AND  (tabs)/caregiver-home.tsx sheet.
 *
 * On success, invalidates the caregiver watch list so the new person
 * appears on the dashboard immediately.
 */
export function useAcceptCaregiverInvite(userId: string) {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: (token: string) => acceptCaregiverInvite(token, userId),
    onSuccess: async () => {
      // Wait for the server-confirmed watch list before the caregiver flow
      // navigates away. An invalidated cached [] otherwise renders the empty
      // state for a frame before the newly accepted relationship arrives.
      try {
        await qc.fetchQuery({
          queryKey: caregiverKeys.watch(userId),
          queryFn: () => getCaregiverWatch(userId),
          staleTime: 0,
        });
      } catch (error) {
        // The invite is already accepted on the server. Keep navigation
        // available and let the watch screen present its retry state instead.
        console.warn('[Caregiver] Failed to prefetch the updated watch list:', error);
        await qc.invalidateQueries({ queryKey: caregiverKeys.watch(userId) });
      }
    },
  });
}

/**
 * Resends an invitation email to a pending caregiver with token rotation and rate limit handling.
 * Used on: (tabs)/contacts.tsx
 */
export function useResendCaregiverInvite(userId: string) {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: (caregiverId: string) => sendCaregiverInvite(caregiverId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: caregiverKeys.byUser(userId) });
    },
  });
}

