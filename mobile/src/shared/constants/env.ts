import { Platform } from 'react-native';

declare const process: { env: Record<string, string | undefined> };

export type MobileAppEnvironment = 'development' | 'staging' | 'production';

export interface MobileEnvConfig {
  appEnv: MobileAppEnvironment;
  apiOrigin: string;
  apiV1BaseUrl: string;
  requestTimeoutMs: number;
  allowCleartext: boolean;
}

export interface ResolveMobileEnvOptions {
  appEnv?: MobileAppEnvironment;
  apiBaseUrl?: string;
  platformOs?: string;
  isDev?: boolean;
  requestTimeoutMs?: number;
}

const DEFAULT_STAGING_ORIGIN = 'https://staging-api.todo.nuhvin.example';
const DEFAULT_PRODUCTION_ORIGIN = 'https://api.todo.nuhvin.example';
const DEFAULT_TIMEOUT_MS = 8000;
const PLACEHOLDER_HOST_PATTERN = /\.(example|invalid|local)$/i;

const ORIGIN_PATTERN =
  /^(https?):\/\/([A-Za-z0-9.-]+|\[[0-9a-fA-F:]+\])(:\d{1,5})?(\/.*)?$/;

function parseBuildTimeAppEnv(
  raw: string | undefined,
): MobileAppEnvironment | undefined {
  if (raw === 'development' || raw === 'staging' || raw === 'production') {
    return raw;
  }
  return undefined;
}

export function isPlaceholderOrigin(origin: string): boolean {
  const match = ORIGIN_PATTERN.exec(origin.trim());
  if (match === null) {
    return true;
  }
  const host = match[2] ?? '';
  return (
    PLACEHOLDER_HOST_PATTERN.test(host) ||
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '10.0.2.2'
  );
}

export function assertApprovedDistributionEnvConfig(
  config: MobileEnvConfig,
): void {
  if (config.appEnv === 'development') {
    return;
  }
  if (!config.apiOrigin.startsWith('https://') || config.allowCleartext) {
    throw new Error(
      `Distribution build (${config.appEnv}) must use HTTPS without cleartext traffic.`,
    );
  }
  if (isPlaceholderOrigin(config.apiOrigin)) {
    throw new Error(
      `Distribution build (${config.appEnv}) cannot ship with placeholder origin "${config.apiOrigin}". Configure NUHVIN_API_BASE_URL with the approved HTTPS API origin.`,
    );
  }
}

export function getDefaultDevApiOrigin(
  platformOs: string = Platform.OS,
): string {
  // Android emulator maps host loopback 127.0.0.1 to 10.0.2.2; iOS simulator shares host localhost.
  return platformOs === 'android'
    ? 'http://10.0.2.2:5000'
    : 'http://localhost:5000';
}

export function normalizeApiOrigin(rawUrl: string): {
  scheme: 'http' | 'https';
  origin: string;
} {
  const trimmed = rawUrl.trim();
  const match = ORIGIN_PATTERN.exec(trimmed);
  if (match === null) {
    throw new Error(`Invalid API base URL: "${rawUrl}"`);
  }

  const scheme = match[1] as 'http' | 'https';
  const host = match[2];
  const port = match[3] ?? '';
  const path = match[4] ?? '';

  if (
    path !== '' &&
    path !== '/' &&
    path !== '/api/v1' &&
    path !== '/api/v1/'
  ) {
    throw new Error(
      `API base URL must be an origin or /api/v1 base without extra path segments: "${rawUrl}"`,
    );
  }

  return {
    scheme,
    origin: `${scheme}://${host}${port}`,
  };
}

export function resolveMobileEnvConfig(
  options: ResolveMobileEnvOptions = {},
): MobileEnvConfig {
  const isDev =
    options.isDev ?? (typeof __DEV__ !== 'undefined' ? __DEV__ : false);
  let rawBuildAppEnv: string | undefined;
  let rawBuildApiBaseUrl: string | undefined;
  // Metro's inlineNuhvinBuildEnvPlugin replaces exact `process.env.NUHVIN_*`
  // MemberExpressions at bundle time; direct access inside try/catch ensures
  // both Jest runtime evaluation and Hermes build-time inlining work reliably.
  try {
    rawBuildAppEnv = process.env.NUHVIN_APP_ENV;
  } catch {
    rawBuildAppEnv = undefined;
  }
  try {
    rawBuildApiBaseUrl = process.env.NUHVIN_API_BASE_URL;
  } catch {
    rawBuildApiBaseUrl = undefined;
  }
  const trimmedAppEnv = rawBuildAppEnv?.trim();
  const trimmedApiBaseUrl = rawBuildApiBaseUrl?.trim();
  const envOverrideAppEnv = parseBuildTimeAppEnv(
    trimmedAppEnv && trimmedAppEnv.length > 0 ? trimmedAppEnv : undefined,
  );
  const envOverrideApiBaseUrl =
    trimmedApiBaseUrl && trimmedApiBaseUrl.length > 0
      ? trimmedApiBaseUrl
      : undefined;
  const appEnv: MobileAppEnvironment =
    options.appEnv ??
    envOverrideAppEnv ??
    (isDev ? 'development' : 'production');
  const platformOs = options.platformOs ?? Platform.OS;

  const defaultOrigin =
    appEnv === 'development'
      ? getDefaultDevApiOrigin(platformOs)
      : appEnv === 'staging'
      ? DEFAULT_STAGING_ORIGIN
      : DEFAULT_PRODUCTION_ORIGIN;

  const candidateUrl =
    options.apiBaseUrl ?? envOverrideApiBaseUrl ?? defaultOrigin;
  const { scheme, origin } = normalizeApiOrigin(candidateUrl);

  const allowCleartext = appEnv === 'development' && isDev;
  if (!allowCleartext && scheme !== 'https') {
    throw new Error(
      `HTTPS is required for ${appEnv} builds; cleartext HTTP is restricted to development.`,
    );
  }

  const timeoutMs = options.requestTimeoutMs ?? DEFAULT_TIMEOUT_MS;
  if (!Number.isFinite(timeoutMs) || timeoutMs < 500 || timeoutMs > 60_000) {
    throw new Error(
      `requestTimeoutMs must be between 500 and 60000 ms (got ${timeoutMs})`,
    );
  }

  return {
    appEnv,
    apiOrigin: origin,
    apiV1BaseUrl: `${origin}/api/v1`,
    requestTimeoutMs: timeoutMs,
    allowCleartext,
  };
}

export const MOBILE_ENV: MobileEnvConfig = resolveMobileEnvConfig();
