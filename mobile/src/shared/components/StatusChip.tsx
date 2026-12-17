import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { RADII, SPACING, useAppTheme } from '../theme/theme';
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

export function StatusChip({
  label,
  tone = 'neutral',
  iconName,
  showToneIcon = true,
  testID,
}: StatusChipProps) {
  const { colors, typography } = useAppTheme();

  const palette: { bg: string; text: string; defaultIcon?: AppIconName } =
    tone === 'success'
      ? { bg: colors.successBg, text: colors.successText, defaultIcon: 'check' }
      : tone === 'warning' || tone === 'warm'
      ? { bg: colors.warningBg, text: colors.warningText, defaultIcon: 'alert' }
      : tone === 'danger'
      ? { bg: colors.errorBg, text: colors.errorText, defaultIcon: 'alert' }
      : tone === 'indigo' || tone === 'teal'
      ? { bg: colors.primarySoft, text: colors.primarySoftText }
      : { bg: colors.surfaceMuted, text: colors.textSecondary };

  const resolvedIcon =
    iconName ?? (showToneIcon ? palette.defaultIcon : undefined);

  return (
    <View
      testID={testID}
      style={[
        styles.chip,
        {
          backgroundColor: palette.bg,
        },
      ]}
    >
      {resolvedIcon !== undefined ? (
        <AppIcon name={resolvedIcon} size={12} color={palette.text} />
      ) : null}
      <Text
        style={[
          typography.caption,
          styles.label,
          { color: palette.text },
        ]}
        numberOfLines={1}
      >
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
    alignSelf: 'flex-start',
  },
  label: {
    fontWeight: '600',
  },
});
