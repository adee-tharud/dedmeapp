/**
 * Profiles API — read and write rows from the `profiles` table.
 *
 * Security Guide §5: all Supabase calls isolated here, never inline in JSX.
 */
import { supabase } from '@/lib/supabase';
import type { Database } from '@/types/database';

type ProfileRow    = Database['public']['Tables']['profiles']['Row'];
type ProfileInsert = Database['public']['Tables']['profiles']['Insert'];
type ProfileUpdate = Database['public']['Tables']['profiles']['Update'];

export type OnboardingStatus = 'complete' | 'incomplete' | 'pending_deletion';

/**
 * Fetch the current user's profile row.
 * Returns null if the row does not exist yet.
 */
export async function getProfile(userId: string): Promise<ProfileRow | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .maybeSingle();

  if (error) throw error;
  return data;
}

/**
 * Upsert a profile row — safe to call even if the row already exists
 * (e.g. created by a database trigger on auth.users).
 */
export async function upsertProfile(profile: ProfileInsert): Promise<ProfileRow> {
  const { data, error } = await supabase
    .from('profiles')
     
    .upsert(profile as any)
    .select()
    .single();

  if (error) throw error;
  return data as ProfileRow;
}

/**
 * Update specific fields on the current user's profile.
 */
export async function updateProfile(
  userId: string,
  updates: ProfileUpdate,
): Promise<ProfileRow> {
  const { data, error } = await supabase
    .from('profiles')
     
    .update(updates as unknown as never)
    .eq('id', userId)
    .select()
    .single();

  if (error) throw error;
  return data as ProfileRow;
}

/**
 * Records the device's IANA time zone so server-side reminder checks can use
 * the same local clock the member sees in the app. This is deliberately best
 * effort: an unavailable network must never block authentication.
 */
export async function syncProfileTimeZone(userId: string): Promise<void> {
  if (!userId) return;

  try {
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (!timeZone) return;
    await updateProfile(userId, { time_zone: timeZone });
  } catch (error) {
    console.warn('[Profile] Failed to synchronize device time zone:', error);
  }
}

/**
 * Reads the server-managed onboarding state for the authenticated user's profile.
 * A missing profile or a failed read is treated as incomplete by callers.
 */
export async function getOnboardingStatus(userId: string): Promise<OnboardingStatus> {
  const { data: pending, error } = await supabase.rpc('account_deletion_pending');
  if (error) throw error;
  if (pending) return 'pending_deletion';
  const profile = await getProfile(userId);
  return profile?.onboarding_completed_at ? 'complete' : 'incomplete';
}

/**
 * Completes monitored-member onboarding only after the database verifies that
 * the account owns at least one caregiver record.
 */
export async function completeMemberOnboarding(): Promise<ProfileRow> {
  const { data, error } = await (supabase.rpc as any)('complete_member_onboarding');
  if (error) throw error;
  if (!data) throw new Error('Could not complete account setup. Please try again.');
  return data as ProfileRow;
}
