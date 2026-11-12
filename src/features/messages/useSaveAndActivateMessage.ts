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

type MessageInput = Omit<CreateMessageInput, 'userId'>;
type SaveStage = 'saving' | 'activating' | 'verifying';

/** Coordinates the composer UI using the existing message service operations. */
export function useSaveAndActivateMessage(userId: string) {
  const queryClient = useQueryClient();
  const savedDraft = useRef<{ userId: string; id: string } | null>(null);
  const [savedMessage, setSavedMessage] = useState<{ userId: string; id: string } | null>(null);
  const [stage, setStage] = useState<SaveStage>('saving');

  const mutation = useMutation({
    mutationFn: async (input: MessageInput): Promise<DecryptedMessage> => {
      if (!userId) throw new Error('Please sign in before saving your message.');

      let id = savedDraft.current?.userId === userId ? savedDraft.current.id : null;

      if (!id) {
        setStage('saving');
        // Recheck the server immediately before creation. A second device may
        // have taken the last slot since this composer opened.
        const count = await countStoredMessages(userId);
        queryClient.setQueryData(messageKeys.count(userId), count);
        if (count >= ACCOUNT_LIMITS.secretMessages) {
          throw new AccountLimitError('secretMessages');
        }
        const draft = await createMessage({ ...input, userId });
        id = draft.id;
        // Retain the saved ID immediately so activation retries never insert
        // another copy of a successfully saved draft.
        savedDraft.current = { userId, id };
        setSavedMessage({ userId, id });
        queryClient.setQueryData(messageKeys.detail(id), draft);
      }

      setStage('activating');
      await activateMessage(id, userId);

      // The existing activation service can return without changing a row.
      // Read back the server state before claiming that activation succeeded.
      setStage('verifying');
      const message = await fetchMessage(id, userId);
      if (!['active', 'sending', 'sent'].includes(message.status)) {
        throw new Error('Message activation could not be confirmed.');
      }

      return message;
    },
    onSuccess: (message) => {
      queryClient.setQueryData(messageKeys.detail(message.id), message);
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: messageKeys.byUser(userId) });
      void queryClient.invalidateQueries({ queryKey: messageKeys.count(userId) });
      const saved = savedDraft.current;
      if (saved?.userId === userId) {
        void queryClient.invalidateQueries({ queryKey: messageKeys.detail(saved.id) });
      }
    },
  });

  return {
    ...mutation,
    savedMessageId: savedMessage?.userId === userId ? savedMessage.id : null,
    stage,
  };
}
