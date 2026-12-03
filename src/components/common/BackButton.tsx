import React from 'react';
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
  style?: StyleProp<ViewStyle>;
}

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
  label: {
    textAlign: 'center',
    fontSize: fontSizes.sm,
    fontWeight: fontWeights.medium,
    color: colors.grey[500],
  },
});
