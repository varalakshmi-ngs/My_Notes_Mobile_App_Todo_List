import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { FilterChip } from '../../../shared/components/FilterChip';
import { COLORS, SPACING, TYPOGRAPHY } from '../../../shared/theme/theme';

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
  return (
    <View style={styles.container}>
      <Text style={styles.label}>Recurrence</Text>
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
      {error !== undefined ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: SPACING.xs + 2,
  },
  label: {
    ...TYPOGRAPHY.label,
    color: COLORS.textPrimary,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  error: {
    ...TYPOGRAPHY.caption,
    fontSize: 13,
    color: COLORS.errorText,
  },
});
