import React from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { AppIcon } from '../../../shared/components/AppIcon';
import {
  StatusChip,
  type StatusTone,
} from '../../../shared/components/StatusChip';
import {
  COLORS,
  RADII,
  SPACING,
  TYPOGRAPHY,
} from '../../../shared/theme/theme';
import {
  formatReminderScheduleDisplay,
  formatRepeatRuleLabel,
} from '../../../shared/utils/dateTime';
import type { ReminderDto } from '../types/reminder.types';

export interface ReminderCardProps {
  reminder: ReminderDto;
  onPress: (reminder: ReminderDto) => void;
  testID?: string;
}

const STATUS_LABELS: Record<ReminderDto['status'], string> = {
  scheduled: 'Scheduled',
  sent: 'Sent',
  cancelled: 'Cancelled',
  failed: 'Failed',
};

const STATUS_TONES: Record<ReminderDto['status'], StatusTone> = {
  scheduled: 'teal',
  sent: 'success',
  cancelled: 'warning',
  failed: 'danger',
};

export function ReminderCard({ reminder, onPress, testID }: ReminderCardProps) {
  const isLinkedToTask = reminder.taskId !== null;
  const displayTitle =
    reminder.taskTitle ??
    reminder.title ??
    (isLinkedToTask ? 'Task Reminder' : 'Reminder');
  const scheduleDisplay = formatReminderScheduleDisplay(
    reminder.scheduledAt,
    reminder.timezone,
  );
  const repeatLabel = formatRepeatRuleLabel(reminder.repeatRule);

  return (
    <Pressable
      testID={testID ?? `reminder-card-${reminder.id}`}
      onPress={() => onPress(reminder)}
      accessibilityRole="button"
      accessibilityLabel={`${displayTitle}, ${
        STATUS_LABELS[reminder.status]
      }, ${scheduleDisplay}, ${repeatLabel}`}
      style={({ pressed }) => [
        styles.card,
        pressed ? styles.pressed : null,
        Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null,
      ]}
    >
      <View style={styles.topRow}>
        <Text style={styles.title} numberOfLines={2}>
          {displayTitle}
        </Text>
        <StatusChip
          label={STATUS_LABELS[reminder.status]}
          tone={STATUS_TONES[reminder.status]}
        />
      </View>

      <View style={styles.metaRow}>
        <AppIcon name="clock" size={14} color={COLORS.textSecondary} />
        <Text style={styles.metaText} numberOfLines={1}>
          {scheduleDisplay}
        </Text>
      </View>

      <View style={styles.bottomRow}>
        <View style={styles.bottomChips}>
          <StatusChip label={repeatLabel} tone="neutral" showToneIcon={false} />
          <StatusChip
            label={isLinkedToTask ? 'Linked task' : 'Normal'}
            tone={isLinkedToTask ? 'teal' : 'neutral'}
            showToneIcon={false}
          />
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: COLORS.surface,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: RADII.md,
    borderCurve: 'continuous',
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  pressed: {
    backgroundColor: COLORS.surfaceMuted,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: SPACING.sm,
  },
  title: {
    flex: 1,
    minWidth: 0,
    ...TYPOGRAPHY.headline,
    fontSize: 16,
    lineHeight: 22,
    color: COLORS.textPrimary,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs + 2,
  },
  metaText: {
    flex: 1,
    minWidth: 0,
    ...TYPOGRAPHY.subhead,
    fontSize: 13,
    color: COLORS.textSecondary,
  },
  bottomRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  bottomChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.xs,
  },
  versionText: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textMuted,
    fontVariant: ['tabular-nums'],
  },
});
