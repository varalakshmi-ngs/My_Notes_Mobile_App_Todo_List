import React, { useMemo, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { DateTime } from 'luxon';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type { CompositeScreenProps } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type {
  AppStackParamList,
  MainTabParamList,
} from '../../../app/AppNavigator';
import { AppIcon } from '../../../shared/components/AppIcon';
import { EmptyState } from '../../../shared/components/EmptyState';
import { ErrorState } from '../../../shared/components/ErrorState';
import { LoadingState } from '../../../shared/components/LoadingState';
import { PrimaryButton } from '../../../shared/components/PrimaryButton';
import { ScreenLayout } from '../../../shared/components/ScreenLayout';
import { SectionHeader } from '../../../shared/components/SectionHeader';
import { useToast } from '../../../shared/components/ToastProvider';
import {
  COLORS,
  LAYOUT,
  RADII,
  SHADOWS,
  SPACING,
  TYPOGRAPHY,
  WEB_FOCUS_RING,
} from '../../../shared/theme/theme';
import { isTaskOverdue } from '../../../shared/utils/dateTime';
import { mapApiErrorToSafeMessage } from '../../../shared/utils/errorMessages';
import { NotificationsBellButton } from '../../notifications/NotificationsBellButton';
import { ReminderCard } from '../../reminders/components/ReminderCard';
import { useUpcomingRemindersQuery } from '../../reminders/hooks/useReminderQueries';
import { TaskCard } from '../../tasks/components/TaskCard';
import {
  useDashboardSummaryQuery,
  useInfiniteTaskListQuery,
  useTaskMutations,
} from '../../tasks/hooks/useTaskQueries';
import { TaskApiError } from '../../tasks/services/taskService';
import type { TaskDto, TaskStatus } from '../../tasks/types/task.types';

export type DashboardScreenProps = CompositeScreenProps<
  BottomTabScreenProps<MainTabParamList, 'HomeTab'>,
  NativeStackScreenProps<AppStackParamList>
>;

export function DashboardScreen({ navigation }: DashboardScreenProps) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const isWide = width >= LAYOUT.wideBreakpoint;
  const { showToast } = useToast();

  const [dueTodayModalOpen, setDueTodayModalOpen] = useState(false);
  const [focusedTile, setFocusedTile] = useState<string | null>(null);

  const summaryQuery = useDashboardSummaryQuery();
  const activeDueTasksQuery = useInfiniteTaskListQuery({
    sort: 'dueDate_asc',
    limit: 25,
  });
  const upcomingRemindersQuery = useUpcomingRemindersQuery();
  const { completeMutation } = useTaskMutations();

  const allTodayTasks = useMemo(() => {
    const today = DateTime.local();
    const items = activeDueTasksQuery.data?.pages.flatMap(p => p.items) ?? [];
    return items.filter(task => {
      if (task.status === 'completed' || task.dueDate === null) {
        return false;
      }
      if (isTaskOverdue(task)) {
        return false;
      }
      const dueDt = DateTime.fromISO(task.dueDate).toLocal();
      return dueDt.isValid && dueDt.hasSame(today, 'day');
    });
  }, [activeDueTasksQuery.data?.pages]);

  const todayTasksPreview = useMemo(
    () => allTodayTasks.slice(0, 5),
    [allTodayTasks],
  );

  const upcomingReminders = (upcomingRemindersQuery.data?.items ?? []).slice(
    0,
    3,
  );

  const apiErr =
    summaryQuery.error instanceof TaskApiError
      ? summaryQuery.error.apiError
      : null;

  const todayLabel = DateTime.local().toFormat('cccc, LLL d');

  const navigateToTasksFilter = (opts: {
    status?: TaskStatus | 'all';
    overdueOnly?: boolean;
  }) => {
    navigation.navigate('TasksTab', {
      initialStatusFilter: opts.status,
      initialOverdueOnly: opts.overdueOnly === true,
      filterNonce: Date.now(),
    });
  };

  const handleCompleteTask = async (task: TaskDto) => {
    try {
      await completeMutation.mutateAsync({
        taskId: task.id,
        version: task.version,
      });
      showToast({ message: 'Task completed.', tone: 'success' });
    } catch (err) {
      if (err instanceof TaskApiError) {
        showToast({
          message: mapApiErrorToSafeMessage(err.apiError, 'task'),
          tone: 'error',
        });
      }
    }
  };

  const pendingCount = summaryQuery.isSuccess
    ? summaryQuery.data.byStatus.pending
    : 0;
  const inProgressCount = summaryQuery.isSuccess
    ? summaryQuery.data.byStatus.in_progress
    : 0;
  const completedCount = summaryQuery.isSuccess
    ? summaryQuery.data.byStatus.completed
    : 0;
  const overdueCount = summaryQuery.isSuccess
    ? summaryQuery.data.overdueCount
    : 0;
  const totalFromBuckets = pendingCount + inProgressCount + completedCount;
  const reliableTotal = summaryQuery.isSuccess
    ? Math.max(summaryQuery.data.total, totalFromBuckets)
    : 0;
  const completionPct =
    reliableTotal > 0 ? Math.round((completedCount / reliableTotal) * 100) : 0;

  const overviewTiles = [
    {
      key: 'total',
      label: 'Total',
      count: summaryQuery.data?.total ?? 0,
      countTestID: 'stat-total',
      btnTestID: 'overview-total-btn',
      accessibilityLabel: `Total tasks: ${
        summaryQuery.data?.total ?? 0
      }. Open all tasks`,
      isOverdue: false,
      onPress: () => navigateToTasksFilter({ status: 'all' }),
    },
    {
      key: 'pending',
      label: 'Pending',
      count: pendingCount,
      countTestID: 'stat-pending',
      btnTestID: 'overview-pending-btn',
      accessibilityLabel: `Pending tasks: ${pendingCount}. Filter by pending`,
      isOverdue: false,
      onPress: () => navigateToTasksFilter({ status: 'pending' }),
    },
    {
      key: 'in_progress',
      label: 'In progress',
      count: inProgressCount,
      countTestID: 'stat-in-progress',
      btnTestID: 'overview-in-progress-btn',
      accessibilityLabel: `In progress tasks: ${inProgressCount}. Filter by in progress`,
      isOverdue: false,
      onPress: () => navigateToTasksFilter({ status: 'in_progress' }),
    },
    {
      key: 'overdue',
      label: 'Overdue',
      count: overdueCount,
      countTestID: 'stat-overdue',
      btnTestID: 'overview-overdue-btn',
      accessibilityLabel: `Overdue tasks: ${overdueCount}. Filter by overdue`,
      isOverdue: overdueCount > 0,
      onPress: () => navigateToTasksFilter({ overdueOnly: true }),
    },
    {
      key: 'completed',
      label: 'Completed',
      count: completedCount,
      countTestID: 'stat-completed',
      btnTestID: 'overview-completed-btn',
      accessibilityLabel: `Completed tasks: ${completedCount}. Filter by completed`,
      isOverdue: false,
      onPress: () => navigateToTasksFilter({ status: 'completed' }),
    },
  ];

  const todaySection = (
    <View style={styles.section} testID="dashboard-today-section">
      <SectionHeader
        title="Due today"
        action={
          <PrimaryButton
            label="View all"
            variant="ghost"
            size="sm"
            onPress={() => setDueTodayModalOpen(true)}
            testID="dashboard-view-tasks-btn"
          />
        }
      />

      {activeDueTasksQuery.isPending ? (
        <LoadingState compact message="Checking today’s tasks…" />
      ) : todayTasksPreview.length === 0 ? (
        <View style={styles.compactZeroRow} testID="dashboard-no-today">
          <AppIcon name="calendar" size={16} color={COLORS.textSecondary} />
          <Text style={styles.compactZeroText}>Nothing due today</Text>
          <PrimaryButton
            label="New task"
            variant="ghost"
            size="sm"
            onPress={() => navigation.navigate('TaskForm', { mode: 'create' })}
          />
        </View>
      ) : (
        <View style={styles.cardList}>
          {todayTasksPreview.map(task => (
            <TaskCard
              key={task.id}
              task={task}
              testID={`today-card-${task.id}`}
              onToggleComplete={selected => {
                handleCompleteTask(selected).catch(() => undefined);
              }}
              onPress={selected =>
                navigation.navigate('TaskDetail', { taskId: selected.id })
              }
            />
          ))}
        </View>
      )}
    </View>
  );

  const remindersSection = (
    <View style={styles.section} testID="dashboard-upcoming-reminders">
      <SectionHeader
        title="Upcoming reminders"
        action={
          <PrimaryButton
            label="Manage"
            variant="ghost"
            size="sm"
            onPress={() => navigation.navigate('RemindersTab')}
            testID="dashboard-view-reminders-btn"
          />
        }
      />

      {upcomingRemindersQuery.isPending ? (
        <LoadingState compact message="Loading upcoming reminders…" />
      ) : upcomingReminders.length === 0 ? (
        <View style={styles.compactZeroRow} testID="dashboard-no-reminders">
          <AppIcon name="reminders" size={16} color={COLORS.textSecondary} />
          <Text style={styles.compactZeroText}>No upcoming reminders</Text>
          <PrimaryButton
            label="Schedule"
            variant="ghost"
            size="sm"
            onPress={() =>
              navigation.navigate('ReminderEditor', { mode: 'create' })
            }
          />
        </View>
      ) : (
        <View style={styles.cardList}>
          {upcomingReminders.map(rem => (
            <ReminderCard
              key={rem.id}
              reminder={rem}
              testID={`dashboard-reminder-${rem.id}`}
              onPress={selected =>
                navigation.navigate('ReminderEditor', {
                  mode: 'edit',
                  reminderId: selected.id,
                  initialReminder: selected,
                })
              }
            />
          ))}
        </View>
      )}
    </View>
  );

  const overdueSection = (
    <View style={styles.section} testID="dashboard-overdue-section">
      <SectionHeader
        title="Overdue"
        action={
          overdueCount > 0 ? (
            <PrimaryButton
              label="See overdue"
              variant="ghost"
              size="sm"
              onPress={() => navigateToTasksFilter({ overdueOnly: true })}
              testID="dashboard-see-overdue-btn"
            />
          ) : undefined
        }
      />

      {(summaryQuery.data?.overduePreview.length ?? 0) === 0 ? (
        <View style={styles.compactZeroRow} testID="dashboard-no-overdue">
          <AppIcon name="check" size={16} color={COLORS.successText} />
          <Text style={styles.compactZeroText}>No overdue tasks</Text>
        </View>
      ) : (
        <View style={styles.cardList}>
          {summaryQuery.data?.overduePreview.map(task => (
            <TaskCard
              key={task.id}
              task={task}
              testID={`overdue-card-${task.id}`}
              onToggleComplete={selected => {
                handleCompleteTask(selected).catch(() => undefined);
              }}
              onPress={selected =>
                navigation.navigate('TaskDetail', { taskId: selected.id })
              }
            />
          ))}
        </View>
      )}
    </View>
  );

  return (
    <ScreenLayout
      testID="dashboard-screen"
      refreshControl={
        <RefreshControl
          refreshing={
            summaryQuery.isRefetching ||
            activeDueTasksQuery.isRefetching ||
            upcomingRemindersQuery.isRefetching
          }
          onRefresh={() => {
            summaryQuery.refetch().catch(() => undefined);
            activeDueTasksQuery.refetch().catch(() => undefined);
            upcomingRemindersQuery.refetch().catch(() => undefined);
          }}
        />
      }
    >
      <View style={styles.heroHeader}>
        <View style={styles.heroText}>
          <Text
            accessibilityRole="header"
            style={styles.title}
            testID="dashboard-today-heading"
          >
            Today
          </Text>
          <Text style={styles.subtitle} testID="dashboard-date-label">
            {todayLabel}
          </Text>
        </View>
        <View style={styles.heroActions}>
          <NotificationsBellButton testID="dashboard-notifications-btn" />
          <PrimaryButton
            label="New task"
            iconName="plus"
            size="sm"
            onPress={() => navigation.navigate('TaskForm', { mode: 'create' })}
            testID="dashboard-create-task-btn"
          />
        </View>
      </View>

      {summaryQuery.isPending ? (
        <LoadingState
          message="Loading your overview…"
          testID="dashboard-loading"
        />
      ) : null}

      {summaryQuery.isError ? (
        <ErrorState
          title="Couldn’t load overview"
          message={mapApiErrorToSafeMessage(apiErr, 'task')}
          onRetry={() => {
            summaryQuery.refetch().catch(() => undefined);
          }}
          testID="dashboard-error"
        />
      ) : null}

      {summaryQuery.isSuccess ? (
        <>
          <View style={styles.overviewPanel} testID="dashboard-summary-strip">
            <View style={styles.overviewHeader}>
              <Text style={styles.overviewTitle}>Task overview</Text>
              <Text style={styles.overviewScope}>
                {reliableTotal > 0
                  ? `${completedCount} of ${reliableTotal} completed (${completionPct}%)`
                  : 'All tasks'}
              </Text>
            </View>

            <View style={styles.overviewTiles}>
              {overviewTiles.map(tile => (
                <Pressable
                  key={tile.key}
                  onPress={tile.onPress}
                  onFocus={() => setFocusedTile(tile.key)}
                  onBlur={() =>
                    setFocusedTile(prev => (prev === tile.key ? null : prev))
                  }
                  accessibilityRole="button"
                  accessibilityLabel={tile.accessibilityLabel}
                  testID={tile.btnTestID}
                  style={({ pressed }) => [
                    styles.overviewTile,
                    tile.isOverdue ? styles.overviewTileOverdue : null,
                    pressed ? styles.overviewTilePressed : null,
                    focusedTile === tile.key ? WEB_FOCUS_RING : null,
                    Platform.OS === 'web'
                      ? ({ cursor: 'pointer' } as object)
                      : null,
                  ]}
                >
                  <View style={styles.tileTopRow}>
                    <Text
                      style={[
                        styles.tileValue,
                        tile.isOverdue ? styles.tileValueOverdue : null,
                      ]}
                      testID={tile.countTestID}
                    >
                      {tile.count}
                    </Text>
                    <AppIcon
                      name="chevronRight"
                      size={14}
                      color={
                        tile.isOverdue
                          ? COLORS.overviewOverdueText
                          : COLORS.overviewTextMuted
                      }
                    />
                  </View>
                  <Text
                    style={[
                      styles.tileLabel,
                      tile.isOverdue ? styles.tileLabelOverdue : null,
                    ]}
                    numberOfLines={1}
                  >
                    {tile.label}
                  </Text>
                </Pressable>
              ))}
            </View>

            {reliableTotal > 0 ? (
              <View style={styles.progressTrack}>
                <View
                  style={[styles.progressFill, { width: `${completionPct}%` }]}
                />
              </View>
            ) : null}
          </View>

          {isWide ? (
            <View style={styles.desktopColumns}>
              <View style={styles.mainColumn}>{todaySection}</View>
              <View style={styles.companionColumn}>
                {remindersSection}
                {overdueSection}
              </View>
            </View>
          ) : (
            <View style={styles.mobileStack}>
              {todaySection}
              {remindersSection}
              {overdueCount > 0 ? overdueSection : null}
            </View>
          )}
        </>
      ) : null}

      <Modal
        visible={dueTodayModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setDueTodayModalOpen(false)}
      >
        <View
          style={[
            styles.modalBackdrop,
            isWide ? styles.modalBackdropCenter : styles.modalBackdropBottom,
          ]}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close due today list"
            style={StyleSheet.absoluteFill}
            onPress={() => setDueTodayModalOpen(false)}
          />
          <View
            accessibilityViewIsModal
            testID="due-today-detail-sheet"
            style={[
              styles.modalPanel,
              isWide ? styles.modalPanelDesktop : styles.modalPanelMobile,
              !isWide
                ? { paddingBottom: Math.max(insets.bottom, SPACING.md) }
                : null,
            ]}
          >
            <View style={styles.modalHeader}>
              <View style={styles.modalTitleGroup}>
                <Text accessibilityRole="header" style={styles.modalTitle}>
                  Due today
                </Text>
                <Text style={styles.modalSubtitle}>{todayLabel}</Text>
              </View>
              <Pressable
                onPress={() => setDueTodayModalOpen(false)}
                accessibilityRole="button"
                accessibilityLabel="Close due today"
                hitSlop={8}
                style={styles.modalCloseBtn}
                testID="due-today-close-btn"
              >
                <AppIcon name="close" size={18} color={COLORS.textSecondary} />
              </Pressable>
            </View>

            <ScrollView
              style={styles.modalScroll}
              contentContainerStyle={styles.modalScrollContent}
            >
              {allTodayTasks.length === 0 ? (
                <EmptyState
                  iconName="calendar"
                  title="Nothing due today"
                  description="Tasks scheduled for before midnight today appear here."
                  actionLabel="New task"
                  onAction={() => {
                    setDueTodayModalOpen(false);
                    navigation.navigate('TaskForm', { mode: 'create' });
                  }}
                />
              ) : (
                allTodayTasks.map(task => (
                  <TaskCard
                    key={task.id}
                    task={task}
                    onToggleComplete={selected => {
                      handleCompleteTask(selected).catch(() => undefined);
                    }}
                    onPress={selected => {
                      setDueTodayModalOpen(false);
                      navigation.navigate('TaskDetail', {
                        taskId: selected.id,
                      });
                    }}
                  />
                ))
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </ScreenLayout>
  );
}

const styles = StyleSheet.create({
  heroHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: SPACING.md,
  },
  heroText: {
    flex: 1,
    minWidth: 120,
    gap: 2,
  },
  heroActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    flexShrink: 0,
  },
  title: {
    ...TYPOGRAPHY.display,
    color: COLORS.textPrimary,
  },
  subtitle: {
    ...TYPOGRAPHY.subhead,
    color: COLORS.textSecondary,
  },
  overviewPanel: {
    backgroundColor: COLORS.overviewBg,
    borderColor: COLORS.overviewBorder,
    borderWidth: 1,
    borderRadius: RADII.lg,
    borderCurve: 'continuous',
    padding: SPACING.md,
    gap: SPACING.smd,
  },
  overviewHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: SPACING.xs,
  },
  overviewTitle: {
    ...TYPOGRAPHY.headline,
    fontSize: 16,
    color: COLORS.overviewText,
  },
  overviewScope: {
    ...TYPOGRAPHY.caption,
    fontSize: 13,
    color: COLORS.overviewTextMuted,
  },
  overviewTiles: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  overviewTile: {
    flexGrow: 1,
    flexBasis: 100,
    minHeight: 56,
    backgroundColor: COLORS.overviewTileBg,
    borderColor: COLORS.overviewTileBorder,
    borderWidth: 1,
    borderRadius: RADII.md,
    borderCurve: 'continuous',
    paddingHorizontal: SPACING.smd,
    paddingVertical: SPACING.sm,
    justifyContent: 'space-between',
    gap: 2,
  },
  overviewTileOverdue: {
    backgroundColor: COLORS.overviewOverdueBg,
    borderColor: COLORS.overviewOverdueBorder,
  },
  overviewTilePressed: {
    backgroundColor: COLORS.overviewTilePressed,
  },
  tileTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.xs,
  },
  tileValue: {
    ...TYPOGRAPHY.statNumber,
    fontSize: 20,
    lineHeight: 24,
    color: COLORS.overviewText,
  },
  tileValueOverdue: {
    color: COLORS.overviewOverdueText,
  },
  tileLabel: {
    ...TYPOGRAPHY.caption,
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.overviewTextMuted,
  },
  tileLabelOverdue: {
    color: COLORS.overviewOverdueText,
  },
  progressTrack: {
    height: 6,
    borderRadius: RADII.full,
    backgroundColor: COLORS.overviewBorder,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: RADII.full,
    backgroundColor: COLORS.primary,
  },
  compactZeroRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    borderCurve: 'continuous',
    paddingHorizontal: SPACING.smd,
    paddingVertical: SPACING.smd,
  },
  compactZeroText: {
    flex: 1,
    minWidth: 0,
    ...TYPOGRAPHY.subhead,
    color: COLORS.textSecondary,
  },
  desktopColumns: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.lg,
  },
  mainColumn: {
    flex: 2,
    minWidth: 0,
    gap: SPACING.lg,
  },
  companionColumn: {
    flex: 1,
    minWidth: 280,
    maxWidth: 380,
    gap: SPACING.lg,
  },
  mobileStack: {
    gap: SPACING.lg,
  },
  section: {
    gap: SPACING.smd,
  },
  cardList: {
    gap: SPACING.sm,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: COLORS.overlay,
  },
  modalBackdropCenter: {
    justifyContent: 'center',
    alignItems: 'center',
    padding: SPACING.md,
  },
  modalBackdropBottom: {
    justifyContent: 'flex-end',
  },
  modalPanel: {
    backgroundColor: COLORS.surface,
    borderColor: COLORS.border,
    borderWidth: 1,
    boxShadow: SHADOWS.overlay,
  },
  modalPanelDesktop: {
    width: '100%',
    maxWidth: 520,
    borderRadius: RADII.lg,
    borderCurve: 'continuous',
    padding: SPACING.lg,
    gap: SPACING.md,
  },
  modalPanelMobile: {
    width: '100%',
    maxHeight: '80%',
    borderTopLeftRadius: RADII.xl,
    borderTopRightRadius: RADII.xl,
    borderCurve: 'continuous',
    padding: SPACING.md,
    gap: SPACING.md,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  modalTitleGroup: {
    gap: 2,
  },
  modalTitle: {
    ...TYPOGRAPHY.title,
    color: COLORS.textPrimary,
  },
  modalSubtitle: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
  },
  modalCloseBtn: {
    minWidth: 36,
    minHeight: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalScroll: {
    maxHeight: 420,
  },
  modalScrollContent: {
    gap: SPACING.sm,
  },
});
