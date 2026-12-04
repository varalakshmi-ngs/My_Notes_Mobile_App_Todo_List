import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Controller, useForm, type FieldErrors } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Platform, StyleSheet, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { AppStackParamList } from '../../../app/AppNavigator';
import { ConfirmDialog } from '../../../shared/components/ConfirmDialog';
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
import { StatusChip } from '../../../shared/components/StatusChip';
import { TimePickerField } from '../../../shared/components/TimePickerField';
import { useToast } from '../../../shared/components/ToastProvider';
import {
  COLORS,
  RADII,
  SPACING,
  TYPOGRAPHY,
} from '../../../shared/theme/theme';
import {
  combineZoneDateAndTime,
  getDeviceTimezone,
  splitIsoToZoneDateAndTime,
} from '../../../shared/utils/dateTime';
import { mapApiErrorToSafeMessage } from '../../../shared/utils/errorMessages';
import { useInfiniteTaskListQuery } from '../../tasks/hooks/useTaskQueries';
import { RepeatRulePicker } from '../components/RepeatRulePicker';
import {
  generateCreateReminderIdempotencyKey,
  useNotificationState,
  useReminderDetailQuery,
  useReminderMutations,
} from '../hooks/useReminderQueries';
import { ReminderApiError } from '../services/reminderService';
import {
  reminderFormSchema,
  type ReminderFormValues,
} from '../validators/reminderSchemas';

export type ReminderEditorScreenProps = NativeStackScreenProps<
  AppStackParamList,
  'ReminderEditor'
>;

export function ReminderEditorScreen({
  navigation,
  route,
}: ReminderEditorScreenProps) {
  const isEdit = route.params.mode === 'edit';
  const reminderId = isEdit ? route.params.reminderId : undefined;
  const initialReminder = isEdit ? route.params.initialReminder : undefined;
  const presetTaskId = !isEdit ? route.params.taskId : undefined;

  const detailQuery = useReminderDetailQuery(reminderId ?? '');
  const activeTasksQuery = useInfiniteTaskListQuery({
    sort: 'createdAt_desc',
    limit: 20,
  });
  const notifState = useNotificationState();
  const { createMutation, updateMutation, deleteMutation } =
    useReminderMutations();
  const { showToast } = useToast();

  const idempotencyKeyRef = useRef<string>(
    generateCreateReminderIdempotencyKey(),
  );
  const titleRef = useRef<FormFieldRef | null>(null);
  const scheduledDateRef = useRef<FormFieldRef | null>(null);
  const scheduledTimeRef = useRef<FormFieldRef | null>(null);
  const timezoneRef = useRef<FormFieldRef | null>(null);
  const syncedRemoteRef = useRef(false);

  const [loadedVersion, setLoadedVersion] = useState<number>(
    initialReminder?.version ?? 1,
  );
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [permissionNote, setPermissionNote] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<{
    message: string;
    isConflict: boolean;
  } | null>(null);

  const defaultTimezone =
    initialReminder?.timezone ??
    notifState.preferences.preferredTimezone ??
    getDeviceTimezone();

  const activeTasks = useMemo(
    () =>
      (activeTasksQuery.data?.pages.flatMap(p => p.items) ?? []).filter(
        t => t.status !== 'completed',
      ),
    [activeTasksQuery.data],
  );

  const initialParts = useMemo(
    () =>
      splitIsoToZoneDateAndTime(
        initialReminder?.scheduledAt ?? null,
        defaultTimezone,
      ),
    [defaultTimezone, initialReminder?.scheduledAt],
  );

  const initialLinkMode: 'standalone' | 'task' = isEdit
    ? initialReminder?.taskId !== null
      ? 'task'
      : 'standalone'
    : presetTaskId !== undefined
    ? 'task'
    : 'standalone';

  const {
    control,
    handleSubmit,
    reset,
    setValue,
    watch,
    formState: { errors, isSubmitting, dirtyFields, isDirty },
  } = useForm<ReminderFormValues>({
    resolver: zodResolver(reminderFormSchema),
    defaultValues: {
      linkMode: initialLinkMode,
      taskId:
        initialReminder?.taskId ?? presetTaskId ?? activeTasks[0]?.id ?? '',
      title: initialReminder?.title ?? '',
      scheduledDate: initialParts.date,
      scheduledTime: initialParts.time,
      timezone: defaultTimezone,
      repeatRule: initialReminder?.repeatRule ?? 'NONE',
    },
  });

  const watchedLinkMode = watch('linkMode');
  const watchedTaskId = watch('taskId');

  useEffect(() => {
    if (
      !isEdit &&
      notifState.loaded &&
      !dirtyFields.timezone &&
      notifState.preferences.preferredTimezone !== null
    ) {
      setValue('timezone', notifState.preferences.preferredTimezone);
    }
  }, [
    dirtyFields.timezone,
    isEdit,
    notifState.loaded,
    notifState.preferences.preferredTimezone,
    setValue,
  ]);

  useEffect(() => {
    if (
      !isEdit &&
      watchedLinkMode === 'task' &&
      watchedTaskId.length === 0 &&
      activeTasks[0]?.id !== undefined
    ) {
      setValue('taskId', activeTasks[0].id);
    }
  }, [activeTasks, isEdit, setValue, watchedLinkMode, watchedTaskId]);

  useEffect(() => {
    if (
      isEdit &&
      detailQuery.data?.reminder !== undefined &&
      submitError === null
    ) {
      const r = detailQuery.data.reminder;
      setLoadedVersion(r.version);
      if (!syncedRemoteRef.current && !isDirty) {
        syncedRemoteRef.current = true;
        const parts = splitIsoToZoneDateAndTime(r.scheduledAt, r.timezone);
        reset({
          linkMode: r.taskId !== null ? 'task' : 'standalone',
          taskId: r.taskId ?? '',
          title: r.title ?? '',
          scheduledDate: parts.date,
          scheduledTime: parts.time,
          timezone: r.timezone,
          repeatRule: r.repeatRule,
        });
      }
    }
  }, [detailQuery.data, isDirty, isEdit, reset, submitError]);

  const handleReloadLatest = async () => {
    if (!isEdit || reminderId === undefined) {
      return;
    }
    const refreshed = await detailQuery.refetch();
    const latest = refreshed.data?.reminder;
    if (latest !== undefined) {
      const latestParts = splitIsoToZoneDateAndTime(
        latest.scheduledAt,
        latest.timezone,
      );
      setLoadedVersion(latest.version);
      reset({
        linkMode: latest.taskId !== null ? 'task' : 'standalone',
        taskId: latest.taskId ?? '',
        title: latest.title ?? '',
        scheduledDate: latestParts.date,
        scheduledTime: latestParts.time,
        timezone: latest.timezone,
        repeatRule: latest.repeatRule,
      });
      setSubmitError(null);
      showToast({ message: 'Latest reminder loaded.', tone: 'info' });
    }
  };

  const onInvalid = (fieldErrors: FieldErrors<ReminderFormValues>) => {
    if (fieldErrors.title !== undefined) {
      titleRef.current?.focus();
    } else if (fieldErrors.scheduledDate !== undefined) {
      scheduledDateRef.current?.focus();
    } else if (fieldErrors.scheduledTime !== undefined) {
      scheduledTimeRef.current?.focus();
    } else if (fieldErrors.timezone !== undefined) {
      timezoneRef.current?.focus();
    }
  };

  const onSubmit = async (values: ReminderFormValues) => {
    setSubmitError(null);
    setPermissionNote(null);

    const parsed = combineZoneDateAndTime(
      values.scheduledDate,
      values.scheduledTime,
      values.timezone,
    );
    if (!parsed.ok) {
      setSubmitError({ message: parsed.message, isConflict: false });
      if (parsed.field === 'time') {
        scheduledTimeRef.current?.focus();
      } else if (parsed.field === 'timezone') {
        timezoneRef.current?.focus();
      } else {
        scheduledDateRef.current?.focus();
      }
      return;
    }

    if (Platform.OS !== 'web') {
      if (notifState.permissionStatus === 'denied') {
        const nextPerm = await notifState.requestPermission();
        if (nextPerm !== 'granted') {
          setPermissionNote(
            'Notification permission was not granted. Your schedule is saved on the server; enable notifications in Settings for device alerts.',
          );
        }
      } else if (notifState.permissionStatus === 'blocked') {
        setPermissionNote(
          'Device notifications are blocked in OS settings. Your schedule is saved on the server.',
        );
      }
    }

    try {
      if (isEdit && reminderId !== undefined) {
        await updateMutation.mutateAsync({
          reminderId,
          payload: {
            version: loadedVersion,
            ...(values.linkMode === 'standalone'
              ? { title: values.title.trim() }
              : {}),
            scheduledAt: parsed.iso,
            timezone: values.timezone.trim(),
            repeatRule: values.repeatRule,
          },
        });
        showToast({ message: 'Reminder updated.', tone: 'success' });
        navigation.goBack();
        return;
      }

      await createMutation.mutateAsync({
        payload: {
          ...(values.linkMode === 'task'
            ? { taskId: values.taskId }
            : { taskId: null, title: values.title.trim() }),
          scheduledAt: parsed.iso,
          timezone: values.timezone.trim(),
          repeatRule: values.repeatRule,
        },
        idempotencyKey: idempotencyKeyRef.current,
      });
      idempotencyKeyRef.current = generateCreateReminderIdempotencyKey();
      showToast({ message: 'Reminder scheduled.', tone: 'success' });
      navigation.goBack();
    } catch (err) {
      if (err instanceof ReminderApiError) {
        const message = mapApiErrorToSafeMessage(err.apiError, 'reminder');
        setSubmitError({
          message,
          isConflict: err.apiError.status === 409,
        });
      } else {
        setSubmitError({
          message: 'Couldn’t save reminder. Try again.',
          isConflict: false,
        });
      }
    }
  };

  const handleConfirmDelete = async () => {
    if (!isEdit || reminderId === undefined) {
      return;
    }
    setSubmitError(null);
    try {
      await deleteMutation.mutateAsync({
        reminderId,
        version: loadedVersion,
      });
      setConfirmingDelete(false);
      showToast({ message: 'Reminder cancelled.', tone: 'success' });
      navigation.goBack();
    } catch (err) {
      setConfirmingDelete(false);
      if (err instanceof ReminderApiError) {
        const message = mapApiErrorToSafeMessage(err.apiError, 'reminder');
        setSubmitError({
          message,
          isConflict: err.apiError.status === 409,
        });
        showToast({ message, tone: 'error' });
      }
    }
  };

  const busy =
    isSubmitting ||
    createMutation.isPending ||
    updateMutation.isPending ||
    deleteMutation.isPending;

  const latestOccurrence = detailQuery.data?.latestOccurrence ?? null;
  const currentReminder = detailQuery.data?.reminder ?? initialReminder;

  return (
    <ScreenLayout testID="reminder-editor-screen">
      <View style={styles.titleRow}>
        <Text accessibilityRole="header" style={styles.title}>
          {isEdit ? 'Edit Reminder' : 'Schedule Reminder'}
        </Text>
        {isEdit && currentReminder !== undefined ? (
          <StatusChip label={currentReminder.status} tone="teal" />
        ) : null}
      </View>

      {submitError !== null ? (
        <ErrorState
          title={
            submitError.isConflict
              ? 'Reminder changed elsewhere'
              : 'Couldn’t save reminder'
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
          testID="reminder-editor-error"
        />
      ) : null}

      {permissionNote !== null ? (
        <View style={styles.infoBox} testID="reminder-permission-note">
          <Text style={styles.infoText}>{permissionNote}</Text>
        </View>
      ) : null}

      <View style={styles.card}>
        <SectionHeader title="Reminder target" />
        {!isEdit && presetTaskId === undefined ? (
          <View style={styles.section}>
            <Text style={styles.groupLabel}>Reminder type</Text>
            <View style={styles.chipRow}>
              <FilterChip
                label="Normal reminder"
                selected={watchedLinkMode === 'standalone'}
                onPress={() => setValue('linkMode', 'standalone')}
                testID="reminder-mode-standalone"
              />
              <FilterChip
                label="Link to task"
                selected={watchedLinkMode === 'task'}
                onPress={() => {
                  setValue('linkMode', 'task');
                  if (
                    watchedTaskId.length === 0 &&
                    activeTasks[0]?.id !== undefined
                  ) {
                    setValue('taskId', activeTasks[0].id);
                  }
                }}
                testID="reminder-mode-task"
              />
            </View>
          </View>
        ) : null}

        {watchedLinkMode === 'standalone' ? (
          <Controller
            control={control}
            name="title"
            render={({ field: { onChange, onBlur, value } }) => (
              <FormField
                ref={titleRef}
                label="Reminder title"
                value={value}
                onChangeText={onChange}
                onBlur={onBlur}
                placeholder="What would you like to be reminded about?…"
                error={errors.title?.message}
                testID="reminder-title-input"
              />
            )}
          />
        ) : !isEdit && presetTaskId === undefined ? (
          <View style={styles.section}>
            <Text style={styles.groupLabel}>Linked active task</Text>
            {activeTasks.length === 0 ? (
              <Text style={styles.mutedText}>
                No active tasks available. Switch to Normal reminder or create a
                task first.
              </Text>
            ) : (
              <View style={styles.chipRow}>
                {activeTasks.slice(0, 8).map(t => (
                  <FilterChip
                    key={t.id}
                    label={t.title}
                    selected={watchedTaskId === t.id}
                    onPress={() => setValue('taskId', t.id)}
                    testID={`reminder-task-option-${t.id}`}
                  />
                ))}
              </View>
            )}
            {errors.taskId?.message !== undefined ? (
              <Text style={styles.errorText}>{errors.taskId.message}</Text>
            ) : null}
          </View>
        ) : (
          <View style={styles.linkedTaskBox}>
            <Text style={styles.groupLabel}>Linked task</Text>
            <Text style={styles.linkedTaskTitle}>
              {initialReminder?.taskTitle ??
                detailQuery.data?.reminder.taskTitle ??
                (!isEdit ? route.params.taskTitle : undefined) ??
                watchedTaskId}
            </Text>
          </View>
        )}
      </View>

      <View style={styles.card}>
        <SectionHeader
          title="Schedule & recurrence"
          subtitle="Date, time, and timezone for delivery"
        />
        <Controller
          control={control}
          name="scheduledDate"
          render={({ field: { onChange, value } }) => (
            <DatePickerField
              ref={scheduledDateRef}
              label="Reminder date"
              placeholder="Select reminder date"
              value={value}
              onChange={onChange}
              error={errors.scheduledDate?.message}
              testID="reminder-date-input"
            />
          )}
        />

        <Controller
          control={control}
          name="scheduledTime"
          render={({ field: { onChange, value } }) => (
            <TimePickerField
              ref={scheduledTimeRef}
              label="Reminder time"
              placeholder="Select reminder time"
              hint="Interpreted in the timezone below"
              value={value}
              onChange={onChange}
              error={errors.scheduledTime?.message}
              testID="reminder-time-input"
            />
          )}
        />

        <Controller
          control={control}
          name="timezone"
          render={({ field: { onChange, onBlur, value } }) => (
            <FormField
              ref={timezoneRef}
              label="Timezone (IANA)"
              value={value}
              onChangeText={onChange}
              onBlur={onBlur}
              autoCapitalize="none"
              placeholder="Asia/Kolkata…"
              error={errors.timezone?.message}
              testID="reminder-timezone-input"
            />
          )}
        />

        <Controller
          control={control}
          name="repeatRule"
          render={({ field: { onChange, value } }) => (
            <RepeatRulePicker
              value={value}
              onChange={onChange}
              error={errors.repeatRule?.message}
            />
          )}
        />
      </View>

      {isEdit && latestOccurrence !== null ? (
        <View style={styles.card} testID="reminder-occurrence-summary">
          <Text style={styles.groupLabel}>Delivery status</Text>
          <Text style={styles.metaText}>
            State: {latestOccurrence.status}
            {latestOccurrence.deliveryOutcome !== null
              ? ` (${latestOccurrence.deliveryOutcome})`
              : ''}
          </Text>
          <Text style={styles.metaText}>
            Attempts: {latestOccurrence.attemptCount}/
            {latestOccurrence.maxAttempts}
          </Text>
        </View>
      ) : null}

      <PrimaryButton
        label={
          busy
            ? 'Saving…'
            : isEdit
            ? `Save Reminder (v${loadedVersion})`
            : 'Save Reminder'
        }
        loading={busy}
        disabled={busy}
        onPress={() => {
          handleSubmit(onSubmit, onInvalid)().catch(() => undefined);
        }}
        testID="reminder-submit-btn"
      />

      {isEdit ? (
        <View style={styles.destructiveZone}>
          <Text style={styles.destructiveHint}>
            Cancelling stops future alerts for this reminder.
          </Text>
          <PrimaryButton
            label="Cancel Reminder"
            iconName="trash"
            variant="destructive"
            size="sm"
            disabled={busy}
            onPress={() => setConfirmingDelete(true)}
            testID="reminder-delete-btn"
          />
        </View>
      ) : null}

      <ConfirmDialog
        visible={confirmingDelete}
        title="Cancel this reminder?"
        description="Pending server and device-local notifications for this reminder will be cancelled."
        confirmLabel={
          deleteMutation.isPending ? 'Cancelling…' : 'Cancel Reminder'
        }
        cancelLabel="Keep Reminder"
        destructive
        loading={deleteMutation.isPending}
        onConfirm={() => {
          handleConfirmDelete().catch(() => undefined);
        }}
        onCancel={() => setConfirmingDelete(false)}
        testID="reminder-delete-confirm-dialog"
        confirmTestID="reminder-confirm-delete-btn"
        cancelTestID="reminder-cancel-delete-btn"
      />
    </ScreenLayout>
  );
}

const styles = StyleSheet.create({
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  title: {
    ...TYPOGRAPHY.display,
    color: COLORS.textPrimary,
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
  section: {
    gap: SPACING.xs + 2,
  },
  groupLabel: {
    ...TYPOGRAPHY.label,
    color: COLORS.textPrimary,
  },
  linkedTaskBox: {
    backgroundColor: COLORS.surfaceMuted,
    borderRadius: RADII.sm,
    padding: SPACING.sm + 4,
    gap: 2,
  },
  linkedTaskTitle: {
    ...TYPOGRAPHY.body,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  infoBox: {
    backgroundColor: COLORS.warningBg,
    borderColor: COLORS.warningBorder,
    borderWidth: 1,
    borderRadius: RADII.md,
    borderCurve: 'continuous',
    padding: SPACING.md,
  },
  infoText: {
    ...TYPOGRAPHY.subhead,
    color: COLORS.warningText,
  },
  metaText: {
    ...TYPOGRAPHY.subhead,
    color: COLORS.textSecondary,
  },
  mutedText: {
    ...TYPOGRAPHY.subhead,
    color: COLORS.textSecondary,
  },
  errorText: {
    ...TYPOGRAPHY.caption,
    fontSize: 13,
    color: COLORS.errorText,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.xs + 2,
  },
  destructiveZone: {
    marginTop: SPACING.xs,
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
});
