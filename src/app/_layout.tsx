/**
 * Root layout — mounts the single auth listener and handles session-based
 * navigation so no signed-out user can reach (tabs) via deep link, and returning
 * authenticated users automatically bypass the login screens into the app.
 *
 * Security Guide §4: add a session listener once, in the root layout, and
 * gate every tab/onboarding route behind a session check.
 */
import { useEffect } from 'react';
import { ActivityIndicator, AppState, Text, View, StyleSheet } from 'react-native';
import { Stack, router, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import * as Notifications from 'expo-notifications';
import { QueryClientProvider } from '@tanstack/react-query';
import { colors } from '@/theme/tokens';
import { AuthProvider, useAuth } from '@/features/auth/AuthContext';
import { queryClient } from '@/lib/queryClient';
import { useRegisterPushToken } from '@/features/notifications';
import { getAuthRedirect } from '@/features/auth/navigation.utils';
import { caregiverKeys } from '@/features/contacts/caregivers.hooks';
import { VaultProvider } from '@/features/messages/VaultProvider';
import { welfareCheckKeys } from '@/features/welfare-check/welfare-check.hooks';

// Prevent native splash screen from hiding until auth hydration completes
SplashScreen.preventAutoHideAsync().catch(() => {
  // Gracefully no-ops in environments where splash screen isn't available
});

// Fade from the native splash screen to the first app screen.
SplashScreen.setOptions({ duration: 250, fade: true });

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

const WELFARE_EVENT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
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

      const eventId = notification.request.content.data?.escalationEventId;
      router.push({
        pathname: '/welfare-check/[userId]',
        params: {
          userId: match[1],
          eventId: typeof eventId === 'string' && WELFARE_EVENT_ID.test(eventId) ? eventId : undefined,
        },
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
  const { session, isLoading, safetySessionCheckUnavailable, onboardingStatus, hasRegistered, userRole, pendingCaregiverInvite } = useAuth();
  const segments: readonly string[] = useSegments();
  const [segment, screen] = segments;
  const router = useRouter();
  const authRedirect = getAuthRedirect({
    authenticated: Boolean(session), isLoading, onboardingStatus, userRole, hasRegistered, segment, screen,
    resumingCaregiverInvite: Boolean(pendingCaregiverInvite),
  });

  // Register push token whenever a session is active.
  // Gracefully no-ops in Expo Go (see notifications.service).
  useRegisterPushToken(onboardingStatus === 'pending_deletion' ? '' : session?.user?.id ?? '');
  useNotificationObserver(Boolean(session) && onboardingStatus !== 'pending_deletion');

  const caregiverId = userRole === 'caregiver' && onboardingStatus !== 'pending_deletion' ? session?.user.id : undefined;
  useEffect(() => {
    if (!caregiverId) return;
    const subscription = AppState.addEventListener('change', state => {
      if (state !== 'active') return;
      void queryClient.invalidateQueries({ queryKey: caregiverKeys.watch(caregiverId) });
      void queryClient.invalidateQueries({ queryKey: welfareCheckKeys.all });
    });
    return () => subscription.remove();
  }, [caregiverId]);

  useEffect(() => {
    if (!safetySessionCheckUnavailable && (isLoading || (session && (onboardingStatus === null || userRole === null)))) return;

    if (authRedirect && !safetySessionCheckUnavailable) router.replace(authRedirect);

    // Dismiss the splash screen after the destination route has mounted and rendered
    const timer = setTimeout(() => {
      SplashScreen.hideAsync().catch(() => {});
    }, 60);

    return () => clearTimeout(timer);
  }, [authRedirect, session, isLoading, safetySessionCheckUnavailable, onboardingStatus, userRole, segment, router]);

  const concealPrivateScreen = isLoading || Boolean(session && (onboardingStatus === null || userRole === null)) || Boolean(authRedirect);

  return (
    <>
      <StatusBar style="dark" />
      <View style={{ flex: 1 }} accessibilityElementsHidden={concealPrivateScreen} importantForAccessibility={concealPrivateScreen ? "no-hide-descendants" : "auto"}>
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.sky.bg },
          animation: 'fade',
        }}
      >
        <Stack.Screen name="index" />
        <Stack.Screen name="account-deletion" />
        <Stack.Screen name="intro/[step]" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="(auth)" />
        <Stack.Screen name="(onboarding)" />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="invite-caregiver" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="settings/rhythm" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="settings/vault-pin" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="settings/privacy" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="safety-plan" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="welfare-check/[userId]" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="message/[id]" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="message/new" options={{ animation: 'slide_from_right' }} />
      </Stack>
      </View>
      {concealPrivateScreen ? (
        <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.sky.bg, zIndex: 1000, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 }]}
          accessible accessibilityViewIsModal accessibilityRole="progressbar" accessibilityLabel={safetySessionCheckUnavailable ? 'Verifying your account. Check your connection.' : 'Loading account'}>
          {safetySessionCheckUnavailable && <>
            <ActivityIndicator color={colors.brand[700]} />
            <Text style={{ color: colors.brand[900], textAlign: 'center' }}>Verifying your account. Check your internet connection.</Text>
          </>}
        </View>
      ) : null}
    </>
  );
}

export default function RootLayout() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <VaultProvider>
          <RootNavigator />
        </VaultProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}
