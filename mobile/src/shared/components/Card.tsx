import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { RADII, SPACING, useAppTheme } from '../theme/theme';

export type CardTone = 'default' | 'muted' | 'warm' | 'selected' | 'danger';

export interface CardProps {
  children: React.ReactNode;
  tone?: CardTone;
  padding?: 'sm' | 'md' | 'lg';
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export function Card({
  children,
  tone = 'default',
  padding = 'md',
  style,
  testID,
}: CardProps) {
  const { colors, cardElevation, isDark } = useAppTheme();

  const toneStyle: ViewStyle =
    tone === 'muted'
      ? { backgroundColor: colors.surfaceMuted }
      : tone === 'warm'
      ? { backgroundColor: colors.warmBg }
      : tone === 'selected'
      ? {
          backgroundColor: colors.primarySoft,
          borderWidth: 1,
          borderColor: colors.primarySoftBorder,
        }
      : tone === 'danger'
      ? {
          backgroundColor: colors.errorBg,
          borderWidth: 1,
          borderColor: colors.errorBorder,
        }
      : {
          backgroundColor: colors.surface,
          borderWidth: isDark ? 1 : 0,
          borderColor: isDark ? colors.border : 'transparent',
          ...cardElevation,
        };

  return (
    <View
      testID={testID}
      style={[
        styles.base,
        padding === 'sm'
          ? styles.padSm
          : padding === 'lg'
          ? styles.padLg
          : styles.padMd,
        toneStyle,
        style,
      ]}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: RADII.lg,
    borderCurve: 'continuous',
  },
  padSm: {
    padding: SPACING.smd,
    gap: SPACING.sm,
  },
  padMd: {
    padding: SPACING.md,
    gap: SPACING.smd,
  },
  padLg: {
    padding: SPACING.lg,
    gap: SPACING.md,
  },
});
