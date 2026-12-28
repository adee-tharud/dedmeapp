import React from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
} from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { colors, fontSizes, fontWeights, radii, spacing, shadows } from '@/theme/tokens';
import { useAuth } from '@/features/auth/AuthContext';
import { isOwnEmail } from '@/features/contacts/caregiver-email';
import { useCaregivers, useResendCaregiverInvite, useCancelCaregiverInvite, useRevokeCaregiver } from '@/features/contacts';
import { ACCOUNT_LIMITS } from '@/features/limits/account-limits';
import { avatarInitial } from '@/utils';
import { Button } from '@/components/ui/Button';
import { ButtonSpinner } from '@/components/ui/ButtonSpinner';
import { BottomSheetPanel, bottomSheetLayout } from '@/components/ui/BottomSheetPanel';

const RESEND_COOLDOWN_MS = 60 * 1000;
const CIRCLE_NOTICE = 'Your circle receives welfare-check requests only when your safety plan escalates. They never receive daily notifications.';

type CaregiverAction = { caregiverId: string; type: 'menu' | 'confirm' };

// ── Link status config ───────────────────────────────────────────────────────
function getLinkStatus(caregiver: { status: string; caregiver_user_id: string | null }) {
  if (caregiver.status === 'accepted' && caregiver.caregiver_user_id) {
    return { bg: colors.surface.caregiver, text: colors.surface.caregiverText, label: 'App linked', icon: 'phone-portrait-outline' as const, linked: true };
  }
  if (caregiver.status === 'accepted') {
    return { bg: colors.surface.warningSubtle, text: colors.surface.warningDark, label: 'Unlinked', icon: 'person-outline' as const, linked: false };
  }
  return { bg: colors.surface.warningSubtle, text: colors.surface.warningDark, label: 'Pending', icon: 'mail-outline' as const, linked: false };
}

function formatInviteDate(value: string | null): string | null {
  if (!value || Number.isNaN(Date.parse(value))) return null;

  return new Date(value).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function getInviteTiming(lastSentAt: string | null, expiresAt: string | null): string | null {
  const sentDate = formatInviteDate(lastSentAt);
  const expiryDate = formatInviteDate(expiresAt);
  const details = [
    sentDate && `Sent ${sentDate}`,
    expiryDate && `Expires ${expiryDate}`,
  ].filter(Boolean);

  return details.length > 0 ? details.join(' · ') : null;
}

function getResendCooldownSeconds(lastSentAt: string | null, currentTime: number): number {
  if (!lastSentAt) return 0;

  const sentAt = Date.parse(lastSentAt);
  if (Number.isNaN(sentAt)) return 0;

  return Math.max(0, Math.ceil((sentAt + RESEND_COOLDOWN_MS - currentTime) / 1000));
}

// ── Caregiver avatar palette ──────────────────────────────────────────────────

function avatarColors(index: number): { bg: string; text: string } {
  const palette = [
    colors.avatar.blue,
    colors.avatar.orange,
    colors.avatar.purple,
    colors.avatar.green,
  ];
  return palette[index % palette.length];
}

// ── Screen ────────────────────────────────────────────────────────────────────

export default function ContactsScreen() {
  const { user } = useAuth();
  const userId = user?.id ?? '';
  const [currentTime, setCurrentTime] = React.useState(() => Date.now());
  const [caregiverAction, setCaregiverAction] = React.useState<CaregiverAction | null>(null);
  const circleScroll = React.useRef<React.ComponentRef<typeof ScrollView>>(null);

  // ✅ Real data from Supabase via hook layer
  const { data: caregivers, isLoading, isFetching, isError, refetch } = useCaregivers(userId, 0);
  const resendMutation = useResendCaregiverInvite(userId);
  const cancelMutation = useCancelCaregiverInvite(userId);
  const revokeMutation = useRevokeCaregiver(userId);
  const countKnown = !!user && caregivers !== undefined && !isLoading && !isError;
  const caregiverCount = caregivers?.length ?? 0;
  const atCapacity = countKnown && caregiverCount >= ACCOUNT_LIMITS.caregivers;
  const actionCaregiver = caregiverAction && caregivers?.find(
    caregiver => caregiver.id === caregiverAction.caregiverId && caregiver.status !== 'pending',
  );
  const removingCaregiver = caregiverAction?.type === 'confirm' ? actionCaregiver : undefined;
  const isLastAcceptedCaregiver = !!removingCaregiver?.caregiver_user_id && !caregivers?.some(
    caregiver => caregiver.id !== removingCaregiver.id && caregiver.status === 'accepted' && !!caregiver.caregiver_user_id,
  );
  const hasPendingInvite = caregivers?.some(caregiver => caregiver.status === 'pending');
  const hasActiveResendCooldown = caregivers?.some(
    (caregiver) => caregiver.status === 'pending'
      && getResendCooldownSeconds(caregiver.last_invite_sent_at, currentTime) > 0,
  ) ?? false;

  React.useEffect(() => {
    if (!hasActiveResendCooldown) return;

    const interval = setInterval(() => setCurrentTime(Date.now()), 1000);
    return () => clearInterval(interval);
  }, [hasActiveResendCooldown]);

  const handleCircleInfo = () => {
    Alert.alert(
      'Your Trusted Circle',
      CIRCLE_NOTICE,
      [{ text: 'OK' }],
    );
  };

  const closeCaregiverAction = () => {
    if (!revokeMutation.isPending) setCaregiverAction(null);
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView
        ref={circleScroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* ── Top Bar: Tag Badge & People Button ──────────────────────────── */}
        <View style={styles.topBar}>
          <View style={styles.tagBadge}>
            <Text style={styles.tagBadgeText}>THE PEOPLE WHO MATTER</Text>
          </View>

          <TouchableOpacity
            style={styles.circleBtn}
            onPress={handleCircleInfo}
            activeOpacity={0.8}
            accessibilityLabel="Trusted circle info"
            accessibilityRole="button"
          >
            <Ionicons name="people-outline" size={20} color={colors.brand[900]} />
          </TouchableOpacity>
        </View>

        {/* ── Hero Section ───────────────────────────────────────────────── */}
        <View style={styles.heroSection}>
          <Text style={styles.heroTitle}>Your trusted{'\n'}circle.</Text>
          <Text style={styles.heroSubtitle}>
            A familiar person, there when you need them.
          </Text>
        </View>

        {/* ── Loading ───────────────────────────────────────────────────────  */}
        {isLoading && (
          <View style={styles.centerState}>
            <ActivityIndicator color={colors.brand[600]} size="large" />
            <Text style={styles.centerStateText}>Loading your circle…</Text>
          </View>
        )}

        {/* ── Error ─────────────────────────────────────────────────────────  */}
        {isError && (
          <TouchableOpacity style={styles.errorBanner} onPress={() => refetch()} disabled={isFetching} accessibilityRole="button" accessibilityState={{ disabled: isFetching, busy: isFetching }}>
            {isFetching ? <ButtonSpinner color={colors.surface.dangerText} /> : <Ionicons name="alert-circle-outline" size={18} color={colors.surface.dangerText} />}
            <Text style={styles.errorText}>Could not load contacts. Tap to retry.</Text>
          </TouchableOpacity>
        )}

        {/* ── Circle members ────────────────────────────────────────────────  */}
        {!isLoading && !isError && (caregivers?.length ?? 0) > 0 && (
          <View style={styles.memberList}>
            {caregivers!.map((caregiver, i) => {
              const ls = getLinkStatus(caregiver);
              const av = avatarColors(i);
              const relationship = caregiver.relationship ?? 'Caregiver';
              const acceptedDate = caregiver.accepted_at
                ? new Date(caregiver.accepted_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
                : null;
              if (caregiver.status !== 'pending') {
                const isRemoving = revokeMutation.isPending && revokeMutation.variables === caregiver.id;

                return (
                  <View key={caregiver.id} style={[styles.memberCard, styles.caregiverCard]}>
                    <View style={styles.caregiverHeader}>
                      <View style={[styles.avatar, styles.caregiverAvatar, { backgroundColor: av.bg }]}>
                        <Text style={[styles.caregiverInitial, { color: av.text }]}>{avatarInitial(caregiver.name)}</Text>
                        {ls.linked && <View style={styles.linkedDot} aria-hidden />}
                      </View>
                      <View style={styles.memberInfo}>
                        <Text style={[styles.memberName, styles.caregiverName]} numberOfLines={2}>{caregiver.name}</Text>
                        <View style={styles.relationshipChip}>
                          <Text style={styles.relationshipText}>{relationship}</Text>
                        </View>
                      </View>
                      <TouchableOpacity
                        style={styles.caregiverMenuButton}
                        activeOpacity={0.75}
                        accessibilityRole="button"
                        accessibilityLabel={`Actions for ${caregiver.name}`}
                        accessibilityState={{
                          expanded: caregiverAction?.type === 'menu' && caregiverAction.caregiverId === caregiver.id,
                          disabled: revokeMutation.isPending,
                          busy: isRemoving,
                        }}
                        disabled={revokeMutation.isPending}
                        onPress={() => setCaregiverAction({ caregiverId: caregiver.id, type: 'menu' })}
                      >
                        {isRemoving ? (
                          <ButtonSpinner color={colors.brand[700]} />
                        ) : (
                          <Ionicons name="ellipsis-horizontal" size={18} color={colors.grey[600]} aria-hidden />
                        )}
                      </TouchableOpacity>
                    </View>
                    <View style={styles.caregiverFooter}>
                      <View style={styles.caregiverStatus}>
                        <Ionicons name={ls.icon} size={14} color={ls.text} aria-hidden />
                        <Text style={[styles.caregiverStatusText, { color: ls.text }]}>{ls.label}</Text>
                      </View>
                      {acceptedDate && <Text style={styles.caregiverLinkedDate}>Linked {acceptedDate}</Text>}
                    </View>
                  </View>
                );
              }

              const selfInvite = isOwnEmail(caregiver.email, user?.email);
              const inviteTiming = selfInvite
                ? 'This invitation uses your own email. Cancel it and invite someone else.'
                : getInviteTiming(caregiver.last_invite_sent_at, caregiver.invite_expires_at);
              const resendCooldownSeconds = getResendCooldownSeconds(
                caregiver.last_invite_sent_at,
                currentTime,
              );
              const isResending = resendMutation.isPending && resendMutation.variables === caregiver.id;
              const isCancelling = cancelMutation.isPending && cancelMutation.variables === caregiver.id;
              const isCoolingDown = resendCooldownSeconds > 0;

              return (
                <View key={caregiver.id} style={styles.memberCard}>
                  <View style={styles.memberRow}>
                    <View style={[styles.avatar, { backgroundColor: av.bg }]}>
                      <Text style={[styles.avatarText, { color: av.text }]}>
                        {avatarInitial(caregiver.name)}
                      </Text>
                    </View>

                    {/* Info */}
                    <View style={styles.memberInfo}>
                      <Text
                        style={styles.memberName}
                        numberOfLines={2}
                        ellipsizeMode="tail"
                      >
                        {caregiver.name}
                      </Text>
                      <Text style={styles.memberRelation}>
                        {relationship}
                      </Text>
                      {/* Show linkage date if they have accepted */}
                      {acceptedDate && (
                        <Text style={styles.linkedDate}>Linked {acceptedDate}</Text>
                      )}
                    </View>

                    {/* Link status badge */}
                    <View style={[styles.statusBadge, { backgroundColor: ls.bg }]}>
                      <Ionicons name={ls.icon} size={11} color={ls.text} />
                      <Text style={[styles.statusText, { color: ls.text }]}>{ls.label}</Text>
                    </View>
                  </View>

                  <View style={styles.inviteFooter}>
                    {inviteTiming && <Text style={styles.inviteTiming}>{inviteTiming}</Text>}
                    <View style={styles.inviteActions}>
                      {!selfInvite && <TouchableOpacity
                        style={[
                          styles.inviteAction,
                          styles.resendInviteAction,
                          (isResending || isCoolingDown || isCancelling) && styles.inviteActionDisabled,
                        ]}
                        activeOpacity={0.75}
                        accessibilityRole="button"
                        accessibilityLabel={isCoolingDown
                          ? `Resend invitation to ${caregiver.name} available in ${resendCooldownSeconds} seconds`
                          : `Resend invitation to ${caregiver.name}`}
                        accessibilityHint="Resending replaces the previous invitation code."
                        accessibilityState={{ disabled: isResending || isCoolingDown || isCancelling, busy: isResending }}
                        disabled={isResending || isCoolingDown || isCancelling}
                        onPress={() => {
                          resendMutation.mutate(caregiver.id, {
                            onSuccess: () => {
                              Alert.alert(
                                'Invitation Resent',
                                `A new invitation code has been sent to ${caregiver.email}. The previous code no longer works. This code is valid for 72 hours.`,
                              );
                            },
                            onError: (err) => {
                              Alert.alert('Could Not Resend Invite', err.message);
                            },
                          });
                        }}
                      >
                        {isResending ? (
                          <ButtonSpinner color={colors.brand[700]} />
                        ) : (
                          <Text style={styles.inviteActionText}>
                            {isCoolingDown ? `Resend in ${resendCooldownSeconds}s` : 'Resend invite'}
                          </Text>
                        )}
                      </TouchableOpacity>}
                      <TouchableOpacity
                        style={[styles.inviteAction, isCancelling && styles.inviteActionDisabled]}
                        accessibilityRole="button"
                        accessibilityLabel={`Cancel invitation to ${caregiver.name}`}
                        accessibilityState={{ disabled: isCancelling || isResending, busy: isCancelling }}
                        disabled={isCancelling || isResending}
                        onPress={() => Alert.alert(
                          'Cancel invitation?',
                          `Cancel the invitation to ${caregiver.name}? Their current code will stop working.`,
                          [
                            { text: 'Keep invitation', style: 'cancel' },
                            { text: 'Cancel invitation', style: 'destructive', onPress: () => {
                              cancelMutation.mutate(caregiver.id, {
                                onError: (err) => Alert.alert('Could not cancel invitation', err.message),
                              });
                            } },
                          ],
                        )}
                      >
                        {isCancelling ? <ButtonSpinner color={colors.surface.dangerText} /> : (
                          <Text style={[styles.inviteActionText, styles.cancelInviteText]}>Cancel invite</Text>
                        )}
                      </TouchableOpacity>
                    </View>
                  </View>
                </View>
              );
            })}
          </View>
        )}

        {/* ── Empty state ───────────────────────────────────────────────────  */}
        {!isLoading && !isError && (caregivers?.length ?? 0) === 0 && (
          <View style={styles.emptyState}>
            <Text style={styles.emptyIcon}>👥</Text>
            <Text style={styles.emptyTitle}>No caregivers yet</Text>
            <Text style={styles.emptySubtitle}>
              Add a trusted person to your circle. They&apos;ll only be contacted if you stop checking in.
            </Text>
          </View>
        )}

        {/* ── Invite someone ────────────────────────────────────────────────  */}
        {countKnown && <Text style={styles.usageText}>
          {caregiverCount} of {ACCOUNT_LIMITS.caregivers} caregivers
        </Text>}
        <Text style={styles.allowanceText}>You can add up to {ACCOUNT_LIMITS.caregivers} caregivers.</Text>
        {atCapacity && <Text style={styles.limitText}>
          You&apos;ve reached the limit of {ACCOUNT_LIMITS.caregivers} caregivers.
        </Text>}
        <TouchableOpacity
          style={[styles.inviteBtn, (!countKnown || isFetching || atCapacity) && styles.inviteBtnDisabled]}
          activeOpacity={0.85}
          accessibilityLabel="Invite someone to your circle"
          accessibilityRole="button"
          accessibilityState={{ disabled: !countKnown || isFetching || atCapacity }}
          disabled={!countKnown || isFetching || atCapacity}
          onPress={() => router.push('/invite-caregiver')}
        >
          <Ionicons name="add" size={20} color={colors.brand[800]} />
          <Text style={styles.inviteBtnText}>Invite someone</Text>
        </TouchableOpacity>

        {/* ── Welfare check ──────────────────────────────────────────────── */}
        <View style={styles.welfareNoticeBlock}>
          <View style={styles.welfareCard}>
            <Ionicons name="heart-outline" size={20} color={colors.brand[600]} style={styles.welfareIcon} />
            <Text style={styles.welfareCardText}>
              {CIRCLE_NOTICE}
            </Text>
          </View>
        </View>
      </ScrollView>
      {actionCaregiver && (
        <Modal transparent animationType="fade" visible statusBarTranslucent onRequestClose={closeCaregiverAction}>
          {removingCaregiver ? (
            <View style={styles.modalBackdrop}>
              <View style={styles.modalCard} accessibilityViewIsModal>
                <Text style={styles.modalTitle}>Remove {removingCaregiver.name}?</Text>
                <Text style={styles.modalCopy}>
                  {isLastAcceptedCaregiver
                    ? 'Removing your last connected caregiver pauses secret-message delivery. It can resume after a replacement accepts and gets a welfare check.'
                    : 'This caregiver will lose access to your check-ins and future welfare requests. If they are your last connected caregiver, secret-message delivery will pause.'}
                  {' Removing a caregiver also resets your current safety cycle.'}
                </Text>
                {isLastAcceptedCaregiver && (!atCapacity || hasPendingInvite) && (
                  <Button
                    label={hasPendingInvite ? 'View pending invitation' : 'Invite a replacement'}
                    disabled={revokeMutation.isPending}
                    onPress={() => {
                      closeCaregiverAction();
                      if (hasPendingInvite) circleScroll.current?.scrollToEnd();
                      else router.push('/invite-caregiver');
                    }}
                  />
                )}
                <Button
                  label="Remove caregiver"
                  variant="danger"
                  loading={revokeMutation.isPending}
                  onPress={() => {
                    if (revokeMutation.isPending) return;
                    revokeMutation.mutate(removingCaregiver.id, {
                      onSuccess: () => setCaregiverAction(null),
                      onError: error => Alert.alert('Could not remove caregiver', error.message),
                    });
                  }}
                />
                <Button label="Keep caregiver" variant="ghost" onPress={closeCaregiverAction} disabled={revokeMutation.isPending} />
              </View>
            </View>
          ) : (
            <View style={bottomSheetLayout.backdrop}>
              <Pressable style={StyleSheet.absoluteFill} onPress={closeCaregiverAction} accessible={false} />
              <BottomSheetPanel
                title={actionCaregiver.name}
                icon="person-outline"
                onClose={closeCaregiverAction}
              >
                <View style={bottomSheetLayout.actions}>
                  <Button
                    label="Remove caregiver"
                    variant="danger"
                    leftIcon={<Ionicons name="trash-outline" size={18} color={colors.danger} aria-hidden />}
                    onPress={() => setCaregiverAction({ caregiverId: actionCaregiver.id, type: 'confirm' })}
                  />
                  <Button label="Cancel" variant="ghost" onPress={closeCaregiverAction} />
                </View>
              </BottomSheetPanel>
            </View>
          )}
        </Modal>
      )}
    </SafeAreaView>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
  modalBackdrop: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.4)',
    padding: spacing[5],
  },
  modalCard: {
    width: '100%',
    maxWidth: 420,
    borderRadius: radii.xl,
    backgroundColor: colors.white,
    padding: spacing[5],
    gap: spacing[3],
  },
  modalTitle: { fontSize: fontSizes.lg, fontWeight: fontWeights.bold, color: colors.brand[900] },
  modalCopy: { fontSize: fontSizes.sm, color: colors.grey[700], lineHeight: 21 },
  safe: { flex: 1, backgroundColor: colors.sky.bg },

  // Scroll
  scrollContent: {
    paddingHorizontal: spacing[5],
    paddingTop: spacing[2],
    paddingBottom: spacing[10],
    gap: spacing[5],
  },

  // Top Bar
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: spacing[2],
    paddingBottom: spacing[1],
  },
  tagBadge: {
    paddingHorizontal: spacing[4],
    paddingVertical: 7,
    borderRadius: radii.full,
    backgroundColor: colors.white,
    borderWidth: 1.5,
    borderColor: colors.brand[200],
    alignSelf: 'flex-start',
  },
  tagBadgeText: {
    fontSize: 11,
    fontWeight: fontWeights.extrabold,
    color: colors.brand[800],
    letterSpacing: 1.4,
    textTransform: 'uppercase',
  },
  circleBtn: {
    width: 44,
    height: 44,
    borderRadius: radii.full,
    backgroundColor: colors.white,
    borderWidth: 1.5,
    borderColor: colors.brand[200],
    alignItems: 'center',
    justifyContent: 'center',
    ...shadows.subtle,
  },

  // Hero Section
  heroSection: {
    gap: spacing[2],
    paddingTop: spacing[1],
  },
  heroTitle: {
    fontSize: 34,
    fontWeight: fontWeights.extrabold,
    color: colors.brand[900],
    letterSpacing: -0.6,
    lineHeight: 40,
  },
  heroSubtitle: {
    fontSize: fontSizes.md,
    color: colors.grey[600],
    lineHeight: 22,
    fontWeight: fontWeights.regular,
  },

  // Loading / Error
  centerState: { alignItems: 'center', gap: spacing[3], paddingVertical: spacing[6] },
  centerStateText: { fontSize: fontSizes.sm, color: colors.grey[400] },
  errorBanner: {
    flexDirection: 'row', alignItems: 'center', gap: spacing[2],
    backgroundColor: colors.surface.dangerSubtle, borderRadius: radii.lg,
    padding: spacing[4], borderWidth: 1, borderColor: colors.surface.dangerBorderSubtle,
  },
  errorText: { flex: 1, color: colors.surface.dangerText, fontSize: fontSizes.sm },

  // Empty state
  emptyState: { alignItems: 'center', gap: spacing[3], paddingVertical: spacing[6] },
  emptyIcon: { fontSize: 48 },
  emptyTitle: { fontSize: fontSizes.xl, fontWeight: fontWeights.bold, color: colors.brand[900] },
  emptySubtitle: {
    fontSize: fontSizes.md, color: colors.grey[500],
    textAlign: 'center', lineHeight: fontSizes.md * 1.5,
  },

  // Members
  memberList: { gap: spacing[3] },
  memberCard: {
    gap: spacing[3],
    backgroundColor: colors.white,
    borderRadius: radii.xl,
    padding: spacing[5],
    ...shadows.card,
  },
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[4],
  },
  caregiverCard: { borderRadius: radii['2xl'], gap: spacing[4] },
  caregiverHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
  },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: radii.lg,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  avatarText: {
    fontSize: fontSizes.xl,
    fontWeight: fontWeights.bold,
  },
  caregiverAvatar: { width: 64, height: 64, borderRadius: radii.xl },
  caregiverInitial: { fontSize: fontSizes['2xl'], fontWeight: fontWeights.extrabold },
  linkedDot: {
    position: 'absolute',
    end: -2,
    bottom: -2,
    width: 18,
    height: 18,
    borderWidth: 2,
    borderColor: colors.white,
    borderRadius: radii.full,
    backgroundColor: colors.surface.caregiverText,
  },
  memberInfo: { flex: 1, minWidth: 0, gap: 4 },
  memberName: {
    fontSize: fontSizes.md,
    fontWeight: fontWeights.bold,
    color: colors.brand[900],
  },
  memberRelation: {
    fontSize: fontSizes.sm,
    color: colors.grey[500],
  },
  caregiverName: { fontSize: fontSizes.lg },
  relationshipChip: {
    alignSelf: 'flex-start',
    maxWidth: '100%',
    borderRadius: radii.full,
    backgroundColor: colors.brand[100],
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[1],
  },
  relationshipText: {
    color: colors.brand[800],
    fontSize: fontSizes.sm,
    fontWeight: fontWeights.bold,
  },
  caregiverMenuButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.full,
    backgroundColor: colors.grey[100],
  },
  inviteTiming: {
    fontSize: fontSizes.xs,
    color: colors.grey[400],
  },
  linkedDate: {
    fontSize: fontSizes.xs,
    color: colors.grey[400],
  },
  inviteFooter: { gap: spacing[2] },
  inviteActions: { flexDirection: 'row', gap: spacing[3] },
  inviteAction: {
    flex: 1,
    minWidth: 0,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing[2],
    paddingVertical: spacing[2],
    borderRadius: radii.full,
  },
  resendInviteAction: { borderWidth: 1, borderColor: colors.brand[200] },
  inviteActionDisabled: { opacity: 0.6 },
  inviteActionText: {
    textAlign: 'center',
    fontSize: fontSizes.sm,
    fontWeight: fontWeights.bold,
    color: colors.brand[700],
  },
  cancelInviteText: { color: colors.surface.dangerText },
  caregiverFooter: {
    borderTopWidth: 1,
    borderTopColor: colors.grey[200],
    paddingTop: spacing[4],
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: spacing[2],
  },
  caregiverStatus: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[2],
    flexShrink: 1,
  },
  caregiverStatusText: {
    fontSize: fontSizes.sm,
    fontWeight: fontWeights.bold,
    flexShrink: 1,
  },
  caregiverLinkedDate: {
    marginStart: 'auto',
    flexShrink: 1,
    color: colors.grey[600],
    fontSize: fontSizes.sm,
    fontWeight: fontWeights.medium,
  },
  statusBadge: {
    borderRadius: radii.full,
    paddingHorizontal: spacing[2],
    paddingVertical: 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
  },
  statusText: {
    fontSize: 10,
    fontWeight: fontWeights.bold,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },

  // Invite button
  inviteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing[2],
    backgroundColor: colors.white,
    borderRadius: radii.xl,
    borderWidth: 1.5,
    borderColor: colors.grey[200],
    paddingVertical: spacing[5],
    ...shadows.subtle,
  },
  inviteBtnDisabled: { opacity: 0.5 },
  inviteBtnText: {
    fontSize: fontSizes.md,
    fontWeight: fontWeights.bold,
    color: colors.brand[800],
  },
  usageText: { fontSize: fontSizes.sm, fontWeight: fontWeights.bold, color: colors.brand[700] },
  allowanceText: { fontSize: fontSizes.sm, color: colors.grey[500] },
  limitText: { fontSize: fontSizes.sm, color: colors.surface.dangerText, lineHeight: 20 },

  // Welfare notice & Tier info
  welfareNoticeBlock: {
    gap: spacing[2],
  },
  welfareCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing[3],
    backgroundColor: colors.white,
    borderRadius: radii.xl,
    padding: spacing[4],
    borderWidth: 1,
    borderColor: colors.brand[100],
    ...shadows.subtle,
  },
  welfareIcon: {
    marginTop: 2,
  },
  welfareCardText: {
    flex: 1,
    fontSize: fontSizes.sm,
    color: colors.brand[900],
    lineHeight: 20,
    fontWeight: fontWeights.medium,
  },
});
