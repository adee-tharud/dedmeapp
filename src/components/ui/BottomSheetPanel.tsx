import type { ComponentProps, ReactNode } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fontSizes, fontWeights, radii, spacing } from '@/theme/tokens';

export const bottomSheetLayout = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: colors.overlay },
  actions: {
    gap: spacing[3],
    paddingHorizontal: spacing[5],
  },
});

interface BottomSheetPanelProps {
  title: string;
  subtitle?: string;
  icon: ComponentProps<typeof Ionicons>['name'];
  onClose: () => void;
  children: ReactNode;
}

export function BottomSheetPanel({ title, subtitle, icon, onClose, children }: BottomSheetPanelProps) {
  const insets = useSafeAreaInsets();

  return (
    <View
      style={[styles.sheet, { paddingBottom: insets.bottom + spacing[4] }]}
      accessibilityViewIsModal
      onAccessibilityEscape={onClose}
    >
      <View style={styles.handle} aria-hidden />
      <View style={[styles.header, !subtitle && styles.headerWithoutSubtitle]}>
        <View style={styles.icon}>
          <Ionicons name={icon} size={22} color={colors.caregiver[700]} aria-hidden />
        </View>
        <View style={styles.headerText}>
          <Text style={styles.title} accessibilityRole="header">{title}</Text>
          {subtitle && <Text style={styles.subtitle}>{subtitle}</Text>}
        </View>
        <TouchableOpacity
          style={styles.close}
          onPress={onClose}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel="Close"
        >
          <Ionicons name="close" size={20} color={colors.grey[500]} aria-hidden />
        </TouchableOpacity>
      </View>
      <View style={styles.divider} />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: {
    backgroundColor: colors.white,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingTop: spacing[3],
    shadowColor: colors.black,
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.1,
    shadowRadius: 20,
    elevation: 20,
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.grey[300],
    alignSelf: 'center',
    marginBottom: spacing[4],
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing[3],
    paddingHorizontal: spacing[5],
    marginBottom: spacing[3],
  },
  headerWithoutSubtitle: { alignItems: 'center' },
  icon: {
    width: 44,
    height: 44,
    borderRadius: radii.lg,
    backgroundColor: colors.caregiver[50],
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  headerText: { flex: 1, gap: 3 },
  title: { fontSize: fontSizes.lg, fontWeight: fontWeights.bold, color: colors.brand[900] },
  subtitle: { fontSize: fontSizes.sm, color: colors.grey[500], lineHeight: fontSizes.sm * 1.4 },
  close: {
    width: 32,
    height: 32,
    borderRadius: radii.full,
    backgroundColor: colors.grey[100],
    alignItems: 'center',
    justifyContent: 'center',
  },
  divider: {
    height: 1,
    backgroundColor: colors.grey[100],
    marginHorizontal: spacing[5],
    marginBottom: spacing[4],
  },
});
