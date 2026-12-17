import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { FilterChip } from '../../../shared/components/FilterChip';
import { SPACING, useAppTheme } from '../../../shared/theme/theme';

const PRESET_RULES = [
  { value: 'NONE', label: 'One-time' },
  { value: 'DAILY', label: 'Daily' },
  { value: 'WEEKLY', label: 'Weekly' },
  { value: 'WEEKLY:MO,WE,FR', label: 'Mon/Wed/Fri' },
  { value: 'MONTHLY', label: 'Monthly' },
  { value: 'YEARLY', label: 'Yearly' },
] as const;

export interface RepeatRulePickerProps {
  value: string;
  onChange: (nextRule: string) => void;
  error?: string;
}

export function RepeatRulePicker({
  value,
  onChange,
  error,
}: RepeatRulePickerProps) {
  const { colors, typography } = useAppTheme();

  return (
    <View style={styles.container}>
      <Text style={[typography.label, { color: colors.textPrimary }]}>
        Recurrence
      </Text>
      <View style={styles.chipRow}>
        {PRESET_RULES.map(opt => (
          <FilterChip
            key={opt.value}
            label={opt.label}
            selected={value.toUpperCase() === opt.value}
            onPress={() => onChange(opt.value)}
            testID={`repeat-option-${opt.value}`}
          />
        ))}
      </View>
      {error !== undefined ? (
        <Text style={[typography.caption, { color: colors.errorText }]}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: SPACING.sm,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
});
