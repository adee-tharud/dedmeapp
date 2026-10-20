/**
 * Root layout — mounts the single auth listener and handles session-based
 * navigation so no signed-out user can reach (tabs) via deep link, and returning
 * authenticated users automatically bypass the login screens into the app.
 *
 * Security Guide §4: add a session listener once, in the root layout, and
 * gate every tab/onboarding route behind a session check.
 */
import { useEffect } from 'react';
import { Stack, router, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import * as Notifications from 'expo-notifications';
import { QueryClientProvider } from '@tanstack/react-query';
import { colors } from '@/theme/tokens';
import { AuthProvider, useAuth } from '@/features/auth/AuthContext';
import { queryClient } from '@/lib/queryClient';
import { useRegisterPushToken } from '@/features/notifications';

// Prevent native splash screen from hiding until auth hydration completes
SplashScreen.preventAutoHideAsync().catch(() => {
  // Gracefully no-ops in environments where splash screen isn't available
});

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

const WELFARE_CHECK_URL = /^peartap:\/\/welfare-check\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/?$/i;

/** Routes only the exact, expected notification URL shape after authentication. */
function useNotificationObserver(isAuthenticated: boolean) {
  useEffect(() => {
    if (!isAuthenticated) return;

    const redirect = (notification: Notifications.Notification) => {
      const url = notification.request.content.data?.url;
      if (typeof url !== 'string') return;

      const match = WELFARE_CHECK_URL.exec(url);
      if (!match) return;

      router.push({
        pathname: '/welfare-check/[userId]',
        params: { userId: match[1] },
      });
    };

    try {
      const response = Notifications.getLastNotificationResponse();
      if (response?.notification) redirect(response.notification);
    } catch {
      // Notifications are unavailable on web and unsupported development clients.
    }

    const subscription = Notifications.addNotificationResponseReceivedListener(response => {
      redirect(response.notification);
    });

    return () => subscription.remove();
  }, [isAuthenticated]);
}

/** Inner component that can use the auth context provided above it. */
function RootNavigator() {
  const { session, isLoading, onboardingStatus, hasRegistered, userRole } = useAuth();
  const segments = useSegments();
  const router = useRouter();

  // Register push token whenever a session is active.
  // Gracefully no-ops in Expo Go (see notifications.service).
  useRegisterPushToken(session?.user?.id ?? '');
  useNotificationObserver(Boolean(session));

  useEffect(() => {
    if (isLoading || (session && onboardingStatus === null)) return;

    const inProtectedRoute =
      segments[0] === '(tabs)' ||
      segments[0] === 'message' ||
      segments[0] === '(onboarding)' ||
      segments[0] === 'welfare-check';
    const inWelcomeRoute = !segments[0] || segments[0] === 'index';
    const inAuthRoute = segments[0] === '(auth)';
    const inOnboardingRoute = segments[0] === '(onboarding)';

    if (!session && inProtectedRoute) {
      // Signed-out or expired session user trying to access protected route → send to auth
      router.replace(hasRegistered ? '/(auth)/sign-in' : '/(auth)/');
    } else if (session && onboardingStatus === 'incomplete' && !inOnboardingRoute) {
      // A session authenticates identity only. Required PearTap setup is
      // server-tracked and must finish before protected app features open.
      router.replace('/(onboarding)/role-select');
    } else if (session && onboardingStatus === 'complete' && (inWelcomeRoute || inAuthRoute || inOnboardingRoute)) {
      // Returning users with complete server-verified setup go to their home.
      const target = userRole === 'caregiver' ? '/(tabs)/caregiver-home' : '/(tabs)';
      router.replace(target);
    } else if (!session && inWelcomeRoute && hasRegistered) {
      // Already registered user returning signed out → bypass welcome, go directly to sign-in
      router.replace('/(auth)/sign-in');
    }

    // Dismiss the splash screen after the destination route has mounted and rendered
    const timer = setTimeout(() => {
      SplashScreen.hideAsync().catch(() => {});
    }, 60);

    return () => clearTimeout(timer);
  }, [session, isLoading, onboardingStatus, hasRegistered, userRole, segments, router]);

  return (
    <>
      <StatusBar style="dark" />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.sky.bg },
          animation: 'fade',
        }}
      >
        <Stack.Screen name="index" />
        <Stack.Screen name="(auth)" />
        <Stack.Screen name="(onboarding)" />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="welfare-check/[userId]" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="message/[id]" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="message/new" options={{ animation: 'slide_from_right' }} />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <RootNavigator />
      </AuthProvider>
    </QueryClientProvider>
  );
}
