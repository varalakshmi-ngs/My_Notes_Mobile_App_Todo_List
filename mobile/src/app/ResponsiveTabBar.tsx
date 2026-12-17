import React, { useEffect, useRef } from 'react';
import {
  Animated,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppIcon, type AppIconName } from '../shared/components/AppIcon';
import { BrandLogo } from '../shared/components/BrandLogo';
import {
  LAYOUT,
  RADII,
  SPACING,
  useAppTheme,
  useReducedMotion,
} from '../shared/theme/theme';
import { triggerHaptic } from '../shared/utils/haptics';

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

function TabIconBounce({
  focused,
  name,
  color,
  reduceMotion,
}: {
  focused: boolean;
  name: AppIconName;
  color: string;
  reduceMotion: boolean;
}) {
  const scale = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (!focused || reduceMotion) {
      return;
    }
    scale.setValue(0.84);
    Animated.spring(scale, {
      toValue: 1,
      friction: 5,
      tension: 260,
      useNativeDriver: true,
    }).start();
  }, [focused, reduceMotion, scale]);

  return (
    <Animated.View style={{ transform: [{ scale }] }}>
      <AppIcon name={name} size={24} color={color} filled={focused} />
    </Animated.View>
  );
}

export function ResponsiveTabBar({
  state,
  descriptors,
  navigation,
  isWide,
}: ResponsiveTabBarProps) {
  const insets = useSafeAreaInsets();
  const { colors, typography, shadows } = useAppTheme();
  const reduceMotion = useReducedMotion();

  if (isWide) {
    return (
      <View
        accessibilityRole="tablist"
        style={[
          styles.sidebar,
          {
            backgroundColor: colors.surface,
            borderRightColor: colors.divider,
            paddingTop: Math.max(insets.top, SPACING.lg),
          },
        ]}
        testID="sidebar-nav"
      >
        <View style={styles.sidebarBrand}>
          <BrandLogo size={38} showWordmark />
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
              triggerHaptic('selection');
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
                onLongPress={() =>
                  navigation.emit({ type: 'tabLongPress', target: route.key })
                }
                accessibilityRole="tab"
                accessibilityState={{ selected: focused }}
                accessibilityLabel={options?.tabBarAccessibilityLabel ?? meta.label}
                testID={meta.testID}
                style={({ pressed }) => [
                  styles.sidebarItem,
                  focused ? { backgroundColor: colors.primarySoft } : null,
                  pressed && !focused
                    ? { backgroundColor: colors.surfaceMuted }
                    : null,
                  Platform.OS === 'web'
                    ? ({ cursor: 'pointer' } as object)
                    : null,
                ]}
              >
                <TabIconBounce
                  focused={focused}
                  name={meta.icon}
                  color={focused ? colors.primary : colors.textSecondary}
                  reduceMotion={reduceMotion}
                />
                <Text
                  style={[
                    typography.label,
                    focused ? styles.sidebarLabelActive : styles.sidebarLabel,
                    {
                      color: focused
                        ? colors.primarySoftText
                        : colors.textSecondary,
                    },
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
      style={[
        styles.dockOuter,
        {
          backgroundColor: colors.surface,
          borderTopColor: colors.divider,
          paddingBottom: Math.max(insets.bottom, SPACING.sm),
        },
        Platform.OS === 'web'
          ? ({ boxShadow: shadows.dock } as object)
          : styles.nativeDockShadow,
      ]}
    >
      <View
        accessibilityRole="tablist"
        style={styles.dockInner}
        testID="bottom-tab-bar"
      >
        {state.routes.map((route, index) => {
          const focused = state.index === index;
          const meta = TAB_META[route.name] ?? {
            label: route.name,
            icon: 'home' as const,
            testID: `tab-${route.name.toLowerCase()}`,
          };
          const options = descriptors[route.key]?.options;

          const onPress = () => {
            triggerHaptic('selection');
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
              onLongPress={() =>
                navigation.emit({ type: 'tabLongPress', target: route.key })
              }
              accessibilityRole="tab"
              accessibilityState={{ selected: focused }}
              accessibilityLabel={options?.tabBarAccessibilityLabel ?? meta.label}
              testID={meta.testID}
              style={[
                styles.dockItem,
                Platform.OS === 'web'
                  ? ({ cursor: 'pointer' } as object)
                  : null,
              ]}
            >
              <TabIconBounce
                focused={focused}
                name={meta.icon}
                color={focused ? colors.primary : colors.textTertiary}
                reduceMotion={reduceMotion}
              />
              <Text
                style={[
                  typography.caption,
                  focused ? styles.dockLabelActive : styles.dockLabel,
                  {
                    color: focused ? colors.primary : colors.textSecondary,
                  },
                ]}
                numberOfLines={1}
              >
                {meta.label}
              </Text>
              <View
                style={[
                  styles.activeDot,
                  {
                    backgroundColor: focused ? colors.primary : 'transparent',
                  },
                ]}
              />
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
    borderRightWidth: 1,
    paddingHorizontal: SPACING.md,
    paddingBottom: SPACING.lg,
    gap: SPACING.lg,
  },
  sidebarBrand: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SPACING.sm,
  },
  sidebarItems: {
    gap: SPACING.xs,
  },
  sidebarItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.smd,
    minHeight: 48,
    paddingHorizontal: SPACING.smd,
    borderRadius: RADII.md,
    borderCurve: 'continuous',
  },
  sidebarLabel: {
    fontWeight: '500',
  },
  sidebarLabelActive: {
    fontWeight: '700',
  },
  dockOuter: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: SPACING.sm,
    paddingHorizontal: SPACING.xs,
  },
  nativeDockShadow: {
    shadowColor: '#0B1020',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.08,
    shadowRadius: 16,
    elevation: 10,
  },
  dockInner: {
    flexDirection: 'row',
    alignItems: 'center',
    maxWidth: LAYOUT.mobileShellMaxWidth,
    width: '100%',
    alignSelf: 'center',
  },
  dockItem: {
    flex: 1,
    minHeight: 50,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    paddingVertical: 4,
  },
  dockLabel: {
    fontWeight: '500',
  },
  dockLabelActive: {
    fontWeight: '700',
  },
  activeDot: {
    width: 4,
    height: 4,
    borderRadius: RADII.full,
    marginTop: 1,
  },
});
