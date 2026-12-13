import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  Image,
  TouchableOpacity,
  StyleSheet,
  Dimensions,
  Animated,
  ScrollView,
} from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, fontSizes, fontWeights, radii, spacing } from '../theme/tokens';
import { useAuth } from '@/features/auth';

const { width } = Dimensions.get('window');

// ─── Welcome Screen ───────────────────────────────────────────────────────────
export default function WelcomeScreen() {
  const { session, isLoading, hasRegistered } = useAuth();

  const [heroY]    = useState(() => new Animated.Value(24));
  const [heroOp]   = useState(() => new Animated.Value(0));
  const [textY]    = useState(() => new Animated.Value(20));
  const [textOp]   = useState(() => new Animated.Value(0));
  const [btnScale] = useState(() => new Animated.Value(0.92));
  const [btnOp]    = useState(() => new Animated.Value(0));

  useEffect(() => {
    Animated.sequence([
      Animated.parallel([
        Animated.spring(heroY,  { toValue: 0, useNativeDriver: true, damping: 18, stiffness: 100 }),
        Animated.timing(heroOp, { toValue: 1, duration: 450, useNativeDriver: true }),
      ]),
      Animated.parallel([
        Animated.spring(textY,  { toValue: 0, useNativeDriver: true, damping: 18, stiffness: 100 }),
        Animated.timing(textOp, { toValue: 1, duration: 350, useNativeDriver: true }),
      ]),
      Animated.parallel([
        Animated.spring(btnScale, { toValue: 1, useNativeDriver: true, damping: 14, stiffness: 180 }),
        Animated.timing(btnOp,    { toValue: 1, duration: 300, useNativeDriver: true }),
      ]),
    ]).start();
  }, [btnOp, btnScale, heroOp, heroY, textOp, textY]);

  if (isLoading || session || hasRegistered) {
    return <View style={styles.safe} />;
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right', 'bottom']}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        bounces={false}
      >
        {/* ── Top content (Logo + Hero + Text) ─────────────────────────── */}
        <View style={styles.topSection}>
          {/* Logo row */}
          <View style={styles.logoRow}>
            <Text style={styles.logoText}>PearTap</Text>
          </View>

          {/* Hero illustration */}
          <Animated.View style={[styles.heroWrap, { transform: [{ translateY: heroY }], opacity: heroOp }]}>
            <Image
              source={require('../../assets/visual-story.jpg')}
              style={styles.heroImage}
              resizeMode="cover"
            />

            {/* Floating check-in pill overlay */}
            <View style={styles.pill}>
              <View style={styles.pillCheck}>
                <Text style={styles.pillCheckMark}>✓</Text>
              </View>
              <View style={styles.pillText}>
                <Text style={styles.pillTitle}>All checked in. All yours.</Text>
                <Text style={styles.pillSub}>Now, back to your day.</Text>
              </View>
              <View style={styles.pillDot} />
            </View>
          </Animated.View>

          {/* Text block */}
          <Animated.View style={[styles.textBlock, { transform: [{ translateY: textY }], opacity: textOp }]}>
            <Text style={styles.tagline}>INDEPENDENT LIVING, GENTLY SUPPORTED</Text>
            <Text style={styles.headline}>Your own space.{'\n'}A little reassurance.</Text>
            <Text style={styles.subtitle}>
              Live life your way. One simple daily check-in keeps your people close, without the constant calls.
            </Text>
          </Animated.View>
        </View>

        {/* ── Bottom CTA block (anchored with breathing room) ──────────── */}
        <Animated.View style={[styles.ctaBlock, { transform: [{ scale: btnScale }], opacity: btnOp }]}>
          <Text style={styles.ctaHint}>A quick guide to a quieter kind of care</Text>
          <TouchableOpacity
            style={styles.btn}
            activeOpacity={0.88}
            onPress={() => router.push('/intro/one-tap')}
            accessibilityRole="button"
            accessibilityLabel="Show me how"
          >
            <Text style={styles.btnText}>Show me how</Text>
          </TouchableOpacity>

          <Text style={styles.peaceOfMind}>
            One daily tap. A thoughtful plan. More peace of mind.
          </Text>

          <Text style={styles.footNote}>
            Already have an account?{' '}
            <Text
              style={styles.footNoteLink}
              onPress={() => router.push('/(auth)/sign-in')}
              accessibilityRole="link"
            >
              Sign in
            </Text>
          </Text>
        </Animated.View>
      </ScrollView>
    </SafeAreaView>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────
const IMAGE_W = width - spacing[6] * 2;
const IMAGE_H = IMAGE_W * (326 / 390);

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.white,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'space-between',
    paddingHorizontal: spacing[6],
    paddingTop: spacing[2],
    paddingBottom: spacing[6],
  },

  // Top Section
  topSection: {
    width: '100%',
  },

  // Logo
  logoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing[2],
    paddingTop: spacing[2],
    paddingBottom: spacing[5],
  },
  logoText: {
    fontSize: fontSizes.xl,
    fontWeight: fontWeights.semibold,
    color: colors.brand[900],
    letterSpacing: -0.2,
  },

  // Hero
  heroWrap: {
    borderRadius: radii['2xl'],
    overflow: 'hidden',
    width: IMAGE_W,
    height: IMAGE_H,
    position: 'relative',
    alignSelf: 'center',
  },
  heroImage: {
    width: '100%',
    height: '100%',
  },

  // Pill overlay
  pill: {
    position: 'absolute',
    bottom: spacing[4],
    left: spacing[4],
    right: spacing[4],
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
    backgroundColor: colors.white,
    borderRadius: radii.xl,
    paddingVertical: spacing[3],
    paddingHorizontal: spacing[4],
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 14,
    elevation: 4,
  },
  pillCheck: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.brand[100],
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillCheckMark: {
    fontSize: 15,
    color: colors.brand[600],
    fontWeight: fontWeights.bold,
  },
  pillText: {
    flex: 1,
  },
  pillTitle: {
    fontSize: fontSizes.sm,
    fontWeight: fontWeights.bold,
    color: colors.brand[900],
  },
  pillSub: {
    fontSize: fontSizes.xs,
    color: colors.grey[500],
    marginTop: 1,
  },
  pillDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.brand[500],
  },

  // Text block
  textBlock: {
    marginTop: spacing[6],
    gap: spacing[2],
  },
  tagline: {
    fontSize: 11,
    fontWeight: fontWeights.bold,
    color: colors.brand[600],
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
  headline: {
    fontSize: 30,
    fontWeight: fontWeights.extrabold,
    color: colors.brand[900],
    letterSpacing: -0.6,
    lineHeight: 36,
    marginTop: spacing[1],
  },
  subtitle: {
    fontSize: fontSizes.sm,
    color: colors.grey[500],
    lineHeight: fontSizes.sm * 1.6,
    marginTop: spacing[2],
  },

  // CTA block
  ctaBlock: {
    width: '100%',
    alignItems: 'center',
    paddingTop: spacing[8],
  },
  ctaHint: {
    fontSize: fontSizes.xs,
    color: colors.grey[500],
    marginBottom: spacing[3],
  },
  btn: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.brand[600],
    borderRadius: radii.full,
    paddingVertical: 18,
    width: '100%',
    shadowColor: colors.brand[800],
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.25,
    shadowRadius: 14,
    elevation: 6,
  },
  btnText: {
    textAlign: 'center',
    fontSize: fontSizes.md,
    fontWeight: fontWeights.bold,
    color: colors.white,
    letterSpacing: 0.2,
  },
  peaceOfMind: {
    fontSize: fontSizes.xs,
    color: colors.grey[400],
    marginTop: spacing[4],
    textAlign: 'center',
  },
  footNote: {
    fontSize: fontSizes.xs,
    color: colors.grey[500],
    marginTop: spacing[3],
    textAlign: 'center',
  },
  footNoteLink: {
    fontWeight: fontWeights.bold,
    color: colors.brand[600],
  },
});
