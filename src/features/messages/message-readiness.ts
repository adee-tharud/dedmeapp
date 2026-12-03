import { useCallback } from 'react';
import { useFocusEffect } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import type { Database } from '@/types/database';

export type MessageReadiness = Database['public']['Functions']['secret_message_readiness']['Returns'][number];

export const messageReadinessKey = (userId: string) => ['secret_message_readiness', userId] as const;

export function useMessageReadiness(userId: string) {
  const readiness = useQuery({
    queryKey: messageReadinessKey(userId),
    queryFn: async () => {
      const { data, error } = await supabase.rpc('secret_message_readiness').single();
      if (error) throw error;
      return data;
    },
    enabled: !!userId,
    staleTime: 30_000,
  });

  const { refetch } = readiness;
  useFocusEffect(useCallback(() => {
    if (!userId) return;
    void refetch();
    const interval = setInterval(() => { void refetch(); }, 30_000);
    return () => clearInterval(interval);
  }, [userId, refetch]));

  return readiness;
}

export function canActivateMessage(readiness: MessageReadiness | undefined) {
  return !!readiness?.has_checked_in && readiness.has_caregiver;
}
