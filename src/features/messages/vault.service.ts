import { create } from 'zustand';
import { supabase } from '@/lib/supabase';
import { queryClient } from '@/lib/queryClient';
import { useDraftStore } from './messages.draft.store';

export type VaultAction = 'status' | 'setup' | 'unlock' | 'change' | 'reset' | 'lock';
type VaultRequest = { action: VaultAction; pin?: string; newPin?: string; password?: string; captchaToken?: string; token?: string };
interface VaultResponse {
  status: string;
  enrolled?: boolean;
  token?: string;
  expires_at?: string;
  retry_at?: string;
}
interface VaultGrant { userId: string; token: string; expiresAt: number }
interface VaultState { grant: VaultGrant | null; generation: number }
export const useVaultStore = create<VaultState>(() => ({ grant: null, generation: 0 }));

export async function vaultRequest(body: VaultRequest): Promise<VaultResponse> {
  const { data, error } = await supabase.functions.invoke<VaultResponse>('secret-message-vault', { body });
  if (error) {
    const response = error.context;
    if (response instanceof Response) {
      const result = await response.json().catch(() => null);
      if (typeof result?.error === 'string') throw new Error(result.error);
    }
    throw new Error('Could not connect to the vault. Please try again.');
  }
  if (!data || typeof data.status !== 'string') throw new Error('Could not verify your vault. Please try again.');
  return data;
}

export function lockVault() {
  const { grant, generation } = useVaultStore.getState();
  // Invalidate even an in-flight unlock. The token is never persisted locally.
  useVaultStore.setState({ grant: null, generation: generation + 1 });
  useDraftStore.getState().reset();
  void queryClient.cancelQueries({ queryKey: ['messages'] });
  queryClient.removeQueries({ queryKey: ['messages'] });
  for (const mutation of queryClient.getMutationCache().findAll({ mutationKey: ['messages'] })) {
    queryClient.getMutationCache().remove(mutation);
  }
  if (grant) void vaultRequest({ action: 'lock', token: grant.token }).catch(() => {});
}

export function acceptVaultGrant(userId: string, generation: number, result: VaultResponse) {
  if (!result.token || !/^[a-f0-9]{64}$/.test(result.token) || !result.expires_at) throw new Error('Could not unlock the vault.');
  if (useVaultStore.getState().generation !== generation || useDraftStore.getState().ownerId !== userId) {
    void vaultRequest({ action: 'lock', token: result.token }).catch(() => {});
    throw new Error('The vault was closed. Please try again.');
  }
  // Use a local deadline slightly shorter than the server's fixed lifetime.
  useVaultStore.setState({ grant: { userId, token: result.token, expiresAt: Date.now() + 14 * 60_000 } });
}

export function requireVaultGrant(userId: string): VaultGrant {
  const grant = useVaultStore.getState().grant;
  if (!grant || grant.userId !== userId || grant.expiresAt <= Date.now()) throw new Error('Unlock your Secret Message vault to continue.');
  return grant;
}

export function assertVaultGrant(grant: VaultGrant) {
  if (requireVaultGrant(grant.userId) !== grant) throw new Error('The vault was locked. Unlock it to continue.');
}

export async function validateVaultGrant(grant: VaultGrant) {
  assertVaultGrant(grant);
  const { data, error } = await supabase.rpc('secret_message_vault_allowed').setHeader('x-vault-token', grant.token);
  assertVaultGrant(grant);
  if (error) throw error;
  if (data !== true) {
    lockVault();
    throw new Error('Your vault access expired. Please unlock it again.');
  }
}
