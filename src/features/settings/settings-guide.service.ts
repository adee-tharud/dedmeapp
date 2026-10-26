import * as SecureStore from 'expo-secure-store';

const REMINDER_GUIDE_KEY_PREFIX = 'peartap_reminder_guide_v1';

function guideKey(userId: string): string {
  return `${REMINDER_GUIDE_KEY_PREFIX}:${userId}`;
}

/** The welcome walkthrough is shown once per signed-in member on this device. */
export async function shouldShowReminderGuide(userId: string): Promise<boolean> {
  if (!userId) return false;
  return (await SecureStore.getItemAsync(guideKey(userId))) !== 'seen';
}

/** Skipping counts as seen so an onboarding aid never becomes an interruption. */
export async function markReminderGuideSeen(userId: string): Promise<void> {
  if (!userId) return;
  await SecureStore.setItemAsync(guideKey(userId), 'seen');
}
