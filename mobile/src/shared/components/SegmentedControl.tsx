import React from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { RADII, SPACING, useAppTheme } from '../theme/theme';

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  testID?: string;
  dotColor?: string;
}

export interface SegmentedControlProps<T extends string> {
  options: ReadonlyArray<SegmentedOption<T>>;
  value: T;
  onChange: (next: T) => void;
  disabled?: boolean;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  disabled = false,
}: SegmentedControlProps<T>) {
  const { colors, typography, cardElevation } = useAppTheme();

  return (
    <View
      style={[
        styles.track,
        { backgroundColor: colors.surfaceMuted },
      ]}
    >
      {options.map(option => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            testID={option.testID}
            disabled={disabled}
            onPress={() => onChange(option.value)}
            accessibilityRole="button"
            accessibilityState={{ selected, disabled }}
            style={({ pressed }) => [
              styles.segment,
              selected
                ? [
                    styles.segmentActive,
                    { backgroundColor: colors.surface, ...cardElevation },
                  ]
                : null,
              pressed && !disabled ? { opacity: 0.8 } : null,
              Platform.OS === 'web'
                ? ({ cursor: disabled ? 'not-allowed' : 'pointer' } as object)
                : null,
            ]}
          >
            {option.dotColor !== undefined ? (
              <View
                style={[styles.dot, { backgroundColor: option.dotColor }]}
              />
            ) : null}
            <Text
              numberOfLines={1}
              style={[
                typography.caption,
                styles.label,
                {
                  color: selected ? colors.textPrimary : colors.textSecondary,
                  fontWeight: selected ? '600' : '500',
                },
              ]}
            >
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: RADII.md,
    borderCurve: 'continuous',
    gap: 4,
  },
  segment: {
    flex: 1,
    minHeight: 42,
    borderRadius: RADII.sm + 2,
    borderCurve: 'continuous',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.xs + 2,
    paddingHorizontal: SPACING.sm,
  },
  segmentActive: {},
  dot: {
    width: 7,
    height: 7,
    borderRadius: RADII.full,
  },
  label: {
    fontSize: 13,
  },
});
