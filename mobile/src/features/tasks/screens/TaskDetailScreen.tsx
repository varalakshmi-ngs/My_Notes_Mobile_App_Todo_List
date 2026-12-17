import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { AppStackParamList } from '../../../app/AppNavigator';
import { AppIcon } from '../../../shared/components/AppIcon';
import { Card } from '../../../shared/components/Card';
import { ConfirmDialog } from '../../../shared/components/ConfirmDialog';
import { ErrorState } from '../../../shared/components/ErrorState';
import { GradientHeroBackground } from '../../../shared/components/GradientHeroBackground';
import { PrimaryButton } from '../../../shared/components/PrimaryButton';
import { ScreenLayout } from '../../../shared/components/ScreenLayout';
import { SectionHeader } from '../../../shared/components/SectionHeader';
import { SkeletonCardList } from '../../../shared/components/Skeleton';
import {
  StatusChip,
  type StatusTone,
} from '../../../shared/components/StatusChip';
import { useToast } from '../../../shared/components/ToastProvider';
import {
  RADII,
  SPACING,
  useAppTheme,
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
  in_progress: 'indigo',
  completed: 'success',
};

const PRIORITY_LABELS: Record<TaskPriority, string> = {
  low: 'Low priority',
  medium: 'Medium priority',
  high: 'High priority',
};

const PRIORITY_TONES: Record<TaskPriority, StatusTone> = {
  low: 'neutral',
  medium: 'warning',
  high: 'danger',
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

  const { colors, typography } = useAppTheme();

  if (detailQuery.isPending) {
    return (
      <ScreenLayout>
        <View testID="task-detail-loading">
          <SkeletonCardList count={2} />
        </View>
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
      <GradientHeroBackground
        variant="subtle"
        style={styles.heroHeaderBlock}
      >
        <Text
          accessibilityRole="header"
          style={[typography.title, styles.heroTitle]}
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
            showToneIcon={false}
          />
          {overdue ? <StatusChip label="Overdue" tone="danger" /> : null}
          {task.category !== null && task.category.length > 0 ? (
            <StatusChip label={task.category} tone="neutral" />
          ) : null}
        </View>
      </GradientHeroBackground>

      <Card padding="md">
        <View style={styles.metaGrid}>
          <View style={styles.metaItem}>
            <View style={styles.metaLabelRow}>
              <AppIcon
                name="calendar"
                size={14}
                color={overdue ? colors.errorText : colors.textTertiary}
              />
              <Text
                style={[typography.caption, { color: colors.textSecondary }]}
              >
                Due date
              </Text>
            </View>
            <Text
              style={[
                typography.label,
                styles.tabular,
                { color: overdue ? colors.errorText : colors.textPrimary },
              ]}
            >
              {formatDisplayDateTime(task.dueDate)}
            </Text>
          </View>
          <View style={styles.metaItem}>
            <View style={styles.metaLabelRow}>
              <AppIcon
                name="checkCircle"
                size={14}
                color={
                  task.completedAt !== null
                    ? colors.successSolid
                    : colors.textTertiary
                }
              />
              <Text
                style={[typography.caption, { color: colors.textSecondary }]}
              >
                Completed
              </Text>
            </View>
            <Text
              style={[
                typography.label,
                styles.tabular,
                { color: colors.textPrimary },
              ]}
            >
              {task.completedAt !== null
                ? formatDisplayDateTime(task.completedAt)
                : 'Not completed'}
            </Text>
          </View>
        </View>

        <View style={[styles.divider, { backgroundColor: colors.divider }]} />

        <View style={styles.descBlock}>
          <Text style={[typography.caption, { color: colors.textSecondary }]}>
            Description
          </Text>
          <Text
            selectable
            style={[
              typography.body,
              {
                color:
                  task.description !== null && task.description.length > 0
                    ? colors.textPrimary
                    : colors.textTertiary,
              },
            ]}
          >
            {task.description ?? 'No description added yet.'}
          </Text>
        </View>
      </Card>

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

      <View style={styles.actionsSection}>
        {task.status !== 'completed' ? (
          <View style={styles.primaryActionStack}>
            <PrimaryButton
              label={
                completeMutation.isPending ? 'Completing…' : 'Mark Completed'
              }
              iconName="check"
              size="lg"
              loading={completeMutation.isPending}
              disabled={busy}
              onPress={() => {
                handleComplete().catch(() => undefined);
              }}
              testID="detail-complete-btn"
            />
            {task.status === 'pending' ? (
              <PrimaryButton
                label={
                  updateMutation.isPending ? 'Updating…' : 'Mark In Progress'
                }
                iconName="clock"
                variant="secondary"
                size="md"
                loading={updateMutation.isPending}
                disabled={busy}
                onPress={() => {
                  handleMarkInProgress().catch(() => undefined);
                }}
                testID="detail-in-progress-btn"
              />
            ) : null}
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
              iconName="bell"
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
      </View>

      <View style={styles.remindersSection} testID="detail-reminders-section">
        <SectionHeader
          title="Reminders"
          action={
            <PrimaryButton
              label="Manage"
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
          }
        />
        {(taskRemindersQuery.data?.items.length ?? 0) > 0 ? (
          taskRemindersQuery.data?.items.map(rem => (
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
          ))
        ) : (
          <Text style={[typography.subhead, { color: colors.textTertiary }]}>
            No reminders linked to this task yet.
          </Text>
        )}
      </View>

      <View
        style={[styles.destructiveZone, { borderTopColor: colors.divider }]}
      >
        <PrimaryButton
          label="Delete Task"
          iconName="trash"
          variant="ghost"
          size="md"
          disabled={busy}
          onPress={() => setConfirmingDelete(true)}
          testID="detail-delete-btn"
        />
        <Text
          style={[
            typography.caption,
            styles.destructiveHint,
            { color: colors.textTertiary },
          ]}
        >
          Deleting this task also cancels its linked reminders.
        </Text>
      </View>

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
  heroHeaderBlock: {
    borderRadius: RADII.lg,
    borderCurve: 'continuous',
    padding: SPACING.mld,
    gap: SPACING.smd,
  },
  heroTitle: {
    color: '#FFFFFF',
  },
  headerBlock: {
    gap: SPACING.smd,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  metaGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.lg,
  },
  metaItem: {
    minWidth: 130,
    flex: 1,
    gap: SPACING.xs,
  },
  metaLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  tabular: {
    fontVariant: ['tabular-nums'],
  },
  divider: {
    height: 1,
  },
  descBlock: {
    gap: SPACING.xs,
  },
  actionsSection: {
    gap: SPACING.smd,
  },
  primaryActionStack: {
    gap: SPACING.sm,
  },
  actionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  flexBtn: {
    flex: 1,
    minWidth: 140,
  },
  remindersSection: {
    gap: SPACING.smd,
  },
  destructiveZone: {
    paddingTop: SPACING.md,
    borderTopWidth: 1,
    alignItems: 'center',
    gap: SPACING.xs,
  },
  destructiveHint: {
    textAlign: 'center',
  },
});
