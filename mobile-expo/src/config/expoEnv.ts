import Constants from 'expo-constants';
import { Platform } from 'react-native';
import {
  resolveMobileEnvConfig,
  type MobileEnvConfig,
} from '../../../mobile/src/shared/constants/env';

declare const process: { env?: Record<string, string | undefined> } | undefined;

function extractLanHostFromExpoConstants(): string | undefined {
  const hostUri =
    Constants.expoConfig?.hostUri ??
    (Constants as { manifest2?: { extra?: { expoClient?: { hostUri?: string } } } })
      .manifest2?.extra?.expoClient?.hostUri;
  if (typeof hostUri !== 'string' || hostUri.trim().length === 0) {
    return undefined;
  }
  const host = hostUri.split(':')[0]?.trim();
  if (!host || host.length === 0) {
    return undefined;
  }
  return host;
}

/**
 * Resolves development API origin for Expo Go:
 * 1. Explicit EXPO_PUBLIC_API_BASE_URL (recommended: http://<laptop-lan-ip>:5000 or https://<approved-demo-host>)
 * 2. Auto-detected Metro LAN host from Expo Constants (http://<lan-host>:5000)
 * 3. Platform loopback default (10.0.2.2:5000 on Android emulator, localhost:5000 on iOS simulator)
 *
 * ApiClient.requestV1 automatically appends /api/v1 to the normalized origin.
 */
export function resolveExpoDemoEnv(): MobileEnvConfig {
  const configuredUrl =
    typeof process !== 'undefined' && process.env !== undefined
      ? process.env.EXPO_PUBLIC_API_BASE_URL?.trim()
      : undefined;

  if (configuredUrl && configuredUrl.length > 0) {
    return resolveMobileEnvConfig({
      appEnv: 'development',
      isDev: true,
      apiBaseUrl: configuredUrl,
      platformOs: Platform.OS,
    });
  }

  const lanHost = extractLanHostFromExpoConstants();
  const fallbackOrigin =
    lanHost !== undefined ? `http://${lanHost}:5000` : undefined;

  return resolveMobileEnvConfig({
    appEnv: 'development',
    isDev: true,
    apiBaseUrl: fallbackOrigin,
    platformOs: Platform.OS,
  });
}
