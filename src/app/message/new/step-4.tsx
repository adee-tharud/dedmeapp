import React, { useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
} from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Button } from '@/components/ui/Button';
import { BackButton } from '@/components/common';
import { useDraftStore } from '@/features/messages';
import { useSaveAndActivateMessage } from '@/features/messages/useSaveAndActivateMessage';
import { canActivateMessage, useMessageReadiness } from '@/features/messages/message-readiness';
import { MessageReadinessNotice } from '@/components/messages/MessageReadinessNotice';
import { messageTimingDescription, messageTimingLabel } from '@/features/messages/messages.timing';
import { useAuth } from '@/features/auth/AuthContext';
import { ACCOUNT_LIMITS, AccountLimitError } from '@/features/limits/account-limits';
import { colors, fontSizes, fontWeights, radii, spacing } from '@/theme/tokens';

function ReviewRow({
  sectionLabel,
  value,
  subValue,
  onEdit,
  disabled,
}: {
  sectionLabel: string;
  value: string;
  subValue?: string;
  onEdit: () => void;
  disabled: boolean;
}) {
  return (
    <View style={styles.reviewCard}>
      <View style={styles.reviewHeader}>
        <Text style={styles.reviewLabel}>{sectionLabel}</Text>
        {!disabled && (
          <TouchableOpacity onPress={onEdit} accessibilityLabel={`Edit ${sectionLabel}`} accessibilityRole="button">
            <Text style={styles.editText}>Edit</Text>
          </TouchableOpacity>
        )}
      </View>
      <Text style={styles.reviewValue}>{value}</Text>
      {subValue ? <Text style={styles.reviewSubValue}>{subValue}</Text> : null}
    </View>
  );
}

export default function Step4Screen() {
  const { recipientName, recipientEmail, recipientPhone, body, timing, confirmed, setConfirmed, reset } = useDraftStore();
  const { user } = useAuth();

  const userId = user?.id ?? '';
  const readiness = useMessageReadiness(userId);
  const canActivate = !readiness.isError && canActivateMessage(readiness.data);
  const saveAndActivate = useSaveAndActivateMessage(userId);
  const submissionInFlight = useRef(false);
  const saving = saveAndActivate.isPending;
  const activating = saving && saveAndActivate.variables?.activate === true;
  const savingDraft = saving && saveAndActivate.variables?.activate === false;
  const editingLocked = saving || !!saveAndActivate.savedMessageId;
  const progressLabel = saveAndActivate.stage === 'saving'
    ? 'Encrypting and saving…'
    : saveAndActivate.stage === 'activating'
      ? 'Activating your message…'
      : 'Confirming activation…';

  const delayHours = timing === 'longer_wait' ? 48 : 0;
  const timingLabel = messageTimingLabel(delayHours);

  const bodyPreview =
    body.length > 60 ? `"${body.slice(0, 60)}…"` : `"${body}"`;

  const handleSave = async (activate: boolean) => {
    if (!user || (activate && (!confirmed || !canActivate)) || submissionInFlight.current) return;
    submissionInFlight.current = true;
    const generation = useDraftStore.getState().generation;
    try {
      const message = await saveAndActivate.mutateAsync({
        activate,
        recipientName,
        recipientEmail,
        recipientPhone: recipientPhone || undefined,
        body,
        timingType:     timing,
      });
      if (useDraftStore.getState().ownerId !== user.id || useDraftStore.getState().generation !== generation) return;
      reset(); // Clear only the submitting account's composer.
      if (activate) {
        router.replace('/message/new/step-5');
      } else {
        router.replace({ pathname: '/message/[id]', params: { id: message.id } });
      }
    } catch {
      if (activate) void readiness.refetch();
    } finally {
      submissionInFlight.current = false;
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      {/* ── Header ────────────────────────────────────────────────────────── */}
      <View style={styles.header}>
        <BackButton onPress={() => router.back()} />
        <Text style={styles.headerTitle}>New secret message</Text>
        <View style={{ width: 72 }} />
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.title}>Review carefully</Text>
        <Text style={styles.allowance}>You can store up to {ACCOUNT_LIMITS.secretMessages} secret messages.</Text>

        {/* ── Review cards ──────────────────────────────────────────────────  */}
        <View style={styles.reviewList}>
          <ReviewRow
            sectionLabel="RECIPIENT"
            value={recipientName}
            subValue={recipientEmail}
            onEdit={() => router.push('/message/new/step-1')}
            disabled={editingLocked}
          />
          <ReviewRow
            sectionLabel="MESSAGE"
            value={bodyPreview}
            onEdit={() => router.push('/message/new/step-2')}
            disabled={editingLocked}
          />
          <ReviewRow
            sectionLabel="SEND TIMING"
            value={timingLabel}
            subValue={messageTimingDescription(delayHours)}
            onEdit={() => router.push('/message/new/step-3')}
            disabled={editingLocked}
          />
        </View>

        <MessageReadinessNotice readiness={readiness.data} mode="activation" />
        {readiness.isPending && <Text style={styles.savingText}>Checking activation requirements…</Text>}
        {readiness.isError && (
          <Button label="Retry checking activation requirements" variant="outline" onPress={() => { void readiness.refetch(); }} loading={readiness.isFetching} />
        )}

        {canActivate && <TouchableOpacity
          style={styles.checkboxRow}
          onPress={() => setConfirmed(!confirmed)}
          disabled={saveAndActivate.isPending}
          activeOpacity={0.8}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: confirmed, disabled: saveAndActivate.isPending }}
          accessibilityLabel="I understand this message cannot be recalled once sent"
        >
          <View style={[styles.checkbox, confirmed && styles.checkboxChecked,]}>
            {confirmed && <Ionicons name="checkmark" size={14} color={colors.white} />}
          </View>
          <Text style={styles.checkboxText}>
            I understand that once this message is sent,{' '}
            <Text style={styles.checkboxBold}>it can&apos;t be recalled.</Text>
          </Text>
        </TouchableOpacity>}

        {/* ── Error banner ──────────────────────────────────────────────────  */}
        {saveAndActivate.isError ? (
          <View style={styles.errorBanner} accessibilityLiveRegion="polite">
            <Ionicons name="alert-circle-outline" size={16} color={colors.surface.dangerText} />
            <Text style={styles.errorText}>
              {saveAndActivate.savedMessageId
                ? 'Your message was saved, but activation could not be confirmed. Retry activation or open the saved message to check its status.'
                : saveAndActivate.error instanceof AccountLimitError
                  ? saveAndActivate.error.message
                  : 'Could not save your message. Your words are still here; please try again.'}
            </Text>
          </View>
        ) : null}

        {saveAndActivate.isError && saveAndActivate.savedMessageId && (
          <Button
            label="Open saved message"
            variant="outline"
            onPress={() => router.replace({
              pathname: '/message/[id]',
              params: { id: saveAndActivate.savedMessageId! },
            })}
          />
        )}

        <View style={styles.spacer} />

        {/* ── Activate button ───────────────────────────────────────────────  */}
        {(canActivate || activating) && (
          <Button
            label={saveAndActivate.savedMessageId ? 'Retry activation' : 'Save and activate'}
            onPress={() => { void handleSave(true); }}
            loading={activating}
            disabled={saving || !confirmed || !user}
            style={[styles.activateBtn, !confirmed && styles.activateBtnDisabled]}
          />
        )}
        {(!saveAndActivate.savedMessageId || savingDraft) && (
          <Button
            label="Save draft"
            onPress={() => { void handleSave(false); }}
            variant={canActivate || activating ? 'outline' : 'primary'}
            loading={savingDraft}
            disabled={saving || !user}
          />
        )}
        {saving && <Text style={styles.progressText} accessibilityLiveRegion="polite">{progressLabel}</Text>}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.sky.bg },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: spacing[5], paddingTop: spacing[3], paddingBottom: spacing[2],
  },
  headerTitle: { fontSize: fontSizes.md, fontWeight: fontWeights.bold, color: colors.brand[900] },
  scroll: { flex: 1 },
  scrollContent: { paddingHorizontal: spacing[6], paddingTop: spacing[4], paddingBottom: spacing[6], gap: spacing[4], flexGrow: 1 },
  title: { fontSize: fontSizes['3xl'], fontWeight: fontWeights.extrabold, color: colors.brand[900], letterSpacing: -0.6 },
  allowance: { fontSize: fontSizes.sm, color: colors.grey[600] },

  reviewList: { gap: spacing[3] },
  reviewCard: {
    backgroundColor: colors.white, borderRadius: radii.xl,
    borderWidth: 1.5, borderColor: colors.grey[200], padding: spacing[5], gap: spacing[1],
  },
  reviewHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  reviewLabel: { fontSize: 11, fontWeight: fontWeights.bold, color: colors.grey[400], letterSpacing: 0.6 },
  editText: { fontSize: fontSizes.sm, fontWeight: fontWeights.bold, color: colors.brand[600] },
  reviewValue: { fontSize: fontSizes.md, fontWeight: fontWeights.bold, color: colors.brand[900] },
  reviewSubValue: { fontSize: fontSizes.sm, color: colors.grey[500] },

  // Checkbox
  checkboxRow: {
    flexDirection: 'row', alignItems: 'flex-start', gap: spacing[4],
    backgroundColor: colors.white, borderRadius: radii.xl,
    borderWidth: 1.5, borderColor: colors.grey[200], padding: spacing[5],
  },
  checkbox: {
    width: 22, height: 22, borderRadius: 6, borderWidth: 2,
    borderColor: colors.grey[300], alignItems: 'center', justifyContent: 'center', flexShrink: 0, marginTop: 1,
  },
  checkboxChecked: { backgroundColor: colors.brand[600], borderColor: colors.brand[600] },
  checkboxText: { flex: 1, fontSize: fontSizes.sm, color: colors.grey[600], lineHeight: fontSizes.sm * 1.55 },
  checkboxBold: { fontWeight: fontWeights.bold, color: colors.brand[900] },

  spacer: { flex: 1, minHeight: spacing[6] },
  activateBtn: { borderRadius: radii.full },
  activateBtnDisabled: { opacity: 0.45 },
  errorBanner: {
    flexDirection: 'row', alignItems: 'center', gap: spacing[2],
    backgroundColor: colors.surface.dangerSubtle, borderRadius: radii.lg,
    padding: spacing[3], borderWidth: 1, borderColor: colors.surface.dangerBorderSubtle,
  },
  errorText: { flex: 1, color: colors.surface.dangerText, fontSize: fontSizes.sm },
  progressText: { textAlign: 'center', color: colors.brand[700], fontSize: fontSizes.sm },
  savingText: { color: colors.brand[700], fontWeight: fontWeights.medium, fontSize: fontSizes.md },
});
