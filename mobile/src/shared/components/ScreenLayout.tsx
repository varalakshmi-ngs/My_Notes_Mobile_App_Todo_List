import React, { useEffect } from 'react';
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
import { LAYOUT, RADII, SPACING, useAppTheme } from '../theme/theme';

export interface ScreenLayoutProps {
  children: React.ReactNode;
  variant?: 'default' | 'auth';
  scrollable?: boolean;
  refreshControl?: ScrollViewProps['refreshControl'];
  testID?: string;
}

const FONT_LINK_ID = 'todo-plus-jakarta-sans-font';

export function ScreenLayout({
  children,
  variant = 'default',
  scrollable = true,
  refreshControl,
  testID,
}: ScreenLayoutProps) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { colors, cardElevation, isDark } = useAppTheme();
  const isWide = width >= 600;
  const isDesktop = width >= LAYOUT.wideBreakpoint;
  const isAuth = variant === 'auth';

  useEffect(() => {
    if (Platform.OS !== 'web') {
      return;
    }
    const doc = (
      globalThis as {
        document?: {
          getElementById?: (id: string) => unknown;
          createElement?: (tag: string) => {
            id: string;
            rel: string;
            href: string;
          };
          head?: { appendChild?: (node: unknown) => void };
        };
      }
    ).document;
    if (
      doc === undefined ||
      typeof doc.getElementById !== 'function' ||
      typeof doc.createElement !== 'function' ||
      doc.head?.appendChild === undefined
    ) {
      return;
    }
    if (doc.getElementById(FONT_LINK_ID) !== null) {
      return;
    }
    const link = doc.createElement('link');
    link.id = FONT_LINK_ID;
    link.rel = 'stylesheet';
    link.href =
      'https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap';
    doc.head.appendChild(link);
  }, []);

  const body = isAuth ? (
    <View style={[styles.authOuter, isWide ? styles.authOuterWide : null]}>
      <View
        style={[
          styles.authCard,
          isWide
            ? [
                styles.authCardWide,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                  borderWidth: isDark ? 1 : 0,
                  ...cardElevation,
                },
              ]
            : null,
        ]}
      >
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
        isAuth ? styles.authScrollMobile : null,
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
    return (
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        {content}
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: colors.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      {content}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: SPACING.md,
    paddingTop: SPACING.md,
    paddingBottom: SPACING.xxl,
  },
  scrollContentWide: {
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.lg,
  },
  authScrollMobile: {
    paddingHorizontal: SPACING.mld,
    paddingTop: SPACING.lg,
    justifyContent: 'space-between',
  },
  authScrollWide: {
    justifyContent: 'center',
    paddingVertical: SPACING.xl,
  },
  authOuter: {
    width: '100%',
    flexGrow: 1,
    alignItems: 'center',
  },
  authOuterWide: {
    flexGrow: 0,
    paddingHorizontal: SPACING.md,
  },
  authCard: {
    width: '100%',
    flexGrow: 1,
    maxWidth: LAYOUT.authMaxWidth,
    gap: SPACING.md,
  },
  authCardWide: {
    flexGrow: 0,
    borderRadius: RADII.lg,
    borderCurve: 'continuous',
    padding: SPACING.lg,
  },
  contentInner: {
    width: '100%',
    maxWidth: LAYOUT.contentMaxWidth,
    alignSelf: 'center',
    gap: SPACING.lg,
  },
});
