import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { RADII, SPACING, useAppTheme } from '../../../shared/theme/theme';
import { assessPasswordStrength } from '../validators/passwordPolicy';

export interface PasswordStrengthMeterProps {
  password: string;
  email?: string;
  testID?: string;
}

export function PasswordStrengthMeter({
  password,
  email,
  testID = 'password-strength-meter',
}: PasswordStrengthMeterProps) {
  const { colors, typography } = useAppTheme();
  const assessment = assessPasswordStrength(password, email);

  const activeColor =
    assessment.score === 1
      ? colors.errorSolid
      : assessment.score === 2
      ? colors.warningSolid
      : assessment.score === 3
      ? colors.primary
      : assessment.score === 4
      ? colors.successSolid
      : colors.border;

  return (
    <View
      testID={testID}
      accessibilityRole="summary"
      accessibilityLiveRegion="polite"
      accessibilityLabel={`Password strength: ${assessment.label}. ${assessment.guidance}`}
      style={styles.container}
    >
      <View style={styles.barRow}>
        {[1, 2, 3, 4].map(step => (
          <View
            key={step}
            style={[
              styles.segment,
              {
                backgroundColor:
                  assessment.score >= step ? activeColor : colors.surfaceMuted,
              },
            ]}
          />
        ))}
      </View>

      <View style={styles.headerRow}>
        <Text
          style={[
            typography.caption,
            styles.guidance,
            { color: colors.textSecondary },
          ]}
          testID={`${testID}-guidance`}
        >
          {assessment.guidance}
        </Text>
        <Text
          style={[
            typography.caption,
            styles.badgeLabel,
            {
              color:
                assessment.score === 0 ? colors.textTertiary : activeColor,
            },
          ]}
          testID={`${testID}-label`}
        >
          {assessment.label}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: SPACING.xs + 2,
    paddingTop: 2,
  },
  barRow: {
    flexDirection: 'row',
    gap: SPACING.xs,
  },
  segment: {
    flex: 1,
    height: 4,
    borderRadius: RADII.full,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: SPACING.sm,
  },
  badgeLabel: {
    fontWeight: '700',
    flexShrink: 0,
  },
  guidance: {
    flex: 1,
  },
});
