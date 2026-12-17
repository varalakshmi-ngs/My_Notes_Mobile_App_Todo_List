import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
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
import { ConfirmDialog } from '../../../shared/components/ConfirmDialog';
import { EmptyState } from '../../../shared/components/EmptyState';
import { ErrorState } from '../../../shared/components/ErrorState';
import { FilterChip } from '../../../shared/components/FilterChip';
import {
  BottomScrim,
  FloatingActionButton,
} from '../../../shared/components/FloatingActionButton';
import { LoadingState } from '../../../shared/components/LoadingState';
import { StaggeredItem } from '../../../shared/components/MotionPrimitives';
import { PrimaryButton } from '../../../shared/components/PrimaryButton';
import { SkeletonCardList } from '../../../shared/components/Skeleton';
import { useToast } from '../../../shared/components/ToastProvider';
import { useDebouncedValue } from '../../../shared/hooks/useDebouncedValue';
import {
  LAYOUT,
  RADII,
  SPACING,
  useAppTheme,
} from '../../../shared/theme/theme';
import { isTaskOverdue } from '../../../shared/utils/dateTime';
import { mapApiErrorToSafeMessage } from '../../../shared/utils/errorMessages';
import { TaskCard } from '../components/TaskCard';
import {
  DEFAULT_TASK_FILTERS,
  TaskFilterSheet,
  type TaskFilterSelection,
} from '../components/TaskFilterSheet';
import {
  useInfiniteTaskListQuery,
  useTaskMutations,
} from '../hooks/useTaskQueries';
import { TaskApiError } from '../services/taskService';
import type {
  TaskDto,
  TaskStatus,
} from '../types/task.types';

export type TaskListScreenProps = CompositeScreenProps<
  BottomTabScreenProps<MainTabParamList, 'TasksTab'>,
  NativeStackScreenProps<AppStackParamList>
>;

const QUICK_STATUS_TABS: Array<{
  label: string;
  value: TaskStatus | undefined;
}> = [
  { label: 'All', value: undefined },
  { label: 'Pending', value: 'pending' },
  { label: 'In Progress', value: 'in_progress' },
  { label: 'Completed', value: 'completed' },
];

type TaskGroupKey = 'overdue' | 'today' | 'tomorrow' | 'later' | 'completed';

const GROUP_ORDER: TaskGroupKey[] = [
  'overdue',
  'today',
  'tomorrow',
  'later',
  'completed',
];

const GROUP_META: Record<
  TaskGroupKey,
  { title: string; isDanger?: boolean }
> = {
  overdue: { title: 'Overdue', isDanger: true },
  today: { title: 'Today' },
  tomorrow: { title: 'Tomorrow' },
  later: { title: 'Later' },
  completed: { title: 'Completed' },
};

function getTaskGroup(task: TaskDto): TaskGroupKey {
  if (task.status === 'completed') {
    return 'completed';
  }
  if (isTaskOverdue(task)) {
    return 'overdue';
  }
  if (task.dueDate !== null) {
    const now = DateTime.local();
    const tomorrow = now.plus({ days: 1 });
    const dt = DateTime.fromISO(task.dueDate).toLocal();
    if (dt.isValid && dt.hasSame(now, 'day')) {
      return 'today';
    }
    if (dt.isValid && dt.hasSame(tomorrow, 'day')) {
      return 'tomorrow';
    }
  }
  return 'later';
}

function orderTasksByGroup(tasks: TaskDto[]): TaskDto[] {
  const buckets: Record<TaskGroupKey, TaskDto[]> = {
    overdue: [],
    today: [],
    tomorrow: [],
    later: [],
    completed: [],
  };
  for (const task of tasks) {
    buckets[getTaskGroup(task)].push(task);
  }
  return GROUP_ORDER.flatMap(key => buckets[key]);
}

export function TaskListScreen({ navigation, route }: TaskListScreenProps) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { colors, typography, cardElevation, isDark } = useAppTheme();
  const isWide = width >= LAYOUT.wideBreakpoint;
  const { showToast } = useToast();

  const [searchInput, setSearchInput] = useState('');
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<TaskDto | null>(null);
  const [headerCompact, setHeaderCompact] = useState(false);
  const [fabCollapsed, setFabCollapsed] = useState(false);
  const lastScrollYRef = useRef(0);

  const [filters, setFilters] = useState<TaskFilterSelection>({
    ...DEFAULT_TASK_FILTERS,
    overdueOnly: route.params?.initialOverdueOnly === true,
    status:
      route.params?.initialStatusFilter !== undefined &&
      route.params.initialStatusFilter !== 'all'
        ? route.params.initialStatusFilter
        : undefined,
  });

  useEffect(() => {
    const hasDrilldown =
      route.params?.filterNonce !== undefined ||
      route.params?.initialOverdueOnly === true ||
      route.params?.initialStatusFilter !== undefined;

    if (!hasDrilldown) {
      return;
    }

    setSearchInput('');
    if (route.params?.initialOverdueOnly === true) {
      setFilters({
        ...DEFAULT_TASK_FILTERS,
        status: undefined,
        overdueOnly: true,
      });
    } else if (
      route.params?.initialStatusFilter !== undefined &&
      route.params.initialStatusFilter !== 'all'
    ) {
      setFilters({
        ...DEFAULT_TASK_FILTERS,
        status: route.params.initialStatusFilter,
        overdueOnly: false,
      });
    } else if (route.params?.initialStatusFilter === 'all') {
      setFilters(DEFAULT_TASK_FILTERS);
    }
  }, [
    route.params?.filterNonce,
    route.params?.initialOverdueOnly,
    route.params?.initialStatusFilter,
  ]);

  const debouncedSearch = useDebouncedValue(searchInput.trim(), 300);

  const queryParams = useMemo(
    () => ({
      ...(filters.status !== undefined ? { status: filters.status } : {}),
      ...(filters.priority !== undefined ? { priority: filters.priority } : {}),
      ...(filters.overdueOnly ? { overdue: true } : {}),
      ...(debouncedSearch.length > 0 ? { search: debouncedSearch } : {}),
      sort: filters.sort,
      limit: 20,
    }),
    [debouncedSearch, filters],
  );

  const listQuery = useInfiniteTaskListQuery(queryParams);
  const { completeMutation, deleteMutation } = useTaskMutations();

  const items = useMemo(
    () => listQuery.data?.pages.flatMap(page => page.items) ?? [],
    [listQuery.data?.pages],
  );

  const orderedTasks = useMemo(() => orderTasksByGroup(items), [items]);

  const groupCounts = useMemo(() => {
    const counts: Record<TaskGroupKey, number> = {
      overdue: 0,
      today: 0,
      tomorrow: 0,
      later: 0,
      completed: 0,
    };
    for (const task of orderedTasks) {
      counts[getTaskGroup(task)] += 1;
    }
    return counts;
  }, [orderedTasks]);

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (filters.overdueOnly || filters.status !== undefined) {
      count += 1;
    }
    if (filters.priority !== undefined) {
      count += 1;
    }
    if (filters.sort !== 'createdAt_desc') {
      count += 1;
    }
    return count;
  }, [filters]);

  const hasAnyActiveFilter =
    searchInput.trim().length > 0 || activeFilterCount > 0;

  const handleResetFilters = () => {
    setSearchInput('');
    setFilters(DEFAULT_TASK_FILTERS);
  };

  const handleLoadMore = () => {
    if (
      listQuery.hasNextPage &&
      !listQuery.isFetchingNextPage &&
      !listQuery.isPending
    ) {
      listQuery.fetchNextPage().catch(() => undefined);
    }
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

  const handleConfirmDelete = async () => {
    if (deleteTarget === null) {
      return;
    }
    try {
      await deleteMutation.mutateAsync({
        taskId: deleteTarget.id,
        version: deleteTarget.version,
      });
      setDeleteTarget(null);
      showToast({ message: 'Task deleted.', tone: 'info' });
    } catch (err) {
      setDeleteTarget(null);
      if (err instanceof TaskApiError) {
        showToast({
          message: mapApiErrorToSafeMessage(err.apiError, 'task'),
          tone: 'error',
        });
      }
    }
  };

  const apiErr =
    listQuery.error instanceof TaskApiError ? listQuery.error.apiError : null;

  return (
    <View
      style={[styles.container, { backgroundColor: colors.background }]}
      testID="task-list-screen"
    >
      <View
        style={[
          styles.controlsOuter,
          headerCompact ? cardElevation : null,
          {
            backgroundColor: colors.background,
            borderBottomColor: headerCompact ? colors.divider : 'transparent',
            paddingTop: Math.max(insets.top + 8, SPACING.md),
          },
        ]}
      >
        <View style={styles.controlsInner}>
          <View style={styles.titleRow}>
            <Text
              accessibilityRole="header"
              style={[
                headerCompact ? typography.title : typography.display,
                { color: colors.textPrimary },
              ]}
            >
              Tasks
            </Text>
            <View
              style={[
                styles.countPill,
                { backgroundColor: colors.primarySoft },
              ]}
            >
              <Text
                style={[
                  typography.caption,
                  styles.tabular,
                  { color: colors.primarySoftText, fontWeight: '700' },
                ]}
              >
                {items.length}
              </Text>
            </View>
          </View>

          <View style={styles.toolbarRow}>
            <View
              style={[
                styles.searchWrap,
                cardElevation,
                {
                  backgroundColor: colors.surface,
                  borderColor: isDark ? colors.border : colors.divider,
                },
              ]}
            >
              <AppIcon name="search" size={18} color={colors.textTertiary} />
              <TextInput
                value={searchInput}
                onChangeText={setSearchInput}
                placeholder="Search tasks…"
                placeholderTextColor={colors.textTertiary}
                accessibilityLabel="Search tasks"
                returnKeyType="search"
                style={[
                  styles.searchInput,
                  typography.body,
                  { color: colors.textPrimary },
                  Platform.OS === 'web'
                    ? ({ outlineStyle: 'none' } as object)
                    : null,
                ]}
                testID="task-search-input"
              />
              {searchInput.length > 0 ? (
                <Pressable
                  onPress={() => setSearchInput('')}
                  accessibilityRole="button"
                  accessibilityLabel="Clear search"
                  hitSlop={8}
                  style={styles.clearSearchBtn}
                  testID="task-search-clear-btn"
                >
                  <AppIcon
                    name="close"
                    size={16}
                    color={colors.textSecondary}
                  />
                </Pressable>
              ) : null}
            </View>

            <Pressable
              onPress={() => setFilterSheetOpen(true)}
              accessibilityRole="button"
              accessibilityLabel={
                activeFilterCount > 0
                  ? `Filters, ${activeFilterCount} active`
                  : 'Filters'
              }
              testID="task-filters-open-btn"
              style={({ pressed }) => [
                styles.filterBtn,
                cardElevation,
                {
                  backgroundColor:
                    activeFilterCount > 0
                      ? colors.primarySoft
                      : colors.surface,
                  borderColor:
                    activeFilterCount > 0
                      ? colors.primary
                      : isDark
                        ? colors.border
                        : colors.divider,
                },
                pressed ? styles.filterBtnPressed : null,
                Platform.OS === 'web'
                  ? ({ cursor: 'pointer' } as object)
                  : null,
              ]}
            >
              <AppIcon
                name="sliders"
                size={20}
                color={
                  activeFilterCount > 0 ? colors.primary : colors.textPrimary
                }
              />
              {activeFilterCount > 0 ? (
                <View
                  style={[
                    styles.filterBadge,
                    { backgroundColor: colors.primary },
                  ]}
                >
                  <Text
                    style={[
                      styles.filterBadgeText,
                      { color: colors.primaryText },
                    ]}
                  >
                    {activeFilterCount}
                  </Text>
                </View>
              ) : null}
            </Pressable>
          </View>

          <View style={styles.quickFilterRow}>
            {QUICK_STATUS_TABS.map(tab => {
              const selected =
                !filters.overdueOnly && filters.status === tab.value;
              return (
                <FilterChip
                  key={tab.label}
                  label={tab.label}
                  selected={selected}
                  onPress={() =>
                    setFilters(prev => ({
                      ...prev,
                      status: tab.value,
                      overdueOnly: false,
                    }))
                  }
                />
              );
            })}
            {activeFilterCount > 0 ? (
              <FilterChip
                label="Clear"
                selected={false}
                onPress={handleResetFilters}
                testID="task-filters-reset-btn"
              />
            ) : null}
          </View>
        </View>
      </View>

      {listQuery.isPending && listQuery.fetchStatus === 'paused' ? (
        <View style={styles.paddedCenter}>
          <ErrorState
            title="You’re offline"
            message="Check your connection. Tasks will load automatically when you’re back online."
            retryLabel="Retry"
            onRetry={() => {
              listQuery.refetch().catch(() => undefined);
            }}
            testID="task-list-offline"
          />
        </View>
      ) : listQuery.isPending ? (
        <View style={styles.paddedCenter} testID="task-list-loading">
          <SkeletonCardList count={4} />
        </View>
      ) : listQuery.isError ? (
        <View style={styles.paddedCenter}>
          <ErrorState
            title="Couldn’t load tasks"
            message={mapApiErrorToSafeMessage(apiErr, 'task')}
            onRetry={() => {
              listQuery.refetch().catch(() => undefined);
            }}
            testID="task-list-error"
          />
        </View>
      ) : (
        <FlatList
          data={orderedTasks}
          keyExtractor={item => item.id}
          initialNumToRender={20}
          maxToRenderPerBatch={15}
          windowSize={5}
          contentInsetAdjustmentBehavior="automatic"
          keyboardShouldPersistTaps="handled"
          scrollEventThrottle={16}
          onScroll={event => {
            const y = event.nativeEvent.contentOffset.y;
            setHeaderCompact(y > 24);
            const delta = y - lastScrollYRef.current;
            if (delta > 12 && y > 60) {
              setFabCollapsed(true);
            } else if (delta < -10 || y < 30) {
              setFabCollapsed(false);
            }
            lastScrollYRef.current = y;
          }}
          contentContainerStyle={[
            styles.listContent,
            {
              paddingBottom:
                (isWide ? SPACING.xl : LAYOUT.dockReserveHeight) +
                insets.bottom,
            },
          ]}
          onRefresh={() => {
            listQuery.refetch().catch(() => undefined);
          }}
          refreshing={listQuery.isRefetching && !listQuery.isFetchingNextPage}
          onEndReached={handleLoadMore}
          onEndReachedThreshold={0.4}
          testID="task-flatlist"
          ListHeaderComponent={
            listQuery.fetchStatus === 'paused' ? (
              <View style={styles.listItemWrap}>
                <ErrorState
                  title="You’re offline"
                  message="Showing cached tasks. Updates will resume automatically when you’re back online."
                  retryLabel="Retry"
                  onRetry={() => {
                    listQuery.refetch().catch(() => undefined);
                  }}
                  testID="task-list-offline-banner"
                />
              </View>
            ) : undefined
          }
          renderItem={({ item, index }) => {
            const groupKey = getTaskGroup(item);
            const prevGroupKey =
              index > 0 ? getTaskGroup(orderedTasks[index - 1]) : null;
            const showHeader = index === 0 || prevGroupKey !== groupKey;
            const meta = GROUP_META[groupKey];
            return (
              <View style={styles.listItemWrap}>
                {showHeader ? (
                  <View style={styles.stickyHeaderWrap}>
                    <View style={styles.sectionHeaderRow}>
                      <Text
                        accessibilityRole="header"
                        style={[
                          typography.label,
                          styles.sectionHeaderText,
                          {
                            color: meta.isDanger
                              ? colors.errorText
                              : colors.textSecondary,
                          },
                        ]}
                      >
                        {meta.title}
                      </Text>
                      <View
                        style={[
                          styles.sectionCountBadge,
                          {
                            backgroundColor: meta.isDanger
                              ? colors.errorBg
                              : colors.surfaceMuted,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            typography.caption,
                            styles.tabular,
                            {
                              color: meta.isDanger
                                ? colors.errorText
                                : colors.textSecondary,
                              fontWeight: '700',
                            },
                          ]}
                        >
                          {groupCounts[groupKey]}
                        </Text>
                      </View>
                    </View>
                  </View>
                ) : null}
                <StaggeredItem index={index}>
                  <TaskCard
                    task={item}
                    onToggleComplete={selected => {
                      handleCompleteTask(selected).catch(() => undefined);
                    }}
                    onDelete={selected => setDeleteTarget(selected)}
                    onPress={selected =>
                      navigation.navigate('TaskDetail', { taskId: selected.id })
                    }
                  />
                </StaggeredItem>
              </View>
            );
          }}
          ListEmptyComponent={
            <View style={styles.listItemWrap}>
              <EmptyState
                illustration="tasks"
                title={
                  hasAnyActiveFilter ? 'No matching tasks' : 'No tasks yet'
                }
                description={
                  hasAnyActiveFilter
                    ? 'Adjust your search or filters to view more tasks.'
                    : 'Create your first task to start tracking due dates and reminders.'
                }
                actionLabel={hasAnyActiveFilter ? 'Clear filters' : 'New task'}
                onAction={
                  hasAnyActiveFilter
                    ? handleResetFilters
                    : () => navigation.navigate('TaskForm', { mode: 'create' })
                }
                testID="task-list-empty"
              />
            </View>
          }
          ListFooterComponent={
            listQuery.isFetchingNextPage ? (
              <LoadingState
                compact
                message="Loading more tasks…"
                testID="task-list-loading-more"
              />
            ) : listQuery.hasNextPage ? (
              <View style={[styles.listItemWrap, styles.loadMoreWrap]}>
                <PrimaryButton
                  label="Load more"
                  variant="secondary"
                  size="sm"
                  onPress={handleLoadMore}
                  testID="task-list-load-more-btn"
                />
              </View>
            ) : undefined
          }
        />
      )}

      <BottomScrim hasTabBar />

      <FloatingActionButton
        label="New task"
        collapsed={fabCollapsed}
        onPress={() => navigation.navigate('TaskForm', { mode: 'create' })}
        testID="task-list-create-btn"
      />

      <TaskFilterSheet
        visible={filterSheetOpen}
        current={filters}
        onApply={setFilters}
        onClose={() => setFilterSheetOpen(false)}
      />

      <ConfirmDialog
        visible={deleteTarget !== null}
        title="Delete task?"
        description={
          deleteTarget !== null
            ? `“${deleteTarget.title}” and its scheduled reminders will be removed.`
            : ''
        }
        confirmLabel="Delete"
        destructive
        loading={deleteMutation.isPending}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          handleConfirmDelete().catch(() => undefined);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  controlsOuter: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: SPACING.md,
    paddingBottom: SPACING.sm,
    zIndex: 10,
  },
  controlsInner: {
    width: '100%',
    maxWidth: LAYOUT.contentMaxWidth,
    alignSelf: 'center',
    gap: SPACING.smd,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  countPill: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: RADII.full,
  },
  toolbarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  searchWrap: {
    flex: 1,
    minHeight: 48,
    borderRadius: RADII.md,
    borderCurve: 'continuous',
    borderWidth: 1,
    paddingHorizontal: SPACING.smd,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  searchInput: {
    flex: 1,
    minHeight: 44,
    paddingVertical: SPACING.xs,
  },
  clearSearchBtn: {
    minWidth: 32,
    minHeight: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterBtn: {
    width: 48,
    height: 48,
    borderRadius: RADII.md,
    borderCurve: 'continuous',
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  filterBtnPressed: {
    opacity: 0.78,
  },
  filterBadge: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 18,
    height: 18,
    borderRadius: RADII.full,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterBadgeText: {
    fontSize: 10,
    lineHeight: 12,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  quickFilterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  listContent: {
    paddingHorizontal: SPACING.md,
    paddingTop: SPACING.xs,
  },
  listItemWrap: {
    width: '100%',
    maxWidth: LAYOUT.contentMaxWidth,
    alignSelf: 'center',
    marginBottom: SPACING.smd,
  },
  stickyHeaderWrap: {
    width: '100%',
    maxWidth: LAYOUT.contentMaxWidth,
    alignSelf: 'center',
    paddingTop: SPACING.smd,
    paddingBottom: SPACING.xs + 2,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  sectionHeaderText: {
    textTransform: 'uppercase',
    letterSpacing: 0.7,
    fontWeight: '700',
  },
  sectionCountBadge: {
    paddingHorizontal: 8,
    paddingVertical: 1,
    borderRadius: RADII.full,
  },
  tabular: {
    fontVariant: ['tabular-nums'],
  },
  paddedCenter: {
    padding: SPACING.md,
    maxWidth: LAYOUT.contentMaxWidth,
    width: '100%',
    alignSelf: 'center',
  },
  loadMoreWrap: {
    alignItems: 'center',
    paddingTop: SPACING.sm,
  },
});
