import React from 'react';
import { StyleSheet, Text, TouchableOpacity } from 'react-native';
import { syncEngine } from '../../services/sync/syncEngine';
import { useSyncStatus } from '../../services/sync/useSyncStatus';
import { RADII, SPACING, useAppTheme } from '../theme/theme';

export function SyncStatusBanner() {
  const { isOnline, isSyncing, pendingCount, failedCount } = useSyncStatus();
  const { colors, typography } = useAppTheme();

  if (isOnline && !isSyncing && pendingCount === 0 && failedCount === 0) {
    return null;
  }

  let message = '';
  let toneBg = colors.infoBg;
  let toneBorder = colors.infoBorder;
  let toneText = colors.infoText;

  if (!isOnline) {
    message =
      "You're offline. Your tasks are saved on this device and will sync when your connection returns.";
    toneBg = colors.warningBg;
    toneBorder = colors.warningBorder;
    toneText = colors.warningText;
  } else if (failedCount > 0) {
    message = `${failedCount} change${failedCount === 1 ? '' : 's'} could not sync automatically. Tap to retry.`;
    toneBg = colors.errorBg;
    toneBorder = colors.errorBorder;
    toneText = colors.errorText;
  } else if (isSyncing) {
    message =
      pendingCount > 0
        ? `Synchronizing ${pendingCount} pending change${pendingCount === 1 ? '' : 's'}…`
        : 'Synchronizing…';
  } else if (pendingCount > 0) {
    message = `${pendingCount} change${pendingCount === 1 ? '' : 's'} pending synchronization.`;
  }

  return (
    <TouchableOpacity
      activeOpacity={isOnline ? 0.8 : 1}
      disabled={!isOnline || isSyncing}
      onPress={() => {
        void syncEngine.triggerSync('manual');
      }}
      style={[
        styles.banner,
        {
          backgroundColor: toneBg,
          borderColor: toneBorder,
        },
      ]}
      accessibilityRole="status"
      testID="sync-status-banner"
    >
      <Text style={[typography.caption, { color: toneText, fontWeight: '600' }]}>
        {message}
      </Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  banner: {
    borderRadius: RADII.md,
    borderWidth: 1,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    marginBottom: SPACING.sm,
  },
});
