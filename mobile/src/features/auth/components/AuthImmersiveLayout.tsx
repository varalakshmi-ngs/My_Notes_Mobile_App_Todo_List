import React, { useEffect, useState, type ReactNode } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BrandLogo } from '../../../shared/components/BrandLogo';
import { GradientHeroBackground } from '../../../shared/components/GradientHeroBackground';
import { AuthHeroIllustration } from '../../../shared/components/Illustrations';
import { RADII, SPACING, useAppTheme } from '../../../shared/theme/theme';

export interface AuthImmersiveLayoutProps {
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
  compactHero?: boolean;
  testID?: string;
}

export function AuthImmersiveLayout({
  title,
  subtitle,
  children,
  footer,
  compactHero = false,
  testID,
}: AuthImmersiveLayoutProps) {
  const { colors, typography } = useAppTheme();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(showEvent, () => setKeyboardOpen(true));
    const hideSub = Keyboard.addListener(hideEvent, () => setKeyboardOpen(false));
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  const isWideSplit = width >= 960;

  if (isWideSplit) {
    return (
      <View
        testID={testID}
        style={[styles.splitRoot, { backgroundColor: colors.surface }]}
      >
        <GradientHeroBackground style={styles.splitHero}>
          <View style={styles.splitHeroInner}>
            <BrandLogo size={46} showWordmark wordmarkTone="light" />
            <View style={styles.splitIllustration}>
              <AuthHeroIllustration width={300} height={200} />
            </View>
            <View style={styles.splitCopy}>
              <Text style={[typography.display, styles.heroHeadline]}>
                Focus on what matters today.
              </Text>
              <Text style={[typography.body, styles.heroSub]}>
                Organize tasks, set durable reminders, and keep every deadline in sync across your devices.
              </Text>
            </View>
          </View>
        </GradientHeroBackground>

        <ScrollView
          style={styles.splitFormScroll}
          contentContainerStyle={[
            styles.splitFormContent,
            { paddingTop: Math.max(insets.top, SPACING.xl), paddingBottom: Math.max(insets.bottom, SPACING.xl) },
          ]}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.splitFormBox}>
            <View style={styles.headingBlock}>
              <Text
                accessibilityRole="header"
                style={[typography.display, { color: colors.textPrimary }]}
              >
                {title}
              </Text>
              {subtitle !== undefined ? (
                <Text style={[typography.subhead, { color: colors.textSecondary }]}>
                  {subtitle}
                </Text>
              ) : null}
            </View>
            <View style={styles.formBody}>{children}</View>
            {footer !== undefined ? <View style={styles.footerSlot}>{footer}</View> : null}
          </View>
        </ScrollView>
      </View>
    );
  }

  const showIllustration = !keyboardOpen && !compactHero;
  const heroMinHeight = showIllustration
    ? Math.max(220, Math.min(310, Math.round(height * 0.34)))
    : Math.max(110, insets.top + 82);

  return (
    <KeyboardAvoidingView
      testID={testID}
      style={[styles.flex, { backgroundColor: colors.surface }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        style={styles.flex}
        contentContainerStyle={styles.mobileScrollContent}
        keyboardShouldPersistTaps="handled"
        bounces={false}
      >
        <GradientHeroBackground
          style={[
            styles.mobileHero,
            {
              minHeight: heroMinHeight,
              paddingTop: Math.max(insets.top + 12, 24),
              paddingBottom: 38,
            },
          ]}
        >
          <View style={styles.mobileHeroBrand}>
            <BrandLogo size={38} showWordmark wordmarkTone="light" />
          </View>
          {showIllustration ? (
            <View style={styles.mobileIllustration}>
              <AuthHeroIllustration width={210} height={138} />
            </View>
          ) : null}
        </GradientHeroBackground>

        <View
          style={[
            styles.mobilePanel,
            {
              backgroundColor: colors.surface,
              paddingBottom: Math.max(insets.bottom + 20, SPACING.lg),
            },
          ]}
        >
          <View style={styles.mobilePanelInner}>
            <View style={styles.headingBlock}>
              <Text
                accessibilityRole="header"
                style={[typography.title, { color: colors.textPrimary }]}
              >
                {title}
              </Text>
              {subtitle !== undefined ? (
                <Text style={[typography.subhead, { color: colors.textSecondary }]}>
                  {subtitle}
                </Text>
              ) : null}
            </View>

            <View style={styles.formBody}>{children}</View>
            {footer !== undefined ? <View style={styles.footerSlot}>{footer}</View> : null}
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  splitRoot: {
    flex: 1,
    flexDirection: 'row',
  },
  splitHero: {
    flex: 1,
    justifyContent: 'center',
    padding: SPACING.xxl,
  },
  splitHeroInner: {
    maxWidth: 460,
    alignSelf: 'center',
    width: '100%',
    gap: SPACING.xl,
  },
  splitIllustration: {
    alignItems: 'flex-start',
    paddingVertical: SPACING.md,
  },
  splitCopy: {
    gap: SPACING.smd,
  },
  heroHeadline: {
    color: '#FFFFFF',
  },
  heroSub: {
    color: 'rgba(255, 255, 255, 0.84)',
    lineHeight: 24,
  },
  splitFormScroll: {
    flex: 1,
  },
  splitFormContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: SPACING.xl,
  },
  splitFormBox: {
    width: '100%',
    maxWidth: 400,
    alignSelf: 'center',
    gap: SPACING.lg,
  },
  mobileScrollContent: {
    flexGrow: 1,
  },
  mobileHero: {
    paddingHorizontal: SPACING.lg,
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.sm,
  },
  mobileHeroBrand: {
    alignSelf: 'flex-start',
    width: '100%',
    maxWidth: 440,
  },
  mobileIllustration: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  mobilePanel: {
    flexGrow: 1,
    marginTop: -24,
    borderTopLeftRadius: RADII.xl,
    borderTopRightRadius: RADII.xl,
    paddingTop: SPACING.lg + 4,
    paddingHorizontal: SPACING.lg,
  },
  mobilePanelInner: {
    flexGrow: 1,
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
    gap: SPACING.lg,
  },
  headingBlock: {
    gap: SPACING.xs,
  },
  formBody: {
    gap: SPACING.md,
  },
  footerSlot: {
    marginTop: 'auto',
    paddingTop: SPACING.md,
  },
});
