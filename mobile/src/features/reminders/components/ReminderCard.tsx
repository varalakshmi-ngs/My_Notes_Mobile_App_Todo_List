import React from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { DateTime } from 'luxon';
import { AppIcon } from '../../../shared/components/AppIcon';
import { RADII, SPACING, useAppTheme } from '../../../shared/theme/theme';
import {
  formatFriendlyReminderTime,
  formatRepeatRuleLabel,
  getDeviceTimezone,
  isValidIanaTimezone,
} from '../../../shared/utils/dateTime';
import type { ReminderDto } from '../types/reminder.types';

export interface ReminderCardProps {
  reminder: ReminderDto;
  onPress: (reminder: ReminderDto) => void;
  hideScheduledStatus?: boolean;
  testID?: string;
}

const STATUS_LABELS: Record<ReminderDto['status'], string> = {
  scheduled: 'Scheduled',
  sent: 'Sent',
  cancelled: 'Cancelled',
  failed: 'Failed',
};

function getTimeAndDayParts(
  isoString: string,
  timezone: string,
  repeatRule: string,
): { timeText: string; dayText: string } {
  const zone = isValidIanaTimezone(timezone) ? timezone : getDeviceTimezone();
  const dt = DateTime.fromISO(isoString, { zone: 'utc' }).setZone(zone);
  if (!dt.isValid) {
    return {
      timeText: formatFriendlyReminderTime(isoString, timezone, repeatRule),
      dayText: '',
    };
  }
  const timeText = dt.toFormat('h:mm a');
  const upperRule = repeatRule.trim().toUpperCase();
  if (upperRule === 'DAILY') {
    return { timeText, dayText: 'Daily' };
  }
  const nowInZone = DateTime.now().setZone(zone);
  if (dt.hasSame(nowInZone, 'day')) {
    return { timeText, dayText: 'Today' };
  }
  if (dt.hasSame(nowInZone.plus({ days: 1 }), 'day')) {
    return { timeText, dayText: 'Tomorrow' };
  }
  if (dt.hasSame(nowInZone.minus({ days: 1 }), 'day')) {
    return { timeText, dayText: 'Yesterday' };
  }
  return { timeText, dayText: dt.toFormat('LLL d') };
}

export function ReminderCard({
  reminder,
  onPress,
  hideScheduledStatus = false,
  testID,
}: ReminderCardProps) {
  const { colors, typography, cardElevation, isDark } = useAppTheme();
  const isLinkedToTask = reminder.taskId !== null;
  const displayTitle =
    reminder.taskTitle ??
    reminder.title ??
    (isLinkedToTask ? 'Task Reminder' : 'Reminder');
  const { timeText, dayText } = getTimeAndDayParts(
    reminder.scheduledAt,
    reminder.timezone,
    reminder.repeatRule,
  );
  const repeatLabel = formatRepeatRuleLabel(reminder.repeatRule);
  const showStatus = !(hideScheduledStatus && reminder.status === 'scheduled');

  const statusTone =
    reminder.status === 'sent'
      ? {
          dot: colors.successSolid,
          text: colors.successText,
          bg: colors.successBg,
        }
      : reminder.status === 'failed'
        ? {
            dot: colors.errorSolid,
            text: colors.errorText,
            bg: colors.errorBg,
          }
        : reminder.status === 'cancelled'
          ? {
              dot: colors.textTertiary,
              text: colors.textSecondary,
              bg: colors.surfaceMuted,
            }
          : {
              dot: colors.primary,
              text: colors.primarySoftText,
              bg: colors.primarySoft,
            };

  return (
    <Pressable
      testID={testID ?? `reminder-card-${reminder.id}`}
      onPress={() => onPress(reminder)}
      accessibilityRole="button"
      accessibilityLabel={`${displayTitle}, ${
        STATUS_LABELS[reminder.status]
      }, ${timeText} ${dayText}, ${repeatLabel}`}
      style={({ pressed }) => [
        styles.card,
        cardElevation,
        {
          backgroundColor: pressed ? colors.surfaceMuted : colors.surface,
          borderColor: isDark ? colors.border : 'transparent',
          borderWidth: isDark ? 1 : 0,
          transform: pressed ? [{ scale: 0.98 }] : undefined,
        },
        Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null,
      ]}
    >
      {/* Left time block */}
      <View
        style={[
          styles.timeBlock,
          { backgroundColor: colors.surfaceMuted },
        ]}
      >
        <Text
          style={[
            typography.label,
            styles.timeValue,
            { color: colors.textPrimary },
          ]}
          numberOfLines={1}
        >
          {timeText}
        </Text>
        {dayText ? (
          <Text
            style={[
              typography.caption,
              styles.dayValue,
              { color: colors.textSecondary },
            ]}
            numberOfLines={1}
          >
            {dayText}
          </Text>
        ) : null}
      </View>

      {/* Right content */}
      <View style={styles.body}>
        <Text
          style={[
            styles.title,
            { color: colors.textPrimary },
          ]}
          numberOfLines={2}
        >
          {displayTitle}
        </Text>

        <View style={styles.metaRow}>
          <View style={styles.tagItem}>
            <AppIcon name="repeat" size={13} color={colors.textTertiary} />
            <Text
              style={[typography.caption, { color: colors.textSecondary }]}
              numberOfLines={1}
            >
              {repeatLabel}
            </Text>
          </View>

          {isLinkedToTask ? (
            <View style={styles.tagItem}>
              <AppIcon name="link" size={13} color={colors.primary} />
              <Text
                style={[typography.caption, { color: colors.primarySoftText }]}
                numberOfLines={1}
              >
                Linked
              </Text>
            </View>
          ) : null}

          {showStatus ? (
            <View
              style={[
                styles.statusBadge,
                { backgroundColor: statusTone.bg },
              ]}
            >
              <View style={[styles.statusDot, { backgroundColor: statusTone.dot }]} />
              <Text
                style={[
                  typography.caption,
                  styles.statusText,
                  { color: statusTone.text },
                ]}
              >
                {STATUS_LABELS[reminder.status]}
              </Text>
            </View>
          ) : null}
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    minHeight: 72,
    borderRadius: RADII.lg,
    borderCurve: 'continuous',
    padding: SPACING.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.smd,
  },
  timeBlock: {
    width: 80,
    paddingVertical: SPACING.sm,
    paddingHorizontal: SPACING.xs + 2,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  timeValue: {
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  dayValue: {
    fontSize: 11,
    lineHeight: 14,
  },
  body: {
    flex: 1,
    minWidth: 0,
    gap: 6,
  },
  title: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '600',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: SPACING.smd,
  },
  tagItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: RADII.full,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: RADII.full,
  },
  statusText: {
    fontWeight: '600',
  },
});
