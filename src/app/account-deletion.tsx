import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AccountDeletionForm } from '@/features/auth/AccountDeletionForm';
import { useSignOut } from '@/features/auth';
import { Button } from '@/components/ui/Button';
import { colors, spacing } from '@/theme/tokens';

export default function AccountDeletionScreen() {
  const signOut = useSignOut();
  return <SafeAreaView style={styles.safe}><View style={styles.content}>
    <Text style={styles.title}>Finish account deletion</Text>
    <Text>Your account is frozen and monitoring is stopped. Enter your password to retry deletion. If this keeps failing, contact support.</Text>
    <AccountDeletionForm />
    <Button label="Log out" variant="ghost" loading={signOut.isPending} onPress={() => signOut.mutate()} />
  </View></SafeAreaView>;
}
const styles = StyleSheet.create({ safe: { flex: 1, backgroundColor: colors.sky.bg }, content: { padding: spacing[6], gap: spacing[4] }, title: { fontSize: 24, fontWeight: '600' } });
