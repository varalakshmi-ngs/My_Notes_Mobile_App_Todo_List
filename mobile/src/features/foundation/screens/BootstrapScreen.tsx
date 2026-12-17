import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useAuth } from '../../auth/hooks/useAuth';
import { AuthBrandHeader } from '../../auth/components/AuthBrandHeader';
import { BrandLogo } from '../../../shared/components/BrandLogo';
import { Card } from '../../../shared/components/Card';
import { EmptyState } from '../../../shared/components/EmptyState';
import { ErrorState } from '../../../shared/components/ErrorState';
import { GradientHeroBackground } from '../../../shared/components/GradientHeroBackground';
import { LoadingState } from '../../../shared/components/LoadingState';
import { PrimaryButton } from '../../../shared/components/PrimaryButton';
import { ScreenLayout } from '../../../shared/components/ScreenLayout';
import {
  RADII,
  SPACING,
  useAppTheme,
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
  const { colors, typography } = useAppTheme();
  const envConfig = client.getEnvConfig();
  const { state: probeState, runProbe } = useBackendHealthProbe(client);

  if (mode === 'bootstrap') {
    return (
      <GradientHeroBackground
        animateBlobs
        style={styles.splashRoot}
      >
        <View
          testID="bootstrap-screen"
          style={styles.splashCenter}
        >
          <BrandLogo size={72} showWordmark wordmarkTone="light" />
          {status === 'bootstrapping' ? (
            <View testID="bootstrap-loading" style={styles.splashStatus}>
              <Text style={[typography.subhead, styles.splashSubtitle]}>
                Restoring your workspace…
              </Text>
            </View>
          ) : null}
          {status === 'bootstrap_error' ? (
            <Card style={styles.splashErrorCard}>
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
        </View>
      </GradientHeroBackground>
    );
  }

  return (
    <ScreenLayout
      variant="auth"
      testID="dev-health-screen"
    >
      <AuthBrandHeader
        title="Diagnostics"
        subtitle="Development backend connectivity check."
      />

      {mode === 'devHealth' && enableHealthProbe ? (
        <Card padding="md">
          <Text style={[typography.headline, { color: colors.textPrimary }]}>
            Development Connectivity
          </Text>
          <Text style={[typography.subhead, { color: colors.textSecondary }]}>
            Environment: {envConfig.appEnv}
          </Text>
          <Text style={[typography.subhead, { color: colors.textSecondary }]}>
            API Origin: {envConfig.apiOrigin}
          </Text>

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
                style={[
                  styles.successBox,
                  {
                    backgroundColor: colors.successBg,
                    borderColor: colors.successBorder,
                  },
                ]}
                accessibilityRole="summary"
                accessibilityLiveRegion="polite"
                testID="health-probe-success"
              >
                <Text
                  style={[
                    typography.label,
                    { color: colors.successText, fontWeight: '700' },
                  ]}
                >
                  Backend Connected
                </Text>
                <Text style={[typography.subhead, { color: colors.textPrimary }]}>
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
        </Card>
      ) : null}
    </ScreenLayout>
  );
}

const styles = StyleSheet.create({
  splashRoot: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: SPACING.lg,
  },
  splashCenter: {
    width: '100%',
    maxWidth: 420,
    alignItems: 'center',
    gap: SPACING.lg,
  },
  splashStatus: {
    alignItems: 'center',
  },
  splashSubtitle: {
    color: 'rgba(255, 255, 255, 0.85)',
  },
  splashErrorCard: {
    width: '100%',
  },
  probeResult: {
    marginTop: SPACING.xs,
  },
  successBox: {
    borderWidth: 1,
    borderRadius: RADII.md,
    borderCurve: 'continuous',
    padding: SPACING.md,
    gap: SPACING.xs,
  },
});
