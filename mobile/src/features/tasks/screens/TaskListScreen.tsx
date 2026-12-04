import React, { useEffect, useMemo, useState } from 'react';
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
import { useToast } from '../../../shared/components/ToastProvider';
import { useDebouncedValue } from '../../../shared/hooks/useDebouncedValue';
import {
  COLORS,
  LAYOUT,
  RADII,
  SPACING,
  TYPOGRAPHY,
} from '../../../shared/theme/theme';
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
  TaskPriority,
  TaskSortOption,
  TaskStatus,
} from '../types/task.types';

export type TaskListScreenProps = CompositeScreenProps<
  BottomTabScreenProps<MainTabParamList, 'TasksTab'>,
  NativeStackScreenProps<AppStackParamList>
>;

const SORT_LABELS: Record<TaskSortOption, string> = {
  createdAt_desc: 'Newest',
  createdAt_asc: 'Oldest',
  dueDate_asc: 'Due soon',
  dueDate_desc: 'Due latest',
};

const STATUS_LABELS: Record<TaskStatus, string> = {
  pending: 'Pending',
  in_progress: 'In Progress',
  completed: 'Completed',
};

const PRIORITY_LABELS: Record<TaskPriority, string> = {
  high: 'High',
  medium: 'Medium',
  low: 'Low',
};

export function TaskListScreen({ navigation, route }: TaskListScreenProps) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const isWide = width >= LAYOUT.wideBreakpoint;
  const { showToast } = useToast();

  const [searchInput, setSearchInput] = useState('');
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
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
  const { completeMutation } = useTaskMutations();

  const items = useMemo(
    () => listQuery.data?.pages.flatMap(page => page.items) ?? [],
    [listQuery.data?.pages],
  );

  const activeFilterParts = useMemo(() => {
    const parts: string[] = [];
    if (filters.overdueOnly) {
      parts.push('Overdue');
    } else if (filters.status !== undefined) {
      parts.push(STATUS_LABELS[filters.status]);
    }
    if (filters.priority !== undefined) {
      parts.push(`${PRIORITY_LABELS[filters.priority]} priority`);
    }
    if (filters.sort !== 'createdAt_desc') {
      parts.push(SORT_LABELS[filters.sort]);
    }
    return parts;
  }, [filters]);

  const activeFilterCount = activeFilterParts.length;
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

  const apiErr =
    listQuery.error instanceof TaskApiError ? listQuery.error.apiError : null;

  return (
    <View style={styles.container} testID="task-list-screen">
      <View style={styles.controlsOuter}>
        <View style={styles.controlsInner}>
          <View style={styles.titleRow}>
            <Text accessibilityRole="header" style={styles.screenTitle}>
              Tasks
            </Text>
            <PrimaryButton
              label="New task"
              iconName="plus"
              size="sm"
              onPress={() =>
                navigation.navigate('TaskForm', { mode: 'create' })
              }
              testID="task-list-create-btn"
            />
          </View>

          <View style={styles.toolbarRow}>
            <View style={styles.searchWrap}>
              <AppIcon name="search" size={18} color={COLORS.textSecondary} />
              <TextInput
                value={searchInput}
                onChangeText={setSearchInput}
                placeholder="Search tasks…"
                placeholderTextColor={COLORS.textSecondary}
                accessibilityLabel="Search tasks"
                returnKeyType="search"
                style={[
                  styles.searchInput,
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
                    color={COLORS.textSecondary}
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
                activeFilterCount > 0 ? styles.filterBtnActive : null,
                pressed ? styles.pressed : null,
                Platform.OS === 'web'
                  ? ({ cursor: 'pointer' } as object)
                  : null,
              ]}
            >
              <AppIcon
                name="filter"
                size={16}
                color={
                  activeFilterCount > 0 ? COLORS.primary : COLORS.textPrimary
                }
              />
              <Text
                style={[
                  styles.filterBtnText,
                  activeFilterCount > 0 ? styles.filterBtnTextActive : null,
                ]}
              >
                {activeFilterCount > 0
                  ? `Filters (${activeFilterCount})`
                  : 'Filters'}
              </Text>
            </Pressable>
          </View>

          {activeFilterCount > 0 ? (
            <View style={styles.activeSummaryRow} testID="task-filter-summary">
              <Text style={styles.activeSummaryText} numberOfLines={1}>
                {activeFilterParts.join(' · ')}
              </Text>
              <PrimaryButton
                label="Clear"
                variant="ghost"
                size="sm"
                onPress={handleResetFilters}
                testID="task-filters-reset-btn"
              />
            </View>
          ) : null}
        </View>
      </View>

      {listQuery.isPending ? (
        <LoadingState message="Loading tasks…" testID="task-list-loading" />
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
          data={items}
          keyExtractor={item => item.id}
          contentInsetAdjustmentBehavior="automatic"
          keyboardShouldPersistTaps="handled"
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
          renderItem={({ item }) => (
            <View style={styles.listItemWrap}>
              <TaskCard
                task={item}
                onToggleComplete={selected => {
                  handleCompleteTask(selected).catch(() => undefined);
                }}
                onPress={selected =>
                  navigation.navigate('TaskDetail', { taskId: selected.id })
                }
              />
            </View>
          )}
          ListEmptyComponent={
            <View style={styles.listItemWrap}>
              <EmptyState
                iconName="tasks"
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
              <View style={styles.listItemWrap}>
                <PrimaryButton
                  label="Load more tasks"
                  variant="secondary"
                  onPress={handleLoadMore}
                  testID="task-list-load-more-btn"
                />
              </View>
            ) : undefined
          }
        />
      )}

      <TaskFilterSheet
        visible={filterSheetOpen}
        current={filters}
        onApply={setFilters}
        onClose={() => setFilterSheetOpen(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  controlsOuter: {
    backgroundColor: COLORS.surface,
    borderBottomColor: COLORS.border,
    borderBottomWidth: 1,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.smd,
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
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  screenTitle: {
    ...TYPOGRAPHY.display,
    color: COLORS.textPrimary,
  },
  toolbarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  searchWrap: {
    flex: 1,
    minWidth: 0,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    backgroundColor: COLORS.background,
    borderColor: COLORS.borderStrong,
    borderWidth: 1,
    borderRadius: RADII.sm,
    borderCurve: 'continuous',
    paddingHorizontal: SPACING.smd,
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    minHeight: 42,
    fontSize: 15,
    color: COLORS.textPrimary,
  },
  clearSearchBtn: {
    minWidth: 32,
    minHeight: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterBtn: {
    minHeight: 44,
    paddingHorizontal: SPACING.smd + 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs + 2,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADII.sm,
    borderCurve: 'continuous',
  },
  filterBtnActive: {
    backgroundColor: COLORS.primarySoft,
    borderColor: COLORS.primary,
  },
  filterBtnText: {
    ...TYPOGRAPHY.label,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  filterBtnTextActive: {
    color: COLORS.primarySoftText,
  },
  activeSummaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    backgroundColor: COLORS.primarySoft,
    borderRadius: RADII.sm,
    paddingLeft: SPACING.smd,
    paddingRight: SPACING.xs,
    paddingVertical: 2,
  },
  activeSummaryText: {
    flex: 1,
    minWidth: 0,
    ...TYPOGRAPHY.caption,
    color: COLORS.primarySoftText,
    fontWeight: '600',
  },
  pressed: {
    opacity: 0.78,
  },
  paddedCenter: {
    width: '100%',
    maxWidth: LAYOUT.contentMaxWidth,
    alignSelf: 'center',
    padding: SPACING.md,
  },
  listContent: {
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  listItemWrap: {
    width: '100%',
    maxWidth: LAYOUT.contentMaxWidth,
    alignSelf: 'center',
  },
});
