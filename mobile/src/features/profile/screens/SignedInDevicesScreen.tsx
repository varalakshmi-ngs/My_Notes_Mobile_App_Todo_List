import React, { useCallback, useMemo, useState } from 'react';
import {
  FlatList,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { DateTime } from 'luxon';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppIcon, type AppIconName } from '../../../shared/components/AppIcon';
import { ConfirmDialog } from '../../../shared/components/ConfirmDialog';
import { EmptyState } from '../../../shared/components/EmptyState';
import { ErrorState } from '../../../shared/components/ErrorState';
import { PrimaryButton } from '../../../shared/components/PrimaryButton';
import { ScreenLayout } from '../../../shared/components/ScreenLayout';
import { SectionHeader } from '../../../shared/components/SectionHeader';
import { SegmentedControl } from '../../../shared/components/SegmentedControl';
import { SkeletonCardList } from '../../../shared/components/Skeleton';
import { StatusChip } from '../../../shared/components/StatusChip';
import { useToast } from '../../../shared/components/ToastProvider';
import {
  LAYOUT,
  RADII,
  SPACING,
  useAppTheme,
} from '../../../shared/theme/theme';
import { formatDisplayDateTime } from '../../../shared/utils/dateTime';
import { mapApiErrorToSafeMessage } from '../../../shared/utils/errorMessages';
import {
  useActiveSessions,
  useRevokeSessionMutation,
  useSessionHistory,
} from '../../auth/hooks/useActiveSessions';
import type {
  LoginHistoryStatus,
  SafeLoginHistoryDto,
  SafeSessionDto,
} from '../../auth/types/auth.types';

function getSessionIconName(deviceLabel: string): AppIconName {
  const lower = deviceLabel.toLowerCase();
  if (
    lower.includes('web') ||
    lower.includes('browser') ||
    lower.includes('mac') ||
    lower.includes('windows') ||
    lower.includes('linux') ||
    lower.includes('desktop') ||
    lower.includes('chrome') ||
    lower.includes('safari')
  ) {
    return 'laptop';
  }
  return 'device';
}

function formatRelativeActivity(iso: string): string {
  const dt = DateTime.fromISO(iso).toLocal();
  if (!dt.isValid) {
    return '';
  }
  return dt.toRelative() ?? '';
}

type SessionListItem =
  | { type: 'header'; key: string; title: string }
  | { type: 'session'; key: string; session: SafeSessionDto };

const SessionRow = React.memo(
  ({
    session,
    onRequestSignOut,
    isRevoking,
  }: {
    session: SafeSessionDto;
    onRequestSignOut: (session: SafeSessionDto) => void;
    isRevoking: boolean;
  }) => {
    const { colors, typography, cardElevation, isDark } = useAppTheme();
    const formattedActivity = formatDisplayDateTime(session.lastUsedAt);
    const relativeActivity = formatRelativeActivity(session.lastUsedAt);
    const initialSignInText = session.initialSignInAt
      ? formatDisplayDateTime(session.initialSignInAt)
      : null;
    const locationText =
      session.approximateLocation?.displayLabel ?? 'Location unavailable';
    const platformParts = [
      session.deviceModel,
      session.platform && session.platform !== 'unknown'
        ? `${session.platform === 'ios' ? 'iOS' : 'Android'}${
            session.osVersion ? ` ${session.osVersion}` : ''
          }`
        : null,
    ].filter((p): p is string => typeof p === 'string' && p.length > 0);
    const iconName = getSessionIconName(session.deviceLabel);
    const accessibilityLabel = session.isCurrent
      ? `${session.deviceLabel}, This device, Last active ${relativeActivity || formattedActivity}`
      : `${session.deviceLabel}, Last active ${relativeActivity || formattedActivity}`;

    return (
      <View
        accessible
        accessibilityLabel={accessibilityLabel}
        style={[
          styles.card,
          cardElevation,
          {
            backgroundColor: session.isCurrent
              ? colors.primarySoft
              : colors.surface,
            borderColor: session.isCurrent
              ? colors.primarySoftBorder
              : isDark
              ? colors.border
              : 'transparent',
            borderWidth: session.isCurrent || isDark ? 1 : 0,
          },
        ]}
        testID={`session-card-${session.id}`}
      >
        <View style={styles.row}>
          <View
            style={[
              styles.iconBox,
              {
                backgroundColor: session.isCurrent
                  ? colors.surface
                  : colors.surfaceMuted,
              },
            ]}
            accessibilityElementsHidden
          >
            <AppIcon
              name={iconName}
              size={20}
              color={session.isCurrent ? colors.primary : colors.textSecondary}
            />
          </View>
          <View style={styles.meta}>
            <View style={styles.titleRow}>
              <Text
                style={[
                  typography.body,
                  styles.deviceLabel,
                  { color: colors.textPrimary },
                ]}
                testID={`session-label-${session.id}`}
                numberOfLines={1}
              >
                {session.deviceLabel}
              </Text>
              {session.isCurrent ? (
                <StatusChip
                  label="This device"
                  tone="success"
                  testID={`session-current-${session.id}`}
                />
              ) : (
                <StatusChip label="Active" tone="indigo" />
              )}
            </View>
            {platformParts.length > 0 ? (
              <Text style={[typography.caption, { color: colors.textSecondary }]}>
                {platformParts.join(' · ')}
              </Text>
            ) : null}
            <Text style={[typography.caption, { color: colors.textSecondary }]}>
              Location: {locationText}
            </Text>
            {initialSignInText ? (
              <Text
                style={[
                  typography.caption,
                  styles.tabular,
                  { color: colors.textTertiary },
                ]}
              >
                Signed in: {initialSignInText}
              </Text>
            ) : null}
            {relativeActivity ? (
              <Text
                style={[
                  typography.caption,
                  styles.tabular,
                  { color: colors.textSecondary },
                ]}
              >
                Last active: {relativeActivity}
              </Text>
            ) : null}
            <Text
              style={[
                typography.caption,
                styles.tabular,
                { color: colors.textTertiary },
              ]}
              testID={`session-activity-${session.id}`}
            >
              Last token refresh: {formattedActivity}
            </Text>
            {!session.isCurrent ? (
              <View style={styles.signOutBtnWrap}>
                <PrimaryButton
                  label="Sign out device"
                  variant="destructive"
                  size="sm"
                  loading={isRevoking}
                  disabled={isRevoking}
                  onPress={() => onRequestSignOut(session)}
                  testID={`session-signout-${session.id}`}
                />
              </View>
            ) : null}
          </View>
        </View>
      </View>
    );
  },
);

function getHistoryStatusTone(
  status: LoginHistoryStatus,
): { label: string; tone: 'success' | 'neutral' | 'warning' | 'danger' | 'indigo' } {
  switch (status) {
    case 'active':
      return { label: 'Active', tone: 'success' };
    case 'signed_out':
      return { label: 'Signed out', tone: 'neutral' };
    case 'expired':
      return { label: 'Expired', tone: 'warning' };
    case 'remotely_signed_out':
      return { label: 'Remotely signed out', tone: 'indigo' };
    case 'revoked':
      return { label: 'Revoked', tone: 'danger' };
  }
}

const HistoryRow = React.memo(({ item }: { item: SafeLoginHistoryDto }) => {
  const { colors, typography, cardElevation, isDark } = useAppTheme();
  const statusInfo = getHistoryStatusTone(item.status);
  const title =
    item.deviceName ||
    item.deviceModel ||
    (item.platform === 'ios'
      ? 'iOS device'
      : item.platform === 'android'
        ? 'Android device'
        : 'Device');

  return (
    <View
      style={[
        styles.card,
        cardElevation,
        {
          backgroundColor: colors.surface,
          borderColor: isDark ? colors.border : 'transparent',
          borderWidth: isDark ? 1 : 0,
        },
      ]}
      testID={`history-card-${item.id}`}
    >
      <View style={styles.meta}>
        <View style={styles.titleRow}>
          <Text
            style={[typography.body, styles.deviceLabel, { color: colors.textPrimary }]}
            numberOfLines={1}
          >
            {title}
          </Text>
          <StatusChip label={statusInfo.label} tone={statusInfo.tone} />
        </View>
        <Text style={[typography.caption, { color: colors.textSecondary }]}>
          Location: {item.approximateLocation.displayLabel}
        </Text>
        <Text style={[typography.caption, styles.tabular, { color: colors.textTertiary }]}>
          Signed in: {formatDisplayDateTime(item.loginAt)}
        </Text>
        {item.logoutAt ? (
          <Text style={[typography.caption, styles.tabular, { color: colors.textTertiary }]}>
            Ended: {formatDisplayDateTime(item.logoutAt)}
          </Text>
        ) : (
          <Text style={[typography.caption, styles.tabular, { color: colors.textTertiary }]}>
            Last active: {formatDisplayDateTime(item.lastActiveAt)}
          </Text>
        )}
      </View>
    </View>
  );
});

export function SignedInDevicesScreen() {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { colors, typography } = useAppTheme();
  const { showToast } = useToast();
  const isWide = width >= LAYOUT.wideBreakpoint;
  const [activeTab, setActiveTab] = useState<'active' | 'history'>('active');
  const [confirmTarget, setConfirmTarget] = useState<SafeSessionDto | null>(null);
  const sessionsQuery = useActiveSessions({ page: 1, limit: 20 });
  const historyQuery = useSessionHistory({ page: 1, limit: 20 });
  const revokeMutation = useRevokeSessionMutation();
  const sessions = useMemo(() => {
    const seen = new Set<string>();
    const items: SafeSessionDto[] = [];
    for (const page of sessionsQuery.data?.pages ?? []) {
      for (const item of page.items) {
        if (!seen.has(item.id)) {
          seen.add(item.id);
          items.push(item);
        }
      }
    }
    items.sort((a, b) => Number(b.isCurrent) - Number(a.isCurrent));
    return items;
  }, [sessionsQuery.data]);

  const listItems = useMemo<SessionListItem[]>(() => {
    const rows: SessionListItem[] = [];
    const currentSessions = sessions.filter(s => s.isCurrent);
    const otherSessions = sessions.filter(s => !s.isCurrent);

    for (const s of currentSessions) {
      rows.push({ type: 'session', key: s.id, session: s });
    }
    if (sessions.length >= 5 && otherSessions.length > 0) {
      rows.push({
        type: 'header',
        key: 'other-sessions-header',
        title: `Other sessions (${otherSessions.length})`,
      });
    }
    for (const s of otherSessions) {
      rows.push({ type: 'session', key: s.id, session: s });
    }
    return rows;
  }, [sessions]);

  const renderItem = useCallback(
    ({ item }: { item: SessionListItem }) => {
      if (item.type === 'header') {
        return (
          <Text
            accessibilityRole="header"
            style={[styles.sectionLabel, { color: colors.textSecondary }]}
          >
            {item.title}
          </Text>
        );
      }
      return (
        <SessionRow
          session={item.session}
          onRequestSignOut={setConfirmTarget}
          isRevoking={revokeMutation.isPending}
        />
      );
    },
    [colors.textSecondary, revokeMutation.isPending],
  );

  const historyItems = useMemo(() => {
    const seen = new Set<string>();
    const items: SafeLoginHistoryDto[] = [];
    for (const page of historyQuery.data?.pages ?? []) {
      for (const item of page.items) {
        if (!seen.has(item.id)) {
          seen.add(item.id);
          items.push(item);
        }
      }
    }
    return items;
  }, [historyQuery.data]);

  const activeCount =
    sessionsQuery.data?.pages[0]?.activeCount ?? sessions.length;
  const maximumDevices = sessionsQuery.data?.pages[0]?.maximumDevices ?? 3;

  const handleConfirmRemoteLogout = async () => {
    if (confirmTarget === null) {
      return;
    }
    const target = confirmTarget;
    setConfirmTarget(null);
    try {
      await revokeMutation.mutateAsync(target.sessionId ?? target.id);
      showToast({
        message: `Signed out ${target.deviceLabel}.`,
        tone: 'success',
      });
    } catch {
      showToast({
        message: 'Could not sign out that device. Please try again.',
        tone: 'error',
      });
    }
  };

  return (
    <ScreenLayout scrollable={false} testID="signed-in-devices-screen">
      <View style={styles.container}>
        <View style={styles.headerWrap}>
          <SectionHeader
            title="Signed-in devices"
            subtitle={`${activeCount} of ${maximumDevices} devices active`}
            action={
              <PrimaryButton
                label={
                  (activeTab === 'active'
                    ? sessionsQuery.isFetching
                    : historyQuery.isFetching)
                    ? 'Refreshing…'
                    : 'Refresh'
                }
                iconName="refresh"
                variant="ghost"
                size="sm"
                loading={
                  activeTab === 'active'
                    ? sessionsQuery.isFetching
                    : historyQuery.isFetching
                }
                disabled={
                  activeTab === 'active'
                    ? sessionsQuery.isFetching
                    : historyQuery.isFetching
                }
                onPress={() => {
                  if (activeTab === 'active') {
                    sessionsQuery.refetch().catch(() => undefined);
                  } else {
                    historyQuery.refetch().catch(() => undefined);
                  }
                }}
                testID="signed-in-devices-refresh-btn"
              />
            }
          />
          <View style={styles.segmentWrap}>
            <SegmentedControl
              options={[
                { label: 'Active devices', value: 'active' },
                { label: 'Login history', value: 'history' },
              ]}
              value={activeTab}
              onChange={val => setActiveTab(val as 'active' | 'history')}
            />
          </View>
        </View>

        {activeTab === 'history' ? (
          historyQuery.isLoading ? (
            <View style={styles.stateWrap}>
              <SkeletonCardList count={3} />
            </View>
          ) : historyItems.length === 0 ? (
            <View style={styles.stateWrap}>
              <EmptyState
                illustration="devices"
                title="No login history yet"
                description="Sign-in and sign-out events for your account will appear here."
              />
            </View>
          ) : (
            <FlatList
              data={historyItems}
              keyExtractor={item => item.id}
              renderItem={({ item }) => <HistoryRow item={item} />}
              contentContainerStyle={[
                styles.list,
                {
                  paddingBottom:
                    (isWide ? SPACING.xl : LAYOUT.dockReserveHeight) +
                    insets.bottom,
                },
              ]}
              onRefresh={() => {
                historyQuery.refetch().catch(() => undefined);
              }}
              refreshing={
                historyQuery.isRefetching && !historyQuery.isFetchingNextPage
              }
              ListFooterComponent={
                historyQuery.hasNextPage ? (
                  <View style={styles.footer}>
                    <PrimaryButton
                      label="Load more history"
                      variant="secondary"
                      size="sm"
                      loading={historyQuery.isFetchingNextPage}
                      onPress={() => {
                        historyQuery.fetchNextPage().catch(() => undefined);
                      }}
                    />
                  </View>
                ) : undefined
              }
            />
          )
        ) : sessionsQuery.isLoading ? (
          <View style={styles.stateWrap} testID="signed-in-devices-loading">
            <SkeletonCardList count={3} />
          </View>
        ) : sessionsQuery.isError && sessions.length === 0 ? (
          <View style={styles.stateWrap}>
            <ErrorState
              title="Couldn’t load signed-in devices"
              message={mapApiErrorToSafeMessage(
                sessionsQuery.error.apiError,
                'profile',
              )}
              onRetry={() => {
                sessionsQuery.refetch().catch(() => undefined);
              }}
              testID="signed-in-devices-error"
            />
          </View>
        ) : sessions.length === 0 ? (
          <View style={styles.stateWrap}>
            <EmptyState
              illustration="devices"
              title="No active sessions"
              description="There are no active sign-in sessions recorded for this account."
              testID="signed-in-devices-empty"
            />
          </View>
        ) : (
          <FlatList
            data={listItems}
            keyExtractor={item => item.key}
            renderItem={renderItem}
            initialNumToRender={25}
            maxToRenderPerBatch={15}
            windowSize={5}
            contentInsetAdjustmentBehavior="automatic"
            contentContainerStyle={[
              styles.list,
              {
                paddingBottom:
                  (isWide ? SPACING.xl : LAYOUT.dockReserveHeight) +
                  insets.bottom,
              },
            ]}
            onRefresh={() => {
              sessionsQuery.refetch().catch(() => undefined);
            }}
            refreshing={
              sessionsQuery.isRefetching && !sessionsQuery.isFetchingNextPage
            }
            testID="signed-in-devices-list"
            ListFooterComponent={
              sessionsQuery.hasNextPage ? (
                <View style={styles.footer}>
                  {sessionsQuery.fetchStatus === 'paused' ? (
                    <Text
                      style={[
                        typography.caption,
                        styles.loadMoreError,
                        { color: colors.errorText },
                      ]}
                      testID="signed-in-devices-load-more-offline"
                    >
                      You’re offline. Loading more sessions will resume
                      automatically when you’re back online.
                    </Text>
                  ) : sessionsQuery.isFetchNextPageError &&
                    sessionsQuery.error ? (
                    <Text
                      style={[
                        typography.caption,
                        styles.loadMoreError,
                        { color: colors.errorText },
                      ]}
                      testID="signed-in-devices-load-more-error"
                    >
                      {mapApiErrorToSafeMessage(
                        sessionsQuery.error.apiError,
                        'profile',
                      )}
                    </Text>
                  ) : null}
                  <PrimaryButton
                    label={
                      sessionsQuery.fetchStatus === 'paused'
                        ? 'Waiting for connection…'
                        : sessionsQuery.isFetchingNextPage
                        ? 'Loading more…'
                        : sessionsQuery.isFetchNextPageError
                        ? 'Retry loading more'
                        : 'Load more'
                    }
                    variant="secondary"
                    size="sm"
                    loading={
                      sessionsQuery.isFetchingNextPage &&
                      sessionsQuery.fetchStatus !== 'paused'
                    }
                    disabled={
                      sessionsQuery.isFetchingNextPage ||
                      sessionsQuery.fetchStatus === 'paused'
                    }
                    onPress={() => {
                      if (!sessionsQuery.isFetchingNextPage) {
                        sessionsQuery.fetchNextPage().catch(() => undefined);
                      }
                    }}
                    testID="signed-in-devices-load-more-btn"
                  />
                </View>
              ) : undefined
            }
          />
        )}
      </View>
      <ConfirmDialog
        visible={confirmTarget !== null}
        title="Sign out this device?"
        description={
          confirmTarget !== null
            ? `${confirmTarget.deviceLabel} will be signed out and its local cached data will be locked until it signs in again.`
            : ''
        }
        confirmLabel="Sign out device"
        cancelLabel="Cancel"
        destructive
        loading={revokeMutation.isPending}
        onConfirm={() => {
          void handleConfirmRemoteLogout();
        }}
        onCancel={() => setConfirmTarget(null)}
        testID="signed-in-devices-confirm-dialog"
      />
    </ScreenLayout>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    width: '100%',
    maxWidth: LAYOUT.contentMaxWidth,
    alignSelf: 'center',
  },
  headerWrap: {
    paddingHorizontal: SPACING.md,
    paddingTop: SPACING.md,
    paddingBottom: SPACING.sm,
    gap: SPACING.sm,
  },
  segmentWrap: {
    marginTop: SPACING.xs,
  },
  signOutBtnWrap: {
    marginTop: SPACING.sm,
    alignSelf: 'flex-start',
  },
  stateWrap: {
    paddingHorizontal: SPACING.md,
    paddingTop: SPACING.sm,
  },
  list: {
    padding: SPACING.md,
    gap: SPACING.smd,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    paddingTop: SPACING.sm,
    paddingHorizontal: SPACING.xs,
  },
  card: {
    borderRadius: RADII.lg,
    borderCurve: 'continuous',
    padding: SPACING.md,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.smd,
  },
  iconBox: {
    width: 42,
    height: 42,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  meta: {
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
  deviceLabel: {
    flex: 1,
    minWidth: 0,
    fontWeight: '600',
  },
  tabular: {
    fontVariant: ['tabular-nums'],
  },
  footer: {
    paddingTop: SPACING.sm,
    alignItems: 'center',
    gap: SPACING.sm,
  },
  loadMoreError: {
    textAlign: 'center',
  },
});
