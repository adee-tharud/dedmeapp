/**
 * Free-launch allowances per monitored account. All saved rows count,
 * regardless of invitation/message status. Enforcement lives in the database;
 * these values are shared by app copy and capacity error handling.
 */
export const ACCOUNT_LIMITS = {
  caregivers: 2,
  secretMessages: 2,
} as const;

export type LimitedResource = keyof typeof ACCOUNT_LIMITS;

export class AccountLimitError extends Error {
  readonly resource: LimitedResource;
  readonly limit: number;

  constructor(resource: LimitedResource) {
    const limit = ACCOUNT_LIMITS[resource];
    const label = resource === 'caregivers' ? 'caregivers' : 'secret messages';
    super(`You've reached the limit of ${limit} ${label}.`);
    this.name = 'AccountLimitError';
    this.resource = resource;
    this.limit = limit;
  }
}

/** Recognize only our database capacity errors; preserve all other failures. */
export function getAccountLimitError(error: unknown): AccountLimitError | null {
  if (error instanceof AccountLimitError) return error;
  if (!error || typeof error !== 'object' || !('code' in error) || error.code !== 'PT409') {
    return null;
  }
  if (!('details' in error)) return null;

  switch (error.details) {
    case 'caregiver_limit_reached':
      return new AccountLimitError('caregivers');
    case 'secret_message_limit_reached':
      return new AccountLimitError('secretMessages');
    default:
      return null;
  }
}
