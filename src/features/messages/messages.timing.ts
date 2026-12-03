export type SendTiming = 'full_plan' | 'longer_wait';

export const EXTRA_WAIT_HOURS = 48;

export function messageTimingLabel(delayHours: number): string {
  return delayHours === EXTRA_WAIT_HOURS
    ? 'After my full plan + 48 hours'
    : 'After my full check-in plan';
}

export function messageTimingDescription(delayHours: number): string {
  return delayHours === EXTRA_WAIT_HOURS
    ? 'Waits an extra 48 hours after the full check-in plan allows delivery, even if a caregiver reports an emergency. Checking in, or all caregivers confirming you’re okay, cancels the pending send.'
    : 'Sends when a caregiver reports an emergency, or after the 36-hour caregiver response window without a safety resolution. Delivery pauses if you have no connected caregiver.';
}
