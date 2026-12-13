import { Link } from 'expo-router';
import { StyleSheet, Text } from 'react-native';
import { PRIVACY_POLICY_URL, TERMS_URL } from '@/lib/legal-links';
import { colors, fontSizes, fontWeights, lineHeights } from '@/theme/tokens';

export function AuthLegalNotice() {
  return (
    <Text style={styles.notice}>
      By continuing you agree to our{' '}
      <Link href={TERMS_URL} style={styles.link} target="_blank" rel="noopener noreferrer">
        terms
      </Link>
      {' and '}
      <Link href={PRIVACY_POLICY_URL} style={styles.link} target="_blank" rel="noopener noreferrer">
        privacy policy
      </Link>
    </Text>
  );
}

const styles = StyleSheet.create({
  notice: {
    color: colors.grey[500],
    fontSize: fontSizes.xs,
    lineHeight: fontSizes.xs * lineHeights.normal,
    textAlign: 'center',
  },
  link: {
    color: colors.brand[700],
    fontWeight: fontWeights.bold,
    textDecorationLine: 'none',
  },
});
