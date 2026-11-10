import React, { useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  Switch,
  Alert,
  ActivityIndicator,
  Modal,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { colors, fontSizes, fontWeights, radii, spacing, shadows } from '@/theme/tokens';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { useAuth } from '@/features/auth/AuthContext';
import { useProfile, useSignOut } from '@/features/auth';
import { formatReminderTime, useUpdateSettings } from '@/features/settings';
import { avatarInitial } from '@/utils';

// ─── Types ───────────────────────────────────────────────────────────────────
type RowItem =
  | { type: 'link'; icon: string; iconColor: string; iconBg: string; label: string; sublabel?: string; onPress: () => void }
  | { type: 'toggle'; icon: string; iconColor: string; iconBg: string; label: string; sublabel?: string; value: boolean; onToggle: (v: boolean) => void };

// ─── Sub-components ───────────────────────────────────────────────────────────
function SectionGroup({ title, rows }: { title?: string; rows: RowItem[] }) {
  return (
    <View style={styles.group}>
      {title && <Text style={styles.groupTitle}>{title}</Text>}
      <View style={styles.groupCard}>
        {rows.map((row, i) => (
          <View key={row.label}>
            {row.type === 'link' ? (
              <TouchableOpacity
                style={styles.row}
                onPress={row.onPress}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel={row.label}
              >
                <View style={[styles.rowIcon, { backgroundColor: row.iconBg }]}>
                  <Ionicons name={row.icon as any} size={18} color={row.iconColor} />
                </View>
                <View style={styles.rowContent}>
                  <Text style={styles.rowLabel}>{row.label}</Text>
                  {row.sublabel && <Text style={styles.rowSublabel}>{row.sublabel}</Text>}
                </View>
                <Ionicons name="chevron-forward" size={16} color={colors.grey[300]} />
              </TouchableOpacity>
            ) : (
              <View style={styles.row} accessibilityLabel={row.label}>
                <View style={[styles.rowIcon, { backgroundColor: row.iconBg }]}>
                  <Ionicons name={row.icon as any} size={18} color={row.iconColor} />
                </View>
                <View style={styles.rowContent}>
                  <Text style={styles.rowLabel}>{row.label}</Text>
                  {row.sublabel && <Text style={styles.rowSublabel}>{row.sublabel}</Text>}
                </View>
                <Switch
                  value={row.value}
                  onValueChange={row.onToggle}
                  trackColor={{ false: colors.grey[200], true: colors.brand[500] }}
                  thumbColor={colors.white}
                  ios_backgroundColor={colors.grey[200]}
                />
              </View>
            )}
            {i < rows.length - 1 && <View style={styles.divider} />}
          </View>
        ))}
      </View>
    </View>
  );
}

// ─── Screen ───────────────────────────────────────────────────────────────────
export default function SettingsScreen() {
  const { user, userRole } = useAuth();
  const { data: profile, isLoading: profileLoading } = useProfile();
  const signOutMutation = useSignOut();

  const [editNameVisible, setEditNameVisible] = useState(false);
  const [nameInput, setNameInput] = useState('');

  const updateSettingsMutation = useUpdateSettings(user?.id ?? '');

  // Derived profile display values
  const displayName  = profile?.name ?? user?.email?.split('@')[0] ?? 'You';
  const displayEmail = user?.email ?? '';
  const avatarLetter = avatarInitial(displayName);

  const openEditName = () => {
    setNameInput(profile?.name ?? '');
    setEditNameVisible(true);
  };

  const handleSaveName = () => {
    if (!user?.id) return;
    updateSettingsMutation.mutate(
      { name: nameInput.trim() },
      {
        onSuccess: () => setEditNameVisible(false),
      },
    );
  };

  const handleLogout = () => {
    Alert.alert(
      'Log out',
      'Are you sure you want to log out?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Log out',
          style: 'destructive',
          onPress: () => {
            signOutMutation.mutate(undefined, {
              onSuccess: () => router.replace('/(auth)/sign-in'),
              onError: () =>
                Alert.alert('Error', 'Could not log out. Please try again.'),
            });
          },
        },
      ],
      { cancelable: true },
    );
  };

  const handleDeleteAccount = () => {
    Alert.alert(
      'Delete account',
      'This will permanently delete your account, messages, and contacts. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: () => {} },
      ],
    );
  };

  return (
    <SafeAreaView style={styles.safe}>
      {/* ── Header ────────────────────────────────────────────────────────── */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Settings</Text>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* ── Profile card ──────────────────────────────────────────────────  */}
        <TouchableOpacity
          style={styles.profileCard}
          activeOpacity={0.85}
          onPress={openEditName}
          accessibilityRole="button"
          accessibilityLabel="Edit profile"
        >
          {/* Avatar */}
          <View style={styles.avatar}>
            {profileLoading ? (
              <ActivityIndicator color={colors.white} size="small" />
            ) : (
              <Text style={styles.avatarText}>{avatarLetter}</Text>
            )}
          </View>
          <View style={styles.profileInfo}>
            <Text style={styles.profileName}>{displayName}</Text>
            <Text
              style={styles.profileEmail}
              numberOfLines={1}
              ellipsizeMode="tail"
            >
              {displayEmail}
            </Text>
          </View>
          <View style={styles.profileBadge}>
            <Text style={styles.profileBadgeText}>Yearly</Text>
          </View>
          <Ionicons name="chevron-forward" size={16} color={colors.grey[300]} />
        </TouchableOpacity>

        {/* ── Safety plan ────────────────────────────────────────────────── */}
        <SectionGroup
          title="Your safety plan"
          rows={[
            ...(userRole === 'caregiver'
              ? []
              : [{
                  type: 'link' as const,
                  icon: 'time-outline',
                  iconColor: colors.brand[700],
                  iconBg: colors.brand[100],
                  label: 'Check-in reminder',
                  sublabel: `Every day · ${formatReminderTime(profile?.reminder_time)}`,
                  onPress: () => router.push('/settings/rhythm'),
                }]),
            {
              type: 'link',
              icon: 'map-outline',
              iconColor: colors.caregiver[700],
              iconBg: colors.caregiver[50],
              label: 'How PearTap works',
              sublabel: 'See what happens if you miss a check-in',
              onPress: () => router.push('/safety-plan'),
            },
          ]}
        />

        {/* ── Privacy & Security ──────────────────────────────────────────  */}
        <SectionGroup
          title="Privacy & Security"
          rows={[
            {
              type: 'link',
              icon: 'lock-closed-outline',
              iconColor: colors.warning,
              iconBg: colors.surface.warning,
              label: 'Privacy and security',
              onPress: () => {},
            },
          ]}
        />

        {/* ── Account ───────────────────────────────────────────────────────  */}
        <SectionGroup
          title="Account"
          rows={[
            {
              type: 'link',
              icon: 'card-outline',
              iconColor: colors.brand[600],
              iconBg: colors.brand[100],
              label: 'Subscription & billing',
              sublabel: 'Yearly · Renews Jan 2026',
              onPress: () => {},
            },
            {
              type: 'link',
              icon: 'document-text-outline',
              iconColor: colors.grey[500],
              iconBg: colors.grey[100],
              label: 'Terms of service',
              onPress: () => {},
            },
            {
              type: 'link',
              icon: 'shield-outline',
              iconColor: colors.grey[500],
              iconBg: colors.grey[100],
              label: 'Privacy policy',
              onPress: () => {},
            },
            {
              type: 'link',
              icon: 'help-circle-outline',
              iconColor: colors.grey[500],
              iconBg: colors.grey[100],
              label: 'Help & support',
              onPress: () => {},
            },
          ]}
        />

        {/* ── Danger zone ───────────────────────────────────────────────────  */}
        <View style={styles.group}>
          <View style={styles.groupCard}>
            {/* Log out */}
            <TouchableOpacity
              style={styles.row}
              onPress={handleLogout}
              disabled={signOutMutation.isPending}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel="Log out"
            >
              <View style={[styles.rowIcon, { backgroundColor: colors.surface.dangerSubtle }]}>
                {signOutMutation.isPending ? (
                  <ActivityIndicator size="small" color={colors.danger} />
                ) : (
                  <Ionicons name="log-out-outline" size={18} color={colors.danger} />
                )}
              </View>
              <View style={styles.rowContent}>
                <Text style={[styles.rowLabel, { color: colors.danger }]}>Log out</Text>
              </View>
            </TouchableOpacity>

            <View style={styles.divider} />

            {/* Delete account */}
            <TouchableOpacity
              style={styles.row}
              onPress={handleDeleteAccount}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel="Delete account"
            >
              <View style={[styles.rowIcon, { backgroundColor: colors.surface.dangerSubtle }]}>
                <Ionicons name="trash-outline" size={18} color={colors.danger} />
              </View>
              <View style={styles.rowContent}>
                <Text style={[styles.rowLabel, { color: colors.danger }]}>Delete account</Text>
                <Text style={styles.rowSublabel}>Permanently remove all data</Text>
              </View>
            </TouchableOpacity>
          </View>
        </View>

        {/* ── Version ───────────────────────────────────────────────────────  */}
        <Text style={styles.version}>PearTap · v1.0.0</Text>
      </ScrollView>

      {/* ── Edit Name Modal ──────────────────────────────────────────────── */}
      <Modal
        visible={editNameVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setEditNameVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Your name</Text>
              <TouchableOpacity
                onPress={() => setEditNameVisible(false)}
                accessibilityLabel="Close"
              >
                <Ionicons name="close" size={20} color={colors.grey[500]} />
              </TouchableOpacity>
            </View>
            <Input
              label="Full name"
              placeholder="e.g. Alice Smith"
              value={nameInput}
              onChangeText={setNameInput}
              autoCapitalize="words"
            />
            <Button
              label={updateSettingsMutation.isPending ? 'Saving…' : 'Save name'}
              onPress={handleSaveName}
              loading={updateSettingsMutation.isPending}
              disabled={nameInput.trim().length === 0 || updateSettingsMutation.isPending}
            />
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.sky.bg },

  header: {
    alignItems: 'center',
    paddingHorizontal: spacing[5],
    paddingTop: spacing[4],
    paddingBottom: spacing[2],
  },
  headerTitle: {
    fontSize: fontSizes['2xl'],
    fontWeight: fontWeights.extrabold,
    color: colors.brand[900],
    letterSpacing: -0.5,
  },

  scrollContent: {
    paddingHorizontal: spacing[5],
    paddingBottom: spacing[10],
    gap: spacing[5],
  },

  // Profile card
  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[4],
    backgroundColor: colors.white,
    borderRadius: radii.xl,
    padding: spacing[5],
    ...shadows.card,
  },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: radii.full,
    backgroundColor: colors.brand[600],
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: fontSizes.xl,
    fontWeight: fontWeights.bold,
    color: colors.white,
  },
  profileInfo: { flex: 1, minWidth: 0, gap: 2 },
  profileName: {
    fontSize: fontSizes.md,
    fontWeight: fontWeights.bold,
    color: colors.brand[900],
  },
  profileEmail: {
    fontSize: fontSizes.sm,
    color: colors.grey[500],
  },
  profileBadge: {
    flexShrink: 0,
    backgroundColor: colors.brand[100],
    borderRadius: radii.full,
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[1],
  },
  profileBadgeText: {
    fontSize: 11,
    fontWeight: fontWeights.bold,
    color: colors.brand[700],
  },

  // Section group
  group: { gap: spacing[2] },
  groupTitle: {
    fontSize: fontSizes.xs,
    fontWeight: fontWeights.bold,
    color: colors.grey[400],
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    paddingHorizontal: spacing[2],
  },
  groupCard: {
    backgroundColor: colors.white,
    borderRadius: radii.xl,
    overflow: 'hidden',
    ...shadows.card,
  },

  // Row
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[4],
    paddingHorizontal: spacing[5],
    paddingVertical: spacing[4],
    minHeight: 60,
  },
  rowIcon: {
    width: 36,
    height: 36,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  rowContent: { flex: 1, gap: 2 },
  rowLabel: {
    fontSize: fontSizes.md,
    fontWeight: fontWeights.semibold,
    color: colors.brand[900],
  },
  rowSublabel: {
    fontSize: fontSizes.xs,
    color: colors.grey[400],
  },
  divider: {
    height: 1,
    backgroundColor: colors.grey[100],
    marginLeft: spacing[5] + 36 + spacing[4],
  },

  // Version
  version: {
    textAlign: 'center',
    fontSize: fontSizes.xs,
    color: colors.grey[300],
  },

  // Edit Name Modal
  modalOverlay: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: 'center',
    padding: spacing[5],
  },
  modalCard: {
    backgroundColor: colors.white,
    borderRadius: radii.xl,
    padding: spacing[5],
    gap: spacing[4],
    shadowColor: colors.black,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 12,
    elevation: 5,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  modalTitle: {
    fontSize: fontSizes.lg,
    fontWeight: fontWeights.bold,
    color: colors.brand[900],
  },
});
