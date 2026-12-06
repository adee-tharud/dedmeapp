import type { OnboardingStatus } from './profile.service';

interface NavigationState {
  authenticated: boolean;
  isLoading: boolean;
  onboardingStatus: OnboardingStatus | null;
  userRole: 'caregiver' | 'user' | null;
  hasRegistered: boolean;
  segment: string | undefined;
  screen?: string;
  resumingCaregiverInvite?: boolean;
}

/** The same auth/setup gate serves normal navigation and incoming deep links. */
export function getAuthRedirect(state: NavigationState) {
  const { authenticated, isLoading, onboardingStatus, userRole, hasRegistered, segment, screen, resumingCaregiverInvite } = state;
  if (isLoading || (authenticated && (onboardingStatus === null || userRole === null))) return null;

  const protectedRoute = ['(tabs)', 'message', '(onboarding)', 'welfare-check', 'settings', 'safety-plan', 'invite-caregiver', 'account-deletion']
    .includes(segment ?? '');
  const welcomeRoute = !segment || segment === 'index';

  if (!authenticated && protectedRoute) {
    return hasRegistered || resumingCaregiverInvite ? '/(auth)/sign-in' : '/(auth)/';
  }
  if (authenticated && onboardingStatus === 'pending_deletion') {
    return segment === 'account-deletion' ? null : '/account-deletion';
  }
  if (authenticated && segment === 'account-deletion') return '/(tabs)/settings';
  if (authenticated && onboardingStatus === 'incomplete' && segment !== '(onboarding)') {
    return '/(onboarding)/role-select';
  }
  if (authenticated && onboardingStatus === 'complete' && segment === 'invite-caregiver' && userRole === 'caregiver') {
    return '/(tabs)/caregiver-home';
  }
  if (authenticated && onboardingStatus === 'complete'
      && (welcomeRoute || segment === '(auth)' || segment === '(onboarding)')) {
    if (resumingCaregiverInvite) {
      if (welcomeRoute || segment === '(auth)') return '/(onboarding)/caregiver-join';
      if (screen === 'caregiver-join') return null;
    }
    return userRole === 'caregiver' ? '/(tabs)/caregiver-home' : '/(tabs)';
  }
  if (!authenticated && welcomeRoute && hasRegistered) return '/(auth)/sign-in';
  return null;
}

/** Start the welcome guide only after the auth redirect has reached the tabs. */
export function canStartReminderGuide(state: Omit<NavigationState, 'hasRegistered'>): boolean {
  return !state.isLoading && state.authenticated && state.onboardingStatus === 'complete'
    && state.userRole === 'user' && state.segment === '(tabs)';
}
