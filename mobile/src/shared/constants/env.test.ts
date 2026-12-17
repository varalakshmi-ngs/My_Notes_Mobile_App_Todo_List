import {
  assertApprovedDistributionEnvConfig,
  resolveMobileEnvConfig,
} from './env';

describe('mobile env configuration', () => {
  it('uses platform-specific loopback defaults in development', () => {
    const androidDev = resolveMobileEnvConfig({
      appEnv: 'development',
      isDev: true,
      platformOs: 'android',
    });
    expect(androidDev.apiOrigin).toBe('http://10.0.2.2:5000');
    expect(androidDev.apiV1BaseUrl).toBe('http://10.0.2.2:5000/api/v1');
    expect(androidDev.allowCleartext).toBe(true);

    const iosDev = resolveMobileEnvConfig({
      appEnv: 'development',
      isDev: true,
      platformOs: 'ios',
    });
    expect(iosDev.apiOrigin).toBe('http://localhost:5000');
    expect(iosDev.apiV1BaseUrl).toBe('http://localhost:5000/api/v1');
  });

  it('normalizes /api/v1 suffix without duplicating it', () => {
    const cfg = resolveMobileEnvConfig({
      appEnv: 'staging',
      isDev: false,
      apiBaseUrl: 'https://staging-api.todo.nuhvin.example/api/v1/',
    });
    expect(cfg.apiOrigin).toBe('https://staging-api.todo.nuhvin.example');
    expect(cfg.apiV1BaseUrl).toBe(
      'https://staging-api.todo.nuhvin.example/api/v1',
    );
    expect(cfg.allowCleartext).toBe(false);
  });

  it('requires HTTPS in staging and production builds', () => {
    expect(() =>
      resolveMobileEnvConfig({
        appEnv: 'staging',
        isDev: false,
        apiBaseUrl: 'http://staging-api.todo.nuhvin.example',
      }),
    ).toThrow(/HTTPS is required/);

    expect(() =>
      resolveMobileEnvConfig({
        appEnv: 'production',
        isDev: false,
        apiBaseUrl: 'http://api.todo.nuhvin.example',
      }),
    ).toThrow(/HTTPS is required/);
  });

  it('rejects malformed URLs and extra path segments', () => {
    expect(() =>
      resolveMobileEnvConfig({
        appEnv: 'production',
        isDev: false,
        apiBaseUrl: 'not-a-url',
      }),
    ).toThrow(/Invalid API base URL/);

    expect(() =>
      resolveMobileEnvConfig({
        appEnv: 'production',
        isDev: false,
        apiBaseUrl: 'https://api.todo.nuhvin.example/unexpected/path',
      }),
    ).toThrow(/extra path segments/);
  });

  it('rejects placeholder .example origins for approved distribution builds', () => {
    const placeholderProd = resolveMobileEnvConfig({
      appEnv: 'production',
      isDev: false,
    });
    expect(() => assertApprovedDistributionEnvConfig(placeholderProd)).toThrow(
      /placeholder origin/,
    );

    const approvedStaging = resolveMobileEnvConfig({
      appEnv: 'staging',
      isDev: false,
      apiBaseUrl: 'https://staging-api.nuhvin.com',
    });
    expect(() =>
      assertApprovedDistributionEnvConfig(approvedStaging),
    ).not.toThrow();
  });
});
