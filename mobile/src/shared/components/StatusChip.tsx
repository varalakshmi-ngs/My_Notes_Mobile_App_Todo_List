import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { COLORS, RADII, SPACING } from '../theme/theme';
import { AppIcon, type AppIconName } from './AppIcon';

export type StatusTone =
  | 'neutral'
  | 'teal'
  | 'indigo'
  | 'warm'
  | 'success'
  | 'warning'
  | 'danger';

export interface StatusChipProps {
  label: string;
  tone?: StatusTone;
  iconName?: AppIconName;
  showToneIcon?: boolean;
  testID?: string;
}

const TONE_STYLES: Record<
  StatusTone,
  { bg: string; text: string; border: string; defaultIcon?: AppIconName }
> = {
  neutral: {
    bg: COLORS.surfaceMuted,
    text: COLORS.textSecondary,
    border: COLORS.border,
  },
  teal: {
    bg: COLORS.primarySoft,
    text: COLORS.primarySoftText,
    border: COLORS.primarySoftBorder,
  },
  indigo: {
    bg: COLORS.primarySoft,
    text: COLORS.primarySoftText,
    border: COLORS.primarySoftBorder,
  },
  warm: {
    bg: COLORS.warmBg,
    text: COLORS.warmText,
    border: COLORS.warmBorder,
  },
  success: {
    bg: COLORS.successBg,
    text: COLORS.successText,
    border: COLORS.successBorder,
    defaultIcon: 'check',
  },
  warning: {
    bg: COLORS.warningBg,
    text: COLORS.warningText,
    border: COLORS.warningBorder,
    defaultIcon: 'alert',
  },
  danger: {
    bg: COLORS.errorBg,
    text: COLORS.errorText,
    border: COLORS.errorBorder,
    defaultIcon: 'alert',
  },
};

export function StatusChip({
  label,
  tone = 'neutral',
  iconName,
  showToneIcon = true,
  testID,
}: StatusChipProps) {
  const palette = TONE_STYLES[tone];
  const resolvedIcon =
    iconName ?? (showToneIcon ? palette.defaultIcon : undefined);

  return (
    <View
      testID={testID}
      style={[
        styles.chip,
        {
          backgroundColor: palette.bg,
          borderColor: palette.border,
        },
      ]}
    >
      {resolvedIcon !== undefined ? (
        <AppIcon name={resolvedIcon} size={12} color={palette.text} />
      ) : null}
      <Text style={[styles.label, { color: palette.text }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: 4,
    borderRadius: RADII.full,
    borderWidth: 1,
    alignSelf: 'flex-start',
  },
  label: {
    fontSize: 13,
    lineHeight: 16,
    fontWeight: '600',
  },
});
