import React, { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppIcon, type AppIconName } from '../shared/components/AppIcon';
import {
  COLORS,
  LAYOUT,
  MOTION,
  RADII,
  SHADOWS,
  SPACING,
  TYPOGRAPHY,
  WEB_FOCUS_RING,
} from '../shared/theme/theme';

const TAB_META: Record<
  string,
  { label: string; icon: AppIconName; testID: string }
> = {
  HomeTab: { label: 'Home', icon: 'home', testID: 'tab-home' },
  TasksTab: { label: 'Tasks', icon: 'tasks', testID: 'tab-tasks' },
  RemindersTab: {
    label: 'Reminders',
    icon: 'reminders',
    testID: 'tab-reminders',
  },
  ProfileTab: { label: 'Profile', icon: 'profile', testID: 'tab-profile' },
};

export interface ResponsiveTabBarProps extends BottomTabBarProps {
  isWide: boolean;
}

interface TabMeasurement {
  x: number;
  width: number;
}

export function ResponsiveTabBar({
  state,
  descriptors,
  navigation,
  isWide,
}: ResponsiveTabBarProps) {
  const insets = useSafeAreaInsets();
  const [reduceMotion, setReduceMotion] = useState(false);
  const [focusedRouteKey, setFocusedRouteKey] = useState<string | null>(null);
  const [measurements, setMeasurements] = useState<
    Record<number, TabMeasurement>
  >({});
  const [dockWidth, setDockWidth] = useState(0);

  const indicatorX = useRef(new Animated.Value(0)).current;
  const indicatorW = useRef(new Animated.Value(0)).current;
  const hasInitializedRef = useRef(false);

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled?.()
      .then(enabled => {
        if (mounted) {
          setReduceMotion(enabled);
        }
      })
      .catch(() => undefined);
    const sub = AccessibilityInfo.addEventListener?.(
      'reduceMotionChanged',
      enabled => setReduceMotion(enabled),
    );
    return () => {
      mounted = false;
      sub?.remove?.();
    };
  }, []);

  useEffect(() => {
    if (isWide) {
      hasInitializedRef.current = false;
      return;
    }

    const count = Math.max(1, state.routes.length);
    const measured = measurements[state.index];
    const fallbackWidth =
      dockWidth > 0 ? (dockWidth - SPACING.xs * 2) / count : 0;
    const targetX =
      measured !== undefined
        ? measured.x
        : SPACING.xs + state.index * fallbackWidth;
    const targetW = measured !== undefined ? measured.width : fallbackWidth;

    if (targetW <= 0) {
      return;
    }

    if (reduceMotion || !hasInitializedRef.current) {
      hasInitializedRef.current = true;
      indicatorX.setValue(targetX);
      indicatorW.setValue(targetW);
      return;
    }

    Animated.parallel([
      Animated.timing(indicatorX, {
        toValue: targetX,
        duration: MOTION.tabIndicator,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false,
      }),
      Animated.timing(indicatorW, {
        toValue: targetW,
        duration: MOTION.tabIndicator,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false,
      }),
    ]).start();
  }, [
    dockWidth,
    indicatorW,
    indicatorX,
    isWide,
    measurements,
    reduceMotion,
    state.index,
    state.routes.length,
  ]);

  const handleTabLayout = (index: number, event: LayoutChangeEvent) => {
    const { x, width } = event.nativeEvent.layout;
    setMeasurements(prev => {
      const existing = prev[index];
      if (
        existing !== undefined &&
        Math.abs(existing.x - x) < 0.5 &&
        Math.abs(existing.width - width) < 0.5
      ) {
        return prev;
      }
      return { ...prev, [index]: { x, width } };
    });
  };

  if (isWide) {
    return (
      <View
        accessibilityRole="tablist"
        style={[
          styles.sidebar,
          { paddingTop: Math.max(insets.top, SPACING.lg) },
        ]}
        testID="sidebar-nav"
      >
        <View style={styles.sidebarBrand}>
          <View style={styles.brandMark} accessibilityElementsHidden>
            <AppIcon name="tasks" size={18} color={COLORS.primaryText} />
          </View>
          <Text style={styles.brandText}>To-Do</Text>
        </View>

        <View style={styles.sidebarItems}>
          {state.routes.map((route, index) => {
            const focused = state.index === index;
            const meta = TAB_META[route.name] ?? {
              label: route.name,
              icon: 'home' as const,
              testID: `tab-${route.name.toLowerCase()}`,
            };
            const options = descriptors[route.key]?.options;

            const onPress = () => {
              const event = navigation.emit({
                type: 'tabPress',
                target: route.key,
                canPreventDefault: true,
              });
              if (!focused && !event.defaultPrevented) {
                navigation.navigate(route.name, route.params);
              }
            };

            return (
              <Pressable
                key={route.key}
                onPress={onPress}
                onFocus={() => setFocusedRouteKey(route.key)}
                onBlur={() =>
                  setFocusedRouteKey(prev => (prev === route.key ? null : prev))
                }
                accessibilityRole="tab"
                accessibilityState={{ selected: focused }}
                accessibilityLabel={
                  options?.tabBarAccessibilityLabel ?? meta.label
                }
                testID={meta.testID}
                style={({ pressed }) => [
                  styles.sidebarItem,
                  focused ? styles.sidebarItemActive : null,
                  pressed ? styles.pressed : null,
                  focusedRouteKey === route.key ? WEB_FOCUS_RING : null,
                  Platform.OS === 'web'
                    ? ({ cursor: 'pointer' } as object)
                    : null,
                ]}
              >
                <AppIcon
                  name={meta.icon}
                  size={19}
                  color={focused ? COLORS.primary : COLORS.textSecondary}
                />
                <Text
                  style={[
                    styles.sidebarLabel,
                    focused ? styles.sidebarLabelActive : null,
                  ]}
                  numberOfLines={1}
                >
                  {meta.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    );
  }

  return (
    <View
      pointerEvents="box-none"
      style={[
        styles.dockHost,
        { paddingBottom: Math.max(insets.bottom, SPACING.smd) },
      ]}
    >
      <View
        accessibilityRole="tablist"
        onLayout={e => setDockWidth(e.nativeEvent.layout.width)}
        style={styles.dock}
        testID="bottom-tab-bar"
      >
        <Animated.View
          pointerEvents="none"
          testID="bottom-tab-indicator"
          style={[
            styles.slidingIndicator,
            {
              left: indicatorX,
              width: indicatorW,
            },
          ]}
        />

        {state.routes.map((route, index) => {
          const focused = state.index === index;
          const meta = TAB_META[route.name] ?? {
            label: route.name,
            icon: 'home' as const,
            testID: `tab-${route.name.toLowerCase()}`,
          };
          const options = descriptors[route.key]?.options;

          const onPress = () => {
            const event = navigation.emit({
              type: 'tabPress',
              target: route.key,
              canPreventDefault: true,
            });
            if (!focused && !event.defaultPrevented) {
              navigation.navigate(route.name, route.params);
            }
          };

          return (
            <Pressable
              key={route.key}
              onLayout={e => handleTabLayout(index, e)}
              onPress={onPress}
              onFocus={() => setFocusedRouteKey(route.key)}
              onBlur={() =>
                setFocusedRouteKey(prev => (prev === route.key ? null : prev))
              }
              accessibilityRole="tab"
              accessibilityState={{ selected: focused }}
              accessibilityLabel={
                options?.tabBarAccessibilityLabel ?? meta.label
              }
              testID={meta.testID}
              style={({ pressed }) => [
                styles.dockItem,
                pressed ? styles.pressed : null,
                focusedRouteKey === route.key ? WEB_FOCUS_RING : null,
                Platform.OS === 'web'
                  ? ({ cursor: 'pointer' } as object)
                  : null,
              ]}
            >
              <AppIcon
                name={meta.icon}
                size={20}
                color={focused ? COLORS.primary : COLORS.textSecondary}
              />
              <Text
                style={[
                  styles.dockLabel,
                  focused ? styles.dockLabelActive : null,
                ]}
                numberOfLines={1}
              >
                {meta.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  sidebar: {
    width: LAYOUT.sidebarWidth,
    backgroundColor: COLORS.surface,
    borderRightWidth: 1,
    borderRightColor: COLORS.border,
    paddingHorizontal: SPACING.smd,
    paddingBottom: SPACING.lg,
    gap: SPACING.lg,
  },
  sidebarBrand: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm + 2,
    paddingHorizontal: SPACING.sm,
  },
  brandMark: {
    width: 32,
    height: 32,
    borderRadius: RADII.sm,
    borderCurve: 'continuous',
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandText: {
    ...TYPOGRAPHY.headline,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  sidebarItems: {
    gap: SPACING.xs,
  },
  sidebarItem: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.smd,
    paddingHorizontal: SPACING.smd,
    paddingVertical: SPACING.sm + 2,
    borderRadius: RADII.md,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: 'transparent',
  },
  sidebarItemActive: {
    backgroundColor: COLORS.primarySoft,
    borderColor: COLORS.primarySoftBorder,
  },
  sidebarLabel: {
    ...TYPOGRAPHY.body,
    fontSize: 15,
    fontWeight: '500',
    color: COLORS.textSecondary,
  },
  sidebarLabelActive: {
    color: COLORS.primarySoftText,
    fontWeight: '700',
  },
  dockHost: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: SPACING.md,
    alignItems: 'center',
    zIndex: 50,
  },
  dock: {
    width: '100%',
    maxWidth: 460,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.xl,
    borderCurve: 'continuous',
    padding: SPACING.xs,
    position: 'relative',
    boxShadow: SHADOWS.dock,
  },
  slidingIndicator: {
    position: 'absolute',
    top: SPACING.xs,
    bottom: SPACING.xs,
    borderRadius: RADII.lg,
    borderCurve: 'continuous',
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: COLORS.primarySoftBorder,
    zIndex: 0,
  },
  dockItem: {
    flex: 1,
    minHeight: 52,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    paddingVertical: SPACING.xs + 2,
    borderRadius: RADII.lg,
    zIndex: 1,
  },
  dockLabel: {
    fontSize: 12,
    lineHeight: 15,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  dockLabelActive: {
    color: COLORS.primarySoftText,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.78,
  },
});
