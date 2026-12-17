import React, { useMemo, useRef, useState } from 'react';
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
import {
  BottomScrim,
  FloatingActionButton,
} from '../../../shared/components/FloatingActionButton';
import { GradientHeroBackground } from '../../../shared/components/GradientHeroBackground';
import { AllDoneIllustration } from '../../../shared/components/Illustrations';
import { LoadingState } from '../../../shared/components/LoadingState';
import { SyncStatusBanner } from '../../../shared/components/SyncStatusBanner';
import {
  AnimatedProgressRing,
  CountUpNumber,
  StaggeredItem,
} from '../../../shared/components/MotionPrimitives';
import { PrimaryButton } from '../../../shared/components/PrimaryButton';
import { SectionHeader } from '../../../shared/components/SectionHeader';
import { SkeletonCardList } from '../../../shared/components/Skeleton';
import { useToast } from '../../../shared/components/ToastProvider';
import {
  LAYOUT,
  RADII,
  SPACING,
  useAppTheme,
} from '../../../shared/theme/theme';
import {
  formatFriendlyReminderTime,
  formatRepeatRuleLabel,
  isTaskOverdue,
} from '../../../shared/utils/dateTime';
import { mapApiErrorToSafeMessage } from '../../../shared/utils/errorMessages';
import { getFirstNameTitleCase } from '../../../shared/utils/textFormat';
import { useAuth } from '../../auth/hooks/useAuth';
import { NotificationsBellButton } from '../../notifications/NotificationsBellButton';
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

function getTimeGreeting(firstName?: string): string {
  const hour = DateTime.local().hour;
  const base =
    hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  return firstName ? `${base}, ${firstName}` : base;
}

function formatRelativeCountdown(isoDate: string): string {
  const dt = DateTime.fromISO(isoDate).toLocal();
  if (!dt.isValid) {
    return '';
  }
  const diffMins = Math.round(dt.diff(DateTime.local(), 'minutes').minutes);
  if (diffMins <= 0) {
    return 'DUE NOW';
  }
  if (diffMins < 60) {
    return `IN ${diffMins} MIN`;
  }
  const hours = Math.floor(diffMins / 60);
  const mins = diffMins % 60;
  if (hours < 24) {
    return mins > 0 ? `IN ${hours}H ${mins}M` : `IN ${hours}H`;
  }
  const days = Math.floor(hours / 24);
  return days === 1 ? 'TOMORROW' : `IN ${days} DAYS`;
}

export function DashboardScreen({ navigation }: DashboardScreenProps) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { colors, typography, cardElevation, shadows, isDark } = useAppTheme();
  const { user } = useAuth();
  const isWide = width >= LAYOUT.wideBreakpoint;
  const { showToast } = useToast();

  const [dueTodayModalOpen, setDueTodayModalOpen] = useState(false);
  const [fabCollapsed, setFabCollapsed] = useState(true);
  const lastScrollYRef = useRef(0);

  const summaryQuery = useDashboardSummaryQuery();
  const activeDueTasksQuery = useInfiniteTaskListQuery({
    sort: 'dueDate_asc',
    limit: 25,
  });
  const upcomingRemindersQuery = useUpcomingRemindersQuery();
  const { completeMutation } = useTaskMutations();

  const allActiveItems = useMemo(
    () => activeDueTasksQuery.data?.pages.flatMap(p => p.items) ?? [],
    [activeDueTasksQuery.data?.pages],
  );

  const allTodayTasks = useMemo(() => {
    const today = DateTime.local();
    return allActiveItems.filter(task => {
      if (task.status === 'completed' || task.dueDate === null) {
        return false;
      }
      if (isTaskOverdue(task)) {
        return false;
      }
      const dueDt = DateTime.fromISO(task.dueDate).toLocal();
      return dueDt.isValid && dueDt.hasSame(today, 'day');
    });
  }, [allActiveItems]);

  const todayTasksPreview = useMemo(
    () => allTodayTasks.slice(0, 5),
    [allTodayTasks],
  );

  const upcomingReminders = (upcomingRemindersQuery.data?.items ?? []).slice(
    0,
    5,
  );

  const nextUpItem = useMemo(() => {
    const now = DateTime.local();
    const upcomingTask = allActiveItems.find(task => {
      if (task.status === 'completed' || !task.dueDate) {
        return false;
      }
      const dt = DateTime.fromISO(task.dueDate).toLocal();
      return dt.isValid && dt > now;
    });
    const upcomingRem = (upcomingRemindersQuery.data?.items ?? []).find(rem => {
      const dt = DateTime.fromISO(rem.scheduledAt).toLocal();
      return dt.isValid && dt > now;
    });

    if (upcomingTask && upcomingRem) {
      const tMs = DateTime.fromISO(upcomingTask.dueDate!).toMillis();
      const rMs = DateTime.fromISO(upcomingRem.scheduledAt).toMillis();
      if (tMs <= rMs) {
        return { kind: 'task' as const, task: upcomingTask, at: upcomingTask.dueDate! };
      }
      return { kind: 'reminder' as const, reminder: upcomingRem, at: upcomingRem.scheduledAt };
    }
    if (upcomingTask) {
      return { kind: 'task' as const, task: upcomingTask, at: upcomingTask.dueDate! };
    }
    if (upcomingRem) {
      return { kind: 'reminder' as const, reminder: upcomingRem, at: upcomingRem.scheduledAt };
    }
    return null;
  }, [allActiveItems, upcomingRemindersQuery.data?.items]);

  const apiErr =
    summaryQuery.error instanceof TaskApiError
      ? summaryQuery.error.apiError
      : null;

  const firstName = getFirstNameTitleCase(user?.name);
  const greeting = getTimeGreeting(firstName);
  const todayLabel = DateTime.local().toFormat('cccc, LLL d').toUpperCase();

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
  const totalCount = summaryQuery.data?.total ?? 0;
  const totalFromBuckets = pendingCount + inProgressCount + completedCount;
  const reliableTotal = summaryQuery.isSuccess
    ? Math.max(totalCount, totalFromBuckets)
    : 0;
  const completionRatio =
    reliableTotal > 0 ? completedCount / reliableTotal : 0;
  const remainingCount = Math.max(0, reliableTotal - completedCount);
  const isAllDone = reliableTotal > 0 && completedCount >= reliableTotal;

  const progressMessage = useMemo(() => {
    if (reliableTotal === 0) {
      return 'Add your first task to get started.';
    }
    if (isAllDone) {
      return 'All done for today. Enjoy the momentum!';
    }
    if (remainingCount === 1) {
      return '1 to go, almost there.';
    }
    return `${remainingCount} to go, you’ve got this.`;
  }, [isAllDone, reliableTotal, remainingCount]);

  const statColumns: Array<{
    key: string;
    label: string;
    count: number;
    countTestID: string;
    btnTestID: string;
    accessibilityLabel: string;
    isDanger?: boolean;
    onPress: () => void;
  }> = [
    {
      key: 'pending',
      label: 'Pending',
      count: pendingCount,
      countTestID: 'stat-pending',
      btnTestID: 'overview-pending-btn',
      accessibilityLabel: `Pending tasks: ${pendingCount}. Filter by pending`,
      onPress: () => navigateToTasksFilter({ status: 'pending' }),
    },
    {
      key: 'in_progress',
      label: 'In progress',
      count: inProgressCount,
      countTestID: 'stat-in-progress',
      btnTestID: 'overview-in-progress-btn',
      accessibilityLabel: `In progress tasks: ${inProgressCount}. Filter by in progress`,
      onPress: () => navigateToTasksFilter({ status: 'in_progress' }),
    },
    {
      key: 'overdue',
      label: 'Overdue',
      count: overdueCount,
      countTestID: 'stat-overdue',
      btnTestID: 'overview-overdue-btn',
      accessibilityLabel: `Overdue tasks: ${overdueCount}. Filter by overdue`,
      isDanger: overdueCount > 0,
      onPress: () => navigateToTasksFilter({ overdueOnly: true }),
    },
    {
      key: 'completed',
      label: 'Completed',
      count: completedCount,
      countTestID: 'stat-completed',
      btnTestID: 'overview-completed-btn',
      accessibilityLabel: `Completed tasks: ${completedCount}. Filter by completed`,
      onPress: () => navigateToTasksFilter({ status: 'completed' }),
    },
  ];

  const overdueSection = (
    <View style={styles.section} testID="dashboard-overdue-section">
      <SectionHeader
        title={`Overdue (${summaryQuery.data?.overduePreview.length ?? 0})`}
        action={
          overdueCount > 0 ? (
            <PrimaryButton
              label="See all"
              variant="ghost"
              size="sm"
              trailingIconName="chevronRight"
              onPress={() => navigateToTasksFilter({ overdueOnly: true })}
              testID="dashboard-see-overdue-btn"
            />
          ) : undefined
        }
      />

      {(summaryQuery.data?.overduePreview.length ?? 0) === 0 ? (
        <View
          style={[
            styles.compactZeroRow,
            cardElevation,
            {
              backgroundColor: colors.surface,
              borderColor: isDark ? colors.border : 'transparent',
              borderWidth: isDark ? 1 : 0,
            },
          ]}
          testID="dashboard-no-overdue"
        >
          <AppIcon name="checkCircle" size={18} color={colors.successSolid} filled />
          <Text style={[typography.subhead, { color: colors.textSecondary }]}>
            No overdue tasks
          </Text>
        </View>
      ) : (
        <View style={styles.cardList}>
          {summaryQuery.data?.overduePreview.map((task, idx) => (
            <StaggeredItem key={task.id} index={idx}>
              <TaskCard
                task={task}
                testID={`overdue-card-${task.id}`}
                onToggleComplete={selected => {
                  handleCompleteTask(selected).catch(() => undefined);
                }}
                onPress={selected =>
                  navigation.navigate('TaskDetail', { taskId: selected.id })
                }
              />
            </StaggeredItem>
          ))}
        </View>
      )}
    </View>
  );

  const todaySection = (
    <View style={styles.section} testID="dashboard-today-section">
      <SectionHeader
        title={`Due today (${allTodayTasks.length})`}
        action={
          <PrimaryButton
            label="See all"
            variant="ghost"
            size="sm"
            trailingIconName="chevronRight"
            onPress={() => setDueTodayModalOpen(true)}
            testID="dashboard-view-tasks-btn"
          />
        }
      />

      {activeDueTasksQuery.isPending ? (
        <LoadingState compact message="Checking today’s tasks…" />
      ) : todayTasksPreview.length === 0 ? (
        <EmptyState
          illustration="homeToday"
          title="Nothing due today"
          description="You’re clear for today. Add a task whenever something comes up."
          actionLabel="Add task"
          onAction={() => navigation.navigate('TaskForm', { mode: 'create' })}
          testID="dashboard-no-today"
        />
      ) : (
        <View style={styles.cardList}>
          {todayTasksPreview.map((task, idx) => (
            <StaggeredItem key={task.id} index={idx}>
              <TaskCard
                task={task}
                testID={`today-card-${task.id}`}
                onToggleComplete={selected => {
                  handleCompleteTask(selected).catch(() => undefined);
                }}
                onPress={selected =>
                  navigation.navigate('TaskDetail', { taskId: selected.id })
                }
              />
            </StaggeredItem>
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
            label="See all"
            variant="ghost"
            size="sm"
            trailingIconName="chevronRight"
            onPress={() => navigation.navigate('RemindersTab')}
            testID="dashboard-view-reminders-btn"
          />
        }
      />

      {upcomingRemindersQuery.isPending ? (
        <LoadingState compact message="Loading upcoming reminders…" />
      ) : upcomingReminders.length === 0 ? (
        <View
          style={[
            styles.compactZeroRow,
            cardElevation,
            {
              backgroundColor: colors.surface,
              borderColor: isDark ? colors.border : 'transparent',
              borderWidth: isDark ? 1 : 0,
            },
          ]}
          testID="dashboard-no-reminders"
        >
          <AppIcon name="bell" size={18} color={colors.textTertiary} />
          <Text
            style={[
              typography.subhead,
              styles.compactZeroText,
              { color: colors.textSecondary },
            ]}
          >
            No upcoming reminders
          </Text>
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
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          snapToInterval={232}
          decelerationRate="fast"
          contentContainerStyle={styles.reminderCarousel}
        >
          {upcomingReminders.map(rem => {
            const title =
              rem.taskTitle ??
              rem.title ??
              (rem.taskId ? 'Task Reminder' : 'Reminder');
            const dt = DateTime.fromISO(rem.scheduledAt).setZone(rem.timezone);
            const timeStr = dt.isValid
              ? dt.toFormat('h:mm a')
              : formatFriendlyReminderTime(rem.scheduledAt, rem.timezone);
            const dayStr = dt.isValid
              ? dt.hasSame(DateTime.local(), 'day')
                ? 'Today'
                : dt.hasSame(DateTime.local().plus({ days: 1 }), 'day')
                  ? 'Tomorrow'
                  : dt.toFormat('ccc, LLL d')
              : '';

            return (
              <Pressable
                key={rem.id}
                testID={`dashboard-reminder-${rem.id}`}
                onPress={() =>
                  navigation.navigate('ReminderEditor', {
                    mode: 'edit',
                    reminderId: rem.id,
                    initialReminder: rem,
                  })
                }
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.reminderCarouselCard,
                  cardElevation,
                  {
                    backgroundColor: colors.surface,
                    borderColor: isDark ? colors.border : 'transparent',
                    borderWidth: isDark ? 1 : 0,
                    transform: pressed ? [{ scale: 0.98 }] : undefined,
                  },
                  Platform.OS === 'web'
                    ? ({ cursor: 'pointer' } as object)
                    : null,
                ]}
              >
                <View style={styles.carouselTop}>
                  <Text
                    style={[
                      typography.statNumber,
                      { color: colors.textPrimary, fontSize: 20, lineHeight: 26 },
                    ]}
                  >
                    {timeStr}
                  </Text>
                  {rem.taskId !== null ? (
                    <AppIcon name="link" size={14} color={colors.primary} />
                  ) : null}
                </View>
                {dayStr ? (
                  <Text style={[typography.caption, { color: colors.primarySoftText }]}>
                    {dayStr}
                  </Text>
                ) : null}
                <Text
                  style={[
                    typography.label,
                    { color: colors.textPrimary, marginTop: 4 },
                  ]}
                  numberOfLines={2}
                >
                  {title}
                </Text>
                <View style={styles.carouselFooter}>
                  <AppIcon name="repeat" size={12} color={colors.textTertiary} />
                  <Text style={[typography.caption, { color: colors.textSecondary }]}>
                    {formatRepeatRuleLabel(rem.repeatRule)}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </ScrollView>
      )}
    </View>
  );

  return (
    <View style={[styles.screenRoot, { backgroundColor: colors.background }]}>
      <ScrollView
        testID="dashboard-screen"
        style={styles.screenRoot}
        contentContainerStyle={{
          paddingBottom: isWide
            ? SPACING.xxl
            : LAYOUT.dockReserveHeight + insets.bottom,
        }}
        scrollEventThrottle={16}
        onScroll={event => {
          const y = event.nativeEvent.contentOffset.y;
          const delta = y - lastScrollYRef.current;
          if (delta > 12 && y > 60) {
            setFabCollapsed(true);
          } else if (delta < -10 || y < 30) {
            setFabCollapsed(false);
          }
          lastScrollYRef.current = y;
        }}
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
        <GradientHeroBackground
          animateBlobs
          style={[
            styles.gradientHeader,
            {
              paddingTop: Math.max(insets.top + 14, 22),
              paddingBottom: SPACING.lg + 4,
            },
          ]}
        >
          <View style={styles.headerInner}>
            <View style={styles.heroHeaderRow}>
              <View style={styles.heroText}>
                <Text
                  style={[typography.caption, styles.heroDate]}
                  testID="dashboard-date-label"
                >
                  {todayLabel}
                </Text>
                <Text
                  accessibilityRole="header"
                  style={[typography.title, styles.heroGreeting]}
                  testID="dashboard-today-heading"
                  adjustsFontSizeToFit
                  minimumFontScale={0.8}
                >
                  {greeting}
                </Text>
              </View>
              <NotificationsBellButton
                variant="glass"
                testID="dashboard-notifications-btn"
              />
            </View>

            {summaryQuery.isSuccess ? (
              <View
                style={styles.glassProgressCard}
                testID="dashboard-summary-strip"
              >
                <View style={styles.heroCardRow}>
                  {isAllDone ? (
                    <AllDoneIllustration size={80} />
                  ) : (
                    <AnimatedProgressRing
                      size={88}
                      strokeWidth={10}
                      progress={completionRatio}
                      trackColor="rgba(255, 255, 255, 0.22)"
                      progressColor="#FFFFFF"
                    >
                      <Text style={[typography.headline, styles.glassRingText]}>
                        {completedCount} of {reliableTotal}
                      </Text>
                    </AnimatedProgressRing>
                  )}

                  <View style={styles.heroCardCopy}>
                    <View style={styles.heroCardTitleRow}>
                      <Text style={[typography.headline, styles.glassTitle]}>
                        {isAllDone ? 'All done for today' : 'Overall progress'}
                      </Text>
                      <Pressable
                        onPress={() => navigateToTasksFilter({ status: 'all' })}
                        accessibilityRole="button"
                        accessibilityLabel={`Total tasks: ${totalCount}. Open all tasks`}
                        testID="overview-total-btn"
                        style={styles.glassTotalPill}
                      >
                        <Text style={[typography.caption, styles.glassTotalText]}>
                          All tasks:{' '}
                          <Text testID="stat-total">{totalCount}</Text>
                        </Text>
                      </Pressable>
                    </View>
                    <Text style={[typography.subhead, styles.glassSub]}>
                      {progressMessage}
                    </Text>
                  </View>
                </View>
              </View>
            ) : null}
          </View>
        </GradientHeroBackground>

        <View
          style={[
            styles.contentBody,
            {
              maxWidth: isWide
                ? LAYOUT.contentMaxWidth
                : LAYOUT.mobileShellMaxWidth,
            },
          ]}
        >
          {summaryQuery.isPending ? (
            <View testID="dashboard-loading">
              <SkeletonCardList count={3} />
            </View>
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
              {/* Single compact 4-column hairline stat strip (~76px height) */}
              <View
                style={[
                  styles.statStripCard,
                  cardElevation,
                  {
                    backgroundColor: colors.surface,
                    borderColor: isDark ? colors.border : 'transparent',
                    borderWidth: isDark ? 1 : 0,
                  },
                ]}
              >
                {statColumns.map((col, idx) => (
                  <React.Fragment key={col.key}>
                    {idx > 0 ? (
                      <View
                        style={[
                          styles.statDivider,
                          { backgroundColor: colors.divider },
                        ]}
                      />
                    ) : null}
                    <Pressable
                      onPress={col.onPress}
                      accessibilityRole="button"
                      accessibilityLabel={col.accessibilityLabel}
                      testID={col.btnTestID}
                      style={({ pressed }) => [
                        styles.statCol,
                        pressed ? { backgroundColor: colors.surfaceMuted } : null,
                        Platform.OS === 'web'
                          ? ({ cursor: 'pointer' } as object)
                          : null,
                      ]}
                    >
                      <CountUpNumber
                        value={col.count}
                        testID={col.countTestID}
                        style={[
                          typography.statNumber,
                          {
                            color: col.isDanger
                              ? colors.errorText
                              : colors.textPrimary,
                          },
                        ]}
                      />
                      <Text
                        style={[
                          typography.caption,
                          { color: colors.textSecondary },
                        ]}
                        numberOfLines={1}
                      >
                        {col.label}
                      </Text>
                    </Pressable>
                  </React.Fragment>
                ))}
              </View>

              <SyncStatusBanner />

              {/* Ink-gradient Next Up card */}
              {nextUpItem !== null ? (
                <GradientHeroBackground
                  variant="ink"
                  style={[styles.nextUpCard, cardElevation]}
                >
                  <View
                    style={styles.nextUpInner}
                    testID="dashboard-next-up-card"
                  >
                    <View style={styles.nextUpCopy}>
                      <View
                        style={[
                          styles.nextUpBadge,
                          { backgroundColor: colors.lime },
                        ]}
                      >
                        <Text style={[typography.caption, styles.nextUpBadgeText]}>
                          {formatRelativeCountdown(nextUpItem.at)}
                        </Text>
                      </View>
                      <Text
                        style={[typography.headline, styles.nextUpTitle]}
                        numberOfLines={2}
                      >
                        {nextUpItem.kind === 'task'
                          ? nextUpItem.task.title
                          : nextUpItem.reminder.title ??
                            nextUpItem.reminder.taskTitle ??
                            'Scheduled reminder'}
                      </Text>
                      <Text style={[typography.caption, styles.nextUpTime]}>
                        {DateTime.fromISO(nextUpItem.at)
                          .toLocal()
                          .toFormat('ccc, h:mm a')}
                      </Text>
                    </View>

                    <Pressable
                      onPress={() => {
                        if (nextUpItem.kind === 'task') {
                          navigation.navigate('TaskDetail', {
                            taskId: nextUpItem.task.id,
                          });
                        } else {
                          navigation.navigate('ReminderEditor', {
                            mode: 'edit',
                            reminderId: nextUpItem.reminder.id,
                            initialReminder: nextUpItem.reminder,
                          });
                        }
                      }}
                      accessibilityRole="button"
                      accessibilityLabel="Open next up item"
                      style={({ pressed }) => [
                        styles.nextUpArrowBtn,
                        { backgroundColor: colors.lime },
                        pressed ? styles.pressedScale : null,
                        Platform.OS === 'web'
                          ? ({ cursor: 'pointer' } as object)
                          : null,
                      ]}
                    >
                      <AppIcon name="arrowRight" size={20} color={colors.ink} />
                    </Pressable>
                  </View>
                </GradientHeroBackground>
              ) : null}

              {isWide ? (
                <View style={styles.desktopColumns}>
                  <View style={styles.mainColumn}>
                    {overdueCount > 0 ? overdueSection : null}
                    {todaySection}
                  </View>
                  <View style={styles.companionColumn}>
                    {remindersSection}
                    {overdueCount === 0 ? overdueSection : null}
                  </View>
                </View>
              ) : (
                <View style={styles.mobileStack}>
                  {overdueCount > 0 ? overdueSection : null}
                  {todaySection}
                  {remindersSection}
                </View>
              )}
            </>
          ) : null}
        </View>

        <Modal
          visible={dueTodayModalOpen}
          transparent
          animationType={isWide ? 'fade' : 'slide'}
          onRequestClose={() => setDueTodayModalOpen(false)}
        >
          <View
            style={[
              styles.modalBackdrop,
              isWide ? styles.modalBackdropCenter : styles.modalBackdropBottom,
              { backgroundColor: colors.overlay },
            ]}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close due today list"
              style={StyleSheet.absoluteFill}
              onPress={() => setDueTodayModalOpen(false)}
            />
            <View
              testID="due-today-modal"
              accessibilityViewIsModal
              style={[
                styles.modalCard,
                !isWide ? styles.modalSheet : null,
                {
                  backgroundColor: colors.surface,
                  borderColor: isDark ? colors.border : 'transparent',
                  borderWidth: isDark ? 1 : 0,
                  paddingBottom: Math.max(insets.bottom, SPACING.lg),
                  ...(Platform.OS === 'web'
                    ? ({ boxShadow: shadows.overlay } as object)
                    : null),
                },
              ]}
            >
              {!isWide ? (
                <View
                  style={[
                    styles.sheetHandle,
                    { backgroundColor: colors.divider },
                  ]}
                />
              ) : null}
              <View style={styles.modalHeader}>
                <Text
                  accessibilityRole="header"
                  style={[typography.title, { color: colors.textPrimary }]}
                >
                  Due today ({allTodayTasks.length})
                </Text>
                <Pressable
                  onPress={() => setDueTodayModalOpen(false)}
                  accessibilityRole="button"
                  accessibilityLabel="Close due today list"
                  testID="due-today-modal-close"
                  hitSlop={8}
                  style={styles.closeBtn}
                >
                  <AppIcon name="close" size={20} color={colors.textSecondary} />
                </Pressable>
              </View>

              <ScrollView
                style={styles.modalScroll}
                contentContainerStyle={styles.cardList}
              >
                {allTodayTasks.length === 0 ? (
                  <EmptyState
                    illustration="homeToday"
                    title="Nothing due today"
                    description="You’re clear for today. Create a task whenever something comes up."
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
      </ScrollView>

      <BottomScrim hasTabBar />

      <FloatingActionButton
        label="New task"
        collapsed={fabCollapsed}
        onPress={() => navigation.navigate('TaskForm', { mode: 'create' })}
        testID="dashboard-create-task-btn"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screenRoot: {
    flex: 1,
  },
  gradientHeader: {
    paddingHorizontal: SPACING.mld,
    borderBottomLeftRadius: 32,
    borderBottomRightRadius: 32,
  },
  headerInner: {
    width: '100%',
    maxWidth: LAYOUT.contentMaxWidth,
    alignSelf: 'center',
    gap: SPACING.md,
  },
  heroHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.md,
  },
  heroText: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  heroDate: {
    color: 'rgba(255, 255, 255, 0.80)',
    letterSpacing: 0.9,
    fontWeight: '600',
  },
  heroGreeting: {
    color: '#FFFFFF',
  },
  glassProgressCard: {
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    borderColor: 'rgba(255, 255, 255, 0.24)',
    borderWidth: 1,
    borderRadius: 22,
    padding: SPACING.md,
  },
  heroCardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  glassRingText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  heroCardCopy: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  heroCardTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    flexWrap: 'wrap',
  },
  glassTitle: {
    color: '#FFFFFF',
  },
  glassSub: {
    color: 'rgba(255, 255, 255, 0.86)',
  },
  glassTotalPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADII.full,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
  },
  glassTotalText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  contentBody: {
    width: '100%',
    alignSelf: 'center',
    paddingHorizontal: SPACING.mld,
    paddingTop: SPACING.mld,
    gap: SPACING.section,
  },
  statStripCard: {
    minHeight: 76,
    borderRadius: RADII.lg,
    borderCurve: 'continuous',
    flexDirection: 'row',
    alignItems: 'stretch',
    overflow: 'hidden',
  },
  statCol: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: SPACING.smd,
    paddingHorizontal: SPACING.xs,
    gap: 2,
  },
  statDivider: {
    width: 1,
    marginVertical: SPACING.md,
  },
  nextUpCard: {
    borderRadius: RADII.lg,
    borderCurve: 'continuous',
    padding: SPACING.mld,
  },
  nextUpInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  nextUpCopy: {
    flex: 1,
    minWidth: 0,
    gap: 6,
  },
  nextUpBadge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: RADII.full,
  },
  nextUpBadgeText: {
    color: '#0B1020',
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  nextUpTitle: {
    color: '#FFFFFF',
  },
  nextUpTime: {
    color: 'rgba(255, 255, 255, 0.72)',
  },
  nextUpArrowBtn: {
    width: 44,
    height: 44,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressedScale: {
    transform: [{ scale: 0.94 }],
  },
  desktopColumns: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.lg,
  },
  mainColumn: {
    flex: 1.35,
    minWidth: 0,
    gap: SPACING.section,
  },
  companionColumn: {
    flex: 1,
    minWidth: 0,
    gap: SPACING.section,
  },
  mobileStack: {
    gap: SPACING.section,
  },
  section: {
    gap: SPACING.smd,
  },
  cardList: {
    gap: SPACING.smd,
  },
  reminderCarousel: {
    gap: SPACING.smd,
    paddingRight: SPACING.lg,
  },
  reminderCarouselCard: {
    width: 220,
    borderRadius: RADII.lg,
    borderCurve: 'continuous',
    padding: SPACING.md,
    gap: 4,
  },
  carouselTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  carouselFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: SPACING.xs,
  },
  compactZeroRow: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm + 2,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.smd,
    borderRadius: RADII.lg,
    borderCurve: 'continuous',
  },
  compactZeroText: {
    flex: 1,
  },
  modalBackdrop: {
    flex: 1,
  },
  modalBackdropCenter: {
    justifyContent: 'center',
    alignItems: 'center',
    padding: SPACING.md,
  },
  modalBackdropBottom: {
    justifyContent: 'flex-end',
  },
  modalCard: {
    width: '100%',
    maxWidth: 520,
    maxHeight: '82%',
    borderRadius: RADII.lg,
    borderCurve: 'continuous',
    padding: SPACING.md,
    gap: SPACING.md,
  },
  modalSheet: {
    borderRadius: 0,
    borderTopLeftRadius: RADII.xl,
    borderTopRightRadius: RADII.xl,
  },
  sheetHandle: {
    width: 36,
    height: 4,
    borderRadius: RADII.full,
    alignSelf: 'center',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  closeBtn: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalScroll: {
    flexGrow: 0,
  },
});
