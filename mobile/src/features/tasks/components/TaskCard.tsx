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
  formatDisplayDateTime,
  isTaskOverdue,
} from '../../../shared/utils/dateTime';
import type { TaskDto, TaskPriority, TaskStatus } from '../types/task.types';

export interface TaskCardProps {
  task: TaskDto;
  onPress: (task: TaskDto) => void;
  onToggleComplete?: (task: TaskDto) => void;
  testID?: string;
}

const PRIORITY_LABELS: Record<TaskPriority, string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
};

const PRIORITY_TONES: Record<TaskPriority, StatusTone> = {
  low: 'neutral',
  medium: 'teal',
  high: 'warning',
};

const STATUS_LABELS: Record<TaskStatus, string> = {
  pending: 'Pending',
  in_progress: 'In progress',
  completed: 'Completed',
};

const STATUS_TONES: Record<TaskStatus, StatusTone> = {
  pending: 'neutral',
  in_progress: 'teal',
  completed: 'success',
};

export function TaskCard({
  task,
  onPress,
  onToggleComplete,
  testID,
}: TaskCardProps) {
  const overdue = isTaskOverdue(task);
  const isCompleted = task.status === 'completed';

  return (
    <View style={styles.rowContainer}>
      {onToggleComplete !== undefined ? (
        <Pressable
          onPress={() => {
            if (!isCompleted) {
              onToggleComplete(task);
            }
          }}
          disabled={isCompleted}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: isCompleted, disabled: isCompleted }}
          accessibilityLabel={
            isCompleted
              ? `${task.title} completed`
              : `Mark ${task.title} completed`
          }
          testID={`task-complete-toggle-${task.id}`}
          style={({ pressed }) => [
            styles.checkTouchTarget,
            pressed && !isCompleted ? styles.pressedOpacity : null,
            Platform.OS === 'web' && !isCompleted
              ? ({ cursor: 'pointer' } as object)
              : null,
          ]}
        >
          <View
            style={[
              styles.checkCircle,
              isCompleted ? styles.checkCircleDone : null,
            ]}
          >
            {isCompleted ? (
              <AppIcon name="check" size={14} color={COLORS.primaryText} />
            ) : null}
          </View>
        </Pressable>
      ) : null}

      <Pressable
        testID={testID ?? `task-card-${task.id}`}
        onPress={() => onPress(task)}
        accessibilityRole="button"
        accessibilityLabel={`${task.title}, ${STATUS_LABELS[task.status]}, ${
          PRIORITY_LABELS[task.priority]
        } priority${overdue ? ', overdue' : ''}`}
        style={({ pressed }) => [
          styles.mainPress,
          pressed ? styles.pressedBg : null,
          Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null,
        ]}
      >
        <View style={styles.topRow}>
          <Text style={styles.title} numberOfLines={2}>
            {task.title}
          </Text>
          <StatusChip
            label={overdue ? 'Overdue' : STATUS_LABELS[task.status]}
            tone={overdue ? 'danger' : STATUS_TONES[task.status]}
            showToneIcon={overdue || isCompleted}
          />
        </View>

        <View style={styles.metaRow}>
          <View style={styles.dueRow}>
            <AppIcon
              name="calendar"
              size={14}
              color={overdue ? COLORS.errorText : COLORS.textSecondary}
            />
            <Text
              style={[styles.dueText, overdue ? styles.overdueText : null]}
              numberOfLines={1}
            >
              {formatDisplayDateTime(task.dueDate)}
            </Text>
          </View>

          <StatusChip
            label={PRIORITY_LABELS[task.priority]}
            tone={PRIORITY_TONES[task.priority]}
            showToneIcon={false}
          />

          {task.category !== null && task.category.length > 0 ? (
            <Text style={styles.categoryText} numberOfLines={1}>
              {task.category}
            </Text>
          ) : null}
        </View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  rowContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: RADII.md,
    borderCurve: 'continuous',
    overflow: 'hidden',
  },
  checkTouchTarget: {
    minWidth: 44,
    minHeight: 56,
    alignItems: 'center',
    justifyContent: 'center',
    paddingLeft: SPACING.smd,
    paddingRight: SPACING.xs,
  },
  checkCircle: {
    width: 22,
    height: 22,
    borderRadius: RADII.full,
    borderWidth: 1.75,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkCircleDone: {
    backgroundColor: COLORS.successSolid,
    borderColor: COLORS.successSolid,
  },
  mainPress: {
    flex: 1,
    minWidth: 0,
    paddingVertical: SPACING.smd,
    paddingHorizontal: SPACING.md,
    gap: SPACING.xs + 2,
  },
  pressedBg: {
    backgroundColor: COLORS.surfaceMuted,
  },
  pressedOpacity: {
    opacity: 0.72,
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
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  dueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  dueText: {
    ...TYPOGRAPHY.caption,
    fontSize: 13,
    color: COLORS.textSecondary,
  },
  overdueText: {
    color: COLORS.errorText,
    fontWeight: '600',
  },
  categoryText: {
    ...TYPOGRAPHY.caption,
    fontSize: 13,
    color: COLORS.textSecondary,
    backgroundColor: COLORS.surfaceMuted,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 2,
    borderRadius: RADII.full,
  },
});
