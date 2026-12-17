import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Controller, useForm, type FieldErrors } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { StyleSheet, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { AppStackParamList } from '../../../app/AppNavigator';
import { DatePickerField } from '../../../shared/components/DatePickerField';
import { ErrorState } from '../../../shared/components/ErrorState';
import { FilterChip } from '../../../shared/components/FilterChip';
import {
  FormField,
  type FormFieldRef,
} from '../../../shared/components/FormField';
import { PrimaryButton } from '../../../shared/components/PrimaryButton';
import { ScreenLayout } from '../../../shared/components/ScreenLayout';
import { SectionHeader } from '../../../shared/components/SectionHeader';
import { SegmentedControl } from '../../../shared/components/SegmentedControl';
import { TimePickerField } from '../../../shared/components/TimePickerField';
import { useToast } from '../../../shared/components/ToastProvider';
import {
  SPACING,
  useAppTheme,
} from '../../../shared/theme/theme';
import {
  combineLocalDateAndTime,
  splitIsoToLocalDateAndTime,
} from '../../../shared/utils/dateTime';
import { mapApiErrorToSafeMessage } from '../../../shared/utils/errorMessages';
import { useTaskDetailQuery, useTaskMutations } from '../hooks/useTaskQueries';
import {
  generateCreateIdempotencyKey,
  TaskApiError,
} from '../services/taskService';
import type { TaskPriority } from '../types/task.types';
import {
  buildTaskFormSchema,
  type TaskFormValues,
} from '../validators/taskSchemas';

export type TaskFormScreenProps = NativeStackScreenProps<
  AppStackParamList,
  'TaskForm'
>;

const PRIORITIES: Array<{ value: TaskPriority; label: string }> = [
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
];

const EDIT_STATUSES: Array<{
  value: 'pending' | 'in_progress';
  label: string;
}> = [
  { value: 'pending', label: 'Pending' },
  { value: 'in_progress', label: 'In Progress' },
];

export function TaskFormScreen({ navigation, route }: TaskFormScreenProps) {
  const isEdit = route.params.mode === 'edit';
  const taskId = isEdit ? route.params.taskId : undefined;
  const initialTask = isEdit ? route.params.initialTask : undefined;

  const { createMutation, updateMutation } = useTaskMutations();
  const detailQuery = useTaskDetailQuery(taskId ?? '');
  const { showToast } = useToast();

  // One stable Idempotency-Key per create intent; reused across retries of the same intent
  const idempotencyKeyRef = useRef<string>(generateCreateIdempotencyKey());
  const titleRef = useRef<FormFieldRef | null>(null);
  const dueDateRef = useRef<FormFieldRef | null>(null);
  const dueTimeRef = useRef<FormFieldRef | null>(null);
  const syncedRemoteRef = useRef(false);

  const [loadedVersion, setLoadedVersion] = useState<number>(
    initialTask?.version ?? 1,
  );
  const [submitError, setSubmitError] = useState<{
    message: string;
    isConflict: boolean;
  } | null>(null);

  const loadedTask = detailQuery.data ?? initialTask;
  const allowEmptyDueDate =
    isEdit && (loadedTask === undefined || loadedTask.dueDate === null);

  const initialParts = useMemo(
    () => splitIsoToLocalDateAndTime(initialTask?.dueDate ?? null),
    [initialTask?.dueDate],
  );

  const formSchema = useMemo(
    () => buildTaskFormSchema({ allowEmptyDueDate }),
    [allowEmptyDueDate],
  );

  const {
    control,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<TaskFormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      title: initialTask?.title ?? '',
      description: initialTask?.description ?? '',
      category: initialTask?.category ?? '',
      priority: initialTask?.priority ?? 'medium',
      status: initialTask?.status === 'in_progress' ? 'in_progress' : 'pending',
      dueDate: initialParts.date,
      dueTime: initialParts.time,
    },
  });

  useEffect(() => {
    if (isEdit && detailQuery.data !== undefined && submitError === null) {
      setLoadedVersion(detailQuery.data.version);
      if (initialTask === undefined && !syncedRemoteRef.current && !isDirty) {
        syncedRemoteRef.current = true;
        const remoteParts = splitIsoToLocalDateAndTime(
          detailQuery.data.dueDate,
        );
        reset({
          title: detailQuery.data.title,
          description: detailQuery.data.description ?? '',
          category: detailQuery.data.category ?? '',
          priority: detailQuery.data.priority,
          status:
            detailQuery.data.status === 'in_progress'
              ? 'in_progress'
              : 'pending',
          dueDate: remoteParts.date,
          dueTime: remoteParts.time,
        });
      }
    }
  }, [detailQuery.data, initialTask, isDirty, isEdit, reset, submitError]);

  const handleReloadLatest = async () => {
    if (!isEdit || taskId === undefined) {
      return;
    }
    const refreshed = await detailQuery.refetch();
    if (refreshed.data !== undefined) {
      setLoadedVersion(refreshed.data.version);
      const latestParts = splitIsoToLocalDateAndTime(refreshed.data.dueDate);
      reset({
        title: refreshed.data.title,
        description: refreshed.data.description ?? '',
        category: refreshed.data.category ?? '',
        priority: refreshed.data.priority,
        status:
          refreshed.data.status === 'in_progress' ? 'in_progress' : 'pending',
        dueDate: latestParts.date,
        dueTime: latestParts.time,
      });
      setSubmitError(null);
      showToast({ message: 'Latest task loaded.', tone: 'info' });
    }
  };

  const onInvalid = (fieldErrors: FieldErrors<TaskFormValues>) => {
    if (fieldErrors.title !== undefined) {
      titleRef.current?.focus();
    } else if (fieldErrors.dueDate !== undefined) {
      dueDateRef.current?.focus();
    } else if (fieldErrors.dueTime !== undefined) {
      dueTimeRef.current?.focus();
    }
  };

  const onSubmit = async (values: TaskFormValues) => {
    setSubmitError(null);

    const hasDate = values.dueDate.trim().length > 0;
    const hasTime = values.dueTime.trim().length > 0;
    let resolvedDueDate: string | undefined;

    if (hasDate || hasTime || !allowEmptyDueDate) {
      const parsed = combineLocalDateAndTime(values.dueDate, values.dueTime);
      if (!parsed.ok) {
        setSubmitError({ message: parsed.message, isConflict: false });
        if (parsed.field === 'time') {
          dueTimeRef.current?.focus();
        } else {
          dueDateRef.current?.focus();
        }
        return;
      }
      resolvedDueDate = parsed.iso;
    }

    const description =
      values.description.trim().length > 0 ? values.description.trim() : null;
    const category =
      values.category.trim().length > 0 ? values.category.trim() : null;

    try {
      if (isEdit && taskId !== undefined) {
        await updateMutation.mutateAsync({
          taskId,
          payload: {
            version: loadedVersion,
            title: values.title.trim(),
            description,
            category,
            priority: values.priority,
            status: values.status,
            ...(resolvedDueDate !== undefined
              ? { dueDate: resolvedDueDate }
              : {}),
          },
        });
        showToast({ message: 'Task saved.', tone: 'success' });
        navigation.goBack();
        return;
      }

      if (resolvedDueDate === undefined) {
        setSubmitError({
          message: 'Due date and due time are required',
          isConflict: false,
        });
        dueDateRef.current?.focus();
        return;
      }

      const created = await createMutation.mutateAsync({
        payload: {
          title: values.title.trim(),
          description,
          category,
          priority: values.priority,
          dueDate: resolvedDueDate,
        },
        idempotencyKey: idempotencyKeyRef.current,
      });
      idempotencyKeyRef.current = generateCreateIdempotencyKey();
      showToast({ message: 'Task created.', tone: 'success' });
      navigation.replace('TaskDetail', { taskId: created.id });
    } catch (err) {
      if (err instanceof TaskApiError) {
        const message = mapApiErrorToSafeMessage(err.apiError, 'task');
        setSubmitError({
          message,
          isConflict: err.apiError.status === 409,
        });
      } else {
        setSubmitError({
          message: 'Couldn’t save task. Try again.',
          isConflict: false,
        });
      }
    }
  };

  const { colors, typography } = useAppTheme();
  const busy =
    isSubmitting || createMutation.isPending || updateMutation.isPending;

  return (
    <ScreenLayout testID="task-form-screen">
      <Text
        accessibilityRole="header"
        style={[typography.display, { color: colors.textPrimary }]}
      >
        {isEdit ? 'Edit Task' : 'New Task'}
      </Text>

      {submitError !== null ? (
        <ErrorState
          title={
            submitError.isConflict
              ? 'Task changed elsewhere'
              : 'Couldn’t save task'
          }
          message={
            submitError.isConflict
              ? `${submitError.message} Your draft has been preserved.`
              : submitError.message
          }
          onRetry={
            submitError.isConflict
              ? () => {
                  handleReloadLatest().catch(() => undefined);
                }
              : undefined
          }
          retryLabel={
            submitError.isConflict ? 'Reload Latest Version' : undefined
          }
          testID="task-form-error"
        />
      ) : null}

      <View style={styles.section}>
        <SectionHeader title="Task details" />
        <Controller
          control={control}
          name="title"
          render={({ field: { onChange, onBlur, value } }) => (
            <FormField
              ref={titleRef}
              label="Title"
              value={value}
              onChangeText={onChange}
              onBlur={onBlur}
              placeholder="e.g. Review sprint deliverables"
              error={errors.title?.message}
              testID="task-title-input"
            />
          )}
        />

        <Controller
          control={control}
          name="description"
          render={({ field: { onChange, onBlur, value } }) => (
            <FormField
              label="Description (optional)"
              value={value}
              onChangeText={onChange}
              onBlur={onBlur}
              multiline
              placeholder="Add notes or steps…"
              error={errors.description?.message}
              testID="task-description-input"
            />
          )}
        />

        <Controller
          control={control}
          name="category"
          render={({ field: { onChange, onBlur, value } }) => (
            <View style={styles.categoryGroup}>
              <FormField
                label="Category (optional)"
                leadingIcon="tag"
                value={value}
                onChangeText={onChange}
                onBlur={onBlur}
                placeholder="Work, Personal, Errands…"
                error={errors.category?.message}
                testID="task-category-input"
              />
              <View style={styles.chipRow}>
                {['Work', 'Personal', 'Errands'].map(preset => (
                  <FilterChip
                    key={preset}
                    label={preset}
                    selected={value?.trim() === preset}
                    onPress={() => onChange(preset)}
                  />
                ))}
              </View>
            </View>
          )}
        />
      </View>

      <View style={[styles.divider, { backgroundColor: colors.divider }]} />

      <View style={styles.section}>
        <SectionHeader title="Priority & status" />
        <View style={styles.selectorGroup}>
          <Text style={[typography.label, { color: colors.textPrimary }]}>
            Priority
          </Text>
          <Controller
            control={control}
            name="priority"
            render={({ field: { onChange, value } }) => (
              <SegmentedControl
                value={value}
                onChange={onChange}
                options={PRIORITIES.map(level => ({
                  value: level.value,
                  label: level.label,
                  testID: `priority-option-${level.value}`,
                  dotColor:
                    level.value === 'high'
                      ? colors.priorityHighDot
                      : level.value === 'medium'
                      ? colors.priorityMediumDot
                      : colors.priorityLowDot,
                }))}
              />
            )}
          />
        </View>

        {isEdit ? (
          <View style={styles.selectorGroup}>
            <Text style={[typography.label, { color: colors.textPrimary }]}>
              Status
            </Text>
            <Controller
              control={control}
              name="status"
              render={({ field: { onChange, value } }) => (
                <SegmentedControl
                  value={value}
                  onChange={onChange}
                  options={EDIT_STATUSES.map(statusOpt => ({
                    value: statusOpt.value,
                    label: statusOpt.label,
                    testID: `status-option-${statusOpt.value}`,
                  }))}
                />
              )}
            />
          </View>
        ) : null}
      </View>

      <View style={[styles.divider, { backgroundColor: colors.divider }]} />

      <View style={styles.section}>
        <SectionHeader
          title="Schedule"
          subtitle="Due date and time in your local timezone"
        />
        <Controller
          control={control}
          name="dueDate"
          render={({ field: { onChange, value } }) => (
            <DatePickerField
              ref={dueDateRef}
              label="Due date"
              placeholder="Select due date"
              value={value}
              onChange={onChange}
              allowClear={allowEmptyDueDate}
              error={errors.dueDate?.message}
              testID="task-duedate-input"
            />
          )}
        />

        <Controller
          control={control}
          name="dueTime"
          render={({ field: { onChange, value } }) => (
            <TimePickerField
              ref={dueTimeRef}
              label="Due time"
              placeholder="Select due time"
              value={value}
              onChange={onChange}
              allowClear={allowEmptyDueDate}
              error={errors.dueTime?.message}
              testID="task-duetime-input"
            />
          )}
        />
      </View>

      <View style={[styles.stickyFooter, { borderTopColor: colors.divider }]}>
        <PrimaryButton
          label={
            busy
              ? 'Saving…'
              : isEdit
              ? 'Save changes'
              : 'Create Task'
          }
          size="lg"
          loading={busy}
          disabled={busy}
          onPress={() => {
            handleSubmit(onSubmit, onInvalid)().catch(() => undefined);
          }}
          testID="task-form-submit-btn"
        />
      </View>
    </ScreenLayout>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: SPACING.md,
  },
  categoryGroup: {
    gap: SPACING.sm,
  },
  divider: {
    height: 1,
  },
  selectorGroup: {
    gap: SPACING.sm,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  stickyFooter: {
    paddingTop: SPACING.md,
    borderTopWidth: 1,
  },
});
