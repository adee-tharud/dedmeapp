import { create } from 'zustand';

import type { SendTiming } from './messages.timing';
export type { SendTiming } from './messages.timing';

export interface MessageDraft {
  recipientName: string;
  recipientEmail: string;
  recipientPhone: string;
  body: string;
  timing: SendTiming;
  confirmed: boolean;
}

interface DraftStore extends MessageDraft {
  ownerId: string | null;
  generation: number;
  bindToUser: (userId: string | null) => void;
  setRecipient: (name: string, email: string, phone: string) => void;
  setBody: (body: string) => void;
  setTiming: (timing: SendTiming) => void;
  setConfirmed: (confirmed: boolean) => void;
  reset: () => void;
}

const INITIAL: MessageDraft = {
  recipientName: '',
  recipientEmail: '',
  recipientPhone: '',
  body: '',
  timing: 'full_plan',
  confirmed: false,
};

export const useDraftStore = create<DraftStore>((set, get) => ({
  ...INITIAL,
  ownerId: null,
  generation: 0,
  bindToUser: ownerId => {
    if (get().ownerId !== ownerId) set(state => ({ ...INITIAL, ownerId, generation: state.generation + 1 }));
  },
  setRecipient: (recipientName, recipientEmail, recipientPhone) =>
    set({ recipientName, recipientEmail, recipientPhone }),
  setBody: body => set({ body }),
  setTiming: timing => set({ timing }),
  setConfirmed: confirmed => set({ confirmed }),
  reset: () => set(state => ({ ...INITIAL, generation: state.generation + 1 })),
}));
