export const SELF_INVITE_ERROR = "You can’t use your own email. Enter your caregiver’s email address.";

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isOwnEmail(email: string, accountEmail?: string): boolean {
  return !!accountEmail && normalizeEmail(email) === normalizeEmail(accountEmail);
}
