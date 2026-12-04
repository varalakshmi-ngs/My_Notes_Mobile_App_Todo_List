import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { AppStackParamList } from '../../../app/AppNavigator';
import { ConfirmDialog } from '../../../shared/components/ConfirmDialog';
import { ErrorState } from '../../../shared/components/ErrorState';
import { LoadingState } from '../../../shared/components/LoadingState';
import { PrimaryButton } from '../../../shared/components/PrimaryButton';
import { ScreenLayout } from '../../../shared/components/ScreenLayout';
import { SectionHeader } from '../../../shared/components/SectionHeader';
import {
  StatusChip,
  type StatusTone,
} from '../../../shared/components/StatusChip';
import { useToast } from '../../../shared/components/ToastProvider';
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
import { mapApiErrorToSafeMessage } from '../../../shared/utils/errorMessages';
import { ReminderCard } from '../../reminders/components/ReminderCard';
import { useTaskRemindersQuery } from '../../reminders/hooks/useReminderQueries';
import { useTaskDetailQuery, useTaskMutations } from '../hooks/useTaskQueries';
import { TaskApiError } from '../services/taskService';
import type { TaskPriority, TaskStatus } from '../types/task.types';

export type TaskDetailScreenProps = NativeStackScreenProps<
  AppStackParamList,
  'TaskDetail'
>;

const STATUS_LABELS: Record<TaskStatus, string> = {
  pending: 'Pending',
  in_progress: 'In Progress',
  completed: 'Completed',
};

const STATUS_TONES: Record<TaskStatus, StatusTone> = {
  pending: 'neutral',
  in_progress: 'teal',
  completed: 'success',
};

const PRIORITY_LABELS: Record<TaskPriority, string> = {
  low: 'Low priority',
  medium: 'Medium priority',
  high: 'High priority',
};

const PRIORITY_TONES: Record<TaskPriority, StatusTone> = {
  low: 'neutral',
  medium: 'teal',
  high: 'warm',
};

export function TaskDetailScreen({ navigation, route }: TaskDetailScreenProps) {
  const { taskId } = route.params;
  const detailQuery = useTaskDetailQuery(taskId);
  const taskRemindersQuery = useTaskRemindersQuery(taskId);
  const { updateMutation, completeMutation, deleteMutation } =
    useTaskMutations();
  const { showToast } = useToast();
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [mutationError, setMutationError] = useState<{
    message: string;
    isConflict: boolean;
  } | null>(null);

  const queryErr =
    detailQuery.error instanceof TaskApiError
      ? detailQuery.error.apiError
      : null;
  const task = detailQuery.data;

  const handleMarkInProgress = async () => {
    if (task === undefined) {
      return;
    }
    setMutationError(null);
    try {
      await updateMutation.mutateAsync({
        taskId: task.id,
        payload: {
          version: task.version,
          status: 'in_progress',
        },
      });
      showToast({ message: 'Task marked in progress.', tone: 'success' });
    } catch (err) {
      if (err instanceof TaskApiError) {
        const message = mapApiErrorToSafeMessage(err.apiError, 'task');
        setMutationError({
          message,
          isConflict: err.apiError.status === 409,
        });
        showToast({ message, tone: 'error' });
      }
    }
  };

  const handleComplete = async () => {
    if (task === undefined) {
      return;
    }
    setMutationError(null);
    try {
      await completeMutation.mutateAsync({
        taskId: task.id,
        version: task.version,
      });
      showToast({ message: 'Task completed.', tone: 'success' });
    } catch (err) {
      if (err instanceof TaskApiError) {
        const message = mapApiErrorToSafeMessage(err.apiError, 'task');
        setMutationError({
          message,
          isConflict: err.apiError.status === 409,
        });
        showToast({ message, tone: 'error' });
      }
    }
  };

  const handleConfirmDelete = async () => {
    if (task === undefined) {
      return;
    }
    setMutationError(null);
    try {
      await deleteMutation.mutateAsync({
        taskId: task.id,
        version: task.version,
      });
      setConfirmingDelete(false);
      showToast({ message: 'Task deleted.', tone: 'success' });
      navigation.goBack();
    } catch (err) {
      setConfirmingDelete(false);
      if (err instanceof TaskApiError) {
        const message = mapApiErrorToSafeMessage(err.apiError, 'task');
        setMutationError({
          message,
          isConflict: err.apiError.status === 409,
        });
        showToast({ message, tone: 'error' });
      }
    }
  };

  if (detailQuery.isPending) {
    return (
      <ScreenLayout>
        <LoadingState
          message="Loading task details…"
          testID="task-detail-loading"
        />
      </ScreenLayout>
    );
  }

  if (detailQuery.isError || task === undefined) {
    return (
      <ScreenLayout>
        <ErrorState
          title="Couldn’t load task"
          message={mapApiErrorToSafeMessage(queryErr, 'task')}
          onRetry={() => {
            detailQuery.refetch().catch(() => undefined);
          }}
          secondaryActionLabel="Back to Home"
          onSecondaryAction={() => navigation.navigate('MainTabs')}
          testID="task-detail-error"
        />
      </ScreenLayout>
    );
  }

  const overdue = isTaskOverdue(task);
  const busy =
    updateMutation.isPending ||
    completeMutation.isPending ||
    deleteMutation.isPending;

  return (
    <ScreenLayout testID="task-detail-screen">
      <View style={styles.headerBlock}>
        <Text
          accessibilityRole="header"
          style={styles.title}
          testID="detail-title"
        >
          {task.title}
        </Text>
        <View style={styles.chipRow}>
          <StatusChip
            label={STATUS_LABELS[task.status]}
            tone={STATUS_TONES[task.status]}
            testID="detail-status"
          />
          <StatusChip
            label={PRIORITY_LABELS[task.priority]}
            tone={PRIORITY_TONES[task.priority]}
          />
          {overdue ? <StatusChip label="Overdue" tone="danger" /> : null}
          {task.category !== null && task.category.length > 0 ? (
            <StatusChip label={task.category} tone="neutral" />
          ) : null}
        </View>
      </View>

      <View style={styles.card}>
        <View style={styles.metaGrid}>
          <View style={styles.metaItem}>
            <Text style={styles.metaLabel}>Due date</Text>
            <Text
              style={[styles.metaValue, overdue ? styles.overdueText : null]}
            >
              {formatDisplayDateTime(task.dueDate)}
            </Text>
          </View>
          <View style={styles.metaItem}>
            <Text style={styles.metaLabel}>Completed</Text>
            <Text style={styles.metaValue}>
              {task.completedAt !== null
                ? formatDisplayDateTime(task.completedAt)
                : 'Not completed'}
            </Text>
          </View>
        </View>

        <View style={styles.divider} />

        <Text style={styles.descriptionLabel}>Description</Text>
        <Text selectable style={styles.descriptionText}>
          {task.description ?? 'No description provided.'}
        </Text>
      </View>

      {mutationError !== null ? (
        <ErrorState
          title={
            mutationError.isConflict
              ? 'Task updated elsewhere'
              : 'Couldn’t update task'
          }
          message={mutationError.message}
          onRetry={() => {
            setMutationError(null);
            detailQuery.refetch().catch(() => undefined);
          }}
          retryLabel="Reload Task"
          testID="task-detail-mutation-error"
        />
      ) : null}

      <View style={styles.actionsCard}>
        {task.status !== 'completed' ? (
          <View style={styles.actionRow}>
            {task.status === 'pending' ? (
              <PrimaryButton
                label={
                  updateMutation.isPending ? 'Updating…' : 'Mark In Progress'
                }
                iconName="clock"
                variant="secondary"
                loading={updateMutation.isPending}
                disabled={busy}
                onPress={() => {
                  handleMarkInProgress().catch(() => undefined);
                }}
                testID="detail-in-progress-btn"
                style={styles.flexBtn}
              />
            ) : null}
            <PrimaryButton
              label={
                completeMutation.isPending ? 'Completing…' : 'Mark Completed'
              }
              iconName="check"
              loading={completeMutation.isPending}
              disabled={busy}
              onPress={() => {
                handleComplete().catch(() => undefined);
              }}
              testID="detail-complete-btn"
              style={styles.flexBtn}
            />
          </View>
        ) : null}

        <View style={styles.actionRow}>
          <PrimaryButton
            label="Edit Task"
            iconName="edit"
            variant="secondary"
            disabled={busy}
            onPress={() =>
              navigation.navigate('TaskForm', {
                mode: 'edit',
                taskId: task.id,
                initialTask: task,
              })
            }
            testID="detail-edit-btn"
            style={styles.flexBtn}
          />
          {task.status !== 'completed' ? (
            <PrimaryButton
              label="Add Reminder"
              iconName="reminders"
              variant="secondary"
              disabled={busy}
              onPress={() =>
                navigation.navigate('ReminderEditor', {
                  mode: 'create',
                  taskId: task.id,
                  taskTitle: task.title,
                })
              }
              testID="detail-add-reminder-btn"
              style={styles.flexBtn}
            />
          ) : null}
        </View>

        <View style={styles.secondaryActionRow}>
          <PrimaryButton
            label="Manage Reminders"
            variant="ghost"
            size="sm"
            disabled={busy}
            onPress={() =>
              navigation.navigate('ReminderList', {
                taskId: task.id,
                taskTitle: task.title,
              })
            }
            testID="detail-manage-reminders-btn"
          />
        </View>

        <View style={styles.destructiveZone}>
          <Text style={styles.destructiveHint}>
            Deleting this task also cancels its linked reminders.
          </Text>
          <PrimaryButton
            label="Delete Task"
            iconName="trash"
            variant="destructive"
            size="sm"
            disabled={busy}
            onPress={() => setConfirmingDelete(true)}
            testID="detail-delete-btn"
          />
        </View>
      </View>

      {(taskRemindersQuery.data?.items.length ?? 0) > 0 ? (
        <View style={styles.remindersSection} testID="detail-reminders-section">
          <SectionHeader title="Reminders" />
          {taskRemindersQuery.data?.items.map(rem => (
            <ReminderCard
              key={rem.id}
              reminder={rem}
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
      ) : null}

      <ConfirmDialog
        visible={confirmingDelete}
        title="Delete task?"
        description="This removes the task and cancels any scheduled reminders linked to it."
        confirmLabel={deleteMutation.isPending ? 'Deleting…' : 'Delete Task'}
        cancelLabel="Keep Task"
        destructive
        loading={deleteMutation.isPending}
        onConfirm={() => {
          handleConfirmDelete().catch(() => undefined);
        }}
        onCancel={() => setConfirmingDelete(false)}
        testID="delete-confirm-dialog"
        confirmTestID="confirm-delete-btn"
        cancelTestID="cancel-delete-btn"
      />
    </ScreenLayout>
  );
}

const styles = StyleSheet.create({
  headerBlock: {
    gap: SPACING.sm,
  },
  title: {
    ...TYPOGRAPHY.display,
    color: COLORS.textPrimary,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.xs + 2,
  },
  card: {
    backgroundColor: COLORS.surface,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: RADII.md,
    borderCurve: 'continuous',
    padding: SPACING.md,
    gap: SPACING.md,
  },
  metaGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.md,
  },
  metaItem: {
    minWidth: 130,
    gap: 2,
  },
  metaLabel: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textMuted,
    fontWeight: '600',
  },
  metaValue: {
    ...TYPOGRAPHY.subhead,
    color: COLORS.textPrimary,
    fontWeight: '600',
  },
  overdueText: {
    color: COLORS.errorText,
  },
  divider: {
    height: 1,
    backgroundColor: COLORS.divider,
  },
  descriptionLabel: {
    ...TYPOGRAPHY.label,
    color: COLORS.textPrimary,
  },
  descriptionText: {
    ...TYPOGRAPHY.body,
    color: COLORS.textSecondary,
  },
  actionsCard: {
    gap: SPACING.sm,
  },
  actionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
    justifyContent: 'space-between',
  },
  flexBtn: {
    flex: 1,
    minWidth: 140,
  },
  secondaryActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-start',
  },
  destructiveZone: {
    marginTop: SPACING.sm,
    paddingTop: SPACING.md,
    borderTopWidth: 1,
    borderTopColor: COLORS.divider,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  destructiveHint: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
    flex: 1,
    minWidth: 180,
  },
  remindersSection: {
    gap: SPACING.sm,
  },
});
