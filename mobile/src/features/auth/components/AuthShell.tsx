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
import Animated, { SlideInRight } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BrandLogo } from '../../../shared/components/BrandLogo';
import { GradientHeroBackground } from '../../../shared/components/GradientHeroBackground';
import {
  AuthHeroIllustration,
  type AuthHeroVariant,
} from '../../../shared/components/Illustrations';
import { SPACING, useAppTheme, useReducedMotion } from '../../../shared/theme/theme';

export interface AuthShellProps {
  variant: AuthHeroVariant;
  heroHeadline: string;
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
  heroRatio?: 'tall' | 'compact';
  testID?: string;
}

export function AuthShell({
  variant,
  heroHeadline,
  title,
  subtitle,
  children,
  footer,
  heroRatio = 'compact',
  testID,
}: AuthShellProps) {
  const { colors, typography } = useAppTheme();
  const reducedMotion = useReducedMotion();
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

  const isWideSplit = width >= 1024;
  const panelEntering = reducedMotion ? undefined : SlideInRight.duration(220);

  if (isWideSplit) {
    return (
      <View
        testID={testID}
        style={[styles.splitRoot, { backgroundColor: colors.surface }]}
      >
        <GradientHeroBackground animateBlobs style={styles.splitHero}>
          <View style={styles.splitHeroInner}>
            <BrandLogo size={46} showWordmark wordmarkTone="light" />
            <View style={styles.splitIllustration}>
              <AuthHeroIllustration variant={variant} width={320} height={210} />
            </View>
            <View style={styles.splitCopy}>
              <Text style={[typography.display, styles.heroHeadline]}>
                {heroHeadline}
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
            {
              paddingTop: Math.max(insets.top, SPACING.xl),
              paddingBottom: Math.max(insets.bottom, SPACING.xl),
            },
          ]}
          keyboardShouldPersistTaps="handled"
        >
          <Animated.View entering={panelEntering} style={styles.splitFormBox}>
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
          </Animated.View>
        </ScrollView>
      </View>
    );
  }

  const isTall = heroRatio === 'tall' && !keyboardOpen;
  const heroMinHeight = keyboardOpen
    ? Math.max(96, insets.top + 68)
    : isTall
      ? Math.max(220, Math.min(275, Math.round(height * 0.32)))
      : Math.max(150, Math.min(185, Math.round(height * 0.22)));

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
          animateBlobs
          style={[
            styles.mobileHero,
            {
              minHeight: heroMinHeight,
              paddingTop: Math.max(insets.top + 12, 22),
              paddingBottom: 42,
            },
          ]}
        >
          <View style={styles.mobileHeroTop}>
            <BrandLogo size={38} showWordmark wordmarkTone="light" />
          </View>
          {!keyboardOpen ? (
            <View style={styles.mobileHeroBody}>
              <AuthHeroIllustration
                variant={variant}
                width={isTall ? 220 : 150}
                height={isTall ? 142 : 96}
              />
              {isTall ? (
                <Text style={[typography.title, styles.mobileHeroHeadline]}>
                  {heroHeadline}
                </Text>
              ) : null}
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
          <Animated.View entering={panelEntering} style={styles.mobilePanelInner}>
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
          </Animated.View>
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
    color: 'rgba(255, 255, 255, 0.86)',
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
    paddingHorizontal: SPACING.mld,
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.xs,
  },
  mobileHeroTop: {
    alignSelf: 'stretch',
    maxWidth: 440,
    width: '100%',
    marginHorizontal: 'auto' as unknown as number,
  },
  mobileHeroBody: {
    alignItems: 'center',
    gap: SPACING.xs,
  },
  mobileHeroHeadline: {
    color: '#FFFFFF',
    textAlign: 'center',
  },
  mobilePanel: {
    flexGrow: 1,
    marginTop: -28,
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    paddingTop: SPACING.lg + 4,
    paddingHorizontal: SPACING.mld,
  },
  mobilePanelInner: {
    flexGrow: 1,
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
    gap: SPACING.md + 2,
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
