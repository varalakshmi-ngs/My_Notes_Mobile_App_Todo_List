import React, {
  forwardRef,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import {
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  COLORS,
  RADII,
  SPACING,
  TYPOGRAPHY,
  useAppTheme,
} from '../theme/theme';
import { formatPickerTimeLabel } from '../utils/dateTime';
import { AppIcon } from './AppIcon';
import type { FormFieldRef } from './FormField';
import { PrimaryButton } from './PrimaryButton';

export interface TimePickerFieldProps {
  label: string;
  value: string;
  onChange: (nextTime: string) => void;
  placeholder?: string;
  hint?: string;
  error?: string;
  disabled?: boolean;
  allowClear?: boolean;
  testID?: string;
}

const HOURS_12 = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const MINUTE_STEPS = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55];
const PRESETS = [
  { label: '9:00 AM', value: '09:00' },
  { label: '12:00 PM', value: '12:00' },
  { label: '5:00 PM', value: '17:00' },
  { label: '9:00 PM', value: '21:00' },
];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function parse24HourTime(
  raw: string,
): { hour24: number; minute: number } | null {
  const m = /^(\d{2}):(\d{2})$/.exec(raw.trim());
  if (m === null) {
    return null;
  }
  const hour24 = Number.parseInt(m[1] ?? '', 10);
  const minute = Number.parseInt(m[2] ?? '', 10);
  if (hour24 < 0 || hour24 > 23 || minute < 0 || minute > 59) {
    return null;
  }
  return { hour24, minute };
}

function to24Hour(hour12: number, minute: number, period: 'AM' | 'PM'): string {
  let hour24 = hour12 % 12;
  if (period === 'PM') {
    hour24 += 12;
  }
  return `${pad2(hour24)}:${pad2(minute)}`;
}

export const TimePickerField = forwardRef<FormFieldRef, TimePickerFieldProps>(
  (
    {
      label,
      value,
      onChange,
      placeholder = 'Select time',
      hint,
      error,
      disabled = false,
      allowClear = false,
      testID,
    },
    ref,
  ) => {
    const triggerRef = useRef<View | null>(null);
    const [open, setOpen] = useState(false);
    const { colors, typography, shadows, isDark } = useAppTheme();
    const { width } = useWindowDimensions();
    const insets = useSafeAreaInsets();
    const isSheet = width < 600;

    const parsed = parse24HourTime(value);
    const initialHour24 = parsed?.hour24 ?? 9;
    const initialMinute = parsed?.minute ?? 0;

    const [draftHour12, setDraftHour12] = useState<number>(
      initialHour24 % 12 === 0 ? 12 : initialHour24 % 12,
    );
    const [draftPeriod, setDraftPeriod] = useState<'AM' | 'PM'>(
      initialHour24 >= 12 ? 'PM' : 'AM',
    );
    const [draftMinute, setDraftMinute] = useState<number>(initialMinute);

    useImperativeHandle(ref, () => ({
      focus: () => {
        (
          triggerRef.current as unknown as { focus?: () => void } | null
        )?.focus?.();
      },
      blur: () => {
        (
          triggerRef.current as unknown as { blur?: () => void } | null
        )?.blur?.();
      },
    }));

    const handleOpen = () => {
      if (disabled) {
        return;
      }
      const current = parse24HourTime(value);
      const h24 = current?.hour24 ?? 9;
      const min = current?.minute ?? 0;
      setDraftHour12(h24 % 12 === 0 ? 12 : h24 % 12);
      setDraftPeriod(h24 >= 12 ? 'PM' : 'AM');
      setDraftMinute(min);
      setOpen(true);
    };

    const preview24 = to24Hour(draftHour12, draftMinute, draftPeriod);
    const previewReadable = formatPickerTimeLabel(preview24);

    const stepMinute = (delta: number) => {
      setDraftMinute(prev => (prev + delta + 60) % 60);
    };

    const displayLabel = formatPickerTimeLabel(value);
    const hasValue = displayLabel.length > 0;
    const hasError = error !== undefined && error.length > 0;

    return (
      <View style={styles.wrapper}>
        <Text style={[typography.label, { color: colors.textPrimary }]}>
          {label}
        </Text>

        <Pressable
          ref={triggerRef as never}
          onPress={handleOpen}
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel={
            hasValue ? `${label}: ${displayLabel}` : `${label}: ${placeholder}`
          }
          accessibilityHint="Opens time selector"
          testID={testID}
          style={({ pressed }) => [
            styles.trigger,
            {
              backgroundColor: colors.surfaceMuted,
              borderColor: hasError ? colors.errorSolid : 'transparent',
            },
            hasError ? { backgroundColor: colors.surface } : null,
            disabled ? styles.triggerDisabled : null,
            pressed ? styles.pressed : null,
            Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null,
          ]}
        >
          <AppIcon
            name="clock"
            size={18}
            color={hasValue ? colors.primary : colors.textTertiary}
          />
          <Text
            style={[
              typography.body,
              styles.triggerText,
              { color: hasValue ? colors.textPrimary : colors.textTertiary },
            ]}
            numberOfLines={1}
          >
            {hasValue ? displayLabel : placeholder}
          </Text>
          <AppIcon name="chevronDown" size={16} color={colors.textTertiary} />
        </Pressable>

        {hint !== undefined && hint.length > 0 && !hasError ? (
          <Text style={styles.hintText}>{hint}</Text>
        ) : null}

        {hasError ? (
          <Text
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
            testID={testID !== undefined ? `${testID}-error` : undefined}
            style={styles.errorText}
          >
            {error}
          </Text>
        ) : null}

        <Modal
          visible={open}
          transparent
          animationType={isSheet ? 'slide' : 'fade'}
          onRequestClose={() => setOpen(false)}
        >
          <View
            style={[
              styles.backdrop,
              isSheet ? styles.backdropSheet : null,
              { backgroundColor: colors.overlay },
            ]}
          >
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={() => setOpen(false)}
              accessibilityRole="button"
              accessibilityLabel="Close time selector"
            />
            <View
              accessibilityRole="dialog"
              testID={testID !== undefined ? `${testID}-modal` : undefined}
              style={[
                styles.modalCard,
                isSheet ? styles.sheetCard : null,
                {
                  backgroundColor: colors.surface,
                  borderColor: isDark ? colors.border : 'transparent',
                  borderWidth: isDark ? 1 : 0,
                  paddingBottom: isSheet
                    ? Math.max(insets.bottom, SPACING.md)
                    : SPACING.md,
                  ...(Platform.OS === 'web'
                    ? ({ boxShadow: shadows.overlay } as object)
                    : null),
                },
              ]}
            >
              {isSheet ? (
                <View
                  style={[styles.handle, { backgroundColor: colors.divider }]}
                />
              ) : null}
              <View style={styles.modalHeader}>
                <Text style={[typography.headline, { color: colors.textPrimary }]}>
                  {label}
                </Text>
                <Pressable
                  onPress={() => setOpen(false)}
                  accessibilityRole="button"
                  accessibilityLabel="Close time selector"
                  hitSlop={8}
                  style={styles.iconBtn}
                >
                  <AppIcon
                    name="close"
                    size={18}
                    color={colors.textSecondary}
                  />
                </Pressable>
              </View>

              <View style={styles.previewBanner}>
                <Text
                  style={styles.previewTime}
                  testID={
                    testID !== undefined ? `${testID}-preview` : undefined
                  }
                >
                  {previewReadable}
                </Text>
                <View style={styles.periodRow}>
                  {(['AM', 'PM'] as const).map(p => {
                    const active = draftPeriod === p;
                    return (
                      <Pressable
                        key={p}
                        onPress={() => setDraftPeriod(p)}
                        accessibilityRole="button"
                        accessibilityLabel={p}
                        accessibilityState={{ selected: active }}
                        testID={
                          testID !== undefined
                            ? `${testID}-period-${p.toLowerCase()}`
                            : undefined
                        }
                        style={[
                          styles.periodBtn,
                          active ? styles.periodBtnActive : null,
                        ]}
                      >
                        <Text
                          style={[
                            styles.periodText,
                            active ? styles.periodTextActive : null,
                          ]}
                        >
                          {p}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              <View style={styles.section}>
                <Text style={styles.sectionLabel}>Hour</Text>
                <View style={styles.chipGrid}>
                  {HOURS_12.map(h => {
                    const active = draftHour12 === h;
                    return (
                      <Pressable
                        key={h}
                        onPress={() => setDraftHour12(h)}
                        accessibilityRole="button"
                        accessibilityLabel={`Hour ${h}`}
                        accessibilityState={{ selected: active }}
                        testID={
                          testID !== undefined
                            ? `${testID}-hour-${h}`
                            : undefined
                        }
                        style={[
                          styles.gridChip,
                          active ? styles.gridChipActive : null,
                        ]}
                      >
                        <Text
                          style={[
                            styles.gridChipText,
                            active ? styles.gridChipTextActive : null,
                          ]}
                        >
                          {h}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              <View style={styles.section}>
                <View style={styles.minuteHeader}>
                  <Text style={styles.sectionLabel}>Minute</Text>
                  <View style={styles.stepperRow}>
                    <Pressable
                      onPress={() => stepMinute(-1)}
                      accessibilityRole="button"
                      accessibilityLabel="Decrease minute"
                      testID={
                        testID !== undefined
                          ? `${testID}-minute-minus`
                          : undefined
                      }
                      style={styles.stepperBtn}
                    >
                      <Text style={styles.stepperText}>-1m</Text>
                    </Pressable>
                    <Text style={styles.minuteReadout}>
                      {pad2(draftMinute)}
                    </Text>
                    <Pressable
                      onPress={() => stepMinute(1)}
                      accessibilityRole="button"
                      accessibilityLabel="Increase minute"
                      testID={
                        testID !== undefined
                          ? `${testID}-minute-plus`
                          : undefined
                      }
                      style={styles.stepperBtn}
                    >
                      <Text style={styles.stepperText}>+1m</Text>
                    </Pressable>
                  </View>
                </View>
                <View style={styles.chipGrid}>
                  {MINUTE_STEPS.map(m => {
                    const active = draftMinute === m;
                    return (
                      <Pressable
                        key={m}
                        onPress={() => setDraftMinute(m)}
                        accessibilityRole="button"
                        accessibilityLabel={`Minute ${pad2(m)}`}
                        accessibilityState={{ selected: active }}
                        testID={
                          testID !== undefined
                            ? `${testID}-minute-${pad2(m)}`
                            : undefined
                        }
                        style={[
                          styles.gridChip,
                          active ? styles.gridChipActive : null,
                        ]}
                      >
                        <Text
                          style={[
                            styles.gridChipText,
                            active ? styles.gridChipTextActive : null,
                          ]}
                        >
                          {pad2(m)}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              <View style={styles.presetRow}>
                {PRESETS.map(preset => (
                  <Pressable
                    key={preset.value}
                    onPress={() => {
                      onChange(preset.value);
                      setOpen(false);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={`Select ${preset.label}`}
                    style={styles.presetChip}
                  >
                    <Text style={styles.presetText}>{preset.label}</Text>
                  </Pressable>
                ))}
              </View>

              <View style={styles.footerRow}>
                <View style={styles.footerLeft}>
                  {allowClear && hasValue ? (
                    <Pressable
                      onPress={() => {
                        onChange('');
                        setOpen(false);
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={`Clear ${label.toLowerCase()}`}
                      testID={
                        testID !== undefined ? `${testID}-clear` : undefined
                      }
                      style={styles.footerActionBtn}
                    >
                      <Text style={styles.footerSecondaryText}>Clear</Text>
                    </Pressable>
                  ) : null}
                  <Pressable
                    onPress={() => setOpen(false)}
                    accessibilityRole="button"
                    accessibilityLabel="Cancel"
                    testID={
                      testID !== undefined ? `${testID}-cancel` : undefined
                    }
                    style={styles.footerActionBtn}
                  >
                    <Text style={styles.footerSecondaryText}>Cancel</Text>
                  </Pressable>
                </View>
                <PrimaryButton
                  label="Apply Time"
                  size="sm"
                  onPress={() => {
                    onChange(preview24);
                    setOpen(false);
                  }}
                  testID={
                    testID !== undefined ? `${testID}-confirm` : undefined
                  }
                />
              </View>
            </View>
          </View>
        </Modal>
      </View>
    );
  },
);

const styles = StyleSheet.create({
  wrapper: {
    gap: SPACING.xs + 2,
  },
  label: {
    ...TYPOGRAPHY.label,
    color: COLORS.textPrimary,
  },
  trigger: {
    minHeight: 50,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm + 2,
    borderWidth: 1.5,
    borderRadius: RADII.md,
    borderCurve: 'continuous',
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.smd,
  },
  triggerError: {
    borderColor: COLORS.errorSolid,
  },
  triggerDisabled: {
    opacity: 0.6,
  },
  triggerText: {
    flex: 1,
  },
  placeholderText: {
    color: COLORS.textMuted,
  },
  hintText: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
  },
  errorText: {
    ...TYPOGRAPHY.caption,
    color: COLORS.errorText,
    fontWeight: '600',
  },
  pressed: {
    opacity: 0.8,
  },
  backdrop: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: SPACING.md,
  },
  backdropSheet: {
    justifyContent: 'flex-end',
    padding: 0,
  },
  modalCard: {
    width: '100%',
    maxWidth: 380,
    borderRadius: RADII.lg,
    borderCurve: 'continuous',
    padding: SPACING.md,
    gap: SPACING.sm + 4,
  },
  sheetCard: {
    maxWidth: 520,
    borderRadius: 0,
    borderTopLeftRadius: RADII.xl,
    borderTopRightRadius: RADII.xl,
    paddingHorizontal: SPACING.mld,
    paddingTop: SPACING.smd,
  },
  handle: {
    width: 36,
    height: 4,
    borderRadius: RADII.full,
    alignSelf: 'center',
    marginBottom: SPACING.xs,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  modalTitle: {
    ...TYPOGRAPHY.title,
    fontSize: 16,
    color: COLORS.textPrimary,
  },
  iconBtn: {
    padding: 6,
    borderRadius: RADII.sm,
  },
  previewBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.surfaceMuted,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm + 2,
  },
  previewTime: {
    fontSize: 22,
    fontWeight: '700',
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  periodRow: {
    flexDirection: 'row',
    gap: SPACING.xs,
  },
  periodBtn: {
    minWidth: 44,
    minHeight: 34,
    borderRadius: RADII.sm,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surface,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.sm,
  },
  periodBtnActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  periodText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  periodTextActive: {
    color: COLORS.primaryText,
  },
  section: {
    gap: SPACING.xs + 2,
  },
  minuteHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionLabel: {
    ...TYPOGRAPHY.caption,
    fontWeight: '700',
    color: COLORS.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  stepperBtn: {
    minHeight: 28,
    paddingHorizontal: SPACING.sm,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.primary,
  },
  minuteReadout: {
    minWidth: 24,
    textAlign: 'center',
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  chipGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.xs + 2,
  },
  gridChip: {
    width: '23%',
    minHeight: 36,
    borderRadius: RADII.sm,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gridChipActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  gridChipText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  gridChipTextActive: {
    color: COLORS.primaryText,
  },
  presetRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.xs,
  },
  presetChip: {
    paddingHorizontal: SPACING.sm,
    paddingVertical: 6,
    borderRadius: RADII.full,
    backgroundColor: COLORS.primarySoft,
  },
  presetText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.primarySoftText,
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: SPACING.xs,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  footerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  footerActionBtn: {
    minHeight: 36,
    paddingHorizontal: SPACING.sm,
    justifyContent: 'center',
    borderRadius: RADII.sm,
  },
  footerSecondaryText: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
});
