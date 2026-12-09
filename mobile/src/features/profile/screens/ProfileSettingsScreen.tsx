import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { AppStackParamList } from '../../../app/AppNavigator';
import { AppIcon } from '../../../shared/components/AppIcon';
import { ErrorState } from '../../../shared/components/ErrorState';
import { LoadingState } from '../../../shared/components/LoadingState';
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
import { formatDisplayDateTime } from '../../../shared/utils/dateTime';
import { mapApiErrorToSafeMessage } from '../../../shared/utils/errorMessages';
import { useAuth } from '../../auth/hooks/useAuth';
import { NotificationPreferencesContent } from '../../reminders/screens/NotificationPreferencesScreen';

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return 'U';
  }
  if (parts.length === 1) {
    return (parts[0]?.slice(0, 2) ?? 'U').toUpperCase();
  }
  const first = parts[0]?.[0] ?? '';
  const last = parts[parts.length - 1]?.[0] ?? '';
  return `${first}${last}`.toUpperCase();
}

export function ProfileSettingsScreen() {
  const navigation =
    useNavigation<NativeStackNavigationProp<AppStackParamList>>();
  const { user, refreshCurrentUser, signOut } = useAuth();
  const { showToast } = useToast();
  const [refreshingProfile, setRefreshingProfile] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);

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

  const handleSignOut = async () => {
    setSigningOut(true);
    await signOut();
    showToast({ message: 'Signed out.', tone: 'info' });
  };

  const hasPhone =
    user?.phone !== undefined && user.phone !== null && user.phone.length > 0;

  return (
    <ScreenLayout testID="profile-settings-screen">
      <View style={styles.headerRow}>
        <Text accessibilityRole="header" style={styles.title}>
          Profile & Settings
        </Text>
      </View>

      <View style={styles.identityHeaderCard} testID="profile-header-card">
        {user === null ? (
          <LoadingState
            compact
            message="Loading account…"
            testID="profile-loading"
          />
        ) : (
          <View style={styles.identityRow}>
            <View style={styles.avatar} accessibilityElementsHidden>
              <Text style={styles.avatarText}>{getInitials(user.name)}</Text>
            </View>
            <View style={styles.identityMeta}>
              <Text style={styles.identityName} testID="profile-name">
                {user.name}
              </Text>
              <Text
                selectable
                style={styles.identityEmail}
                testID="profile-email"
              >
                {user.email}
              </Text>
              <View style={styles.badgeRow}>
                <StatusChip
                  label={user.status === 'active' ? 'Active' : user.status}
                  tone={user.status === 'active' ? 'success' : 'warning'}
                />
                <StatusChip
                  label={user.isVerified ? 'Verified' : 'Standard'}
                  tone={user.isVerified ? 'teal' : 'neutral'}
                />
              </View>
            </View>
          </View>
        )}
      </View>

      <SectionHeader
        title="Account"
        subtitle="Read-only account details"
        action={
          <PrimaryButton
            label={refreshingProfile ? 'Refreshing…' : 'Refresh'}
            iconName="refresh"
            variant="ghost"
            size="sm"
            loading={refreshingProfile}
            disabled={refreshingProfile}
            onPress={() => {
              handleRefreshProfile().catch(() => undefined);
            }}
            testID="profile-refresh-btn"
          />
        }
      />

      <View style={styles.card} testID="profile-identity-card">
        {user !== null ? (
          <>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Full name</Text>
              <Text selectable style={styles.detailValue}>
                {user.name}
              </Text>
            </View>
            <View style={styles.divider} />
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Email</Text>
              <Text selectable style={styles.detailValue}>
                {user.email}
              </Text>
            </View>
            <View style={styles.divider} />
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Phone</Text>
              <Text
                selectable={hasPhone}
                style={[
                  styles.detailValue,
                  !hasPhone ? styles.mutedValue : null,
                ]}
                testID="profile-phone"
              >
                {hasPhone ? user.phone : 'Not added'}
              </Text>
            </View>
            <View style={styles.divider} />
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Member since</Text>
              <Text style={styles.detailValue} testID="profile-created-at">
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
      </View>

      <NotificationPreferencesContent />

      <View style={styles.card}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Signed-in devices"
          accessibilityHint="View active sign-in sessions for this account"
          onPress={() => navigation.navigate('SignedInDevices')}
          style={({ pressed }) => [
            styles.navRow,
            pressed ? styles.navRowPressed : null,
          ]}
          testID="profile-signed-in-devices-btn"
        >
          <View style={styles.navIconBox} accessibilityElementsHidden>
            <AppIcon name="device" size={18} color={COLORS.primary} />
          </View>
          <View style={styles.navTextCol}>
            <Text style={styles.navTitle}>Signed-in devices</Text>
            <Text style={styles.navSubtitle}>
              View active sessions on this account
            </Text>
          </View>
          <AppIcon name="chevronRight" size={18} color={COLORS.textMuted} />
        </Pressable>
      </View>

      <View style={styles.signOutCard}>
        <View style={styles.signOutText}>
          <Text style={styles.signOutTitle}>Session</Text>
          <Text style={styles.signOutHint}>
            Sign out of To-Do on this device.
          </Text>
        </View>
        <PrimaryButton
          label={signingOut ? 'Signing Out…' : 'Sign Out'}
          iconName="logout"
          variant="secondary"
          loading={signingOut}
          disabled={signingOut}
          onPress={() => {
            handleSignOut().catch(() => undefined);
          }}
          testID="profile-signout-btn"
        />
      </View>
    </ScreenLayout>
  );
}

const styles = StyleSheet.create({
  title: {
    ...TYPOGRAPHY.display,
    color: COLORS.textPrimary,
  },
  identityHeaderCard: {
    backgroundColor: COLORS.surface,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: RADII.lg,
    borderCurve: 'continuous',
    padding: SPACING.md,
  },
  identityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: RADII.full,
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: COLORS.primarySoftBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 20,
    fontWeight: '700',
    color: COLORS.primarySoftText,
  },
  identityMeta: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  identityName: {
    ...TYPOGRAPHY.title,
    fontSize: 19,
    lineHeight: 24,
    color: COLORS.textPrimary,
  },
  identityEmail: {
    ...TYPOGRAPHY.subhead,
    color: COLORS.textSecondary,
  },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.xs + 2,
    marginTop: 2,
  },
  card: {
    backgroundColor: COLORS.surface,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: RADII.md,
    borderCurve: 'continuous',
    padding: SPACING.md,
    gap: SPACING.sm + 2,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: SPACING.md,
    flexWrap: 'wrap',
  },
  detailLabel: {
    ...TYPOGRAPHY.caption,
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textMuted,
  },
  detailValue: {
    ...TYPOGRAPHY.subhead,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  mutedValue: {
    color: COLORS.textMuted,
    fontWeight: '400',
  },
  divider: {
    height: 1,
    backgroundColor: COLORS.divider,
  },
  signOutCard: {
    marginTop: SPACING.sm,
    backgroundColor: COLORS.surface,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: RADII.md,
    borderCurve: 'continuous',
    padding: SPACING.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: SPACING.md,
  },
  signOutText: {
    flex: 1,
    minWidth: 180,
    gap: 2,
  },
  signOutTitle: {
    ...TYPOGRAPHY.label,
    fontSize: 15,
    color: COLORS.textPrimary,
  },
  signOutHint: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
  },
  navRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    paddingVertical: SPACING.xs,
  },
  navRowPressed: {
    opacity: 0.72,
  },
  navIconBox: {
    width: 36,
    height: 36,
    borderRadius: RADII.md,
    borderCurve: 'continuous',
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: COLORS.primarySoftBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navTextCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  navTitle: {
    ...TYPOGRAPHY.label,
    fontSize: 15,
    color: COLORS.textPrimary,
  },
  navSubtitle: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
  },
});
