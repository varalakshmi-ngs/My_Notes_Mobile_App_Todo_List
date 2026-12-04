import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  COLORS,
  RADII,
  SPACING,
  TYPOGRAPHY,
} from '../../../shared/theme/theme';
import { assessPasswordStrength } from '../validators/passwordPolicy';

export interface PasswordStrengthMeterProps {
  password: string;
  email?: string;
  testID?: string;
}

const SCORE_COLORS = {
  0: COLORS.border,
  1: COLORS.errorSolid,
  2: COLORS.warningSolid,
  3: COLORS.primary,
  4: COLORS.successSolid,
} as const;

export function PasswordStrengthMeter({
  password,
  email,
  testID = 'password-strength-meter',
}: PasswordStrengthMeterProps) {
  const assessment = assessPasswordStrength(password, email);
  const activeColor = SCORE_COLORS[assessment.score];

  return (
    <View
      testID={testID}
      accessibilityRole="summary"
      accessibilityLiveRegion="polite"
      accessibilityLabel={`Password strength: ${assessment.label}. ${assessment.guidance}`}
      style={styles.container}
    >
      <View style={styles.headerRow}>
        <Text style={styles.caption}>Password strength</Text>
        <Text
          style={[
            styles.badgeLabel,
            {
              color: assessment.score === 0 ? COLORS.textMuted : activeColor,
            },
          ]}
          testID={`${testID}-label`}
        >
          {assessment.label}
        </Text>
      </View>

      <View style={styles.barRow}>
        {[1, 2, 3, 4].map(step => (
          <View
            key={step}
            style={[
              styles.segment,
              {
                backgroundColor:
                  assessment.score >= step ? activeColor : COLORS.surfaceMuted,
              },
            ]}
          />
        ))}
      </View>

      <Text style={styles.guidance} testID={`${testID}-guidance`}>
        {assessment.guidance}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: SPACING.xs + 2,
    paddingTop: 2,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  caption: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
    fontWeight: '600',
  },
  badgeLabel: {
    ...TYPOGRAPHY.caption,
    fontWeight: '700',
  },
  barRow: {
    flexDirection: 'row',
    gap: SPACING.xs,
  },
  segment: {
    flex: 1,
    height: 6,
    borderRadius: RADII.full,
  },
  guidance: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
  },
});
