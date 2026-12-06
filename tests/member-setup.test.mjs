import assert from 'node:assert/strict';
import { test } from 'node:test';
import { finishMemberSetup } from '../src/features/auth/member-setup.ts';
import { canStartReminderGuide, getAuthRedirect } from '../src/features/auth/navigation.utils.ts';

const input = { name: 'Test caregiver', email: 'caregiver@example.test', relationship: 'Friend' };

// These are orchestration unit tests, not substitutes for backend integration.
function fixture(saved = []) {
  const calls = [];
  const caregivers = [...saved];
  const actions = {
    loadCaregivers: async () => { calls.push('load'); return [...caregivers]; },
    saveCaregiver: async () => { calls.push('save'); caregivers.push({ id: 'saved' }); },
    completeOnboarding: async () => { calls.push('complete'); },
    refreshOnboardingStatus: async () => { calls.push('verify'); return 'complete'; },
  };
  return { actions, calls, caregivers };
}

test('fresh setup saves before completing and verifying server state', async () => {
  const { actions, calls, caregivers } = fixture();
  await finishMemberSetup(input, actions);
  assert.deepEqual(calls, ['load', 'save', 'complete', 'verify']);
  assert.equal(caregivers.length, 1);
});

test('reopened setup with one or two caregivers completes without another invitation', async () => {
  for (const saved of [[{ id: 'a' }], [{ id: 'a' }, { id: 'b' }]]) {
    const { actions, calls, caregivers } = fixture(saved);
    await finishMemberSetup(undefined, actions);
    assert.deepEqual(calls, ['load', 'complete', 'verify']);
    assert.equal(caregivers.length, saved.length);
  }
});

test('a fresh server read takes priority over a form left open on another device', async () => {
  const { actions, calls } = fixture([{ id: 'saved-elsewhere' }]);
  await finishMemberSetup(input, actions);
  assert.deepEqual(calls, ['load', 'complete', 'verify']);
});

test('a failed caregiver lookup cannot be interpreted as an empty circle', async () => {
  const { actions, calls } = fixture();
  actions.loadCaregivers = async () => { throw new Error('Offline'); };
  await assert.rejects(finishMemberSetup(input, actions), /Offline/);
  assert.deepEqual(calls, []);
});

test('failed creation does not complete onboarding', async () => {
  const { actions, calls } = fixture();
  actions.saveCaregiver = async () => { calls.push('save'); throw new Error('Save failed'); };
  await assert.rejects(finishMemberSetup(input, actions), /Save failed/);
  assert.deepEqual(calls, ['load', 'save']);
});

test('a save committed with a lost response is recovered on the next attempt', async () => {
  const { actions, calls, caregivers } = fixture();
  actions.saveCaregiver = async () => {
    calls.push('save');
    caregivers.push({ id: 'saved-before-disconnect' });
    throw new Error('Response lost');
  };
  await assert.rejects(finishMemberSetup(input, actions), /Response lost/);
  await finishMemberSetup(input, actions);
  assert.deepEqual(calls, ['load', 'save', 'load', 'complete', 'verify']);
  assert.equal(caregivers.length, 1);
});

test('a completion failure retries the completion without repeating the save', async () => {
  const { actions, calls, caregivers } = fixture();
  let attempts = 0;
  actions.completeOnboarding = async () => {
    calls.push('complete');
    if (++attempts === 1) throw new Error('Completion failed');
  };
  await assert.rejects(finishMemberSetup(input, actions), /Completion failed/);
  await finishMemberSetup(undefined, actions);
  assert.deepEqual(calls, ['load', 'save', 'complete', 'load', 'complete', 'verify']);
  assert.equal(caregivers.length, 1);
});

test('unconfirmed completion is an error and a retry reuses the saved caregiver', async () => {
  const { actions, calls, caregivers } = fixture();
  let checks = 0;
  actions.refreshOnboardingStatus = async () => {
    calls.push('verify');
    return ++checks === 1 ? 'incomplete' : 'complete';
  };
  await assert.rejects(finishMemberSetup(input, actions), /Could not verify/);
  await finishMemberSetup(undefined, actions);
  assert.equal(calls.filter(call => call === 'save').length, 1);
  assert.equal(calls.filter(call => call === 'complete').length, 2);
  assert.equal(caregivers.length, 1);
});

test('a verification exception propagates without losing the saved caregiver', async () => {
  const { actions, caregivers } = fixture();
  actions.refreshOnboardingStatus = async () => { throw new Error('Read failed'); };
  await assert.rejects(finishMemberSetup(input, actions), /Read failed/);
  assert.equal(caregivers.length, 1);
});

test('missing details or a removed saved caregiver requires a caregiver before completion', async () => {
  for (const details of [undefined, { ...input, name: ' ' }, { ...input, email: '' }, { ...input, relationship: '' }]) {
    const { actions, calls } = fixture();
    await assert.rejects(finishMemberSetup(details, actions), /Add a caregiver/);
    assert.deepEqual(calls, ['load']);
  }
});

const readyMember = {
  authenticated: true, isLoading: false, onboardingStatus: 'complete',
  userRole: 'user', hasRegistered: true, segment: '(onboarding)',
};

test('completed registration and old setup URLs lead to the correct home', () => {
  for (const segment of ['(onboarding)', '(auth)', 'index', undefined]) {
    assert.equal(getAuthRedirect({ ...readyMember, segment }), '/(tabs)');
    assert.equal(getAuthRedirect({ ...readyMember, segment, userRole: 'caregiver' }), '/(tabs)/caregiver-home');
  }
});

test('incomplete accounts stay in setup and cannot deep link into protected features', () => {
  assert.equal(getAuthRedirect({ ...readyMember, onboardingStatus: 'incomplete' }), null);
  for (const segment of ['(tabs)', 'message', 'settings', 'welfare-check', 'safety-plan']) {
    assert.equal(getAuthRedirect({ ...readyMember, segment, onboardingStatus: 'incomplete' }), '/(onboarding)/role-select');
  }
});

test('signed-out setup and feature links retain the sign-in/signup gate', () => {
  for (const segment of ['(onboarding)', '(tabs)', 'message', 'settings', 'welfare-check', 'safety-plan']) {
    assert.equal(getAuthRedirect({ ...readyMember, segment, authenticated: false }), '/(auth)/sign-in');
    assert.equal(getAuthRedirect({ ...readyMember, segment, authenticated: false, hasRegistered: false }), '/(auth)/');
  }
});

test('invite recovery permits both auth forms and resumes only the caregiver invite screen', () => {
  const recovery = { ...readyMember, resumingCaregiverInvite: true };
  assert.equal(getAuthRedirect({ ...recovery, authenticated: false, hasRegistered: false }), '/(auth)/sign-in');
  assert.equal(getAuthRedirect({ ...recovery, authenticated: false, segment: '(auth)' }), null);
  assert.equal(getAuthRedirect({ ...recovery, segment: '(auth)', onboardingStatus: 'incomplete' }), '/(onboarding)/role-select');
  assert.equal(getAuthRedirect({ ...recovery, segment: '(auth)' }), '/(onboarding)/caregiver-join');
  assert.equal(getAuthRedirect({ ...recovery, screen: 'caregiver-join' }), null);
  assert.equal(getAuthRedirect({ ...recovery, screen: 'caregiver-join', resumingCaregiverInvite: false }), '/(tabs)');
  assert.equal(getAuthRedirect({ ...recovery, screen: 'trusted-circle' }), '/(tabs)');
  assert.equal(getAuthRedirect({ ...recovery, screen: 'caregiver-join', onboardingStatus: 'pending_deletion' }), '/account-deletion');
});

test('navigation waits for auth hydration, role resolution, and onboarding status', () => {
  for (const change of [{ isLoading: true }, { userRole: null }, { onboardingStatus: null }]) {
    assert.equal(getAuthRedirect({ ...readyMember, ...change }), null);
  }
});

test('returning users keep access to features without repeated setup redirects', () => {
  for (const segment of ['(tabs)', 'message', 'settings', 'welfare-check', 'safety-plan']) {
    assert.equal(getAuthRedirect({ ...readyMember, segment }), null);
  }
});

test('later caregiver invitations stay outside registration and keep role guards', () => {
  assert.equal(getAuthRedirect({ ...readyMember, segment: 'invite-caregiver' }), null);
  assert.equal(getAuthRedirect({ ...readyMember, segment: 'invite-caregiver', authenticated: false }), '/(auth)/sign-in');
  assert.equal(getAuthRedirect({ ...readyMember, segment: 'invite-caregiver', onboardingStatus: 'incomplete' }), '/(onboarding)/role-select');
  assert.equal(getAuthRedirect({ ...readyMember, segment: 'invite-caregiver', userRole: 'caregiver' }), '/(tabs)/caregiver-home');
});

test('the reminder guide waits for the member home transition and excludes caregivers', () => {
  assert.equal(canStartReminderGuide(readyMember), false);
  const atHome = { ...readyMember, segment: '(tabs)' };
  assert.equal(canStartReminderGuide(atHome), true);
  for (const change of [
    { segment: '(auth)' }, { segment: 'settings' }, { userRole: 'caregiver' },
    { onboardingStatus: 'incomplete' }, { isLoading: true }, { authenticated: false },
  ]) {
    assert.equal(canStartReminderGuide({ ...atHome, ...change }), false);
  }
});
