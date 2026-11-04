/**
 * Auth context — a single onAuthStateChange listener lives here (root
 * layout), so every screen reads auth state from one place rather than
 * re-checking it individually (Security Guide §4).
 *
 * Enforces a 30-day (1-month) maximum session lifetime stored in SecureStore.
 */
import React, {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import type { Session, User } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import {
  recordSessionStart,
  getSessionStartTime,
  isSessionExpired,
  clearSessionMetadata,
  setHasRegistered,
  getHasRegistered,
  setLastUserRole,
} from './session.service';
import { getOnboardingStatus, syncProfileTimeZone, type OnboardingStatus } from './profile.service';
import { getCachedCheckIn, checkInKeys } from '@/features/checkin';
import { queryClient } from '@/lib/queryClient';
import { unregisterStoredPushToken } from '@/features/notifications';

interface AuthState {
  session: Session | null;
  user: User | null;
  /** True while the initial session is being loaded and validated from SecureStore */
  isLoading: boolean;
  /** Server-backed setup state. Null only while account state is being resolved. */
  onboardingStatus: OnboardingStatus | null;
  /** Refreshes the server-backed setup state after an onboarding action. */
  refreshOnboardingStatus: () => Promise<OnboardingStatus>;
  /** Re-reads the server-backed caregiver relationship after it changes. */
  refreshUserRole: () => Promise<'caregiver' | 'user' | null>;
  hasRegistered: boolean;
  userRole: 'caregiver' | 'user' | null;
}

const AuthContext = createContext<AuthState>({
  session: null,
  user: null,
  isLoading: true,
  onboardingStatus: null,
  refreshOnboardingStatus: async () => 'incomplete',
  refreshUserRole: async () => null,
  hasRegistered: false,
  userRole: null,
});

async function resolveUserRole(userId: string): Promise<'caregiver' | 'user' | null> {
  try {
    const { count, error } = await supabase
      .from('caregivers')
      .select('id', { count: 'exact', head: true })
      .eq('caregiver_user_id', userId)
      .eq('status', 'accepted');
    if (error) throw error;

    const role = count && count > 0 ? 'caregiver' : 'user';
    await setLastUserRole(role);
    return role;
  } catch (error) {
    console.warn('[Auth] Failed to resolve the server-backed user role:', error);
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [onboardingStatus, setOnboardingStatus] = useState<OnboardingStatus | null>(null);
  const [hasRegistered, setHasRegisteredState] = useState(false);
  const [userRole, setUserRole] = useState<'caregiver' | 'user' | null>(null);

  useEffect(() => {
    let isMounted = true;

    async function readOnboardingStatus(userId: string): Promise<OnboardingStatus> {
      try {
        return await getOnboardingStatus(userId);
      } catch (error) {
        // Fail closed: a routing or network failure must never unlock the app.
        console.error('[Auth] Failed to read onboarding status:', error);
        return 'incomplete';
      }
    }

    // Helper: Validates 30-day session lifetime; signs out if expired
    async function validateAndApplySession(currentSession: Session | null): Promise<Session | null> {
      if (!currentSession) {
        await clearSessionMetadata();
        queryClient.clear();
        return null;
      }

      const expired = await isSessionExpired();
      if (expired) {
        console.warn('[Auth] Session exceeded 30-day limit. Terminating session.');
        await unregisterStoredPushToken();
        await clearSessionMetadata();
        queryClient.clear();
        await supabase.auth.signOut();
        return null;
      }

      // If session exists in Supabase but start timestamp hasn't been stamped, record it now
      const startTime = await getSessionStartTime();
      if (startTime === null) {
        await recordSessionStart();
      }

      return currentSession;
    }

    // 1. Initial hydration on app launch
    async function initAuth() {
      try {
        const [sessionRes, registered] = await Promise.all([
          supabase.auth.getSession(),
          getHasRegistered(),
        ]);

        const activeSession = await validateAndApplySession(sessionRes.data.session);
        const [activeOnboardingStatus, activeRole] = activeSession?.user?.id
          ? await Promise.all([
              readOnboardingStatus(activeSession.user.id),
              resolveUserRole(activeSession.user.id),
            ])
          : [null, null];
        if (isMounted) {
          setSession(activeSession);
          setOnboardingStatus(activeOnboardingStatus);
          const isRegistered = registered || !!activeSession;
          setHasRegisteredState(isRegistered);
          if (activeSession) {
            await setHasRegistered(true);
            setUserRole(activeRole);

            // Pre-seed React Query cache with local check-in timestamp before any screen mounts
            if (activeSession.user?.id) {
              const cachedTimestamp = await getCachedCheckIn(activeSession.user.id);
              if (cachedTimestamp) {
                queryClient.setQueryData(checkInKeys.latest(activeSession.user.id), {
                  id: 'cached',
                  user_id: activeSession.user.id,
                  checked_in_at: cachedTimestamp,
                  created_at: cachedTimestamp,
                });
              }
            }
          } else {
            setUserRole(null);
            queryClient.clear();
          }
        }
      } catch (err) {
        console.error('[Auth] Failed to initialize session from SecureStore:', err);
        if (isMounted) {
          setSession(null);
          setOnboardingStatus(null);
          queryClient.clear();
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    }

    initAuth();

    // 2. Supabase auth state change listener (entire app lifetime)
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (event, newSession) => {
        if (!isMounted) return;

        if (event === 'SIGNED_OUT' || !newSession) {
          await clearSessionMetadata();
          queryClient.clear();
          if (isMounted) {
            setSession(null);
            setOnboardingStatus(null);
            setIsLoading(false);
          }
        } else if (event === 'SIGNED_IN') {
          await recordSessionStart();
          await setHasRegistered(true);
          const [nextOnboardingStatus, nextRole] = await Promise.all([
            readOnboardingStatus(newSession.user.id),
            resolveUserRole(newSession.user.id),
          ]);
          if (isMounted) {
            setSession(newSession);
            setOnboardingStatus(nextOnboardingStatus);
            setUserRole(nextRole);
            setHasRegisteredState(true);
            setIsLoading(false);
          }
        } else if (event === 'TOKEN_REFRESHED') {
          // Token refreshed in background: ensure overall 30-day window hasn't expired
          const expired = await isSessionExpired();
          if (expired) {
            console.warn('[Auth] Refreshed token rejected: 30-day session expired.');
            await unregisterStoredPushToken();
            await clearSessionMetadata();
            queryClient.clear();
            await supabase.auth.signOut();
            if (isMounted) {
              setSession(null);
              setOnboardingStatus(null);
              setIsLoading(false);
            }
          } else {
            if (isMounted) {
              setSession(newSession);
              setIsLoading(false);
            }
          }
        } else {
          if (isMounted) {
            setSession(newSession);
            setIsLoading(false);
          }
        }
      },
    );

    // 3. AppState listener: re-verify 30-day expiry when app returns from background
    const handleAppStateChange = async (nextAppState: AppStateStatus) => {
      if (nextAppState === 'active') {
        const { data } = await supabase.auth.getSession();
        if (data.session) {
          const expired = await isSessionExpired();
          if (expired) {
            console.warn('[Auth] Session expired while app was backgrounded. Terminating.');
            await unregisterStoredPushToken();
            await clearSessionMetadata();
            queryClient.clear();
            await supabase.auth.signOut();
            if (isMounted) {
              setSession(null);
              setOnboardingStatus(null);
            }
          }
        }
      }
    };

    const appStateSubscription = AppState.addEventListener('change', handleAppStateChange);

    return () => {
      isMounted = false;
      subscription.unsubscribe();
      appStateSubscription.remove();
    };
  }, []);

  // Keep the server-side reminder schedule aligned with the member's local
  // clock, including when they travel to a different time zone.
  useEffect(() => {
    if (!session?.user?.id) return;
    void syncProfileTimeZone(session.user.id);
  }, [session?.user?.id]);

  async function refreshOnboardingStatus(): Promise<OnboardingStatus> {
    if (!session?.user?.id) {
      setOnboardingStatus(null);
      return 'incomplete';
    }

    try {
      const nextStatus = await getOnboardingStatus(session.user.id);
      setOnboardingStatus(nextStatus);
      return nextStatus;
    } catch (error) {
      console.error('[Auth] Failed to refresh onboarding status:', error);
      setOnboardingStatus('incomplete');
      return 'incomplete';
    }
  }

  async function refreshUserRole(): Promise<'caregiver' | 'user' | null> {
    if (!session?.user?.id) {
      setUserRole(null);
      return null;
    }

    const nextRole = await resolveUserRole(session.user.id);
    setUserRole(nextRole);
    return nextRole;
  }

  return (
    <AuthContext.Provider
      value={{
        session,
        user: session?.user ?? null,
        isLoading,
        onboardingStatus,
        refreshOnboardingStatus,
        refreshUserRole,
        hasRegistered,
        userRole,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

/** Read the current auth state anywhere in the tree. */
export function useAuth() {
  return useContext(AuthContext);
}
