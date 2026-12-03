export const SIGNUP_CODE_TTL_MS = 10 * 60_000;
export const CODE_RESEND_COOLDOWN_MS = 60_000;

export function resendSecondsLeft(sentAt: number | null, now: number): number {
  if (sentAt === null) return 0;
  return Math.max(0, Math.ceil((CODE_RESEND_COOLDOWN_MS - Math.max(0, now - sentAt)) / 1000));
}

export function signupCodeHasExpired(sentAt: number | null, now: number): boolean {
  return sentAt !== null && now - sentAt >= SIGNUP_CODE_TTL_MS;
}
