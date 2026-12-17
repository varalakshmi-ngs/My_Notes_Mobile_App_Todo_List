import React, { useCallback, useMemo } from 'react';
import {
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { DateTime } from 'luxon';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { AppStackParamList } from '../../app/AppNavigator';
import { AppIcon } from '../../shared/components/AppIcon';
import { EmptyState } from '../../shared/components/EmptyState';
import { ErrorState } from '../../shared/components/ErrorState';
import { PrimaryButton } from '../../shared/components/PrimaryButton';
import { ScreenLayout } from '../../shared/components/ScreenLayout';
import { SkeletonCardList } from '../../shared/components/Skeleton';
import { StatusChip } from '../../shared/components/StatusChip';
import { RADII, SPACING, useAppTheme } from '../../shared/theme/theme';
import { formatRepeatRuleLabel } from '../../shared/utils/dateTime';
import { mapApiErrorToSafeMessage } from '../../shared/utils/errorMessages';
import { TaskApiError } from '../tasks/services/taskService';
import {
  useNotificationInbox,
  type NotificationInboxItem,
} from './useNotificationInbox';

type Props = NativeStackScreenProps<AppStackParamList, 'Notifications'>;

function formatNotificationTime(iso: string): string {
  const dt = DateTime.fromISO(iso).toLocal();
  if (!dt.isValid) {
    return '';
  }
  return dt.toFormat('h:mm a');
}

function groupByDay(items: NotificationInboxItem[]): Array<{
  title: string;
  items: NotificationInboxItem[];
}> {
  const now = DateTime.local();
  const yesterday = now.minus({ days: 1 });
  const todayList: NotificationInboxItem[] = [];
  const yesterdayList: NotificationInboxItem[] = [];
  const earlierList: NotificationInboxItem[] = [];

  for (const item of items) {
    const dt = DateTime.fromISO(item.triggeredAt).toLocal();
    if (dt.isValid && dt.hasSame(now, 'day')) {
      todayList.push(item);
    } else if (dt.isValid && dt.hasSame(yesterday, 'day')) {
      yesterdayList.push(item);
    } else {
      earlierList.push(item);
    }
  }

  const groups: Array<{ title: string; items: NotificationInboxItem[] }> = [];
  if (todayList.length > 0) {
    groups.push({ title: 'Today', items: todayList });
  }
  if (yesterdayList.length > 0) {
    groups.push({ title: 'Yesterday', items: yesterdayList });
  }
  if (earlierList.length > 0) {
    groups.push({ title: 'Earlier', items: earlierList });
  }
  return groups;
}

export function NotificationsScreen({ navigation }: Props) {
  const { colors, typography, cardElevation, isDark } = useAppTheme();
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

  const grouped = useMemo(() => groupByDay(items), [items]);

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
          <Text
            accessibilityRole="header"
            style={[typography.display, { color: colors.textPrimary }]}
          >
            Notifications
          </Text>
          <Text style={[typography.subhead, { color: colors.textSecondary }]}>
            Reminder alerts and due schedules
          </Text>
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
            iconName="sliders"
            variant="ghost"
            size="sm"
            onPress={() => navigation.navigate('NotificationPreferences')}
            testID="notifications-settings-btn"
          />
        </View>
      </View>

      {isLoading ? (
        <View testID="notifications-loading">
          <SkeletonCardList count={3} />
        </View>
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
          illustration="notifications"
          title="You’re all caught up"
          description="When a reminder is due or fires, it will show up here so you never miss it."
          actionLabel="New Reminder"
          onAction={() =>
            navigation.navigate('ReminderEditor', { mode: 'create' })
          }
          testID="notifications-empty"
        />
      ) : (
        <View style={styles.groupsList} testID="notifications-list">
          {grouped.map(group => (
            <View key={group.title} style={styles.dayGroup}>
              <Text
                accessibilityRole="header"
                style={[
                  typography.caption,
                  styles.dayHeader,
                  { color: colors.textSecondary },
                ]}
              >
                {group.title}
              </Text>
              <View style={styles.list}>
                {group.items.map(item => {
                  const timeLabel = formatNotificationTime(item.triggeredAt);
                  const repeatLabel = formatRepeatRuleLabel(item.repeatRule);
                  const isTaskLinked = item.taskId !== null;
                  const contextLabel = item.taskTitle
                    ? item.taskTitle
                    : isTaskLinked
                    ? 'Linked task'
                    : 'Reminder';
                  const hasRepeat =
                    item.repeatRule !== 'NONE' && item.repeatRule !== 'none';

                  return (
                    <Pressable
                      key={item.notificationKey}
                      onPress={() => handleOpenItem(item)}
                      accessibilityRole="button"
                      accessibilityLabel={`${item.title}, ${
                        item.isRead ? 'read' : 'unread'
                      }, ${timeLabel}`}
                      testID={`notification-item-${item.id}`}
                      style={({ pressed }) => [
                        styles.card,
                        cardElevation,
                        {
                          backgroundColor: !item.isRead
                            ? colors.primarySoft
                            : colors.surface,
                          borderColor: isDark ? colors.border : 'transparent',
                          borderWidth: isDark ? 1 : 0,
                          transform: pressed ? [{ scale: 0.99 }] : undefined,
                        },
                        pressed ? { opacity: 0.85 } : null,
                        Platform.OS === 'web'
                          ? ({ cursor: 'pointer' } as object)
                          : null,
                      ]}
                    >
                      <View
                        style={[
                          styles.iconCircle,
                          {
                            backgroundColor: !item.isRead
                              ? colors.surface
                              : colors.surfaceMuted,
                          },
                        ]}
                      >
                        <AppIcon
                          name={isTaskLinked ? 'checkCircle' : 'bell'}
                          size={18}
                          color={
                            !item.isRead
                              ? colors.primary
                              : colors.textSecondary
                          }
                        />
                      </View>

                      <View style={styles.cardBody}>
                        <View style={styles.titleRow}>
                          <Text
                            style={[
                              typography.body,
                              styles.itemTitle,
                              {
                                color: colors.textPrimary,
                                fontWeight: !item.isRead ? '700' : '500',
                              },
                            ]}
                            numberOfLines={2}
                          >
                            {item.title}
                          </Text>
                          {!item.isRead ? (
                            <View
                              style={[
                                styles.unreadDot,
                                { backgroundColor: colors.primary },
                              ]}
                              accessibilityElementsHidden
                            />
                          ) : null}
                        </View>

                        <View style={styles.secondaryRow}>
                          <Text
                            style={[
                              typography.caption,
                              styles.tabular,
                              { color: colors.textSecondary },
                            ]}
                            numberOfLines={1}
                          >
                            {contextLabel}
                            {timeLabel ? ` · ${timeLabel}` : ''}
                            {hasRepeat ? ` · ${repeatLabel}` : ''}
                          </Text>
                        </View>

                        {item.isDueNow ? (
                          <View style={styles.dueBadgeWrap}>
                            <StatusChip
                              label="Due now"
                              tone="warning"
                              showToneIcon={false}
                            />
                          </View>
                        ) : null}
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ))}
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
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    flexWrap: 'wrap',
  },
  groupsList: {
    gap: SPACING.lg,
  },
  dayGroup: {
    gap: SPACING.sm,
  },
  dayHeader: {
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    fontSize: 12,
    fontWeight: '700',
    paddingHorizontal: SPACING.xs,
  },
  list: {
    gap: SPACING.smd,
  },
  card: {
    borderRadius: RADII.lg,
    borderCurve: 'continuous',
    padding: SPACING.md,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.smd,
  },
  iconCircle: {
    width: 40,
    height: 40,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardBody: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: RADII.full,
    flexShrink: 0,
  },
  itemTitle: {
    flex: 1,
    minWidth: 0,
  },
  secondaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  tabular: {
    fontVariant: ['tabular-nums'],
  },
  dueBadgeWrap: {
    marginTop: 2,
  },
});
