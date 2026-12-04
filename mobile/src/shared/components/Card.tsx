import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { COLORS, RADII, SPACING } from '../theme/theme';

export type CardTone = 'default' | 'muted' | 'warm' | 'selected';

export interface CardProps {
  children: React.ReactNode;
  tone?: CardTone;
  padding?: 'sm' | 'md' | 'lg';
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

const TONE_STYLES: Record<
  CardTone,
  { backgroundColor: string; borderColor: string }
> = {
  default: {
    backgroundColor: COLORS.surface,
    borderColor: COLORS.border,
  },
  muted: {
    backgroundColor: COLORS.surfaceMuted,
    borderColor: COLORS.border,
  },
  warm: {
    backgroundColor: COLORS.warmBg,
    borderColor: COLORS.warmBorder,
  },
  selected: {
    backgroundColor: COLORS.primarySoft,
    borderColor: COLORS.primarySoftBorder,
  },
};

export function Card({
  children,
  tone = 'default',
  padding = 'md',
  style,
  testID,
}: CardProps) {
  const tonePalette = TONE_STYLES[tone];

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
        {
          backgroundColor: tonePalette.backgroundColor,
          borderColor: tonePalette.borderColor,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    borderWidth: 1,
    borderRadius: RADII.md,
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
