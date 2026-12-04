import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { COLORS, RADII, SPACING, TYPOGRAPHY } from '../theme/theme';
import { PrimaryButton } from './PrimaryButton';

export interface ErrorStateProps {
  title?: string;
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
  secondaryActionLabel?: string;
  onSecondaryAction?: () => void;
  testID?: string;
}

export function ErrorState({
  title = 'Unable to connect',
  message,
  onRetry,
  retryLabel = 'Try Again',
  secondaryActionLabel,
  onSecondaryAction,
  testID = 'error-state',
}: ErrorStateProps) {
  return (
    <View
      testID={testID}
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={styles.container}
    >
      <Text style={styles.title}>{title}</Text>
      <Text selectable style={styles.message}>
        {message}
      </Text>
      {onRetry !== undefined ||
      (secondaryActionLabel !== undefined &&
        onSecondaryAction !== undefined) ? (
        <View style={styles.actionRow}>
          {onRetry !== undefined ? (
            <PrimaryButton
              label={retryLabel}
              size="sm"
              onPress={onRetry}
              testID={`${testID}-retry`}
            />
          ) : null}
          {secondaryActionLabel !== undefined &&
          onSecondaryAction !== undefined ? (
            <PrimaryButton
              label={secondaryActionLabel}
              variant="secondary"
              size="sm"
              onPress={onSecondaryAction}
              testID={`${testID}-secondary`}
            />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: COLORS.errorBg,
    borderColor: COLORS.errorBorder,
    borderWidth: 1,
    borderRadius: RADII.md,
    borderCurve: 'continuous',
    padding: SPACING.md,
    gap: SPACING.xs + 2,
  },
  title: {
    ...TYPOGRAPHY.headline,
    fontSize: 15,
    color: COLORS.errorText,
  },
  message: {
    ...TYPOGRAPHY.subhead,
    color: COLORS.textPrimary,
  },
  actionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
    marginTop: SPACING.xs,
  },
});
