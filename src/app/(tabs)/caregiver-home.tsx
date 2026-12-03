/**
 * Caregiver Home — dashboard for users who are watching over someone.
 *
 * Shows every person the signed-in user is a caregiver for, along with
 * their latest check-in status.
 *
 * Includes a "+" button in the header that opens the Add Invite Code
 * bottom sheet modal — so a signed-in caregiver can redeem additional
 * invite tokens without going through the sign-up flow again.
 *
 * UI only — data is mocked for now. Functional wiring (useCaregiverWatch hook)
 * comes in the next phase.
 */
import React, { useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  RefreshControl,
  Modal,
  KeyboardAvoidingView,
  Platform,
  Animated,
  Pressable,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { colors, fontSizes, fontWeights, radii, spacing, shadows } from '@/theme/tokens';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { avatarInitial } from '@/utils';
import { useAuth } from '@/features/auth';
import { useCaregiverWatch, useAcceptCaregiverInvite } from '@/features/contacts';

const addAnotherIconSize = 54;

// ── Types ─────────────────────────────────────────────────────────────────────

interface WatchedPerson {
  id: string;
  name: string;
  relationship: string;
  lastCheckIn: string | null;
}

function avatarColors(index: number) {
  const palette = [
    colors.avatar.blue,
    colors.avatar.orange,
    colors.avatar.purple,
    colors.avatar.teal,
  ];
  return palette[index % palette.length];
}

// ── Add Invite Code Bottom Sheet ──────────────────────────────────────────────

// ── Sheet component (unchanged) ————————————————————————————————————————

function AddInviteSheet({
  visible,
  onClose,
  onSubmit,
  isPending,
  submitError,
}: {
  visible: boolean;
  onClose: () => void;
  onSubmit: (token: string) => void;
  isPending: boolean;
  submitError: string;
}) {
  const insets = useSafeAreaInsets();
  const [token, setToken]     = useState('');
  const [backdropOpacity]     = useState(() => new Animated.Value(0));

  // Animate backdrop when visible changes
  React.useEffect(() => {
    Animated.timing(backdropOpacity, {
      toValue: visible ? 1 : 0,
      duration: 220,
      useNativeDriver: true,
    }).start();
  }, [visible, backdropOpacity]);

  const trimmedToken = token.trim();
  const canSubmit    = trimmedToken.length === 36; // UUID length

  const handleClose = () => {
    setToken('');
    onClose();
  };

  const handleLink = () => {
    if (!canSubmit || isPending) return;
    onSubmit(trimmedToken);
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={handleClose}
      statusBarTranslucent
    >
      {/* ── Dimmed backdrop — tap to close ──────────────────────────────────── */}
      <Animated.View style={[styles.backdrop, { opacity: backdropOpacity }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={handleClose} />
      </Animated.View>

      {/* ── Sheet ───────────────────────────────────────────────────────────── */}
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.sheetKav}
        pointerEvents="box-none"
      >
        <View style={[styles.sheet, { paddingBottom: insets.bottom + spacing[4] }]}>
          {/* Handle */}
          <View style={styles.sheetHandle} />

          {/* Header row */}
          <View style={styles.sheetHeader}>
            <View style={styles.sheetIconWrap}>
              <Ionicons name="key-outline" size={22} color={colors.caregiver[700]} />
            </View>
            <View style={styles.sheetHeaderText}>
              <Text style={styles.sheetTitle}>Add a person to watch</Text>
              <Text style={styles.sheetSubtitle}>
                Enter the invite code from their email to link your account.
              </Text>
            </View>
            <TouchableOpacity
              style={styles.sheetCloseBtn}
              onPress={handleClose}
              accessibilityLabel="Close"
            >
              <Ionicons name="close" size={20} color={colors.grey[500]} />
            </TouchableOpacity>
          </View>

          {/* Divider */}
          <View style={styles.sheetDivider} />

          {/* Input group */}
          <View style={styles.sheetBody}>
            <Input
              label="Invite code"
              placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
              value={token}
              onChangeText={setToken}
              autoCapitalize="none"
              autoCorrect={false}
            />

            {/* Validation hint */}
            {trimmedToken.length > 0 && !canSubmit && (
              <View style={styles.hintBanner}>
                <Ionicons name="information-circle-outline" size={15} color={colors.surface.warningDark} />
                <Text style={styles.hintText}>
                  Code should be 36 characters. Check your email and try again.
                </Text>
              </View>
            )}

            {/* Link button */}
            <Button
              label={isPending ? 'Linking…' : 'Link account'}
              onPress={handleLink}
              disabled={!canSubmit || isPending}
              loading={isPending}
            />

            {/* Error banner */}
            {submitError !== '' && (
              <View style={styles.sheetErrorBanner}>
                <Ionicons name="alert-circle-outline" size={15} color={colors.surface.dangerText} />
                <Text style={styles.sheetErrorText}>{submitError}</Text>
              </View>
            )}

            {/* Info note */}
            <View style={styles.sheetInfoNote}>
              <Ionicons name="shield-checkmark-outline" size={14} color={colors.brand[500]} />
              <Text style={styles.sheetInfoText}>
                Each invite code is single-use. Once linked, the person will be
                notified that you joined their circle.
              </Text>
            </View>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

// ── Watched person card ───────────────────────────────────────────────────────

function WatchedCard({ person, index }: { person: WatchedPerson; index: number }) {
  const av = avatarColors(index);

  return (
    <View style={styles.card} accessibilityLabel={`${person.name}, ${person.relationship}`}>
      <View style={[styles.avatar, { backgroundColor: av.bg }]}>
        <Text style={[styles.avatarText, { color: av.text }]}>
          {avatarInitial(person.name)}
        </Text>
      </View>

      <View style={styles.cardContent}>
        <Text style={styles.personName}>{person.name}</Text>
        <Text style={styles.relationship}>{person.relationship}</Text>
        {person.lastCheckIn && (
          <Text style={styles.lastCheckIn}>Last check-in: {person.lastCheckIn}</Text>
        )}
      </View>
    </View>
  );
}

// ── Screen ────────────────────────────────────────────────────────────────────

export default function CaregiverHomeScreen() {
  const { user } = useAuth();
  const userId = user?.id ?? '';

  const {
    data: watchedList,
    isLoading,
    isError,
    refetch,
  } = useCaregiverWatch(userId);

  const { mutate: acceptInvite, isPending: acceptPending } = useAcceptCaregiverInvite(userId);

  const [refreshing, setRefreshing]     = useState(false);
  const [sheetVisible, setSheetVisible] = useState(false);
  const [sheetError, setSheetError]     = useState('');

  // Map WatchedPersonRow → WatchedPerson (UI shape)
  const watched: WatchedPerson[] = (watchedList ?? []).map(row => {
    const lastAt = row.lastCheckInAt;
    // Display the monitored person's name:
    // 1. Monitored person's profile name if available (e.g. "Alice")
    // 2. Or their relationship e.g. "Mother" / "Partner" (if not 'Other')
    // 3. Fallback to "Monitored person"
    // Never show the caregiver's own name (row.caregiver.name)
    const displayName =
      row.monitoredPersonName?.trim() ||
      (row.caregiver.relationship && row.caregiver.relationship.toLowerCase() !== 'other'
        ? row.caregiver.relationship
        : 'Monitored person');

    return {
      id: row.caregiver.id,
      name: displayName,
      relationship: row.caregiver.relationship ?? 'Monitored',
      lastCheckIn: lastAt
        ? new Date(lastAt).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })
        : null,
    };
  });

  const isEmpty = watched.length === 0;

  const onRefresh = async () => {
    setRefreshing(true);
    await refetch();
    setRefreshing(false);
  };

  const handleSheetSubmit = (token: string) => {
    setSheetError('');
    acceptInvite(token, {
      onSuccess: () => setSheetVisible(false),
      onError: (err: unknown) => {
        setSheetError(
          err instanceof Error ? err.message : 'Could not link account. Try again.',
        );
      },
    });
  };

  return (
    <SafeAreaView style={styles.safe}>
      {/* ── Header ────────────────────────────────────────────────────────── */}
      <View style={styles.header}>
        <View style={styles.headerCopy}>
          <Text style={styles.headerTitle}>A quiet kind{`\n`}of care.</Text>
          <Text style={styles.headerSubtitle}>
            You don&apos;t need to check in for them. Just be here when it matters.
          </Text>
        </View>

        {/* Add a person to watch */}
        <View style={styles.headerRight}>
          <TouchableOpacity
            style={styles.addBtn}
            onPress={() => setSheetVisible(true)}
            accessibilityRole="button"
            accessibilityLabel="Add a person to watch"
          >
            <Ionicons name="add" size={22} color={colors.white} />
          </TouchableOpacity>
        </View>
      </View>

      {/* ── Scroll content ────────────────────────────────────────────────── */}
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.brand[600]}
          />
        }
      >
        {/* Keep the result unresolved until the accepted caregiver link has
            been fetched. Rendering an empty list here causes a visible flash
            immediately after a successful invite redemption. */}
        {isLoading && (
          <View style={styles.emptyState} accessibilityLabel="Loading people you watch">
            <ActivityIndicator size="large" color={colors.caregiver[700]} />
            <Text style={styles.emptyTitle}>Loading your watch list…</Text>
          </View>
        )}

        {isError && (
          <View style={styles.emptyState}>
            <Text style={styles.emptyTitle}>We couldn’t load your watch list</Text>
            <TouchableOpacity
              style={styles.emptyAddBtn}
              onPress={() => refetch()}
              accessibilityRole="button"
              accessibilityLabel="Retry loading your watch list"
            >
              <Text style={styles.emptyAddBtnText}>Try again</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Empty state */}
        {!isLoading && !isError && isEmpty && (
          <View style={styles.emptyState}>
            <Text style={styles.emptyIcon}>👥</Text>
            <Text style={styles.emptyTitle}>No one linked yet</Text>
            <Text style={styles.emptySubtitle}>
              Ask the person you&apos;re watching over to send you an invite from their
              app. Then tap the{' '}
              <Text style={styles.emptyInlineBtn}>+</Text>
              {' '}button above to enter your code.
            </Text>
            {/* Empty state CTA mirrors the "+" header button */}
            <TouchableOpacity
              style={styles.emptyAddBtn}
              onPress={() => setSheetVisible(true)}
              accessibilityRole="button"
              accessibilityLabel="Enter invite code"
            >
              <Ionicons name="key-outline" size={18} color={colors.white} />
              <Text style={styles.emptyAddBtnText}>Enter invite code</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Cards */}
        {!isLoading && !isError && !isEmpty && (
          <View style={styles.cardList}>
            {watched.map((person, i) => (
              <WatchedCard key={person.id} person={person} index={i} />
            ))}

            {/* Inline "add another" row at the bottom of the list */}
            <TouchableOpacity
              style={styles.addAnotherRow}
              onPress={() => setSheetVisible(true)}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel="Add another person to watch"
            >
              <View style={styles.addAnotherIcon}>
                <Ionicons name="add" size={20} color={colors.brand[600]} />
              </View>
              <Text style={styles.addAnotherText}>Add another person</Text>
            </TouchableOpacity>
          </View>
        )}

      </ScrollView>

      {/* ── Add invite code bottom sheet ──────────────────────────────────── */}
      <AddInviteSheet
        visible={sheetVisible}
        onClose={() => {
          setSheetVisible(false);
          setSheetError('');
        }}
        onSubmit={handleSheetSubmit}
        isPending={acceptPending}
        submitError={sheetError}
      />
    </SafeAreaView>
  );
}

// ── Styles ────────────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.sky.bg },

  // Header
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    paddingHorizontal: spacing[5],
    paddingTop: spacing[5],
    paddingBottom: spacing[5],
  },
  headerCopy: {
    flex: 1,
    paddingRight: spacing[4],
  },
  headerTitle: {
    fontSize: fontSizes['3xl'],
    lineHeight: 36,
    fontWeight: fontWeights.extrabold,
    color: colors.brand[900],
    letterSpacing: -0.8,
  },
  headerSubtitle: {
    marginTop: spacing[3],
    color: colors.grey[600],
    fontSize: fontSizes.md,
    lineHeight: 23,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
  },
  addBtn: {
    width: 44, height: 44,
    borderRadius: radii.full,
    backgroundColor: colors.caregiver[700],
    alignItems: 'center', justifyContent: 'center',
    ...shadows.caregiver,
  },

  // Scroll
  scrollContent: {
    paddingHorizontal: spacing[5],
    paddingBottom: spacing[10],
    gap: spacing[4],
  },

  // Empty state
  emptyState: { alignItems: 'center', gap: spacing[4], paddingVertical: spacing[8] },
  emptyIcon: { fontSize: 48 },
  emptyTitle: {
    fontSize: fontSizes.xl, fontWeight: fontWeights.bold, color: colors.brand[900],
  },
  emptySubtitle: {
    fontSize: fontSizes.md, color: colors.grey[500],
    textAlign: 'center', lineHeight: fontSizes.md * 1.5,
    paddingHorizontal: spacing[4],
  },
  emptyInlineBtn: { fontWeight: fontWeights.extrabold, color: colors.caregiver[700] },
  emptyAddBtn: {
    flexDirection: 'row', alignItems: 'center', gap: spacing[2],
    backgroundColor: colors.caregiver[700], borderRadius: radii.full,
    paddingHorizontal: spacing[6], paddingVertical: spacing[4],
    marginTop: spacing[2],
    ...shadows.caregiver,
  },
  emptyAddBtnText: {
    fontSize: fontSizes.md, fontWeight: fontWeights.bold, color: colors.white,
  },

  // Cards
  cardList: { gap: spacing[3] },
  card: {
    flexDirection: 'row', alignItems: 'center', gap: spacing[4],
    backgroundColor: colors.white, borderRadius: radii.xl, padding: spacing[5],
    ...shadows.card,
  },
  avatar: {
    width: 54, height: 54, borderRadius: radii.lg,
    alignItems: 'center', justifyContent: 'center', flexShrink: 0,
  },
  avatarText: { fontSize: fontSizes.xl, fontWeight: fontWeights.bold },
  cardContent: { flex: 1, gap: 4 },
  personName: { fontSize: fontSizes.md, fontWeight: fontWeights.bold, color: colors.brand[900] },
  relationship: { fontSize: fontSizes.sm, color: colors.grey[500] },
  lastCheckIn: { fontSize: fontSizes.xs, color: colors.grey[400] },

  // "Add another" row at bottom of list
  addAnotherRow: {
    flexDirection: 'row', alignItems: 'center', gap: spacing[4],
    backgroundColor: colors.white, borderRadius: radii.xl, padding: spacing[5],
    borderWidth: 1.5, borderColor: colors.grey[200], borderStyle: 'dashed',
  },
  addAnotherIcon: {
    width: addAnotherIconSize, height: addAnotherIconSize, borderRadius: radii.lg,
    backgroundColor: colors.caregiver[50],
    alignItems: 'center', justifyContent: 'center', flexShrink: 0,
  },
  addAnotherText: {
    flex: 1, paddingEnd: addAnotherIconSize + spacing[4], textAlign: 'center',
    fontSize: fontSizes.md, fontWeight: fontWeights.bold, color: colors.caregiver[700],
  },

  // ── Bottom sheet ─────────────────────────────────────────────────────────────
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colors.overlay,
  },
  sheetKav: {
    flex: 1, justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: colors.white,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingTop: spacing[3],
    shadowColor: colors.black,
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.1, shadowRadius: 20, elevation: 20,
  },
  sheetHandle: {
    width: 40, height: 4, borderRadius: 2,
    backgroundColor: colors.grey[300],
    alignSelf: 'center',
    marginBottom: spacing[4],
  },
  sheetHeader: {
    flexDirection: 'row', alignItems: 'flex-start', gap: spacing[3],
    paddingHorizontal: spacing[5],
    marginBottom: spacing[3],
  },
  sheetIconWrap: {
    width: 44, height: 44, borderRadius: radii.lg,
    backgroundColor: colors.caregiver[50],
    alignItems: 'center', justifyContent: 'center', flexShrink: 0,
  },
  sheetHeaderText: { flex: 1, gap: 3 },
  sheetTitle: {
    fontSize: fontSizes.lg, fontWeight: fontWeights.bold, color: colors.brand[900],
  },
  sheetSubtitle: {
    fontSize: fontSizes.sm, color: colors.grey[500], lineHeight: fontSizes.sm * 1.4,
  },
  sheetCloseBtn: {
    width: 32, height: 32, borderRadius: radii.full,
    backgroundColor: colors.grey[100],
    alignItems: 'center', justifyContent: 'center',
  },
  sheetDivider: {
    height: 1, backgroundColor: colors.grey[100],
    marginHorizontal: spacing[5], marginBottom: spacing[4],
  },
  sheetBody: {
    paddingHorizontal: spacing[5],
    gap: spacing[4],
  },

  // Sheet error banner
  sheetErrorBanner: {
    flexDirection: 'row', alignItems: 'center', gap: spacing[2],
    backgroundColor: colors.surface.danger, borderRadius: radii.md,
    borderWidth: 1, borderColor: colors.surface.dangerBorder, padding: spacing[3],
  },
  sheetErrorText: {
    flex: 1, fontSize: fontSizes.xs, color: colors.surface.dangerText,
    lineHeight: fontSizes.xs * 1.4,
  },

  // Hint banner
  hintBanner: {
    flexDirection: 'row', alignItems: 'flex-start', gap: spacing[2],
    backgroundColor: colors.surface.warning, borderRadius: radii.lg,
    borderWidth: 1, borderColor: colors.surface.warningBorder, padding: spacing[3],
  },
  hintText: {
    flex: 1, fontSize: fontSizes.sm, color: colors.surface.warningText, lineHeight: fontSizes.sm * 1.4,
  },

  // Sheet info note
  sheetInfoNote: {
    flexDirection: 'row', alignItems: 'flex-start', gap: spacing[2],
    backgroundColor: colors.brand[50], borderRadius: radii.lg,
    borderWidth: 1, borderColor: colors.brand[100], padding: spacing[3],
  },
  sheetInfoText: {
    flex: 1, fontSize: fontSizes.xs, color: colors.brand[700],
    lineHeight: fontSizes.xs * 1.55,
  },
});
