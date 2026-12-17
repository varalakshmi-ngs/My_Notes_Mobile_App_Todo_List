import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { AppIcon } from '../../../shared/components/AppIcon';
import { RADII, SPACING, useAppTheme } from '../../../shared/theme/theme';

export interface AuthBrandHeaderProps {
  title: string;
  subtitle?: string;
}

export function AuthBrandHeader({ title, subtitle }: AuthBrandHeaderProps) {
  const { colors, typography } = useAppTheme();

  return (
    <View style={styles.container}>
      <View style={styles.brandRow}>
        <View
          style={[styles.brandMark, { backgroundColor: colors.primary }]}
          accessibilityElementsHidden
        >
          <AppIcon name="tasks" size={18} color={colors.primaryText} />
        </View>
        <Text style={[typography.headline, { color: colors.textPrimary }]}>
          To-Do
        </Text>
      </View>
      <View style={styles.headingBlock}>
        <Text
          accessibilityRole="header"
          style={[typography.display, { color: colors.textPrimary }]}
        >
          {title}
        </Text>
        {subtitle !== undefined ? (
          <Text style={[typography.subhead, { color: colors.textSecondary }]}>
            {subtitle}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: SPACING.md,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm + 2,
  },
  brandMark: {
    width: 36,
    height: 36,
    borderRadius: RADII.md - 2,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headingBlock: {
    gap: SPACING.xs,
  },
});
