import React from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
  type ScrollViewProps,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLORS, LAYOUT, RADII, SPACING } from '../theme/theme';

export interface ScreenLayoutProps {
  children: React.ReactNode;
  variant?: 'default' | 'auth';
  scrollable?: boolean;
  refreshControl?: ScrollViewProps['refreshControl'];
  testID?: string;
}

export function ScreenLayout({
  children,
  variant = 'default',
  scrollable = true,
  refreshControl,
  testID,
}: ScreenLayoutProps) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const isWide = width >= 600;
  const isDesktop = width >= LAYOUT.wideBreakpoint;
  const isAuth = variant === 'auth';

  const body = isAuth ? (
    <View style={[styles.authOuter, isWide ? styles.authOuterWide : null]}>
      <View style={[styles.authCard, isWide ? styles.authCardWide : null]}>
        {children}
      </View>
    </View>
  ) : (
    <View style={styles.contentInner}>{children}</View>
  );

  const content = scrollable ? (
    <ScrollView
      style={styles.flex}
      contentContainerStyle={[
        styles.scrollContent,
        {
          paddingBottom:
            (!isAuth && width < LAYOUT.wideBreakpoint
              ? LAYOUT.dockReserveHeight
              : SPACING.xl) + insets.bottom,
        },
        isDesktop && !isAuth ? styles.scrollContentWide : null,
        isAuth && isWide ? styles.authScrollWide : null,
      ]}
      keyboardShouldPersistTaps="handled"
      contentInsetAdjustmentBehavior="automatic"
      refreshControl={refreshControl}
      testID={testID}
    >
      {body}
    </ScrollView>
  ) : (
    <View style={styles.flex} testID={testID}>
      {body}
    </View>
  );

  if (Platform.OS === 'web') {
    return <View style={styles.container}>{content}</View>;
  }

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      {content}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  flex: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    padding: SPACING.md,
    paddingBottom: SPACING.xxl,
  },
  scrollContentWide: {
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.lg,
  },
  authScrollWide: {
    justifyContent: 'center',
    paddingVertical: SPACING.xl,
  },
  authOuter: {
    width: '100%',
    alignItems: 'center',
  },
  authOuterWide: {
    paddingHorizontal: SPACING.md,
  },
  authCard: {
    width: '100%',
    maxWidth: LAYOUT.authMaxWidth,
    gap: SPACING.md,
  },
  authCardWide: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.lg,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
  },
  contentInner: {
    width: '100%',
    maxWidth: LAYOUT.contentMaxWidth,
    alignSelf: 'center',
    gap: SPACING.md,
  },
});
