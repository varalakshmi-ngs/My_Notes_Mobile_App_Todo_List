import React, { useEffect, useMemo, useState } from 'react';
import {
  FlatList,
  Platform,
  RefreshControl,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type { CompositeScreenProps } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type {
  AppStackParamList,
  MainTabParamList,
} from '../../../app/AppNavigator';
import { EmptyState } from '../../../shared/components/EmptyState';
import { ErrorState } from '../../../shared/components/ErrorState';
import { FilterChip } from '../../../shared/components/FilterChip';
import { LoadingState } from '../../../shared/components/LoadingState';
import { PrimaryButton } from '../../../shared/components/PrimaryButton';
import { useToast } from '../../../shared/components/ToastProvider';
import {
  COLORS,
  LAYOUT,
  RADII,
  SPACING,
  TYPOGRAPHY,
} from '../../../shared/theme/theme';
import { mapApiErrorToSafeMessage } from '../../../shared/utils/errorMessages';
import { ReminderCard } from '../components/ReminderCard';
import {
  useInfiniteRemindersQuery,
  useNotificationState,
  useReminderMutations,
} from '../hooks/useReminderQueries';
import { ReminderApiError } from '../services/reminderService';
import type { ReminderStatus } from '../types/reminder.types';

export type ReminderListScreenProps = CompositeScreenProps<
  BottomTabScreenProps<MainTabParamList, 'RemindersTab'>,
  NativeStackScreenProps<AppStackParamList>
>;

const STATUS_FILTERS: Array<{
  value: ReminderStatus | 'all';
  label: string;
}> = [
  { value: 'all', label: 'All' },
  { value: 'scheduled', label: 'Scheduled' },
  { value: 'sent', label: 'Sent' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: 'failed', label: 'Failed' },
];

export function ReminderListScreen({
  navigation,
  route,
}: ReminderListScreenProps) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const isWide = width >= LAYOUT.wideBreakpoint;
  const scopedTaskId = route.params?.taskId;
  const scopedTaskTitle = route.params?.taskTitle;
  const isStackedTaskView = (route.name as string) === 'ReminderList';
  const [statusFilter, setStatusFilter] = useState<ReminderStatus | 'all'>(
    'scheduled',
  );

  const notifState = useNotificationState();
  const { syncLocalScheduleFromServer } = useReminderMutations();
  const { showToast } = useToast();

  const queryParams = useMemo(
    () => ({
      ...(scopedTaskId !== undefined ? { taskId: scopedTaskId } : {}),
      ...(statusFilter !== 'all' ? { status: statusFilter } : {}),
      sort: 'scheduledAt_asc' as const,
      limit: 20,
    }),
    [scopedTaskId, statusFilter],
  );

  const listQuery = useInfiniteRemindersQuery(queryParams);
  const items = useMemo(
    () => listQuery.data?.pages.flatMap(page => page.items) ?? [],
    [listQuery.data],
  );

  useEffect(() => {
    if (listQuery.isSuccess && statusFilter === 'scheduled') {
      syncLocalScheduleFromServer().catch(() => undefined);
    }
  }, [listQuery.isSuccess, statusFilter, syncLocalScheduleFromServer]);

  const apiErr =
    listQuery.error instanceof ReminderApiError
      ? listQuery.error.apiError
      : null;

  const handleEnablePermission = async () => {
    const next = await notifState.requestPermission();
    if (next === 'granted') {
      await syncLocalScheduleFromServer();
      showToast({ message: 'Notifications enabled.', tone: 'success' });
    } else {
      showToast({
        message: 'Notifications were not enabled on this device.',
        tone: 'info',
      });
    }
  };

  const isWeb = Platform.OS === 'web';

  return (
    <View style={styles.container} testID="reminder-list-screen">
      <View style={styles.headerOuter}>
        <View style={styles.headerInner}>
          <View style={styles.headerTop}>
            <View style={styles.headerTitleWrap}>
              {!isStackedTaskView ? (
                <Text accessibilityRole="header" style={styles.title}>
                  Reminders
                </Text>
              ) : null}
              {scopedTaskTitle !== undefined ? (
                <Text style={styles.subtitle} numberOfLines={1}>
                  For: {scopedTaskTitle}
                </Text>
              ) : null}
            </View>
            <View style={styles.headerActions}>
              <PrimaryButton
                label="New reminder"
                iconName="plus"
                size="sm"
                onPress={() =>
                  navigation.navigate('ReminderEditor', {
                    mode: 'create',
                    ...(scopedTaskId !== undefined
                      ? { taskId: scopedTaskId, taskTitle: scopedTaskTitle }
                      : {}),
                  })
                }
                testID="reminder-list-create-btn"
              />
            </View>
          </View>

          {isWeb ? (
            <View style={styles.infoBanner} testID="web-schedule-banner">
              <Text style={styles.infoBannerText}>
                Manage reminder schedules here. Device-local notification alerts
                deliver on the mobile app.
              </Text>
            </View>
          ) : notifState.loaded && notifState.permissionStatus !== 'granted' ? (
            <View style={styles.permissionBanner} testID="permission-banner">
              <Text style={styles.permissionText}>
                {notifState.permissionStatus === 'blocked'
                  ? 'Notifications are turned off in device settings. Schedules stay saved; enable alerts in Notification Settings.'
                  : 'Enable device notifications to receive local alerts when reminders are due.'}
              </Text>
              {notifState.permissionStatus === 'denied' ? (
                <PrimaryButton
                  label="Enable Notifications"
                  variant="secondary"
                  size="sm"
                  onPress={() => {
                    handleEnablePermission().catch(() => undefined);
                  }}
                  testID="enable-notifications-btn"
                />
              ) : null}
            </View>
          ) : null}

          <View style={styles.chipRow}>
            {STATUS_FILTERS.map(opt => (
              <FilterChip
                key={opt.value}
                label={opt.label}
                selected={statusFilter === opt.value}
                onPress={() => setStatusFilter(opt.value)}
                testID={`reminder-filter-${opt.value}`}
              />
            ))}
          </View>
        </View>
      </View>

      {listQuery.isPending ? (
        <LoadingState
          message="Loading reminders…"
          testID="reminder-list-loading"
        />
      ) : listQuery.isError ? (
        <View style={styles.paddedCenter}>
          <ErrorState
            title="Couldn’t load reminders"
            message={mapApiErrorToSafeMessage(apiErr, 'reminder')}
            onRetry={() => {
              listQuery.refetch().catch(() => undefined);
            }}
            testID="reminder-list-error"
          />
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={item => item.id}
          contentInsetAdjustmentBehavior="automatic"
          contentContainerStyle={[
            styles.listContent,
            {
              paddingBottom:
                (isWide || isStackedTaskView
                  ? SPACING.xl
                  : LAYOUT.dockReserveHeight) + insets.bottom,
            },
          ]}
          refreshControl={
            <RefreshControl
              refreshing={
                listQuery.isRefetching && !listQuery.isFetchingNextPage
              }
              onRefresh={() => {
                listQuery.refetch().catch(() => undefined);
              }}
            />
          }
          onEndReached={() => {
            if (listQuery.hasNextPage && !listQuery.isFetchingNextPage) {
              listQuery.fetchNextPage().catch(() => undefined);
            }
          }}
          onEndReachedThreshold={0.4}
          renderItem={({ item }) => (
            <View style={styles.listItemWrap}>
              <ReminderCard
                reminder={item}
                onPress={selected =>
                  navigation.navigate('ReminderEditor', {
                    mode: 'edit',
                    reminderId: selected.id,
                    initialReminder: selected,
                  })
                }
              />
            </View>
          )}
          ListEmptyComponent={
            <View style={styles.listItemWrap}>
              <EmptyState
                iconName="reminders"
                title="No reminders found"
                description={
                  statusFilter === 'scheduled'
                    ? 'Schedule a normal reminder or link one to an active task to get alerted on time.'
                    : `No ${statusFilter} reminders in this view.`
                }
                actionLabel="New Reminder"
                onAction={() =>
                  navigation.navigate('ReminderEditor', {
                    mode: 'create',
                    ...(scopedTaskId !== undefined
                      ? { taskId: scopedTaskId, taskTitle: scopedTaskTitle }
                      : {}),
                  })
                }
                testID="reminder-list-empty"
              />
            </View>
          }
          ListFooterComponent={
            listQuery.isFetchingNextPage ? (
              <LoadingState compact message="Loading more reminders…" />
            ) : undefined
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  headerOuter: {
    padding: SPACING.md,
    backgroundColor: COLORS.surface,
    borderBottomColor: COLORS.border,
    borderBottomWidth: 1,
  },
  headerInner: {
    width: '100%',
    maxWidth: LAYOUT.contentMaxWidth,
    alignSelf: 'center',
    gap: SPACING.sm + 2,
  },
  headerTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: SPACING.sm,
    flexWrap: 'wrap',
  },
  headerTitleWrap: {
    flex: 1,
    minWidth: 120,
    gap: 2,
  },
  headerActions: {
    flexDirection: 'row',
    gap: SPACING.xs + 2,
  },
  title: {
    ...TYPOGRAPHY.display,
    color: COLORS.textPrimary,
  },
  subtitle: {
    ...TYPOGRAPHY.subhead,
    color: COLORS.textSecondary,
  },
  infoBanner: {
    backgroundColor: COLORS.infoBg,
    borderColor: COLORS.infoBorder,
    borderWidth: 1,
    borderRadius: RADII.sm,
    borderCurve: 'continuous',
    padding: SPACING.sm + 4,
  },
  infoBannerText: {
    ...TYPOGRAPHY.caption,
    fontSize: 13,
    color: COLORS.infoText,
  },
  permissionBanner: {
    backgroundColor: COLORS.warningBg,
    borderColor: COLORS.warningBorder,
    borderWidth: 1,
    borderRadius: RADII.sm,
    borderCurve: 'continuous',
    padding: SPACING.sm + 4,
    gap: SPACING.sm,
    alignItems: 'flex-start',
  },
  permissionText: {
    ...TYPOGRAPHY.caption,
    fontSize: 13,
    color: COLORS.warningText,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.xs + 2,
  },
  paddedCenter: {
    width: '100%',
    maxWidth: LAYOUT.contentMaxWidth,
    alignSelf: 'center',
    padding: SPACING.md,
  },
  listContent: {
    padding: SPACING.md,
    paddingBottom: SPACING.xxl,
    gap: SPACING.sm,
  },
  listItemWrap: {
    width: '100%',
    maxWidth: LAYOUT.contentMaxWidth,
    alignSelf: 'center',
  },
});
