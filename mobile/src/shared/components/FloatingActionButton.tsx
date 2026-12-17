import React, { useId } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type ViewStyle,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { LAYOUT, RADII, SPACING, useAppTheme, useReducedMotion } from '../theme/theme';
import { triggerHaptic } from '../utils/haptics';
import { AppIcon, type AppIconName } from './AppIcon';
import { GradientHeroBackground } from './GradientHeroBackground';

export interface FloatingActionButtonProps {
  label: string;
  onPress: () => void;
  iconName?: AppIconName;
  collapsed?: boolean;
  testID?: string;
  accessibilityLabel?: string;
}

export function BottomScrim({ hasTabBar = true }: { hasTabBar?: boolean }) {
  const { colors, isDark } = useAppTheme();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const isWide = width >= LAYOUT.wideBreakpoint;
  const bottomOffset = (isWide || !hasTabBar ? 0 : 62) + insets.bottom;
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const gradId = `bottomScrim_${isDark ? 'd' : 'l'}_${uid}`;

  return (
    <View
      pointerEvents="none"
      style={[styles.scrimWrap, { bottom: bottomOffset }]}
    >
      <Svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id={gradId} x1="0" y1="0" x2="0" y2="100" gradientUnits="userSpaceOnUse">
            <Stop offset="0" stopColor={colors.background} stopOpacity="0" />
            <Stop offset="0.65" stopColor={colors.background} stopOpacity="0.82" />
            <Stop offset="1" stopColor={colors.background} stopOpacity="1" />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100" height="100" fill={`url(#${gradId})`} />
      </Svg>
    </View>
  );
}

export function FloatingActionButton({
  label,
  onPress,
  iconName = 'plus',
  collapsed = false,
  testID,
  accessibilityLabel,
}: FloatingActionButtonProps) {
  const { colors, typography, raisedElevation } = useAppTheme();
  const reducedMotion = useReducedMotion();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const isWide = width >= LAYOUT.wideBreakpoint;
  const bottomOffset = (isWide ? SPACING.lg : 78) + insets.bottom;
  const scale = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <Animated.View
      style={[
        styles.wrapper,
        { bottom: bottomOffset },
        animatedStyle,
      ]}
    >
      <Pressable
        testID={testID}
        onPressIn={() => {
          if (!reducedMotion) {
            scale.value = withSpring(0.94, { damping: 18, stiffness: 320 });
          }
        }}
        onPressOut={() => {
          if (!reducedMotion) {
            scale.value = withSpring(1, { damping: 16, stiffness: 280 });
          }
        }}
        onPress={() => {
          triggerHaptic('medium');
          onPress();
        }}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? label}
        style={[
          styles.fab,
          collapsed ? styles.fabCollapsed : styles.fabExtended,
          raisedElevation,
          { backgroundColor: colors.primary },
          Platform.OS === 'web'
            ? ({
                cursor: 'pointer',
              } as unknown as ViewStyle)
            : null,
        ]}
      >
        <GradientHeroBackground variant="button" style={StyleSheet.absoluteFill} />
        <View style={styles.contentRow}>
          <AppIcon name={iconName} size={20} color={colors.primaryText} />
          {!collapsed ? (
            <Text
              style={[
                typography.label,
                styles.label,
                { color: colors.primaryText },
              ]}
              numberOfLines={1}
            >
              {label}
            </Text>
          ) : null}
        </View>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  scrimWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 76,
    zIndex: 20,
  },
  wrapper: {
    position: 'absolute',
    right: SPACING.mld,
    zIndex: 40,
  },
  fab: {
    minHeight: 56,
    borderRadius: RADII.full,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  fabExtended: {
    paddingHorizontal: SPACING.mld,
    gap: SPACING.sm,
  },
  fabCollapsed: {
    width: 56,
    height: 56,
    paddingHorizontal: 0,
  },
  contentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.sm,
    zIndex: 1,
  },
  label: {
    fontWeight: '700',
  },
});
