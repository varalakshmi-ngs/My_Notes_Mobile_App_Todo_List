import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SPACING, useAppTheme } from '../theme/theme';

export interface SectionHeaderProps {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}

export function SectionHeader({ title, subtitle, action }: SectionHeaderProps) {
  const { colors, typography } = useAppTheme();

  return (
    <View style={styles.row}>
      <View style={styles.textGroup}>
        <Text
          accessibilityRole="header"
          style={[typography.headline, { color: colors.textPrimary }]}
        >
          {title}
        </Text>
        {subtitle !== undefined ? (
          <Text style={[typography.caption, { color: colors.textSecondary }]}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {action !== undefined ? (
        <View style={styles.action}>{action}</View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  textGroup: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  action: {
    flexShrink: 0,
  },
});
