import React, { useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  Switch,
  Alert,
  Modal,
  Pressable,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { Link, router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { colors, fontSizes, fontWeights, radii, spacing, shadows } from '@/theme/tokens';
import { EditLabel } from '@/components/common';
import { BottomSheetPanel, bottomSheetLayout } from '@/components/ui/BottomSheetPanel';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { ButtonSpinner } from '@/components/ui/ButtonSpinner';
import { AccountDeletionForm } from '@/features/auth/AccountDeletionForm';
import { useAuth } from '@/features/auth/AuthContext';
import { useProfile, useSignOut } from '@/features/auth';
import { formatReminderTime, useUpdateSettings } from '@/features/settings';
import { TERMS_URL } from '@/lib/legal-links';
import { avatarInitial } from '@/utils';

const profileAvatarSize = 52;
const rowIconSize = 36;
const supportEmail = 'support@peartap.com';

// ─── Types ───────────────────────────────────────────────────────────────────
type ActionRowItem = {
  type: 'link';
  icon: string;
  iconColor: string;
  iconBg: string;
  label: string;
  sublabel?: string;
} & (
  | { href: `https://${string}` | `mailto:${string}`; onPress?: never; showChevron?: never }
  | { href?: never; onPress: () => void; showChevron?: boolean }
);

type RowItem =
  | ActionRowItem
  | { type: 'toggle'; icon: string; iconColor: string; iconBg: string; label: string; sublabel?: string; value: boolean; onToggle: (v: boolean) => void };

// ─── Sub-components ───────────────────────────────────────────────────────────
function ActionRow({ row }: { row: ActionRowItem }) {
  const isEmailLink = row.href?.startsWith('mailto:');
  const externalIcon = isEmailLink ? 'mail-outline' : 'open-outline';
  const trailingIcon = row.href ? externalIcon : row.showChevron ? 'chevron-forward' : null;
  const button = (
    <TouchableOpacity
      style={styles.row}
      onPress={row.onPress}
      activeOpacity={0.7}
      accessibilityRole={row.href ? 'link' : 'button'}
      accessibilityLabel={isEmailLink && row.sublabel ? `${row.label}, ${row.sublabel}` : row.label}
    >
      <View style={[styles.rowIcon, { backgroundColor: row.iconBg }]}>
        <Ionicons name={row.icon as any} size={18} color={row.iconColor} />
      </View>
      <View style={styles.rowContent}>
        <Text style={styles.rowLabel}>{row.label}</Text>
        {row.sublabel && <Text style={styles.rowSublabel}>{row.sublabel}</Text>}
      </View>
      {trailingIcon && <Ionicons name={trailingIcon} size={18} color={colors.grey[500]} aria-hidden />}
    </TouchableOpacity>
  );

  return row.href ? (
    <Link
      href={row.href}
      asChild
      target={isEmailLink ? undefined : '_blank'}
      rel={isEmailLink ? undefined : 'noopener noreferrer'}
    >
      {button}
    </Link>
  ) : button;
}

function SectionGroup({ title, rows }: { title?: string; rows: RowItem[] }) {
  return (
    <View style={styles.group}>
      {title && <Text style={styles.groupTitle}>{title}</Text>}
      <View style={styles.groupCard}>
        {rows.map((row, i) => (
          <View key={row.label}>
            {row.type === 'link' ? (
              <ActionRow row={row} />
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

  const [logoutVisible, setLogoutVisible] = useState(false);
  const [deleteVisible, setDeleteVisible] = useState(false);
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

  const closeLogout = () => {
    if (!signOutMutation.isPending) setLogoutVisible(false);
  };

  const confirmLogout = () => {
    if (signOutMutation.isPending) return;
    signOutMutation.mutate(undefined, {
      onSuccess: ({ pushReleased }) => {
        setLogoutVisible(false);
        router.replace('/(auth)/sign-in');
        if (!pushReleased) {
          Alert.alert('Device notifications are pending', 'This device may still receive alerts from your previous account. When you are back online, sign in to that account and log out again before sharing this device.');
        }
      },
      onError: () => Alert.alert('Error', 'Could not log out. Please try again.'),
    });
  };

  const handleDeleteAccount = () => setDeleteVisible(true);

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
              <ButtonSpinner color={colors.white} />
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
          <EditLabel />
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
                  showChevron: true,
                  onPress: () => router.push('/settings/rhythm'),
                }]),
            {
              type: 'link',
              icon: 'map-outline',
              iconColor: colors.caregiver[700],
              iconBg: colors.caregiver[50],
              label: 'How PearTap works',
              sublabel: 'See what happens if you miss a check-in',
              showChevron: true,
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
              showChevron: true,
              onPress: () => router.push('/settings/privacy'),
            },
          ]}
        />

        {/* ── Account ───────────────────────────────────────────────────────  */}
        <SectionGroup
          title="Account"
          rows={[
            {
              type: 'link',
              icon: 'document-text-outline',
              iconColor: colors.grey[500],
              iconBg: colors.grey[100],
              label: 'Terms of service',
              href: TERMS_URL,
            },
            {
              type: 'link',
              icon: 'help-circle-outline',
              iconColor: colors.grey[500],
              iconBg: colors.grey[100],
              label: 'Help & support',
              sublabel: supportEmail,
              href: `mailto:${supportEmail}`,
            },
          ]}
        />

        {/* ── Danger zone ───────────────────────────────────────────────────  */}
        <View style={styles.group}>
          <View style={styles.groupCard}>
            {/* Log out */}
            <TouchableOpacity
              style={styles.row}
              onPress={() => setLogoutVisible(true)}
              disabled={signOutMutation.isPending}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel="Log out"
              accessibilityState={{ disabled: signOutMutation.isPending, busy: signOutMutation.isPending }}
            >
              <View style={[styles.rowIcon, { backgroundColor: colors.surface.dangerSubtle }]}>
                {signOutMutation.isPending ? (
                  <ButtonSpinner color={colors.danger} />
                ) : (
                  <MaterialCommunityIcons name="door-open" size={18} color={colors.danger} />
                )}
              </View>
              <Text style={[styles.rowLabel, { color: colors.danger }]}>Log out</Text>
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

      <Modal
        visible={logoutVisible}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={closeLogout}
      >
        <View style={bottomSheetLayout.backdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={closeLogout} accessible={false} />
          <BottomSheetPanel
            title="Log out"
            subtitle="Are you sure you want to log out?"
            icon="log-out-outline"
            onClose={closeLogout}
          >
            <View style={bottomSheetLayout.actions}>
              <Button label="Log out" variant="danger" onPress={confirmLogout} loading={signOutMutation.isPending} />
              <Button label="Cancel" variant="ghost" onPress={closeLogout} disabled={signOutMutation.isPending} />
            </View>
          </BottomSheetPanel>
        </View>
      </Modal>

      <Modal visible={deleteVisible} transparent animationType="fade" onRequestClose={() => {}}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Delete account</Text>
            <AccountDeletionForm onCancel={() => setDeleteVisible(false)} />
          </View>
        </KeyboardAvoidingView>
      </Modal>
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
    width: profileAvatarSize,
    height: profileAvatarSize,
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
    width: rowIconSize,
    height: rowIconSize,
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
    marginLeft: spacing[5] + rowIconSize + spacing[4],
  },

  // Version
  version: {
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
