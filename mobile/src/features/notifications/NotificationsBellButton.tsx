import React from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { AppStackParamList } from '../../app/AppNavigator';
import { AppIcon } from '../../shared/components/AppIcon';
import { RADII, useAppTheme } from '../../shared/theme/theme';
import { triggerHaptic } from '../../shared/utils/haptics';
import { useNotificationInbox } from './useNotificationInbox';

export function NotificationsBellButton({
  testID = 'notifications-bell-btn',
  variant = 'surface',
}: {
  testID?: string;
  variant?: 'surface' | 'glass';
}) {
  const navigation =
    useNavigation<NativeStackNavigationProp<AppStackParamList>>();
  const { unreadCount } = useNotificationInbox();
  const { colors, cardElevation, isDark } = useAppTheme();

  const label =
    unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications';

  const isGlass = variant === 'glass';

  return (
    <Pressable
      onPress={() => {
        triggerHaptic('light');
        navigation.navigate('Notifications');
      }}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint="Opens notifications inbox"
      testID={testID}
      style={({ pressed }) => [
        styles.button,
        !isGlass ? cardElevation : null,
        isGlass
          ? {
              backgroundColor: pressed
                ? 'rgba(255, 255, 255, 0.28)'
                : 'rgba(255, 255, 255, 0.16)',
              borderColor: 'rgba(255, 255, 255, 0.28)',
              borderWidth: 1,
            }
          : {
              backgroundColor: pressed ? colors.surfaceMuted : colors.surface,
              borderColor: isDark ? colors.border : 'transparent',
              borderWidth: isDark ? 1 : 0,
            },
        pressed ? styles.pressed : null,
        Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null,
      ]}
    >
      <AppIcon
        name="bell"
        size={22}
        color={isGlass ? '#FFFFFF' : colors.textPrimary}
      />
      {unreadCount > 0 ? (
        <View
          style={[
            styles.badge,
            {
              backgroundColor: colors.errorSolid,
              borderColor: isGlass ? colors.gradientEnd : colors.surface,
            },
          ]}
          testID="notifications-bell-badge"
        >
          <Text
            style={[
              styles.badgeText,
              { color: colors.primaryText },
            ]}
          >
            {unreadCount > 99 ? '99+' : String(unreadCount)}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    width: 48,
    height: 48,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  pressed: {
    transform: [{ scale: 0.96 }],
  },
  badge: {
    position: 'absolute',
    top: 4,
    right: 4,
    minWidth: 18,
    height: 18,
    borderRadius: RADII.full,
    paddingHorizontal: 4,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    fontSize: 10,
    lineHeight: 12,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
});
