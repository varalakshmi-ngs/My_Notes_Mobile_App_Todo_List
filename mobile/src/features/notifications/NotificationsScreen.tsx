import React, { useCallback } from 'react';
import {
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { AppStackParamList } from '../../app/AppNavigator';
import { AppIcon } from '../../shared/components/AppIcon';
import { EmptyState } from '../../shared/components/EmptyState';
import { ErrorState } from '../../shared/components/ErrorState';
import { LoadingState } from '../../shared/components/LoadingState';
import { PrimaryButton } from '../../shared/components/PrimaryButton';
import { ScreenLayout } from '../../shared/components/ScreenLayout';
import { StatusChip } from '../../shared/components/StatusChip';
import {
  COLORS,
  RADII,
  SHADOWS,
  SPACING,
  TYPOGRAPHY,
} from '../../shared/theme/theme';
import {
  formatReminderScheduleDisplay,
  formatRepeatRuleLabel,
} from '../../shared/utils/dateTime';
import { mapApiErrorToSafeMessage } from '../../shared/utils/errorMessages';
import { TaskApiError } from '../tasks/services/taskService';
import {
  useNotificationInbox,
  type NotificationInboxItem,
} from './useNotificationInbox';

type Props = NativeStackScreenProps<AppStackParamList, 'Notifications'>;

export function NotificationsScreen({ navigation }: Props) {
  const {
    items,
    unreadCount,
    isLoading,
    isRefetching,
    isError,
    error,
    refresh,
    markAsRead,
    markAllAsRead,
  } = useNotificationInbox();

  const apiErr = error instanceof TaskApiError ? error.apiError : null;

  useFocusEffect(
    useCallback(() => {
      refresh().catch(() => undefined);
    }, [refresh]),
  );

  const handleOpenItem = (item: NotificationInboxItem) => {
    markAsRead(item.notificationKey);
    if (item.taskId !== null) {
      navigation.navigate('TaskDetail', { taskId: item.taskId });
    } else {
      navigation.navigate('ReminderEditor', {
        mode: 'edit',
        reminderId: item.id,
      });
    }
  };

  return (
    <ScreenLayout
      testID="notifications-screen"
      refreshControl={
        <RefreshControl
          refreshing={isRefetching}
          onRefresh={() => {
            refresh().catch(() => undefined);
          }}
        />
      }
    >
      <View style={styles.headerRow}>
        <View style={styles.headerText}>
          <Text accessibilityRole="header" style={styles.title}>
            Notifications
          </Text>
          <Text style={styles.subtitle}>Reminder alerts and due schedules</Text>
        </View>
        <View style={styles.headerActions}>
          {unreadCount > 0 ? (
            <PrimaryButton
              label="Mark all read"
              variant="secondary"
              size="sm"
              onPress={markAllAsRead}
              testID="notifications-mark-all-read-btn"
            />
          ) : null}
          <PrimaryButton
            label="Settings"
            variant="ghost"
            size="sm"
            onPress={() => navigation.navigate('NotificationPreferences')}
            testID="notifications-settings-btn"
          />
        </View>
      </View>

      {isLoading ? (
        <LoadingState
          message="Loading notifications…"
          testID="notifications-loading"
        />
      ) : isError ? (
        <ErrorState
          title="Couldn’t load notifications"
          message={mapApiErrorToSafeMessage(apiErr, 'reminder')}
          onRetry={() => {
            refresh().catch(() => undefined);
          }}
          testID="notifications-error"
        />
      ) : items.length === 0 ? (
        <EmptyState
          iconName="reminders"
          title="No notifications yet"
          description="When a reminder is due or fires, it will show up here so you never miss it."
          actionLabel="New Reminder"
          onAction={() =>
            navigation.navigate('ReminderEditor', { mode: 'create' })
          }
          testID="notifications-empty"
        />
      ) : (
        <View style={styles.list} testID="notifications-list">
          {items.map(item => {
            const scheduleDisplay = formatReminderScheduleDisplay(
              item.triggeredAt,
              item.timezone,
            );
            const repeatLabel = formatRepeatRuleLabel(item.repeatRule);
            return (
              <Pressable
                key={item.notificationKey}
                onPress={() => handleOpenItem(item)}
                accessibilityRole="button"
                accessibilityLabel={`${item.title}, ${
                  item.isRead ? 'read' : 'unread'
                }, ${scheduleDisplay}`}
                testID={`notification-item-${item.id}`}
                style={({ pressed }) => [
                  styles.card,
                  !item.isRead ? styles.cardUnread : null,
                  pressed ? styles.cardPressed : null,
                  Platform.OS === 'web'
                    ? ({ cursor: 'pointer' } as object)
                    : null,
                ]}
              >
                <View style={styles.cardTop}>
                  <View style={styles.titleRow}>
                    {!item.isRead ? (
                      <View
                        style={styles.unreadDot}
                        accessibilityElementsHidden
                      />
                    ) : null}
                    <Text
                      style={[
                        styles.itemTitle,
                        !item.isRead ? styles.itemTitleUnread : null,
                      ]}
                      numberOfLines={2}
                    >
                      {item.title}
                    </Text>
                  </View>
                  <StatusChip
                    label={item.isDueNow ? 'Due now' : 'Triggered'}
                    tone={item.isDueNow ? 'warm' : 'teal'}
                  />
                </View>

                <View style={styles.metaRow}>
                  <AppIcon name="clock" size={14} color={COLORS.textMuted} />
                  <Text style={styles.metaText}>{scheduleDisplay}</Text>
                </View>

                <View style={styles.chipsRow}>
                  <StatusChip
                    label={
                      item.taskTitle
                        ? `Task: ${item.taskTitle}`
                        : item.taskId
                        ? 'Linked task'
                        : 'Normal reminder'
                    }
                    tone="neutral"
                  />
                  {item.repeatRule !== 'NONE' && item.repeatRule !== 'none' ? (
                    <StatusChip label={repeatLabel} tone="neutral" />
                  ) : null}
                  {!item.isRead ? (
                    <StatusChip label="Unread" tone="success" />
                  ) : null}
                </View>
              </Pressable>
            );
          })}
        </View>
      )}
    </ScreenLayout>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    flexWrap: 'wrap',
    gap: SPACING.md,
  },
  headerText: {
    flex: 1,
    minWidth: 180,
    gap: 2,
  },
  title: {
    ...TYPOGRAPHY.display,
    color: COLORS.textPrimary,
  },
  subtitle: {
    ...TYPOGRAPHY.subhead,
    color: COLORS.textSecondary,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    flexWrap: 'wrap',
  },
  list: {
    gap: SPACING.sm,
  },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.md,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    gap: SPACING.sm,
    boxShadow: SHADOWS.card,
  },
  cardUnread: {
    borderColor: COLORS.primary,
    backgroundColor: COLORS.primarySoft,
  },
  cardPressed: {
    opacity: 0.85,
  },
  cardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: SPACING.sm,
  },
  titleRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: COLORS.primary,
  },
  itemTitle: {
    ...TYPOGRAPHY.body,
    fontWeight: '600',
    color: COLORS.textPrimary,
    flex: 1,
  },
  itemTitleUnread: {
    fontWeight: '700',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  metaText: {
    ...TYPOGRAPHY.subhead,
    color: COLORS.textSecondary,
  },
  chipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.xs,
  },
});
