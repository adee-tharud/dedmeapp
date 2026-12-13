import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';
import { colors, fontSizes, fontWeights, spacing } from '@/theme/tokens';

export function EditLabel({ style }: { style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.row, style]} aria-hidden>
      <Ionicons name="pencil-outline" size={16} color={colors.brand[700]} />
      <Text style={styles.label}>Edit</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[1],
  },
  label: {
    color: colors.brand[700],
    fontSize: fontSizes.sm,
    fontWeight: fontWeights.bold,
  },
});
