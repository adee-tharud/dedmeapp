import { Link, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BackButton } from '@/components/common';
import { Button } from '@/components/ui/Button';
import { useAuth } from '@/features/auth';
import { PRIVACY_POLICY_URL } from '@/lib/legal-links';
import { colors, fontSizes, fontWeights, lineHeights, radii, spacing } from '@/theme/tokens';

export default function PrivacySettingsScreen() {
  const { userRole } = useAuth();

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)/settings');
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <BackButton showArrow onPress={handleBack} />
        <Text style={styles.headerTitle} accessibilityRole="header">Privacy &amp; Security</Text>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.card}>
          <Text style={styles.sectionTitle} accessibilityRole="header">What your Circle can see</Text>
          <Text style={styles.body}>
            Connected caregivers can see your display name and recent check-in status. If you miss a check-in and your safety plan escalates, PearTap asks them to check on you.
          </Text>
          {userRole === 'user' && (
            <>
              <Text style={styles.body}>
                You can review your caregivers, cancel pending invitations, or remove someone from your Circle at any time.
              </Text>
              <Button
                label="Manage Circle"
                variant="outline"
                size="sm"
                style={styles.circleButton}
                onPress={() => router.navigate('/(tabs)/contacts')}
              />
            </>
          )}
        </View>

        {userRole === 'user' && (
          <View style={styles.card}>
            <Text style={styles.sectionTitle} accessibilityRole="header">Secret Message Vault</Text>
            <Text style={styles.body}>Protect your drafts and active messages with a four-digit PIN. Set, change or recover it here.</Text>
            <Button label="Manage vault PIN" variant="outline" size="sm" onPress={() => router.push('/settings/vault-pin')} />
          </View>
        )}

        <View style={styles.card}>
          <Text style={styles.sectionTitle} accessibilityRole="header">Secret Message privacy</Text>
          <Text style={styles.body}>
            PearTap encrypts the body of your Secret Message on your phone before uploading it. Your safety plan and chosen delay determine when it can be sent.
          </Text>
          <Text style={styles.body}>
            When a message is due and the safety checks allow delivery, PearTap decrypts it and sends it by email to the recipient you chose. The recipient can keep or forward that email.
          </Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle} accessibilityRole="header">Privacy policy</Text>
          <Text style={styles.body}>
            Learn what information PearTap collects, how it’s used and shared, and how to make a privacy request.
          </Text>
          <Link href={PRIVACY_POLICY_URL} asChild target="_blank" rel="noopener noreferrer">
            <TouchableOpacity style={styles.policyLink} accessibilityRole="link">
              <Text style={styles.policyLabel}>Read the privacy policy</Text>
              <Ionicons name="open-outline" size={16} color={colors.brand[700]} aria-hidden />
            </TouchableOpacity>
          </Link>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.sky.bg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 60,
    gap: spacing[3],
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[2],
  },
  headerTitle: { flex: 1, fontSize: fontSizes.xl, fontWeight: fontWeights.bold, color: colors.brand[900] },
  content: {
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
    gap: spacing[4],
    padding: spacing[5],
    paddingBottom: spacing[8],
  },
  card: {
    gap: spacing[3],
    padding: spacing[5],
    backgroundColor: colors.white,
    borderRadius: radii.xl,
  },
  sectionTitle: { fontSize: fontSizes.lg, fontWeight: fontWeights.bold, color: colors.brand[900] },
  body: { fontSize: fontSizes.md, lineHeight: fontSizes.md * lineHeights.normal, color: colors.grey[600] },
  circleButton: { alignSelf: 'flex-start', minHeight: 44 },
  policyLink: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: spacing[2], minHeight: 44 },
  policyLabel: { flexShrink: 1, fontSize: fontSizes.md, fontWeight: fontWeights.bold, color: colors.brand[700] },
});
