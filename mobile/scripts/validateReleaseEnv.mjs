const ORIGIN_PATTERN =
  /^(https?):\/\/([A-Za-z0-9.-]+|\[[0-9a-fA-F:]+\])(:\d{1,5})?(\/.*)?$/;
const PLACEHOLDER_HOST_PATTERN = /\.(example|invalid|local)$/i;

function validateDistributionEnv(env = process.env) {
  const appEnv = env.NUHVIN_APP_ENV?.trim();
  if (appEnv !== 'staging' && appEnv !== 'production') {
    throw new Error(
      `NUHVIN_APP_ENV must be "staging" or "production" for signed distribution builds (got "${appEnv ?? ''}").`,
    );
  }

  const rawUrl = env.NUHVIN_API_BASE_URL?.trim();
  if (!rawUrl) {
    throw new Error(
      `NUHVIN_API_BASE_URL is required for ${appEnv} distribution builds and cannot fall back to placeholder defaults.`,
    );
  }

  const match = ORIGIN_PATTERN.exec(rawUrl);
  if (match === null) {
    throw new Error(`Invalid NUHVIN_API_BASE_URL: "${rawUrl}"`);
  }

  const scheme = match[1];
  const host = match[2] ?? '';
  const port = match[3] ?? '';
  const path = match[4] ?? '';

  if (scheme !== 'https') {
    throw new Error(
      `HTTPS is required for ${appEnv} distribution builds (got "${rawUrl}").`,
    );
  }

  if (
    path !== '' &&
    path !== '/' &&
    path !== '/api/v1' &&
    path !== '/api/v1/'
  ) {
    throw new Error(
      `NUHVIN_API_BASE_URL must be an origin or /api/v1 base without extra path segments: "${rawUrl}"`,
    );
  }

  if (
    PLACEHOLDER_HOST_PATTERN.test(host) ||
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '10.0.2.2'
  ) {
    throw new Error(
      `Distribution build (${appEnv}) cannot ship with placeholder or loopback origin "${scheme}://${host}${port}".`,
    );
  }

  return {
    appEnv,
    apiOrigin: `${scheme}://${host}${port}`,
  };
}

try {
  const validated = validateDistributionEnv();
  process.stdout.write(`${JSON.stringify({ ok: true, ...validated })}\n`);
} catch (err) {
  process.stderr.write(
    `[release-env-error] ${err instanceof Error ? err.message : String(err)}\n`,
  );
  process.exit(1);
}
