import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ACCOUNT_LIMITS, AccountLimitError, getAccountLimitError } from '../src/features/limits/account-limits.ts';

test('the free launch allows two caregivers and two stored messages', () => {
  assert.deepEqual(ACCOUNT_LIMITS, { caregivers: 2, secretMessages: 2 });
});

for (const [resource, details, message] of [
  ['caregivers', 'caregiver_limit_reached', "You've reached the limit of 2 caregivers."],
  ['secretMessages', 'secret_message_limit_reached', "You've reached the limit of 2 secret messages."],
]) {
  test(`maps a PostgREST ${resource} conflict to a displayable Error`, () => {
    const error = getAccountLimitError({ code: 'PT409', details, message: 'Server message' });
    assert.ok(error instanceof Error);
    assert.ok(error instanceof AccountLimitError);
    assert.equal(error.resource, resource);
    assert.equal(error.limit, ACCOUNT_LIMITS[resource]);
    assert.equal(error.message, message);
    assert.equal(getAccountLimitError(error), error);
  });
}

test('does not misclassify authorization, duplicate, network, or unrelated conflicts', () => {
  for (const error of [
    null, undefined, 'failure', new Error('Network failed'),
    { code: '42501', details: 'caregiver_limit_reached' },
    { code: '23505', details: 'caregiver_limit_reached' },
    { code: 'PT409', details: 'different_conflict' },
    { code: 'PT409' }, { details: 'secret_message_limit_reached' },
  ]) {
    assert.equal(getAccountLimitError(error), null);
  }
});
