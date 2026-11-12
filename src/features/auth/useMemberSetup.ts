import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { caregiverKeys } from '@/features/contacts/caregivers.hooks';
import { getCaregivers, saveCaregiver } from '@/features/contacts/caregivers.service';
import { useAuth } from './AuthContext';
import { completeMemberOnboarding } from './profile.service';
import { finishMemberSetup, type CaregiverSetupInput } from './member-setup';

/** Owns the final registration step; navigation follows verified auth state. */
export function useMemberSetup() {
  const { user, refreshOnboardingStatus } = useAuth();
  const userId = user?.id ?? '';
  const queryClient = useQueryClient();
  const queryKey = caregiverKeys.byUser(userId);
  const caregivers = useQuery({
    queryKey,
    queryFn: () => getCaregivers(userId),
    enabled: !!userId,
    // Always reconcile a reopened setup screen with the saved circle.
    staleTime: 0,
  });

  const completion = useMutation({
    retry: false,
    mutationFn: async (input: CaregiverSetupInput | undefined) => {
      if (!userId) throw new Error('Please sign in before finishing setup.');

      await finishMemberSetup(input, {
        loadCaregivers: () => queryClient.fetchQuery({
          queryKey,
          queryFn: () => getCaregivers(userId),
          staleTime: 0,
        }),
        saveCaregiver: async details => {
          const saved = await saveCaregiver({ ...details, userId });
          // Keep the successful save visible even if completion fails next.
          queryClient.setQueryData<Awaited<ReturnType<typeof getCaregivers>>>(queryKey, previous => {
            const others = (previous ?? []).filter(caregiver => caregiver.id !== saved.id);
            return [...others, saved];
          });
        },
        completeOnboarding: completeMemberOnboarding,
        refreshOnboardingStatus,
      });
    },
    onSettled: () => {
      // Also reconcile an insert whose response was lost after the DB committed.
      void queryClient.invalidateQueries({ queryKey });
    },
  });

  return { caregivers, completion };
}
