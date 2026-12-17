import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { RADII, SPACING, useAppTheme } from '../theme/theme';
import { AppIcon } from './AppIcon';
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
  const { colors, typography } = useAppTheme();

  return (
    <View
      testID={testID}
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={[
        styles.container,
        {
          backgroundColor: colors.errorBg,
          borderColor: colors.errorBorder,
        },
      ]}
    >
      <View style={styles.headerRow}>
        <View
          style={[styles.iconBadge, { backgroundColor: colors.surface }]}
        >
          <AppIcon name="alert" size={18} color={colors.errorText} />
        </View>
        <View style={styles.textGroup}>
          <Text
            style={[
              typography.label,
              styles.title,
              { color: colors.errorText },
            ]}
          >
            {title}
          </Text>
          <Text
            selectable
            style={[typography.subhead, { color: colors.textPrimary }]}
          >
            {message}
          </Text>
        </View>
      </View>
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
    borderWidth: 1,
    borderRadius: RADII.lg,
    borderCurve: 'continuous',
    padding: SPACING.md,
    gap: SPACING.smd,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.smd,
  },
  iconBadge: {
    width: 34,
    height: 34,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textGroup: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  title: {
    fontWeight: '700',
    fontSize: 15,
  },
  actionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
    paddingLeft: 46,
  },
});
