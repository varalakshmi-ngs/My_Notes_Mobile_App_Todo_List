import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { COLORS, RADII, SPACING, TYPOGRAPHY } from '../theme/theme';
import { AppIcon, type AppIconName } from './AppIcon';
import { PrimaryButton } from './PrimaryButton';

export interface EmptyStateProps {
  title: string;
  description: string;
  iconName?: AppIconName;
  actionLabel?: string;
  onAction?: () => void;
  testID?: string;
}

export function EmptyState({
  title,
  description,
  iconName,
  actionLabel,
  onAction,
  testID = 'empty-state',
}: EmptyStateProps) {
  return (
    <View testID={testID} style={styles.container}>
      {iconName !== undefined ? (
        <View style={styles.iconCircle}>
          <AppIcon name={iconName} size={20} color={COLORS.primary} />
        </View>
      ) : null}
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.description}>{description}</Text>
      {actionLabel !== undefined && onAction !== undefined ? (
        <View style={styles.actionRow}>
          <PrimaryButton
            label={actionLabel}
            variant="secondary"
            size="sm"
            onPress={onAction}
            testID={`${testID}-action`}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: COLORS.surface,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: RADII.md,
    borderCurve: 'continuous',
    padding: SPACING.lg,
    alignItems: 'flex-start',
    gap: SPACING.sm,
  },
  iconCircle: {
    width: 44,
    height: 44,
    borderRadius: RADII.md,
    borderCurve: 'continuous',
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: COLORS.primarySoftBorder,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.xs,
  },
  title: {
    ...TYPOGRAPHY.headline,
    fontSize: 17,
    color: COLORS.textPrimary,
  },
  description: {
    ...TYPOGRAPHY.subhead,
    color: COLORS.textSecondary,
  },
  actionRow: {
    marginTop: SPACING.xs,
  },
});
