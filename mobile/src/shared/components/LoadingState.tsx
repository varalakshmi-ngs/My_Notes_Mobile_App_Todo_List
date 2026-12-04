import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { COLORS, SPACING, TYPOGRAPHY } from '../theme/theme';

export interface LoadingStateProps {
  message?: string;
  compact?: boolean;
  testID?: string;
}

export function LoadingState({
  message = 'Loading…',
  compact = false,
  testID = 'loading-state',
}: LoadingStateProps) {
  return (
    <View
      testID={testID}
      accessibilityRole="progressbar"
      accessibilityLabel={message}
      style={[styles.container, compact ? styles.compact : null]}
    >
      <ActivityIndicator
        size={compact ? 'small' : 'large'}
        color={COLORS.primary}
      />
      <Text style={styles.message}>{message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: SPACING.lg,
    gap: SPACING.sm,
  },
  compact: {
    flexDirection: 'row',
    padding: SPACING.sm,
  },
  message: {
    ...TYPOGRAPHY.subhead,
    color: COLORS.textSecondary,
    textAlign: 'center',
  },
});
