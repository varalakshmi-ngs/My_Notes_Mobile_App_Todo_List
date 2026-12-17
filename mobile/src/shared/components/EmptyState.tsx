import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { RADII, SPACING, useAppTheme } from '../theme/theme';
import { AppIcon, type AppIconName } from './AppIcon';
import {
  EmptyDevicesIllustration,
  EmptyHomeTodayIllustration,
  EmptyNotificationsIllustration,
  EmptyRemindersIllustration,
  EmptyTasksIllustration,
} from './Illustrations';
import { PrimaryButton } from './PrimaryButton';

export type EmptyIllustrationKind =
  | 'tasks'
  | 'reminders'
  | 'notifications'
  | 'homeToday'
  | 'devices';

export interface EmptyStateProps {
  title: string;
  description: string;
  iconName?: AppIconName;
  illustration?: EmptyIllustrationKind;
  actionLabel?: string;
  onAction?: () => void;
  testID?: string;
}

function renderIllustration(kind: EmptyIllustrationKind) {
  switch (kind) {
    case 'tasks':
      return <EmptyTasksIllustration />;
    case 'reminders':
      return <EmptyRemindersIllustration />;
    case 'notifications':
      return <EmptyNotificationsIllustration />;
    case 'homeToday':
      return <EmptyHomeTodayIllustration />;
    case 'devices':
      return <EmptyDevicesIllustration />;
  }
}

export function EmptyState({
  title,
  description,
  iconName = 'checkCircle',
  illustration,
  actionLabel,
  onAction,
  testID = 'empty-state',
}: EmptyStateProps) {
  const { colors, typography, cardElevation, isDark } = useAppTheme();

  return (
    <View
      testID={testID}
      style={[
        styles.container,
        {
          backgroundColor: colors.surface,
          borderColor: isDark ? colors.border : 'transparent',
          borderWidth: isDark ? 1 : 0,
          ...cardElevation,
        },
      ]}
    >
      {illustration !== undefined ? (
        <View style={styles.illustrationSvgWrap}>
          {renderIllustration(illustration)}
        </View>
      ) : (
        <View
          style={[
            styles.illustrationOuter,
            { backgroundColor: colors.primarySoft },
          ]}
        >
          <View
            style={[
              styles.illustrationInner,
              { backgroundColor: colors.surface },
            ]}
          >
            <AppIcon name={iconName} size={26} color={colors.primary} />
          </View>
        </View>
      )}
      <View style={styles.copyBlock}>
        <Text
          style={[
            typography.headline,
            styles.title,
            { color: colors.textPrimary },
          ]}
        >
          {title}
        </Text>
        <Text
          style={[
            typography.subhead,
            styles.description,
            { color: colors.textSecondary },
          ]}
        >
          {description}
        </Text>
      </View>
      {actionLabel !== undefined && onAction !== undefined ? (
        <View style={styles.actionRow}>
          <PrimaryButton
            label={actionLabel}
            variant="primary"
            size="md"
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
    borderRadius: RADII.lg,
    borderCurve: 'continuous',
    paddingVertical: SPACING.xl,
    paddingHorizontal: SPACING.lg,
    alignItems: 'center',
    gap: SPACING.md,
  },
  illustrationSvgWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  illustrationOuter: {
    width: 72,
    height: 72,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  illustrationInner: {
    width: 52,
    height: 52,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  copyBlock: {
    alignItems: 'center',
    gap: 6,
    maxWidth: 320,
  },
  title: {
    textAlign: 'center',
  },
  description: {
    textAlign: 'center',
  },
  actionRow: {
    marginTop: SPACING.xs,
  },
});
