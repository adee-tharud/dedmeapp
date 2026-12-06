import { useState } from 'react';
import { Alert, Text } from 'react-native';
import { router } from 'expo-router';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { colors } from '@/theme/tokens';
import { deleteAccount } from './auth.service';

interface AccountDeletionFormProps {
  onCancel?: () => void;
  unfinishedAccount?: { id: string; email: string; onDeleted: () => void };
}

export function AccountDeletionForm({ onCancel, unfinishedAccount }: AccountDeletionFormProps) {
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async () => {
    if (busy || !password) return;
    setBusy(true); setError('');
    const currentPassword = password;
    setPassword('');
    try {
      const result = await deleteAccount(currentPassword, unfinishedAccount?.id);
      if (!result.localCleanupComplete) Alert.alert('Account deleted', 'Some device storage could not be cleared. Clear this app’s device data before sharing this device.');
      unfinishedAccount?.onDeleted();
      router.replace('/(auth)/sign-in');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not delete your account. Please try again.');
    } finally { setBusy(false); }
  };
  return <>
    <Text>{unfinishedAccount
      ? `Permanently delete the unfinished account for ${unfinishedAccount.email}. This cannot be undone.`
      : 'Permanently delete your account, messages, and owned contacts. This cannot be undone. Messages already being sent cannot be recalled.'}</Text>
    <Input label="Current password" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" autoCorrect={false} editable={!busy} />
    {error ? <Text accessibilityRole="alert" style={{ color: colors.danger }}>{error}</Text> : null}
    <Button label="Permanently delete account" variant="danger" onPress={() => void submit()} loading={busy} disabled={!password || busy} />
    {onCancel ? <Button label="Cancel" variant="ghost" disabled={busy} onPress={onCancel} /> : null}
  </>;
}
