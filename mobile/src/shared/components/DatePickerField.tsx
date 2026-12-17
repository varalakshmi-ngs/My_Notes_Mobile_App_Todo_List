import React, {
  forwardRef,
  useImperativeHandle,
  useMemo,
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
import { formatPickerDateLabel } from '../utils/dateTime';
import { AppIcon } from './AppIcon';
import type { FormFieldRef } from './FormField';

export interface DatePickerFieldProps {
  label: string;
  value: string;
  onChange: (nextDate: string) => void;
  placeholder?: string;
  hint?: string;
  error?: string;
  disabled?: boolean;
  allowClear?: boolean;
  testID?: string;
}

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function toYyyyMmDd(year: number, monthIndex: number, day: number): string {
  return `${year}-${pad2(monthIndex + 1)}-${pad2(day)}`;
}

function parseYyyyMmDd(
  raw: string,
): { year: number; monthIndex: number; day: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw.trim());
  if (m === null) {
    return null;
  }
  const year = Number.parseInt(m[1] ?? '', 10);
  const month = Number.parseInt(m[2] ?? '', 10);
  const day = Number.parseInt(m[3] ?? '', 10);
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  return { year, monthIndex: month - 1, day };
}

export const DatePickerField = forwardRef<FormFieldRef, DatePickerFieldProps>(
  (
    {
      label,
      value,
      onChange,
      placeholder = 'Select date',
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

    const today = useMemo(() => {
      const now = new Date();
      return {
        year: now.getFullYear(),
        monthIndex: now.getMonth(),
        day: now.getDate(),
        iso: toYyyyMmDd(now.getFullYear(), now.getMonth(), now.getDate()),
      };
    }, []);

    const parsedValue = parseYyyyMmDd(value);
    const [viewYear, setViewYear] = useState(parsedValue?.year ?? today.year);
    const [viewMonthIndex, setViewMonthIndex] = useState(
      parsedValue?.monthIndex ?? today.monthIndex,
    );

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
      const target = parseYyyyMmDd(value);
      setViewYear(target?.year ?? today.year);
      setViewMonthIndex(target?.monthIndex ?? today.monthIndex);
      setOpen(true);
    };

    const stepMonth = (delta: number) => {
      const next = new Date(viewYear, viewMonthIndex + delta, 1);
      setViewYear(next.getFullYear());
      setViewMonthIndex(next.getMonth());
    };

    const stepYear = (delta: number) => {
      setViewYear(prev => Math.max(1970, Math.min(2100, prev + delta)));
    };

    const daysGrid = useMemo(() => {
      const firstDayOfWeek = new Date(viewYear, viewMonthIndex, 1).getDay();
      const totalDays = new Date(viewYear, viewMonthIndex + 1, 0).getDate();
      const cells: Array<{
        key: string;
        day: number | null;
        iso: string | null;
      }> = [];

      for (let i = 0; i < firstDayOfWeek; i += 1) {
        cells.push({ key: `pad-start-${i}`, day: null, iso: null });
      }
      for (let day = 1; day <= totalDays; day += 1) {
        cells.push({
          key: `d-${day}`,
          day,
          iso: toYyyyMmDd(viewYear, viewMonthIndex, day),
        });
      }
      while (cells.length % 7 !== 0) {
        cells.push({ key: `pad-end-${cells.length}`, day: null, iso: null });
      }
      return cells;
    }, [viewMonthIndex, viewYear]);

    const displayLabel = formatPickerDateLabel(value);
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
          accessibilityHint="Opens calendar date picker"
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
            name="calendar"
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
              accessibilityLabel="Close date picker"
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
                  accessibilityLabel="Close date picker"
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

              <View style={styles.navRow}>
                <View style={styles.navGroup}>
                  <Pressable
                    onPress={() => stepYear(-1)}
                    accessibilityRole="button"
                    accessibilityLabel="Previous year"
                    testID={
                      testID !== undefined ? `${testID}-prev-year` : undefined
                    }
                    style={styles.navBtn}
                  >
                    <Text style={styles.navYearText}>«</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => stepMonth(-1)}
                    accessibilityRole="button"
                    accessibilityLabel="Previous month"
                    testID={
                      testID !== undefined ? `${testID}-prev-month` : undefined
                    }
                    style={styles.navBtn}
                  >
                    <AppIcon
                      name="chevronLeft"
                      size={18}
                      color={COLORS.textPrimary}
                    />
                  </Pressable>
                </View>

                <Text
                  style={styles.monthHeading}
                  testID={
                    testID !== undefined ? `${testID}-month-label` : undefined
                  }
                >
                  {MONTHS[viewMonthIndex]} {viewYear}
                </Text>

                <View style={styles.navGroup}>
                  <Pressable
                    onPress={() => stepMonth(1)}
                    accessibilityRole="button"
                    accessibilityLabel="Next month"
                    testID={
                      testID !== undefined ? `${testID}-next-month` : undefined
                    }
                    style={styles.navBtn}
                  >
                    <AppIcon
                      name="chevronRight"
                      size={18}
                      color={COLORS.textPrimary}
                    />
                  </Pressable>
                  <Pressable
                    onPress={() => stepYear(1)}
                    accessibilityRole="button"
                    accessibilityLabel="Next year"
                    testID={
                      testID !== undefined ? `${testID}-next-year` : undefined
                    }
                    style={styles.navBtn}
                  >
                    <Text style={styles.navYearText}>»</Text>
                  </Pressable>
                </View>
              </View>

              <View style={styles.weekHeader}>
                {WEEKDAYS.map(wd => (
                  <View key={wd} style={styles.weekCell}>
                    <Text style={styles.weekLabel}>{wd}</Text>
                  </View>
                ))}
              </View>

              <View style={styles.grid}>
                {daysGrid.map(cell => {
                  if (cell.day === null || cell.iso === null) {
                    return <View key={cell.key} style={styles.dayCell} />;
                  }
                  const iso = cell.iso;
                  const isSelected = iso === value;
                  const isToday = iso === today.iso;

                  return (
                    <Pressable
                      key={cell.key}
                      onPress={() => {
                        onChange(iso);
                        setOpen(false);
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={formatPickerDateLabel(iso)}
                      accessibilityState={{ selected: isSelected }}
                      testID={
                        testID !== undefined
                          ? `${testID}-day-${iso}`
                          : undefined
                      }
                      style={({ pressed }) => [
                        styles.dayCell,
                        styles.dayButton,
                        isToday && !isSelected ? styles.dayToday : null,
                        isSelected ? styles.daySelected : null,
                        pressed ? styles.pressed : null,
                        Platform.OS === 'web'
                          ? ({ cursor: 'pointer' } as object)
                          : null,
                      ]}
                    >
                      <Text
                        style={[
                          styles.dayText,
                          isToday && !isSelected ? styles.dayTodayText : null,
                          isSelected ? styles.daySelectedText : null,
                        ]}
                      >
                        {cell.day}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <View style={styles.footerRow}>
                <Pressable
                  onPress={() => {
                    onChange(today.iso);
                    setOpen(false);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel="Select today"
                  testID={testID !== undefined ? `${testID}-today` : undefined}
                  style={styles.footerActionBtn}
                >
                  <Text style={styles.footerPrimaryText}>Today</Text>
                </Pressable>

                <View style={styles.footerRight}>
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
    gap: SPACING.sm + 2,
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
  navRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.xs,
  },
  navGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  navBtn: {
    minWidth: 34,
    minHeight: 34,
    borderRadius: RADII.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.surfaceMuted,
  },
  navYearText: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  monthHeading: {
    ...TYPOGRAPHY.label,
    fontSize: 15,
    color: COLORS.textPrimary,
  },
  weekHeader: {
    flexDirection: 'row',
  },
  weekCell: {
    width: '14.2857%',
    alignItems: 'center',
    paddingVertical: 4,
  },
  weekLabel: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textMuted,
    fontWeight: '700',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  dayCell: {
    width: '14.2857%',
    aspectRatio: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 2,
  },
  dayButton: {
    borderRadius: RADII.full,
  },
  dayToday: {
    borderWidth: 1.5,
    borderColor: COLORS.primary,
  },
  daySelected: {
    backgroundColor: COLORS.primary,
  },
  dayText: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  dayTodayText: {
    color: COLORS.primary,
  },
  daySelectedText: {
    color: COLORS.primaryText,
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: SPACING.xs,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  footerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  footerActionBtn: {
    minHeight: 36,
    paddingHorizontal: SPACING.sm + 2,
    justifyContent: 'center',
    borderRadius: RADII.sm,
  },
  footerPrimaryText: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.primary,
  },
  footerSecondaryText: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
});
