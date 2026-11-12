import { Redirect } from 'expo-router';
import { useAuth } from '@/features/auth/AuthContext';

/** Keep old setup links usable without retaining a plan-selection screen. */
export default function LegacySetupRedirect() {
  const { user, isLoading, onboardingStatus, userRole } = useAuth();

  // RootNavigator owns signed-out and completed-account redirects.
  if (isLoading || !user || !userRole || onboardingStatus !== 'incomplete') return null;

  return <Redirect href="/(onboarding)/caregiver" />;
}
