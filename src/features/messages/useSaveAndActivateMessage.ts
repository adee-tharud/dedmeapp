import { useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  activateMessage,
  countStoredMessages,
  createMessage,
  fetchMessage,
  messageKeys,
  type CreateMessageInput,
  type DecryptedMessage,
} from './messages.service';
import { ACCOUNT_LIMITS, AccountLimitError } from '@/features/limits/account-limits';
import { useDraftStore } from './messages.draft.store';

type MessageInput = Omit<CreateMessageInput, 'userId'> & { activate: boolean };
type SaveStage = 'saving' | 'activating' | 'verifying';

/** Coordinates the composer UI using the existing message service operations. */
export function useSaveAndActivateMessage(userId: string) {
  const queryClient = useQueryClient();
  const savedDraft = useRef<{ userId: string; id: string; generation: number } | null>(null);
  const [savedMessage, setSavedMessage] = useState<{ userId: string; id: string; generation: number } | null>(null);
  const [stage, setStage] = useState<SaveStage>('saving');

  const mutation = useMutation({
    mutationKey: messageKeys.all,
    mutationFn: async ({ activate, ...input }: MessageInput): Promise<DecryptedMessage> => {
      if (!userId) throw new Error('Please sign in before saving your message.');
      const generation = useDraftStore.getState().generation;
      const assertCurrentAccount = () => {
        const draft = useDraftStore.getState();
        if (draft.ownerId !== userId || draft.generation !== generation) {
          throw new Error('Your account changed. Open the composer again.');
        }
      };
      assertCurrentAccount();

      let id = savedDraft.current?.userId === userId && savedDraft.current.generation === generation ? savedDraft.current.id : null;

      if (!id) {
        setStage('saving');
        // Recheck the server immediately before creation. A second device may
        // have taken the last slot since this composer opened.
        const count = await countStoredMessages(userId);
        assertCurrentAccount();
        queryClient.setQueryData(messageKeys.count(userId), count);
        if (count >= ACCOUNT_LIMITS.secretMessages) {
          throw new AccountLimitError('secretMessages');
        }
        const draft = await createMessage({ ...input, userId });
        assertCurrentAccount();
        id = draft.id;
        // Retain the saved ID immediately so activation retries never insert
        // another copy of a successfully saved draft.
        savedDraft.current = { userId, id, generation };
        setSavedMessage({ userId, id, generation });
        queryClient.setQueryData(messageKeys.detail(id, userId), draft);
        if (!activate) return draft;
      }

      if (activate) {
        setStage('activating');
        await activateMessage(id, userId);
        assertCurrentAccount();
      }

      // The existing activation service can return without changing a row.
      // Read back the server state before claiming that activation succeeded.
      setStage('verifying');
      const message = await fetchMessage(id, userId);
      assertCurrentAccount();
      if (activate && !['active', 'sending', 'sent'].includes(message.status)) {
        throw new Error('Message activation could not be confirmed.');
      }

      return message;
    },
    onSuccess: (message) => {
      if (useDraftStore.getState().ownerId === userId && savedDraft.current?.generation === useDraftStore.getState().generation) {
        queryClient.setQueryData(messageKeys.detail(message.id, userId), message);
      }
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: messageKeys.byUser(userId) });
      void queryClient.invalidateQueries({ queryKey: messageKeys.count(userId) });
      const saved = savedDraft.current;
      if (saved?.userId === userId) {
        void queryClient.invalidateQueries({ queryKey: messageKeys.detail(saved.id, userId) });
      }
    },
  });

  return {
    ...mutation,
    savedMessageId: savedMessage?.userId === userId ? savedMessage.id : null,
    stage,
  };
}
