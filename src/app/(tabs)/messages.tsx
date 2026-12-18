/**
 * Secret Messages list screen.
 *
 * Security Guide §5: no Supabase calls inline — all through hook layer.
 * Security Guide §6: data fetching via useMessages hook; userId from auth context.
 *
 * Message bodies are decrypted client-side; what you see here is plaintext
 * only after the crypto layer has verified the authentication tag.
 */
import React from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { ButtonSpinner } from '@/components/ui/ButtonSpinner';
import { colors, fontSizes, fontWeights, radii, spacing, shadows } from '@/theme/tokens';
import { useAuth } from '@/features/auth/AuthContext';
import { useMessages, useMessageCount } from '@/features/messages';
import type { DecryptedMessage } from '@/features/messages';
import { ACCOUNT_LIMITS } from '@/features/limits/account-limits';
import { formatRelativeDate, bodyPreview, avatarInitial } from '@/utils';
import { useMessageReadiness, canActivateMessage } from '@/features/messages/message-readiness';
import { MessageReadinessNotice } from '@/components/messages/MessageReadinessNotice';

// ── Helpers ───────────────────────────────────────────────────────────────────

const STATUS_STYLES: Record<
  'draft' | 'active' | 'sending' | 'sent',
  { bg: string; text: string; label: string }
> = {
  active: { bg: colors.surface.success, text: colors.surface.successDark, label: 'ACTIVE' },
  draft:  { bg: colors.surface.draft, text: colors.surface.draftText, label: 'DRAFT' },
  sending: { bg: colors.surface.info, text: colors.surface.infoText, label: 'SENDING' },
  sent:   { bg: colors.surface.info, text: colors.surface.infoText, label: 'SENT' },
};

const avatarSize = 52;

function avatarColors(index: number): { bg: string; text: string } {
  const palette = [
    colors.avatar.blue,
    colors.avatar.orange,
    colors.avatar.purple,
    colors.avatar.green,
    colors.avatar.coral,
  ];
  return palette[index % palette.length];
}

// ── Component ─────────────────────────────────────────────────────────────────

export default function MessagesScreen() {
  const { user } = useAuth();
  const userId = user?.id ?? '';

  // ✅ Uses useMessages hook — no raw service call in the screen
  const { data: messages, isLoading, isFetching, isError, refetch } = useMessages(userId);
  const readiness = useMessageReadiness(userId);
  const deliveryPaused = !!readiness.data && !canActivateMessage(readiness.data);
  const hasPausedMessages = deliveryPaused && !!messages?.some(message => message.status === 'active');
  const messageCount = useMessageCount(userId);
  const countKnown = !!user && messageCount.data !== undefined && !messageCount.isError;
  const atCapacity = countKnown && messageCount.data >= ACCOUNT_LIMITS.secretMessages;
  const canCreate = countKnown && !messageCount.isFetching && !atCapacity && !isLoading && !isError;

  const handleSecurityInfo = () => {
    Alert.alert(
      'Message privacy',
      'Your messages are encrypted before storage. If an authorized release is triggered, the delivery service decrypts and sends them to the recipients you chose.',
      [{ text: 'OK' }],
    );
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* ── Top Bar: Tag Badge & Lock Button ────────────────────────────── */}
        <View style={styles.topBar}>
          <View style={styles.tagBadge}>
            <Text style={styles.tagBadgeText}>FOR WHAT MATTERS</Text>
          </View>

          <TouchableOpacity
            style={styles.lockBtn}
            onPress={handleSecurityInfo}
            activeOpacity={0.8}
            accessibilityLabel="Message privacy information"
            accessibilityRole="button"
          >
            <Ionicons name="lock-closed-outline" size={20} color={colors.brand[900]} />
          </TouchableOpacity>
        </View>

        {/* ── Hero Section ───────────────────────────────────────────────── */}
        <View style={styles.heroSection}>
          <Text style={styles.heroTitle}>Words, kept{'\n'}for the right time.</Text>
          <Text style={styles.heroSubtitle}>
            Private messages and instructions for the people you choose.
          </Text>
        </View>

        <MessageReadinessNotice readiness={readiness.data} mode={hasPausedMessages ? 'paused' : 'caregiver'} />

        <View style={styles.allowanceBlock}>
          <Text style={styles.allowanceText}>You can store up to {ACCOUNT_LIMITS.secretMessages} secret messages.</Text>
          {messageCount.isFetching && !messageCount.isError && (
            <View style={styles.countLoading}>
              <ActivityIndicator size="small" color={colors.brand[600]} />
              <Text style={styles.allowanceText}>Checking available space…</Text>
            </View>
          )}
          {countKnown && <Text style={styles.usageText}>
            {messageCount.data} of {ACCOUNT_LIMITS.secretMessages} secret messages
          </Text>}
          {atCapacity && <Text style={styles.limitText}>
            You&apos;ve reached the limit of {ACCOUNT_LIMITS.secretMessages} secret messages.
          </Text>}
        </View>

        {messageCount.isError && (
          <TouchableOpacity style={styles.errorBanner} onPress={() => { void messageCount.refetch(); }} disabled={messageCount.isFetching} accessibilityRole="button" accessibilityLabel="Retry checking message allowance" accessibilityState={{ disabled: messageCount.isFetching, busy: messageCount.isFetching }}>
            {messageCount.isFetching ? <ButtonSpinner color={colors.surface.dangerText} /> : <Ionicons name="alert-circle-outline" size={18} color={colors.surface.dangerText} />}
            <Text style={styles.errorText}>Could not check message allowance. Tap to retry.</Text>
          </TouchableOpacity>
        )}

        {/* ── Loading ──────────────────────────────────────────────────────── */}
        {isLoading && (
          <View style={styles.centerState}>
            <ActivityIndicator color={colors.brand[600]} size="large" />
            <Text style={styles.centerStateText}>Decrypting your messages…</Text>
          </View>
        )}

        {/* ── Error ────────────────────────────────────────────────────────── */}
        {isError && (
          <TouchableOpacity style={styles.errorBanner} onPress={() => refetch()} disabled={isFetching} accessibilityRole="button" accessibilityState={{ disabled: isFetching, busy: isFetching }}>
            {isFetching ? <ButtonSpinner color={colors.surface.dangerText} /> : <Ionicons name="alert-circle-outline" size={18} color={colors.surface.dangerText} />}
            <Text style={styles.errorText}>Could not load messages. Tap to retry.</Text>
          </TouchableOpacity>
        )}

        {/* ── Empty state ───────────────────────────────────────────────────── */}
        {!isLoading && !isError && messages?.length === 0 && (
          <View style={styles.emptyState}>
            <Text style={styles.emptyIcon}>✉</Text>
            <Text style={styles.emptyTitle}>No messages yet</Text>
            <Text style={styles.emptySubtitle}>
              Write something to the people who matter. They&apos;ll only receive it if they need to.
            </Text>
            <TouchableOpacity
              style={[styles.emptyBtn, !canCreate && styles.createDisabled]}
              onPress={() => router.push('/message/new/vault-intro')}
              disabled={!canCreate}
              accessibilityRole="button"
              accessibilityState={{ disabled: !canCreate }}
            >
              <Text style={styles.emptyBtnText}>Write your first message</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* ── Message cards ─────────────────────────────────────────────────── */}
        {!isLoading && !isError && (messages?.length ?? 0) > 0 && (
          <View style={styles.cardList}>
            {(messages as DecryptedMessage[]).map((msg, i) => {
              const status = msg.status === 'active' && deliveryPaused ? 'paused' : msg.status;
              const s = status === 'paused'
                ? { bg: colors.surface.warningSubtle, text: colors.surface.warningDark, label: 'PAUSED' }
                : STATUS_STYLES[status];
              const av = avatarColors(i);
              return (
                <TouchableOpacity
                  key={msg.id}
                  style={styles.card}
                  activeOpacity={0.85}
                  accessibilityLabel={`Message for ${msg.recipient_name}, ${status}`}
                  accessibilityRole="button"
                  onPress={() => router.push({ pathname: '/message/[id]', params: { id: msg.id } })}
                >
                  {/* Avatar */}
                  <View style={[styles.avatar, { backgroundColor: av.bg }]}>
                    <Text style={[styles.avatarText, { color: av.text }]}>
                      {avatarInitial(msg.recipient_name)}
                    </Text>
                  </View>

                  {/* Content */}
                  <View style={styles.cardContent}>
                    <Text style={styles.recipientName}>For {msg.recipient_name}</Text>
                    <View style={[styles.badge, { backgroundColor: s.bg }]}>
                      <Text style={[styles.badgeText, { color: s.text }]}>{s.label}</Text>
                    </View>
                    <Text style={styles.preview} numberOfLines={1}>
                      {bodyPreview(msg.body)}
                    </Text>
                    <Text style={styles.updatedAt}>{formatRelativeDate(msg.updated_at)}</Text>
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        )}

        {/* ── Add another CTA ───────────────────────────────────────────────── */}
        {!isError && (messages?.length ?? 0) > 0 && (
          <View style={styles.ctaBanner}>
            <View style={styles.ctaText}>
              <Text style={styles.ctaTitle}>{atCapacity ? 'Your message space is full' : 'Want to leave another note?'}</Text>
              <Text style={styles.ctaSubtitle}>
                {atCapacity ? `You can store up to ${ACCOUNT_LIMITS.secretMessages} secret messages.` : 'Say what matters, in your own time.'}
              </Text>
            </View>
            <TouchableOpacity
              style={[styles.ctaBtn, !canCreate && styles.createDisabled]}
              onPress={() => router.push('/message/new/step-1')}
              activeOpacity={0.85}
              accessibilityLabel="Add a new message"
              accessibilityRole="button"
              accessibilityState={{ disabled: !canCreate }}
              disabled={!canCreate}
            >
              <Ionicons name="add" size={18} color={colors.brand[800]} />
              <Text style={styles.ctaBtnText}>Add</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* ── Encryption notice ─────────────────────────────────────────────── */}
        <View style={styles.encryptionNotice}>
          <Ionicons name="lock-closed-outline" size={13} color={colors.grey[400]} />
          <Text style={styles.encryptionText}>
            Messages are encrypted on your device before being stored. Even we can&apos;t read them.
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

// ── Styles ────────────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.sky.bg },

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
  lockBtn: {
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
  allowanceBlock: { gap: spacing[2] },
  countLoading: { flexDirection: 'row', alignItems: 'center', gap: spacing[2] },
  allowanceText: { fontSize: fontSizes.sm, color: colors.grey[600] },
  usageText: { fontSize: fontSizes.sm, fontWeight: fontWeights.bold, color: colors.brand[700] },
  limitText: { fontSize: fontSizes.sm, color: colors.surface.dangerText, lineHeight: 20 },

  // Loading / Error
  centerState: { alignItems: 'center', gap: spacing[3], paddingVertical: spacing[8] },
  centerStateText: { fontSize: fontSizes.sm, color: colors.grey[400] },
  errorBanner: {
    flexDirection: 'row', alignItems: 'center', gap: spacing[2],
    backgroundColor: colors.surface.dangerSubtle, borderRadius: radii.lg,
    padding: spacing[4], borderWidth: 1, borderColor: colors.surface.dangerBorderSubtle,
  },
  errorText: { flex: 1, color: colors.surface.dangerText, fontSize: fontSizes.sm },

  // Empty state
  emptyState: {
    alignItems: 'center', gap: spacing[4],
    paddingVertical: spacing[10],
  },
  emptyIcon: { fontSize: 48 },
  emptyTitle: {
    fontSize: fontSizes.xl, fontWeight: fontWeights.bold,
    color: colors.brand[900],
  },
  emptySubtitle: {
    fontSize: fontSizes.md, color: colors.grey[500],
    textAlign: 'center', lineHeight: fontSizes.md * 1.5,
    paddingHorizontal: spacing[4],
  },
  emptyBtn: {
    backgroundColor: colors.brand[700],
    borderRadius: radii.full,
    paddingHorizontal: spacing[6],
    paddingVertical: spacing[4],
    marginTop: spacing[2],
  },
  emptyBtnText: {
    color: colors.white, fontWeight: fontWeights.bold, fontSize: fontSizes.md,
  },
  createDisabled: { opacity: 0.5 },

  // Cards
  cardList: { gap: spacing[3] },
  card: {
    flexDirection: 'row', alignItems: 'center', gap: spacing[4],
    backgroundColor: colors.white, borderRadius: radii.xl, padding: spacing[5],
    ...shadows.card,
  },
  avatar: {
    width: avatarSize, height: avatarSize, borderRadius: radii.lg,
    alignItems: 'center', justifyContent: 'center', flexShrink: 0,
  },
  avatarText: { fontSize: fontSizes.xl, fontWeight: fontWeights.bold },
  cardContent: { flex: 1, gap: 4, paddingEnd: avatarSize + spacing[4] },
  recipientName: { textAlign: 'center', fontSize: fontSizes.lg, fontWeight: fontWeights.bold, color: colors.brand[900] },
  badge: { alignSelf: 'center', borderRadius: radii.full, paddingHorizontal: spacing[2], paddingVertical: 2 },
  badgeText: { fontSize: 10, fontWeight: fontWeights.bold, letterSpacing: 0.5 },
  preview: { textAlign: 'center', fontSize: fontSizes.sm, color: colors.grey[500] },
  updatedAt: { textAlign: 'center', fontSize: fontSizes.xs, color: colors.grey[400], marginTop: 2 },

  // CTA banner
  ctaBanner: {
    flexDirection: 'row', alignItems: 'center', gap: spacing[4],
    backgroundColor: colors.sky.circle1, borderRadius: radii.xl, padding: spacing[5],
  },
  ctaText: { flex: 1, gap: 4 },
  ctaTitle: { fontSize: fontSizes.md, fontWeight: fontWeights.bold, color: colors.brand[900] },
  ctaSubtitle: { fontSize: fontSizes.sm, color: colors.grey[500] },
  ctaBtn: {
    flexDirection: 'row', alignItems: 'center', gap: spacing[1],
    backgroundColor: colors.white, borderRadius: radii.xl,
    paddingHorizontal: spacing[4], paddingVertical: spacing[3],
    ...shadows.subtle,
  },
  ctaBtnText: { fontSize: fontSizes.md, fontWeight: fontWeights.bold, color: colors.brand[800] },

  // Encryption notice
  encryptionNotice: {
    flexDirection: 'row', alignItems: 'flex-start', gap: spacing[2],
    paddingHorizontal: spacing[2],
  },
  encryptionText: {
    flex: 1, fontSize: fontSizes.xs, color: colors.grey[400],
    lineHeight: fontSizes.xs * 1.5,
  },
});
