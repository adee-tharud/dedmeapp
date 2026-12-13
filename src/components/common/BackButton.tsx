import React from 'react';
import { Ionicons } from '@expo/vector-icons';
import {
  StyleProp,
  StyleSheet,
  Text,
  TouchableOpacity,
  ViewStyle,
} from 'react-native';
import { colors, fontSizes, fontWeights, spacing } from '@/theme/tokens';

interface BackButtonProps {
  onPress: () => void;
  label?: string;
  accessibilityLabel?: string;
  showArrow?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function BackButton({
  onPress,
  label = 'Back',
  accessibilityLabel = 'Go back',
  showArrow = false,
  style,
}: BackButtonProps) {
  return (
    <TouchableOpacity
      onPress={onPress}
      style={[styles.button, showArrow && styles.withArrow, style]}
      activeOpacity={0.7}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
    >
      {showArrow && <Ionicons name="chevron-back" size={18} color={colors.grey[500]} aria-hidden />}
      <Text style={styles.label}>{label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  button: {
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'flex-start',
    minHeight: 44,
    minWidth: 44,
    paddingHorizontal: spacing[2],
  },
  withArrow: {
    flexDirection: 'row',
    gap: spacing[1],
  },
  label: {
    textAlign: 'center',
    fontSize: fontSizes.sm,
    fontWeight: fontWeights.medium,
    color: colors.grey[500],
  },
});
