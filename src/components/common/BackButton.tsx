import React from 'react';
import {
  StyleProp,
  StyleSheet,
  Text,
  TouchableOpacity,
  ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, fontSizes, fontWeights, spacing } from '@/theme/tokens';

interface BackButtonProps {
  onPress: () => void;
  label?: string;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * Shared app navigation control. Keep the explicit label so the destination
 * is clear to everyone, not only people who recognize the chevron icon.
 */
export function BackButton({
  onPress,
  label = 'Back',
  accessibilityLabel = 'Go back',
  style,
}: BackButtonProps) {
  return (
    <TouchableOpacity
      onPress={onPress}
      style={[styles.button, style]}
      activeOpacity={0.7}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
    >
      <Ionicons name="chevron-back" size={18} color={colors.brand[600]} />
      <Text style={styles.label}>{label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    minHeight: 44,
    paddingRight: spacing[2],
  },
  label: {
    marginLeft: 2,
    fontSize: fontSizes.sm,
    fontWeight: fontWeights.medium,
    color: colors.grey[500],
  },
});
