import React, { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { AppStackParamList } from '../../../app/AppNavigator';
import { AppIcon } from '../../../shared/components/AppIcon';
import { Card } from '../../../shared/components/Card';
import { ConfirmDialog } from '../../../shared/components/ConfirmDialog';
import { ErrorState } from '../../../shared/components/ErrorState';
import { syncEngine } from '../../../services/sync/syncEngine';
import { GradientHeroBackground } from '../../../shared/components/GradientHeroBackground';
import { LoadingState } from '../../../shared/components/LoadingState';
import { PrimaryButton } from '../../../shared/components/PrimaryButton';
import { ScreenLayout } from '../../../shared/components/ScreenLayout';
import { SectionHeader } from '../../../shared/components/SectionHeader';
import { useToast } from '../../../shared/components/ToastProvider';
import { RADII, SPACING, useAppTheme } from '../../../shared/theme/theme';
import { formatDisplayDateTime } from '../../../shared/utils/dateTime';
import { mapApiErrorToSafeMessage } from '../../../shared/utils/errorMessages';
import { getInitials, toTitleCase } from '../../../shared/utils/textFormat';
import { useAuth } from '../../auth/hooks/useAuth';
import { NotificationPreferencesContent } from '../../reminders/screens/NotificationPreferencesScreen';

export function ProfileSettingsScreen() {
  const navigation =
    useNavigation<NativeStackNavigationProp<AppStackParamList>>();
  const { colors, typography, cardElevation, isDark } = useAppTheme();
  const { user, refreshCurrentUser, signOut } = useAuth();
  const { showToast } = useToast();
  const [refreshingProfile, setRefreshingProfile] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const [confirmPendingSignOut, setConfirmPendingSignOut] = useState(false);

  const handleRefreshProfile = async () => {
    setProfileError(null);
    setRefreshingProfile(true);
    try {
      const res = await refreshCurrentUser();
      if (!res.ok) {
        setProfileError(mapApiErrorToSafeMessage(res, 'profile'));
      } else {
        showToast({ message: 'Account details refreshed.', tone: 'success' });
      }
    } finally {
      setRefreshingProfile(false);
    }
  };

  const performSignOut = async () => {
    setConfirmPendingSignOut(false);
    setSigningOut(true);
    await signOut();
    showToast({ message: 'Signed out.', tone: 'info' });
  };

  const handleSignOut = async () => {
    const syncState = syncEngine.getSnapshot();
    if (syncState.pendingCount > 0) {
      if (syncState.isOnline) {
        await syncEngine.triggerSync('manual');
      }
      if (syncEngine.getSnapshot().pendingCount > 0) {
        setConfirmPendingSignOut(true);
        return;
      }
    }
    await performSignOut();
  };

  const hasPhone =
    user?.phone !== undefined && user.phone !== null && user.phone.length > 0;

  return (
    <ScreenLayout testID="profile-settings-screen">
      {/* 120px gradient banner behind 88px avatar */}
      <View style={styles.heroWrap}>
        <GradientHeroBackground animateBlobs style={styles.banner} />

        <View
          style={[
            styles.profileHeaderCard,
            cardElevation,
            {
              backgroundColor: colors.surface,
              borderColor: isDark ? colors.border : 'transparent',
              borderWidth: isDark ? 1 : 0,
            },
          ]}
          testID="profile-header-card"
        >
          {user === null ? (
            <LoadingState
              compact
              message="Loading account…"
              testID="profile-loading"
            />
          ) : (
            <View style={styles.avatarAndName}>
              <View
                style={[
                  styles.avatarOuter,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.surface,
                  },
                ]}
              >
                <GradientHeroBackground style={styles.avatarGradient}>
                  <Text style={[typography.title, styles.avatarText]}>
                    {getInitials(user.name)}
                  </Text>
                </GradientHeroBackground>
              </View>

              <Text
                style={[
                  typography.title,
                  styles.profileName,
                  { color: colors.textPrimary },
                ]}
                testID="profile-name"
                numberOfLines={2}
              >
                {toTitleCase(user.name)}
              </Text>
              <Text
                selectable
                style={[
                  typography.subhead,
                  styles.profileEmail,
                  { color: colors.textSecondary },
                ]}
                testID="profile-email"
                numberOfLines={1}
              >
                {user.email}
              </Text>
            </View>
          )}
        </View>
      </View>

      <SectionHeader
        title="Account"
        action={
          <Pressable
            onPress={() => {
              if (!refreshingProfile) {
                handleRefreshProfile().catch(() => undefined);
              }
            }}
            disabled={refreshingProfile}
            accessibilityRole="button"
            accessibilityLabel="Refresh account"
            testID="profile-refresh-btn"
            style={({ pressed }) => [
              styles.refreshIconBtn,
              { backgroundColor: colors.primarySoft },
              pressed ? styles.pressed : null,
              Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null,
            ]}
          >
            <AppIcon name="refresh" size={16} color={colors.primary} />
            <Text style={[typography.label, { color: colors.primarySoftText }]}>
              {refreshingProfile ? 'Refreshing…' : 'Refresh'}
            </Text>
          </Pressable>
        }
      />

      <Card padding="md" testID="profile-identity-card">
        {user !== null ? (
          <>
            <View style={styles.detailRow}>
              <View style={styles.detailLeft}>
                <View
                  style={[
                    styles.rowIconSquare,
                    { backgroundColor: colors.primarySoft },
                  ]}
                >
                  <AppIcon name="phone" size={18} color={colors.primary} />
                </View>
                <Text
                  style={[typography.subhead, { color: colors.textSecondary }]}
                >
                  Phone
                </Text>
              </View>
              <Text
                selectable={hasPhone}
                style={[
                  typography.label,
                  styles.detailValue,
                  {
                    color: hasPhone ? colors.textPrimary : colors.textTertiary,
                  },
                ]}
                testID="profile-phone"
              >
                {hasPhone ? user.phone : 'Not added'}
              </Text>
            </View>
            <View
              style={[styles.divider, { backgroundColor: colors.divider }]}
            />
            <View style={styles.detailRow}>
              <View style={styles.detailLeft}>
                <View
                  style={[
                    styles.rowIconSquare,
                    { backgroundColor: colors.successBg },
                  ]}
                >
                  <AppIcon name="calendar" size={18} color={colors.successSolid} />
                </View>
                <Text
                  style={[typography.subhead, { color: colors.textSecondary }]}
                >
                  Member since
                </Text>
              </View>
              <Text
                style={[
                  typography.label,
                  styles.detailValue,
                  styles.tabular,
                  { color: colors.textPrimary },
                ]}
                testID="profile-created-at"
              >
                {formatDisplayDateTime(user.createdAt)}
              </Text>
            </View>
          </>
        ) : null}

        {profileError !== null ? (
          <ErrorState
            title="Couldn’t refresh account"
            message={profileError}
            onRetry={() => {
              handleRefreshProfile().catch(() => undefined);
            }}
            testID="profile-error"
          />
        ) : null}
      </Card>

      <NotificationPreferencesContent />

      <SectionHeader title="Security" />

      <Card padding="sm">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Signed-in devices"
          accessibilityHint="View active sign-in sessions for this account"
          onPress={() => navigation.navigate('SignedInDevices')}
          style={({ pressed }) => [
            styles.navRow,
            pressed ? { backgroundColor: colors.surfaceMuted } : null,
            Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null,
          ]}
          testID="profile-signed-in-devices-btn"
        >
          <View
            style={[
              styles.rowIconSquare,
              { backgroundColor: colors.primarySoft },
            ]}
            accessibilityElementsHidden
          >
            <AppIcon name="shield" size={18} color={colors.primary} />
          </View>
          <View style={styles.navTextCol}>
            <Text style={[typography.label, { color: colors.textPrimary }]}>
              Signed-in devices
            </Text>
            <Text
              style={[typography.caption, { color: colors.textSecondary }]}
            >
              Manage active devices (max 3) & login history
            </Text>
          </View>
          <AppIcon
            name="chevronRight"
            size={18}
            color={colors.textTertiary}
          />
        </Pressable>
      </Card>

      <View style={styles.sessionSection}>
        <PrimaryButton
          label={signingOut ? 'Signing Out…' : 'Sign Out'}
          iconName="logout"
          variant="ghost"
          size="lg"
          loading={signingOut}
          disabled={signingOut}
          onPress={() => {
            handleSignOut().catch(() => undefined);
          }}
          style={{
            backgroundColor: colors.errorBg,
            borderRadius: RADII.lg,
          }}
          testID="profile-signout-btn"
        />
      </View>
      <ConfirmDialog
        visible={confirmPendingSignOut}
        title="Unsynchronized changes"
        description="You have offline changes that have not synced yet. They will remain encrypted on this device for your account until you sign in again."
        confirmLabel="Sign out anyway"
        cancelLabel="Stay signed in"
        destructive
        loading={signingOut}
        onConfirm={() => {
          void performSignOut();
        }}
        onCancel={() => setConfirmPendingSignOut(false)}
        testID="profile-pending-signout-dialog"
      />
    </ScreenLayout>
  );
}

const styles = StyleSheet.create({
  heroWrap: {
    borderRadius: RADII.lg,
    overflow: 'visible',
  },
  banner: {
    height: 76,
    borderRadius: RADII.lg,
  },
  profileHeaderCard: {
    marginTop: -28,
    marginHorizontal: SPACING.sm,
    borderRadius: RADII.lg,
    borderCurve: 'continuous',
    paddingTop: 40,
    paddingBottom: SPACING.sm,
    paddingHorizontal: SPACING.md,
    alignItems: 'center',
  },
  avatarAndName: {
    alignItems: 'center',
    gap: 2,
    width: '100%',
  },
  avatarOuter: {
    position: 'absolute',
    top: -68,
    width: 64,
    height: 64,
    borderRadius: RADII.full,
    borderWidth: 3,
    overflow: 'hidden',
  },
  avatarGradient: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  profileName: {
    textAlign: 'center',
  },
  profileEmail: {
    textAlign: 'center',
  },
  refreshIconBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: SPACING.smd,
    paddingVertical: 6,
    borderRadius: RADII.full,
    minHeight: 34,
  },
  pressed: {
    opacity: 0.78,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: SPACING.md,
    minHeight: 40,
  },
  detailLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.smd,
  },
  rowIconSquare: {
    width: 36,
    height: 36,
    borderRadius: RADII.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailValue: {
    flexShrink: 1,
    textAlign: 'right',
    fontWeight: '600',
  },
  tabular: {
    fontVariant: ['tabular-nums'],
  },
  divider: {
    height: 1,
  },
  navRow: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.smd,
    padding: SPACING.xs + 2,
    borderRadius: RADII.md,
  },
  navTextCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  sessionSection: {
    paddingTop: SPACING.xs,
  },
});
