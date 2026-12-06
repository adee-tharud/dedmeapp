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
import { signOutWithPushHandoff } from '@/features/notifications';
import { useDraftStore } from '@/features/messages/messages.draft.store';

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
  pendingCaregiverInvite: string | null;
  setPendingCaregiverInvite: (code: string | null) => void;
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
  pendingCaregiverInvite: null,
  setPendingCaregiverInvite: () => {},
});

async function resolveUserRole(userId: string): Promise<'caregiver' | 'user' | null> {
  try {
    const { data: profile, error: profileError } = await supabase.from('profiles')
      .select('monitoring_enabled').eq('id', userId).maybeSingle();
    if (profileError) throw profileError;
    if (!profile) return 'user';
    if (profile.monitoring_enabled) {
      return 'user';
    }
    const { count, error } = await supabase
      .from('caregivers')
      .select('id', { count: 'exact', head: true })
      .eq('caregiver_user_id', userId)
      .eq('status', 'accepted');
    if (error) throw error;

    const role = count && count > 0 ? 'caregiver' : 'user';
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
  // Keep the code through an intentional account switch within this app session.
  const [pendingCaregiverInvite, setPendingCaregiverInvite] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    let revision = 0;
    const current = (version: number) => mounted && version === revision;

    const enqueue = (_event: string, nextSession: Session | null) => {
      if (!mounted) return;
      const version = ++revision;
      const nextOwner = nextSession?.user.id ?? null;
      if (useDraftStore.getState().ownerId !== nextOwner) {
        useDraftStore.getState().bindToUser(nextOwner);
        void queryClient.cancelQueries();
        queryClient.clear();
        setSession(null);
        setOnboardingStatus(null);
        setUserRole(null);
        setIsLoading(true);
      }
      if (!nextSession) {
        setSession(null); setOnboardingStatus(null); setUserRole(null); setIsLoading(false);
      }
      // Supabase holds its auth lock inside the callback. All awaited auth and
      // profile operations run in a later task, outside that lock.
      setTimeout(() => {
        void (async () => {
          if (!current(version)) return;
          if (!nextSession) { await clearSessionMetadata(); return; }
          const expired = await isSessionExpired();
          if (!current(version)) return;
          if (expired) {
            useDraftStore.getState().bindToUser(null);
            void queryClient.cancelQueries(); queryClient.clear();
            await signOutWithPushHandoff(nextSession.user.id, async () => {
              if (!current(version)) return;
              await clearSessionMetadata();
              if (!current(version)) return;
              await supabase.auth.signOut();
            });
            return;
          }
          const startTime = await getSessionStartTime();
          if (!current(version)) return;
          if (startTime === null) await recordSessionStart();
          const [status, role, cachedTimestamp] = await Promise.all([
            getOnboardingStatus(nextSession.user.id), resolveUserRole(nextSession.user.id), getCachedCheckIn(nextSession.user.id),
          ]);
          if (!current(version)) return;
          if (role) await setLastUserRole(role);
          await setHasRegistered(true);
          if (!current(version)) return;
          setSession(nextSession); setOnboardingStatus(status); setUserRole(role);
          setHasRegisteredState(true); setIsLoading(false);
          if (cachedTimestamp && status !== 'pending_deletion') {
            queryClient.setQueryData(checkInKeys.latest(nextSession.user.id), {
              id: 'cached', user_id: nextSession.user.id, checked_in_at: cachedTimestamp, created_at: cachedTimestamp,
            });
          }
        })().catch(error => {
          console.error('[Auth] Could not resolve account state:', error);
          if (current(version)) {
            useDraftStore.getState().bindToUser(null);
            queryClient.clear();
            setSession(null); setOnboardingStatus(null); setUserRole(null); setIsLoading(false);
          }
        });
      }, 0);
    };
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, nextSession) => enqueue(event, nextSession));
    // INITIAL_SESSION normally supplies hydration; this also handles SDK startup failures.
    void Promise.all([supabase.auth.getSession(), getHasRegistered()]).then(([result, registered]) => {
      if (!mounted) return;
      setHasRegisteredState(previous => previous || registered);
      if (revision === 0) enqueue('INITIAL_SESSION', result.data.session);
    }).catch(() => { if (mounted && revision === 0) enqueue('INITIAL_SESSION', null); });

    const appStateSubscription = AppState.addEventListener('change', (state: AppStateStatus) => {
      if (state !== 'active') return;
      const version = revision;
      void supabase.auth.getSession().then(({ data }) => {
        if (current(version)) enqueue('INITIAL_SESSION', data.session);
      });
    });
    return () => { mounted = false; revision++; subscription.unsubscribe(); appStateSubscription.remove(); };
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
      if (useDraftStore.getState().ownerId === session.user.id) setOnboardingStatus(nextStatus);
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
    if (useDraftStore.getState().ownerId === session.user.id) {
      setUserRole(nextRole);
      if (nextRole) await setLastUserRole(nextRole);
    }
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
        pendingCaregiverInvite,
        setPendingCaregiverInvite,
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
