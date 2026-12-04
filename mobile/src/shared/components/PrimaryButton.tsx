import React from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { COLORS, RADII, SPACING, TYPOGRAPHY } from '../theme/theme';
import { AppIcon, type AppIconName } from './AppIcon';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'destructive';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface PrimaryButtonProps {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  variant?: ButtonVariant;
  size?: ButtonSize;
  iconName?: AppIconName;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export function PrimaryButton({
  label,
  onPress,
  disabled = false,
  loading = false,
  variant = 'primary',
  size = 'md',
  iconName,
  accessibilityLabel,
  accessibilityHint,
  style,
  testID,
}: PrimaryButtonProps) {
  const isBlocked = disabled || loading;

  const textColor =
    variant === 'primary' || variant === 'destructive'
      ? COLORS.primaryText
      : variant === 'ghost'
      ? COLORS.primary
      : COLORS.textPrimary;

  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={isBlocked}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: isBlocked, busy: loading }}
      style={({ pressed }) => [
        styles.base,
        size === 'sm'
          ? styles.sizeSm
          : size === 'lg'
          ? styles.sizeLg
          : styles.sizeMd,
        variant === 'primary'
          ? styles.primary
          : variant === 'destructive'
          ? styles.destructive
          : variant === 'ghost'
          ? styles.ghost
          : styles.secondary,
        pressed && !isBlocked
          ? variant === 'primary'
            ? styles.primaryPressed
            : styles.pressed
          : null,
        isBlocked ? styles.disabled : null,
        Platform.OS === 'web'
          ? ({ cursor: isBlocked ? 'not-allowed' : 'pointer' } as ViewStyle)
          : null,
        style,
      ]}
    >
      <View style={styles.contentRow}>
        {loading ? (
          <ActivityIndicator size="small" color={textColor} />
        ) : iconName !== undefined ? (
          <AppIcon
            name={iconName}
            size={size === 'sm' ? 16 : 18}
            color={textColor}
          />
        ) : null}
        <Text
          style={[
            size === 'sm' ? styles.labelSm : styles.label,
            { color: textColor },
          ]}
          numberOfLines={1}
        >
          {label}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: RADII.sm,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sizeSm: {
    minHeight: 40,
    paddingHorizontal: SPACING.smd,
    paddingVertical: SPACING.sm,
  },
  sizeMd: {
    minHeight: 44,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.smd - 2,
  },
  sizeLg: {
    minHeight: 48,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.smd,
  },
  contentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.xs + 2,
  },
  primary: {
    backgroundColor: COLORS.primary,
  },
  primaryPressed: {
    backgroundColor: COLORS.primaryPressed,
  },
  secondary: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
  },
  ghost: {
    backgroundColor: 'transparent',
  },
  destructive: {
    backgroundColor: COLORS.errorSolid,
  },
  pressed: {
    backgroundColor: COLORS.surfaceMuted,
  },
  disabled: {
    opacity: 0.52,
  },
  label: {
    ...TYPOGRAPHY.body,
    fontWeight: '600',
  },
  labelSm: {
    ...TYPOGRAPHY.subhead,
    fontWeight: '600',
  },
});
