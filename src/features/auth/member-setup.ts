import type { SaveCaregiverInput } from '../contacts/caregivers.service';
import type { OnboardingStatus } from './profile.service';

export type CaregiverSetupInput = Omit<SaveCaregiverInput, 'userId' | 'accountEmail'>;

interface MemberSetupActions {
  loadCaregivers: () => Promise<readonly unknown[]>;
  saveCaregiver: (input: CaregiverSetupInput) => Promise<unknown>;
  completeOnboarding: () => Promise<unknown>;
  refreshOnboardingStatus: () => Promise<OnboardingStatus>;
}

/**
 * Reconcile saved setup before every attempt, including after an app restart
 * or a lost save response. Only the server can mark onboarding complete.
 */
export async function finishMemberSetup(
  input: CaregiverSetupInput | undefined,
  actions: MemberSetupActions,
): Promise<void> {
  const caregivers = await actions.loadCaregivers();

  if (caregivers.length === 0) {
    if (!input?.name.trim() || !input.email.trim() || !input.relationship?.trim()) {
      throw new Error('Add a caregiver before finishing setup.');
    }
    await actions.saveCaregiver(input);
  }

  await actions.completeOnboarding();
  const status = await actions.refreshOnboardingStatus();
  if (status !== 'complete') {
    throw new Error('Could not verify account setup. Please try again.');
  }
}
