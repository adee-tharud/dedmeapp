import { ActivityIndicator, StyleSheet } from 'react-native';

/** The loading animation used by every asynchronous button action. */
export function ButtonSpinner({ color, overlay = false }: { color: string; overlay?: boolean }) {
  return (
    <ActivityIndicator
      size="small"
      color={color}
      style={overlay ? StyleSheet.absoluteFill : undefined}
      aria-hidden
    />
  );
}
