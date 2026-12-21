/**
 * Messages hooks — React Query wrappers over messages.service.ts.
 *
 * Screens import these hooks; they never call service functions directly.
 */
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  fetchMessages,
  countStoredMessages,
  fetchMessage,
  createMessage,
  updateMessage,
  deleteMessage,
  activateMessage,
  messageKeys,
} from './messages.service';
import type { CreateMessageInput, UpdateMessageInput } from './messages.service';
import { AccountLimitError } from '@/features/limits/account-limits';

export { messageKeys };

// ── Queries ───────────────────────────────────────────────────────────────────

/**
 * Fetches all messages for the current user, decrypted client-side.
 */
export function useMessages(userId: string) {
  return useQuery({
    queryKey: messageKeys.byUser(userId),
    queryFn: () => fetchMessages(userId),
    enabled: !!userId,
    staleTime: 60 * 1000,
  });
}

/** Lightweight, authoritative usage check for list and composer entry. */
export function useMessageCount(userId: string) {
  return useQuery({
    queryKey: messageKeys.count(userId),
    queryFn: () => countStoredMessages(userId),
    enabled: !!userId,
    staleTime: 0,
  });
}

/**
 * Fetches a single message by ID, decrypted.
 */
export function useMessage(id: string, userId: string) {
  return useQuery({
    queryKey: messageKeys.detail(id, userId),
    queryFn: () => fetchMessage(id, userId),
    enabled: !!id && !!userId,
    staleTime: 60 * 1000,
  });
}

// ── Mutations ─────────────────────────────────────────────────────────────────

export function useCreateMessage(userId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: messageKeys.all,
    mutationFn: (input: CreateMessageInput) => createMessage(input),
    onError: (error) => {
      if (error instanceof AccountLimitError) {
        void qc.invalidateQueries({ queryKey: messageKeys.byUser(userId) });
        void qc.invalidateQueries({ queryKey: messageKeys.count(userId) });
      }
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: messageKeys.byUser(userId) });
      void qc.invalidateQueries({ queryKey: messageKeys.count(userId) });
    },
  });
}

export function useUpdateMessage(userId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: messageKeys.all,
    mutationFn: ({ id, updates }: { id: string; updates: UpdateMessageInput }) =>
      updateMessage(id, userId, updates),
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: messageKeys.byUser(userId) });
      qc.invalidateQueries({ queryKey: messageKeys.detail(data.id, userId) });
    },
  });
}

export function useDeleteMessage(userId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: messageKeys.all,
    mutationFn: (id: string) => deleteMessage(id, userId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: messageKeys.byUser(userId) });
      void qc.invalidateQueries({ queryKey: messageKeys.count(userId) });
    },
  });
}

export function useActivateMessage(userId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: messageKeys.all,
    mutationFn: (id: string) => activateMessage(id, userId),
    onSuccess: (_data, id) => {
      qc.invalidateQueries({ queryKey: messageKeys.byUser(userId) });
      qc.invalidateQueries({ queryKey: messageKeys.detail(id, userId) });
    },
  });
}
