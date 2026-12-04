import React, { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { AppStackParamList } from '../../app/AppNavigator';
import { AppIcon } from '../../shared/components/AppIcon';
import {
  COLORS,
  RADII,
  TYPOGRAPHY,
  WEB_FOCUS_RING,
} from '../../shared/theme/theme';
import { useNotificationInbox } from './useNotificationInbox';

export function NotificationsBellButton({
  testID = 'notifications-bell-btn',
}: {
  testID?: string;
}) {
  const navigation =
    useNavigation<NativeStackNavigationProp<AppStackParamList>>();
  const { unreadCount } = useNotificationInbox();
  const [focused, setFocused] = useState(false);

  const label =
    unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications';

  return (
    <Pressable
      onPress={() => navigation.navigate('Notifications')}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint="Opens notifications inbox"
      testID={testID}
      style={({ pressed }) => [
        styles.button,
        pressed ? styles.pressed : null,
        focused ? WEB_FOCUS_RING : null,
        Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null,
      ]}
    >
      <AppIcon name="reminders" size={20} color={COLORS.textPrimary} />
      {unreadCount > 0 ? (
        <View style={styles.badge} testID="notifications-bell-badge">
          <Text style={styles.badgeText}>
            {unreadCount > 99 ? '99+' : String(unreadCount)}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    width: 44,
    height: 44,
    borderRadius: RADII.md,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  pressed: {
    opacity: 0.78,
    backgroundColor: COLORS.surfaceMuted,
  },
  badge: {
    position: 'absolute',
    top: -5,
    right: -5,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    backgroundColor: COLORS.errorSolid,
    borderWidth: 1.5,
    borderColor: COLORS.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    ...TYPOGRAPHY.caption,
    fontSize: 10,
    lineHeight: 13,
    fontWeight: '700',
    color: COLORS.primaryText,
  },
});
