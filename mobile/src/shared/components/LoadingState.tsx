import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { SPACING, useAppTheme } from '../theme/theme';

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
  const { colors, typography } = useAppTheme();

  return (
    <View
      testID={testID}
      accessibilityRole="progressbar"
      accessibilityLabel={message}
      style={[styles.container, compact ? styles.compact : null]}
    >
      <ActivityIndicator
        size={compact ? 'small' : 'large'}
        color={colors.primary}
      />
      <Text
        style={[
          typography.subhead,
          { color: colors.textSecondary, textAlign: 'center' },
        ]}
      >
        {message}
      </Text>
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
});
