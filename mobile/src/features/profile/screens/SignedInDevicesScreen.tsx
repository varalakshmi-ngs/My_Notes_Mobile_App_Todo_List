import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { AppIcon } from '../../../shared/components/AppIcon';
import { EmptyState } from '../../../shared/components/EmptyState';
import { ErrorState } from '../../../shared/components/ErrorState';
import { LoadingState } from '../../../shared/components/LoadingState';
import { PrimaryButton } from '../../../shared/components/PrimaryButton';
import { ScreenLayout } from '../../../shared/components/ScreenLayout';
import { SectionHeader } from '../../../shared/components/SectionHeader';
import { StatusChip } from '../../../shared/components/StatusChip';
import {
  COLORS,
  RADII,
  SPACING,
  TYPOGRAPHY,
} from '../../../shared/theme/theme';
import { formatDisplayDateTime } from '../../../shared/utils/dateTime';
import { mapApiErrorToSafeMessage } from '../../../shared/utils/errorMessages';
import { useActiveSessions } from '../../auth/hooks/useActiveSessions';

export function SignedInDevicesScreen() {
  const sessionsQuery = useActiveSessions({ page: 1, limit: 20 });
  const sessions = useMemo(() => {
    const seen = new Set<string>();
    const items = [];
    for (const page of sessionsQuery.data?.pages ?? []) {
      for (const item of page.items) {
        if (!seen.has(item.id)) {
          seen.add(item.id);
          items.push(item);
        }
      }
    }
    return items;
  }, [sessionsQuery.data]);

  return (
    <ScreenLayout testID="signed-in-devices-screen">
      <SectionHeader
        title="Signed-in devices"
        subtitle="Active sessions for your account. Activity updates when your session signs in or refreshes."
        action={
          <PrimaryButton
            label={sessionsQuery.isFetching ? 'Refreshing…' : 'Refresh'}
            iconName="refresh"
            variant="ghost"
            size="sm"
            loading={sessionsQuery.isFetching}
            disabled={sessionsQuery.isFetching}
            onPress={() => {
              sessionsQuery.refetch().catch(() => undefined);
            }}
            testID="signed-in-devices-refresh-btn"
          />
        }
      />

      {sessionsQuery.isLoading ? (
        <LoadingState
          message="Loading active sessions…"
          testID="signed-in-devices-loading"
        />
      ) : sessionsQuery.isError && sessions.length === 0 ? (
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
      ) : sessions.length === 0 ? (
        <EmptyState
          title="No active sessions"
          description="There are no active sign-in sessions recorded for this account."
          testID="signed-in-devices-empty"
        />
      ) : (
        <View style={styles.list} testID="signed-in-devices-list">
          {sessions.map(session => {
            const formattedActivity = formatDisplayDateTime(session.lastUsedAt);
            const accessibilityLabel = session.isCurrent
              ? `${session.deviceLabel}, This device, Last token refresh ${formattedActivity}`
              : `${session.deviceLabel}, Last token refresh ${formattedActivity}`;

            return (
              <View
                key={session.id}
                accessible
                accessibilityLabel={accessibilityLabel}
                style={styles.card}
                testID={`session-card-${session.id}`}
              >
                <View style={styles.row}>
                  <View style={styles.iconBox} accessibilityElementsHidden>
                    <AppIcon name="device" size={18} color={COLORS.primary} />
                  </View>
                  <View style={styles.meta}>
                    <View style={styles.titleRow}>
                      <Text
                        style={styles.deviceLabel}
                        testID={`session-label-${session.id}`}
                      >
                        {session.deviceLabel}
                      </Text>
                      {session.isCurrent ? (
                        <StatusChip
                          label="This device"
                          tone="teal"
                          testID={`session-current-${session.id}`}
                        />
                      ) : null}
                    </View>
                    <Text
                      style={styles.activityText}
                      testID={`session-activity-${session.id}`}
                    >
                      Last token refresh: {formattedActivity}
                    </Text>
                  </View>
                </View>
              </View>
            );
          })}

          {sessionsQuery.hasNextPage ? (
            <View style={styles.footer}>
              {sessionsQuery.isFetchNextPageError && sessionsQuery.error ? (
                <Text
                  style={styles.loadMoreError}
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
                  sessionsQuery.isFetchingNextPage
                    ? 'Loading more…'
                    : sessionsQuery.isFetchNextPageError
                    ? 'Retry loading more'
                    : 'Load more'
                }
                variant="secondary"
                size="sm"
                loading={sessionsQuery.isFetchingNextPage}
                disabled={sessionsQuery.isFetchingNextPage}
                onPress={() => {
                  sessionsQuery.fetchNextPage().catch(() => undefined);
                }}
                testID="signed-in-devices-load-more-btn"
              />
            </View>
          ) : null}
        </View>
      )}
    </ScreenLayout>
  );
}

const styles = StyleSheet.create({
  list: {
    gap: SPACING.sm,
  },
  card: {
    backgroundColor: COLORS.surface,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: RADII.lg,
    borderCurve: 'continuous',
    padding: SPACING.md,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.md,
  },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: RADII.md,
    borderCurve: 'continuous',
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: COLORS.primarySoftBorder,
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
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  deviceLabel: {
    ...TYPOGRAPHY.headline,
    color: COLORS.textPrimary,
    flexShrink: 1,
  },
  activityText: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
    flexShrink: 1,
  },
  footer: {
    marginTop: SPACING.sm,
    gap: SPACING.xs,
    alignItems: 'center',
  },
  loadMoreError: {
    ...TYPOGRAPHY.caption,
    color: COLORS.errorText,
    textAlign: 'center',
  },
});
