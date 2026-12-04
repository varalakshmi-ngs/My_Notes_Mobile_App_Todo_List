import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useAuth } from '../../auth/hooks/useAuth';
import { AuthBrandHeader } from '../../auth/components/AuthBrandHeader';
import { Card } from '../../../shared/components/Card';
import { EmptyState } from '../../../shared/components/EmptyState';
import { ErrorState } from '../../../shared/components/ErrorState';
import { LoadingState } from '../../../shared/components/LoadingState';
import { PrimaryButton } from '../../../shared/components/PrimaryButton';
import { ScreenLayout } from '../../../shared/components/ScreenLayout';
import {
  COLORS,
  RADII,
  SPACING,
  TYPOGRAPHY,
} from '../../../shared/theme/theme';
import { useBackendHealthProbe } from '../hooks/useBackendHealthProbe';

export interface BootstrapScreenProps {
  mode?: 'bootstrap' | 'devHealth';
  enableHealthProbe?: boolean;
}

export function BootstrapScreen({
  mode = 'bootstrap',
  enableHealthProbe = false,
}: BootstrapScreenProps) {
  const { status, notice, client, retryBootstrap, signOut } = useAuth();
  const envConfig = client.getEnvConfig();
  const { state: probeState, runProbe } = useBackendHealthProbe(client);

  return (
    <ScreenLayout
      variant="auth"
      testID={mode === 'devHealth' ? 'dev-health-screen' : 'bootstrap-screen'}
    >
      <AuthBrandHeader
        title={mode === 'devHealth' ? 'Diagnostics' : 'To-Do'}
        subtitle={
          mode === 'devHealth'
            ? 'Development backend connectivity check.'
            : 'Restoring your workspace…'
        }
      />

      {mode === 'bootstrap' && status === 'bootstrapping' ? (
        <Card>
          <LoadingState
            message="Restoring your session…"
            testID="bootstrap-loading"
          />
        </Card>
      ) : null}

      {mode === 'bootstrap' && status === 'bootstrap_error' ? (
        <Card>
          <ErrorState
            title="Couldn’t verify session"
            message={notice ?? 'Couldn’t connect. Try again.'}
            onRetry={() => {
              retryBootstrap().catch(() => undefined);
            }}
            testID="bootstrap-error"
          />
          <PrimaryButton
            label="Sign In With Different Account"
            variant="secondary"
            onPress={() => {
              signOut().catch(() => undefined);
            }}
            testID="bootstrap-signout-btn"
          />
        </Card>
      ) : null}

      {mode === 'devHealth' && enableHealthProbe ? (
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Development Connectivity</Text>
          <Text style={styles.metaRow}>Environment: {envConfig.appEnv}</Text>
          <Text style={styles.metaRow}>API Origin: {envConfig.apiOrigin}</Text>

          <PrimaryButton
            label={
              probeState.status === 'loading'
                ? 'Checking…'
                : 'Check Backend Health'
            }
            loading={probeState.status === 'loading'}
            disabled={probeState.status === 'loading'}
            onPress={() => {
              runProbe().catch(() => undefined);
            }}
            testID="health-probe-btn"
          />

          <View style={styles.probeResult}>
            {probeState.status === 'idle' ? (
              <EmptyState
                title="Not checked yet"
                description="Tap Check Backend Health to verify API reachability."
              />
            ) : null}

            {probeState.status === 'loading' ? (
              <LoadingState message="Checking backend connectivity…" />
            ) : null}

            {probeState.status === 'success' ? (
              <View
                style={styles.successBox}
                accessibilityRole="summary"
                accessibilityLiveRegion="polite"
                testID="health-probe-success"
              >
                <Text style={styles.successTitle}>Backend Connected</Text>
                <Text style={styles.successBody}>
                  Service is live and ready to accept requests.
                </Text>
              </View>
            ) : null}

            {probeState.status === 'error' ? (
              <ErrorState
                title="Backend Unreachable"
                message="Couldn’t connect. Try again."
                onRetry={() => {
                  runProbe().catch(() => undefined);
                }}
              />
            ) : null}
          </View>
        </View>
      ) : null}
    </ScreenLayout>
  );
}

const styles = StyleSheet.create({
  brandHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  brandMark: {
    width: 32,
    height: 32,
    borderRadius: RADII.sm,
    borderCurve: 'continuous',
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandName: {
    ...TYPOGRAPHY.headline,
    color: COLORS.textPrimary,
    fontWeight: '700',
  },
  headingBlock: {
    gap: SPACING.xs,
  },
  title: {
    ...TYPOGRAPHY.display,
    color: COLORS.textPrimary,
  },
  subtitle: {
    ...TYPOGRAPHY.subhead,
    color: COLORS.textSecondary,
  },
  card: {
    backgroundColor: COLORS.surface,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: RADII.md,
    borderCurve: 'continuous',
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  sectionTitle: {
    ...TYPOGRAPHY.headline,
    fontSize: 16,
    color: COLORS.textPrimary,
  },
  metaRow: {
    ...TYPOGRAPHY.subhead,
    color: COLORS.textSecondary,
  },
  probeResult: {
    marginTop: SPACING.xs,
  },
  successBox: {
    backgroundColor: COLORS.successBg,
    borderColor: COLORS.successBorder,
    borderWidth: 1,
    borderRadius: RADII.md,
    borderCurve: 'continuous',
    padding: SPACING.md,
    gap: SPACING.xs,
  },
  successTitle: {
    ...TYPOGRAPHY.headline,
    fontSize: 15,
    color: COLORS.successText,
  },
  successBody: {
    ...TYPOGRAPHY.subhead,
    color: COLORS.textPrimary,
  },
});
