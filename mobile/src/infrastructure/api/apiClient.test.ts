import {
  AxiosError,
  AxiosHeaders,
  type AxiosAdapter,
  type InternalAxiosRequestConfig,
} from 'axios';
import { resolveMobileEnvConfig } from '../../shared/constants/env';
import { ApiClient } from './apiClient';

function createConfig(
  overrides: Partial<InternalAxiosRequestConfig> = {},
): InternalAxiosRequestConfig {
  return {
    headers: new AxiosHeaders(),
    ...overrides,
  } as InternalAxiosRequestConfig;
}

describe('ApiClient', () => {
  const testEnv = resolveMobileEnvConfig({
    appEnv: 'development',
    isDev: true,
    apiBaseUrl: 'http://localhost:5000',
  });

  it('routes /health/* to root origin and /api/v1/* with single /api/v1 prefix', async () => {
    const requestedUrls: string[] = [];
    const requestedHeaders: Record<string, unknown>[] = [];

    const adapter: AxiosAdapter = async config => {
      requestedUrls.push(config.url ?? '');
      requestedHeaders.push({ ...(config.headers ?? {}) });
      return {
        status: 200,
        statusText: 'OK',
        headers: { 'x-request-id': 'srv-req-1234' },
        config,
        data: {
          success: true,
          message: 'Service is live',
          data: { status: 'live', uptimeSeconds: 10 },
        },
      };
    };

    const client = new ApiClient({
      env: testEnv,
      httpAdapter: adapter,
      getAccessToken: () => 'test-phase2-hook-token',
    });

    const healthRes = await client.probeHealthLive();
    expect(healthRes.ok).toBe(true);
    if (healthRes.ok) {
      expect(healthRes.data.status).toBe('live');
      expect(healthRes.requestId).toBe('srv-req-1234');
    }

    const v1Res = await client.requestV1('/api/v1/tasks');
    expect(v1Res.ok).toBe(true);

    expect(requestedUrls).toEqual([
      'http://localhost:5000/health/live',
      'http://localhost:5000/api/v1/tasks',
    ]);
    expect(requestedHeaders[1]?.Authorization).toBe(
      'Bearer test-phase2-hook-token',
    );
  });

  it('returns safely on 204 No Content', async () => {
    const adapter: AxiosAdapter = async config => ({
      status: 204,
      statusText: 'No Content',
      headers: { 'x-request-id': 'req-204-ok' },
      config,
      data: '',
    });

    const client = new ApiClient({ env: testEnv, httpAdapter: adapter });
    const res = await client.requestV1<void>('/items/1', { method: 'DELETE' });

    expect(res).toEqual({
      ok: true,
      status: 204,
      message: 'No content',
      data: undefined,
      requestId: 'req-204-ok',
    });
  });

  it('normalizes HTTP, validation, network, timeout, and cancellation errors', async () => {
    // 1. Validation 400
    const validationAdapter: AxiosAdapter = async config => {
      throw new AxiosError(
        'Bad Request',
        'ERR_BAD_REQUEST',
        config,
        undefined,
        {
          status: 400,
          statusText: 'Bad Request',
          headers: {},
          config: createConfig(),
          data: {
            success: false,
            message: 'Request validation failed',
            error: {
              code: 'VALIDATION_ERROR',
              details: [{ field: 'body.title', message: 'Required' }],
            },
            requestId: 'req-val-400',
          },
        },
      );
    };
    const valRes = await new ApiClient({
      env: testEnv,
      httpAdapter: validationAdapter,
    }).requestV1('/tasks');
    expect(valRes).toEqual({
      ok: false,
      kind: 'validation',
      status: 400,
      code: 'VALIDATION_ERROR',
      message: 'Request validation failed',
      requestId: 'req-val-400',
      details: [{ field: 'body.title', message: 'Required' }],
    });

    // 2. Service unavailable 503
    const unavailableAdapter: AxiosAdapter = async config => {
      throw new AxiosError(
        'Service Unavailable',
        'ERR_BAD_RESPONSE',
        config,
        undefined,
        {
          status: 503,
          statusText: 'Service Unavailable',
          headers: {},
          config: createConfig(),
          data: {
            success: false,
            message: 'Service is not ready',
            error: { code: 'SERVICE_UNAVAILABLE' },
            requestId: 'req-503-unready',
          },
        },
      );
    };
    const http503 = await new ApiClient({
      env: testEnv,
      httpAdapter: unavailableAdapter,
    }).probeHealthReady();
    expect(http503.ok).toBe(false);
    if (!http503.ok) {
      expect(http503.kind).toBe('http');
      expect(http503.status).toBe(503);
      expect(http503.code).toBe('SERVICE_UNAVAILABLE');
      expect(http503.requestId).toBe('req-503-unready');
    }

    // 3. Network error
    const networkAdapter: AxiosAdapter = async config => {
      throw new AxiosError('Network Error', 'ERR_NETWORK', config);
    };
    const netRes = await new ApiClient({
      env: testEnv,
      httpAdapter: networkAdapter,
    }).probeHealthLive();
    expect(netRes.ok).toBe(false);
    if (!netRes.ok) {
      expect(netRes.kind).toBe('network');
      expect(netRes.code).toBe('NETWORK_ERROR');
    }

    // 4. Timeout error
    const timeoutAdapter: AxiosAdapter = async config => {
      throw new AxiosError(
        'timeout of 8000ms exceeded',
        'ECONNABORTED',
        config,
      );
    };
    const timeoutRes = await new ApiClient({
      env: testEnv,
      httpAdapter: timeoutAdapter,
    }).probeHealthLive();
    expect(timeoutRes.ok).toBe(false);
    if (!timeoutRes.ok) {
      expect(timeoutRes.kind).toBe('timeout');
      expect(timeoutRes.code).toBe('REQUEST_TIMEOUT');
    }

    // 5. Cancellation via AbortController
    const cancelAdapter: AxiosAdapter = async config => {
      throw new AxiosError('canceled', 'ERR_CANCELED', config);
    };
    const controller = new AbortController();
    controller.abort();
    const cancelRes = await new ApiClient({
      env: testEnv,
      httpAdapter: cancelAdapter,
    }).probeHealthLive(controller.signal);
    expect(cancelRes.ok).toBe(false);
    if (!cancelRes.ok) {
      expect(cancelRes.kind).toBe('cancelled');
      expect(cancelRes.code).toBe('REQUEST_CANCELLED');
    }
  });
});
