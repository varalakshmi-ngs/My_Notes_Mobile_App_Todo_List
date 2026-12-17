import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  SectionList,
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
import {
  LAYOUT,
  RADII,
  SPACING,
  useAppTheme,
} from '../../../shared/theme/theme';
import { mapApiErrorToSafeMessage } from '../../../shared/utils/errorMessages';
import { ReminderCard } from '../components/ReminderCard';
import {
  useInfiniteRemindersQuery,
  useNotificationState,
  useReminderMutations,
} from '../hooks/useReminderQueries';
import { ReminderApiError } from '../services/reminderService';
import type { ReminderDto, ReminderStatus } from '../types/reminder.types';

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

type ReminderGroupKey = 'today' | 'tomorrow' | 'later' | 'past';

const GROUP_ORDER: ReminderGroupKey[] = ['today', 'tomorrow', 'later', 'past'];

const GROUP_TITLES: Record<ReminderGroupKey, string> = {
  today: 'Today',
  tomorrow: 'Tomorrow',
  later: 'Later',
  past: 'Past',
};

function getReminderGroup(reminder: ReminderDto): ReminderGroupKey {
  const now = DateTime.local();
  const dt = DateTime.fromISO(reminder.scheduledAt).toLocal();
  if (!dt.isValid) {
    return 'later';
  }
  if (dt.hasSame(now, 'day')) {
    return 'today';
  }
  if (dt.hasSame(now.plus({ days: 1 }), 'day')) {
    return 'tomorrow';
  }
  if (dt < now.startOf('day')) {
    return 'past';
  }
  return 'later';
}

interface ReminderSection {
  key: ReminderGroupKey;
  title: string;
  count: number;
  data: ReminderDto[];
}

export function ReminderListScreen({
  navigation,
  route,
}: ReminderListScreenProps) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { colors, typography, cardElevation, shadows, isDark } = useAppTheme();
  const isWide = width >= LAYOUT.wideBreakpoint;
  const scopedTaskId = route.params?.taskId;
  const scopedTaskTitle = route.params?.taskTitle;
  const isStackedTaskView = (route.name as string) === 'ReminderList';
  const [statusFilter, setStatusFilter] = useState<ReminderStatus | 'all'>(
    'scheduled',
  );
  const [infoOpen, setInfoOpen] = useState(false);
  const [headerCompact, setHeaderCompact] = useState(false);
  const [fabCollapsed, setFabCollapsed] = useState(false);
  const lastScrollYRef = useRef(0);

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

  const sections = useMemo<ReminderSection[]>(() => {
    const buckets: Record<ReminderGroupKey, ReminderDto[]> = {
      today: [],
      tomorrow: [],
      later: [],
      past: [],
    };
    for (const rem of items) {
      buckets[getReminderGroup(rem)].push(rem);
    }
    return GROUP_ORDER.filter(key => buckets[key].length > 0).map(key => ({
      key,
      title: GROUP_TITLES[key],
      count: buckets[key].length,
      data: buckets[key],
    }));
  }, [items]);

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

  const emptyCopy =
    statusFilter === 'scheduled'
      ? {
          title: 'No scheduled reminders',
          description:
            'Schedule a reminder to get notified before a task or event is due.',
        }
      : statusFilter === 'sent'
        ? {
            title: 'No sent reminders',
            description: 'Reminders that have already fired will appear here.',
          }
        : statusFilter === 'cancelled'
          ? {
              title: 'No cancelled reminders',
              description: 'Any reminders you cancel will appear here.',
            }
          : statusFilter === 'failed'
            ? {
                title: 'No failed reminders',
                description: 'Everything is delivering smoothly.',
              }
            : {
                title: 'No reminders yet',
                description:
                  'Create a reminder to stay on top of upcoming deadlines.',
              };

  return (
    <View
      style={[styles.container, { backgroundColor: colors.background }]}
      testID="reminder-list-screen"
    >
      <View
        style={[
          styles.headerOuter,
          headerCompact ? cardElevation : null,
          {
            backgroundColor: colors.background,
            borderBottomColor: headerCompact ? colors.divider : 'transparent',
            paddingTop: isStackedTaskView
              ? SPACING.md
              : Math.max(insets.top + 8, SPACING.md),
          },
        ]}
      >
        <View style={styles.headerInner}>
          {!isStackedTaskView || scopedTaskTitle !== undefined ? (
            <View style={styles.headerTopRow}>
              <View style={styles.headerTitleWrap}>
                {!isStackedTaskView ? (
                  <View style={styles.titleRow}>
                    <Text
                      accessibilityRole="header"
                      style={[
                        headerCompact ? typography.title : typography.display,
                        { color: colors.textPrimary },
                      ]}
                    >
                      Reminders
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
                ) : null}
                {scopedTaskTitle !== undefined ? (
                  <Text
                    style={[typography.subhead, { color: colors.textSecondary }]}
                    numberOfLines={1}
                  >
                    For: {scopedTaskTitle}
                  </Text>
                ) : null}
              </View>

              {isWeb ? (
                <Pressable
                  onPress={() => setInfoOpen(true)}
                  accessibilityRole="button"
                  accessibilityLabel="Reminder delivery info"
                  testID="reminder-info-btn"
                  style={({ pressed }) => [
                    styles.infoIconBtn,
                    cardElevation,
                    {
                      backgroundColor: colors.surface,
                      borderColor: isDark ? colors.border : colors.divider,
                    },
                    pressed ? styles.pressed : null,
                    Platform.OS === 'web'
                      ? ({ cursor: 'pointer' } as object)
                      : null,
                  ]}
                >
                  <AppIcon name="info" size={18} color={colors.primary} />
                </Pressable>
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

          {!isWeb &&
          notifState.loaded &&
          notifState.permissionStatus !== 'granted' ? (
            <View
              style={[
                styles.permissionBanner,
                {
                  backgroundColor: colors.warningBg,
                  borderColor: colors.warningBorder,
                },
              ]}
              testID="permission-banner"
            >
              <Text
                style={[
                  typography.caption,
                  { color: colors.warningText, flex: 1 },
                ]}
              >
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
        </View>
      </View>

      {listQuery.isPending ? (
        <View style={styles.paddedCenter} testID="reminder-list-loading">
          <SkeletonCardList count={3} />
        </View>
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
        <SectionList
          sections={sections}
          keyExtractor={item => item.id}
          stickySectionHeadersEnabled
          contentInsetAdjustmentBehavior="automatic"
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
          testID="reminder-flatlist"
          renderSectionHeader={({ section }) => (
            <View
              style={[
                styles.stickyHeaderWrap,
                { backgroundColor: colors.background },
              ]}
            >
              <View style={styles.sectionHeaderRow}>
                <Text
                  accessibilityRole="header"
                  style={[
                    typography.label,
                    styles.sectionHeaderText,
                    { color: colors.textSecondary },
                  ]}
                >
                  {section.title}
                </Text>
                <View
                  style={[
                    styles.sectionCountBadge,
                    { backgroundColor: colors.surfaceMuted },
                  ]}
                >
                  <Text
                    style={[
                      typography.caption,
                      styles.tabular,
                      { color: colors.textSecondary, fontWeight: '700' },
                    ]}
                  >
                    {section.count}
                  </Text>
                </View>
              </View>
            </View>
          )}
          renderItem={({ item, index }) => (
            <View style={styles.listItemWrap}>
              <StaggeredItem index={index}>
                <ReminderCard
                  reminder={item}
                  hideScheduledStatus={
                    statusFilter === 'scheduled' || statusFilter === 'all'
                  }
                  onPress={selected =>
                    navigation.navigate('ReminderEditor', {
                      mode: 'edit',
                      reminderId: selected.id,
                      initialReminder: selected,
                    })
                  }
                />
              </StaggeredItem>
            </View>
          )}
          ListEmptyComponent={
            <View style={styles.listItemWrap}>
              <EmptyState
                illustration="reminders"
                title={emptyCopy.title}
                description={emptyCopy.description}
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

      <BottomScrim hasTabBar={!isStackedTaskView} />

      <FloatingActionButton
        label="New reminder"
        collapsed={fabCollapsed}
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

      <Modal
        visible={infoOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setInfoOpen(false)}
      >
        <View style={[styles.modalBackdrop, { backgroundColor: colors.overlay }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close reminder info"
            style={StyleSheet.absoluteFill}
            onPress={() => setInfoOpen(false)}
          />
          <View
            style={[
              styles.infoModalCard,
              {
                backgroundColor: colors.surface,
                borderColor: isDark ? colors.border : 'transparent',
                borderWidth: isDark ? 1 : 0,
                ...(Platform.OS === 'web'
                  ? ({ boxShadow: shadows.overlay } as object)
                  : null),
              },
            ]}
          >
            <View style={styles.infoModalHeader}>
              <AppIcon name="info" size={20} color={colors.primary} />
              <Text style={[typography.headline, { color: colors.textPrimary, flex: 1 }]}>
                Reminder delivery
              </Text>
            </View>
            <Text style={[typography.body, { color: colors.textSecondary }]}>
              Manage reminder schedules here. Device-local notification alerts
              deliver on the mobile app.
            </Text>
            <PrimaryButton
              label="Got it"
              size="md"
              onPress={() => setInfoOpen(false)}
            />
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  headerOuter: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: SPACING.md,
    paddingBottom: SPACING.sm,
    zIndex: 10,
  },
  headerInner: {
    width: '100%',
    maxWidth: LAYOUT.contentMaxWidth,
    alignSelf: 'center',
    gap: SPACING.smd,
  },
  headerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.md,
  },
  headerTitleWrap: {
    flex: 1,
    gap: 2,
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
  infoIconBtn: {
    width: 44,
    height: 44,
    borderRadius: RADII.full,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.78,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  permissionBanner: {
    borderWidth: 1,
    borderRadius: RADII.md,
    padding: SPACING.smd,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.smd,
  },
  paddedCenter: {
    padding: SPACING.md,
    maxWidth: LAYOUT.contentMaxWidth,
    width: '100%',
    alignSelf: 'center',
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
  modalBackdrop: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: SPACING.md,
  },
  infoModalCard: {
    width: '100%',
    maxWidth: 400,
    borderRadius: RADII.lg,
    borderCurve: 'continuous',
    padding: SPACING.lg,
    gap: SPACING.md,
  },
  infoModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
});
