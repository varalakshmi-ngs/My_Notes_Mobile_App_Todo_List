import React, { useEffect, useState } from 'react';
import {
  Linking,
  Platform,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { ErrorState } from '../../../shared/components/ErrorState';
import { FormField } from '../../../shared/components/FormField';
import { PrimaryButton } from '../../../shared/components/PrimaryButton';
import { ScreenLayout } from '../../../shared/components/ScreenLayout';
import { SectionHeader } from '../../../shared/components/SectionHeader';
import { StatusChip } from '../../../shared/components/StatusChip';
import { useToast } from '../../../shared/components/ToastProvider';
import {
  COLORS,
  RADII,
  SPACING,
  TYPOGRAPHY,
} from '../../../shared/theme/theme';
import {
  getDeviceTimezone,
  isValidIanaTimezone,
} from '../../../shared/utils/dateTime';
import {
  useNotificationState,
  useReminderMutations,
} from '../hooks/useReminderQueries';

export function NotificationPreferencesContent() {
  const {
    loaded,
    permissionStatus,
    preferences,
    refreshState,
    requestPermission,
    updatePreferences,
  } = useNotificationState();
  const { syncLocalScheduleFromServer } = useReminderMutations();
  const { showToast } = useToast();

  const deviceTimezone = getDeviceTimezone();
  const [remindersEnabled, setRemindersEnabled] = useState(
    preferences.remindersEnabled,
  );
  const [hideContentOnLockScreen, setHideContentOnLockScreen] = useState(
    preferences.hideContentOnLockScreen,
  );
  const [preferredTimezoneOverride, setPreferredTimezoneOverride] = useState<
    string | null
  >(preferences.preferredTimezone);
  const [timezoneInput, setTimezoneInput] = useState(
    preferences.preferredTimezone ?? deviceTimezone,
  );
  const [tzError, setTzError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (loaded) {
      setRemindersEnabled(preferences.remindersEnabled);
      setHideContentOnLockScreen(preferences.hideContentOnLockScreen);
      setPreferredTimezoneOverride(preferences.preferredTimezone);
      setTimezoneInput(preferences.preferredTimezone ?? getDeviceTimezone());
    }
  }, [loaded, preferences]);

  const effectiveTimezone = preferredTimezoneOverride ?? deviceTimezone;
  const isWeb = Platform.OS === 'web';

  const handleRequestPermission = async () => {
    setSaveError(null);
    const next = await requestPermission();
    if (next === 'granted') {
      await syncLocalScheduleFromServer();
      showToast({
        message: 'Device notifications enabled.',
        tone: 'success',
      });
    } else {
      showToast({
        message: 'Notifications were not enabled.',
        tone: 'info',
      });
    }
  };

  const handleOpenOsSettings = async () => {
    setSaveError(null);
    try {
      await Linking.openSettings();
    } catch {
      setSaveError(
        'Couldn’t open device Settings automatically. Open Settings and enable notifications for To-Do.',
      );
    }
  };

  const handleRefreshPermission = async () => {
    setSaveError(null);
    const { perm } = await refreshState();
    if (perm === 'granted') {
      await syncLocalScheduleFromServer();
      showToast({
        message: 'Notification permission verified.',
        tone: 'success',
      });
    } else {
      showToast({
        message: `Permission status: ${perm}.`,
        tone: 'info',
      });
    }
  };

  const handleUseDeviceDefaultTimezone = () => {
    setTzError(null);
    setPreferredTimezoneOverride(null);
    setTimezoneInput(getDeviceTimezone());
  };

  const handleTimezoneTextChange = (text: string) => {
    setTimezoneInput(text);
    setTzError(null);
    const trimmed = text.trim();
    setPreferredTimezoneOverride(trimmed.length > 0 ? trimmed : null);
  };

  const handleSave = async () => {
    setTzError(null);
    setSaveError(null);

    const trimmedTz = timezoneInput.trim();
    const resolvedOverride =
      preferredTimezoneOverride === null && trimmedTz === deviceTimezone
        ? null
        : trimmedTz;

    if (resolvedOverride !== null && !isValidIanaTimezone(resolvedOverride)) {
      setTzError('Enter a valid IANA timezone (e.g. Asia/Kolkata, UTC)');
      return;
    }

    setSaving(true);
    try {
      await updatePreferences({
        ...preferences,
        remindersEnabled,
        hideContentOnLockScreen,
        preferredTimezone: resolvedOverride,
      });
      await syncLocalScheduleFromServer();
      showToast({ message: 'Settings updated.', tone: 'success' });
    } catch {
      setSaveError('Couldn’t save settings on this device. Try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.contentWrap} testID="notification-preferences-screen">
      <SectionHeader
        title="Notifications"
        subtitle="Device permission and local alert preferences"
      />

      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <Text style={styles.rowTitle}>Device permission</Text>
          {isWeb ? (
            <StatusChip label="Browser preview" tone="teal" />
          ) : (
            <StatusChip
              label={permissionStatus}
              tone={
                permissionStatus === 'granted'
                  ? 'success'
                  : permissionStatus === 'blocked'
                  ? 'danger'
                  : 'warning'
              }
              testID="pref-permission-status"
            />
          )}
        </View>

        <Text style={styles.metaText} testID="pref-permission-explanation">
          {isWeb
            ? 'Browser preview saves reminder schedules on the server. Device-local notifications run on Android and iOS.'
            : permissionStatus === 'granted'
            ? 'This device is ready to display scheduled local reminder alerts.'
            : permissionStatus === 'blocked'
            ? 'Notifications are blocked in OS settings. Open device settings to allow alerts, then refresh status.'
            : 'Allow notifications on this device to receive local reminder alerts.'}
        </Text>

        {!isWeb && permissionStatus === 'denied' ? (
          <PrimaryButton
            label="Enable Notifications"
            variant="secondary"
            size="sm"
            onPress={() => {
              handleRequestPermission().catch(() => undefined);
            }}
            testID="pref-request-permission-btn"
          />
        ) : null}

        {!isWeb && permissionStatus !== 'granted' ? (
          <View style={styles.buttonRow}>
            <PrimaryButton
              label="Open OS Settings"
              variant="secondary"
              size="sm"
              onPress={() => {
                handleOpenOsSettings().catch(() => undefined);
              }}
              testID="pref-open-settings-btn"
            />
            <PrimaryButton
              label="Refresh Status"
              variant="ghost"
              size="sm"
              onPress={() => {
                handleRefreshPermission().catch(() => undefined);
              }}
              testID="pref-refresh-permission-btn"
            />
          </View>
        ) : null}

        <View style={styles.divider} />

        <View style={styles.toggleRow}>
          <View style={styles.toggleText}>
            <Text style={styles.rowTitle}>Local device reminders</Text>
            <Text style={styles.metaText}>
              Schedule local alerts on this device for your active reminders.
            </Text>
          </View>
          <Switch
            value={remindersEnabled}
            onValueChange={setRemindersEnabled}
            trackColor={{ false: COLORS.borderStrong, true: COLORS.primary }}
            accessibilityLabel="Local device reminders"
            testID="pref-reminders-enabled-switch"
          />
        </View>

        <View style={styles.divider} />

        <View style={styles.toggleRow}>
          <View style={styles.toggleText}>
            <Text style={styles.rowTitle}>Hide task title on lock screen</Text>
            <Text style={styles.metaText}>
              Recommended privacy default: show generic alert text without
              exposing task titles on the lock screen.
            </Text>
          </View>
          <Switch
            value={hideContentOnLockScreen}
            onValueChange={setHideContentOnLockScreen}
            trackColor={{ false: COLORS.borderStrong, true: COLORS.primary }}
            accessibilityLabel="Hide task title on lock screen"
            testID="pref-privacy-switch"
          />
        </View>
      </View>

      <SectionHeader
        title="Timezone"
        subtitle="Default timezone used for new reminder schedules"
      />

      <View style={styles.card}>
        <View style={styles.metaPair}>
          <Text style={styles.metaLabel}>Effective timezone</Text>
          <Text style={styles.effectiveText} testID="pref-effective-tz-label">
            {effectiveTimezone}
          </Text>
        </View>
        <View style={styles.metaPair}>
          <Text style={styles.metaLabel}>Device default</Text>
          <Text style={styles.metaText} testID="pref-device-tz-label">
            {deviceTimezone}
          </Text>
        </View>
        <View style={styles.metaPair}>
          <Text style={styles.metaLabel}>Saved preference</Text>
          <Text style={styles.metaText} testID="pref-saved-tz-label">
            {preferredTimezoneOverride ?? 'Follow device default'}
          </Text>
        </View>

        <FormField
          label="Preferred default timezone (IANA)"
          value={timezoneInput}
          onChangeText={handleTimezoneTextChange}
          autoCapitalize="none"
          autoCorrect={false}
          spellCheck={false}
          placeholder="Asia/Kolkata…"
          error={tzError ?? undefined}
          testID="pref-timezone-input"
        />

        <View style={styles.buttonRow}>
          <PrimaryButton
            label={`Use Device Default (${deviceTimezone})`}
            variant="secondary"
            size="sm"
            onPress={handleUseDeviceDefaultTimezone}
            testID="pref-use-device-tz-btn"
          />
        </View>
      </View>

      {saveError !== null ? (
        <ErrorState
          title="Couldn’t update settings"
          message={saveError}
          testID="pref-error-message"
        />
      ) : null}

      <PrimaryButton
        label={saving ? 'Saving…' : 'Save Settings'}
        loading={saving}
        disabled={saving}
        onPress={() => {
          handleSave().catch(() => undefined);
        }}
        testID="pref-save-btn"
      />
    </View>
  );
}

export function NotificationPreferencesScreen() {
  return (
    <ScreenLayout>
      <NotificationPreferencesContent />
    </ScreenLayout>
  );
}

const styles = StyleSheet.create({
  contentWrap: {
    gap: SPACING.md,
  },
  card: {
    backgroundColor: COLORS.surface,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: RADII.md,
    borderCurve: 'continuous',
    padding: SPACING.md,
    gap: SPACING.sm + 4,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  rowTitle: {
    ...TYPOGRAPHY.label,
    fontSize: 15,
    color: COLORS.textPrimary,
  },
  metaText: {
    ...TYPOGRAPHY.subhead,
    fontSize: 13,
    color: COLORS.textSecondary,
  },
  metaPair: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: SPACING.sm,
    flexWrap: 'wrap',
  },
  metaLabel: {
    ...TYPOGRAPHY.caption,
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textMuted,
  },
  effectiveText: {
    ...TYPOGRAPHY.subhead,
    fontWeight: '700',
    color: COLORS.primarySoftText,
  },
  divider: {
    height: 1,
    backgroundColor: COLORS.divider,
  },
  toggleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: SPACING.md,
  },
  toggleText: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  buttonRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
});
