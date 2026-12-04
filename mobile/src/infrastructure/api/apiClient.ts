import axios, {
  AxiosError,
  type AxiosInstance,
  type AxiosRequestConfig,
  type AxiosResponse,
} from 'axios';
import { MOBILE_ENV, type MobileEnvConfig } from '../../shared/constants/env';
import type {
  ApiClientResult,
  ApiErrorEnvelope,
  ApiSuccessEnvelope,
  FieldErrorDetail,
  HealthLiveData,
  HealthReadyData,
  NormalizedApiError,
} from '../../shared/types/api';

export type UnauthorizedRefreshHandler = (
  failedAccessToken: string | undefined,
  signal?: AbortSignal,
) => Promise<string | null>;

export interface ApiClientOptions {
  env?: MobileEnvConfig;
  httpAdapter?: AxiosRequestConfig['adapter'];
  getAccessToken?: () => Promise<string | null> | string | null;
  onUnauthorized?: UnauthorizedRefreshHandler;
}

export interface ApiRequestOptions<TBody = unknown> {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  data?: TBody;
  params?: Record<string, string | number | boolean | undefined>;
  headers?: Record<string, string>;
  signal?: AbortSignal;
  timeoutMs?: number;
  requestId?: string;
  skipAuth?: boolean;
  retryOnUnauthorized?: boolean;
  retrySafeOn401?: boolean;
}

const IDEMPOTENT_METHODS = new Set(['GET', 'HEAD', 'OPTIONS', 'PUT', 'DELETE']);

function generateClientRequestId(): string {
  const timePart = Date.now().toString(36);
  const randPart = Math.random().toString(36).slice(2, 10).padEnd(8, '0');
  return `mob-${timePart}-${randPart}`;
}

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function extractHeaderRequestId(headers: unknown): string | undefined {
  if (!isObjectRecord(headers)) {
    return undefined;
  }
  const value = headers['x-request-id'] ?? headers['X-Request-Id'];
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

function isApiErrorEnvelope(payload: unknown): payload is ApiErrorEnvelope {
  if (!isObjectRecord(payload)) {
    return false;
  }
  return (
    payload.success === false &&
    typeof payload.message === 'string' &&
    isObjectRecord(payload.error) &&
    typeof payload.error.code === 'string'
  );
}

function isApiSuccessEnvelope<T>(
  payload: unknown,
): payload is ApiSuccessEnvelope<T> {
  if (!isObjectRecord(payload)) {
    return false;
  }
  return payload.success === true && typeof payload.message === 'string';
}

function normalizeFieldDetails(raw: unknown): FieldErrorDetail[] | undefined {
  if (!Array.isArray(raw)) {
    return undefined;
  }
  const valid = raw.filter(
    (item): item is FieldErrorDetail =>
      isObjectRecord(item) &&
      typeof item.field === 'string' &&
      typeof item.message === 'string',
  );
  return valid.length > 0 ? valid : undefined;
}

function normalizeError(
  err: unknown,
  fallbackRequestId: string,
): NormalizedApiError {
  if (axios.isCancel(err)) {
    return {
      ok: false,
      kind: 'cancelled',
      status: undefined,
      code: 'REQUEST_CANCELLED',
      message: 'Request was cancelled.',
      requestId: fallbackRequestId,
      details: undefined,
    };
  }

  if (err instanceof AxiosError) {
    if (err.code === 'ERR_CANCELED') {
      return {
        ok: false,
        kind: 'cancelled',
        status: undefined,
        code: 'REQUEST_CANCELLED',
        message: 'Request was cancelled.',
        requestId: fallbackRequestId,
        details: undefined,
      };
    }

    if (
      err.code === 'ECONNABORTED' ||
      err.code === 'ETIMEDOUT' ||
      /timeout/i.test(err.message)
    ) {
      return {
        ok: false,
        kind: 'timeout',
        status: undefined,
        code: 'REQUEST_TIMEOUT',
        message: 'The request timed out. Please try again.',
        requestId: fallbackRequestId,
        details: undefined,
      };
    }

    const response = err.response;
    if (response !== undefined) {
      const responseData: unknown = response.data;
      const headerRequestId =
        extractHeaderRequestId(response.headers) ?? fallbackRequestId;

      if (isApiErrorEnvelope(responseData)) {
        const details = normalizeFieldDetails(responseData.error.details);
        const isValidation =
          response.status === 400 &&
          (responseData.error.code === 'VALIDATION_ERROR' ||
            details !== undefined);

        return {
          ok: false,
          kind: isValidation ? 'validation' : 'http',
          status: response.status,
          code: responseData.error.code,
          message: responseData.message,
          requestId: responseData.requestId || headerRequestId,
          details,
        };
      }

      return {
        ok: false,
        kind: 'http',
        status: response.status,
        code: `HTTP_${response.status}`,
        message: `Server returned status ${response.status}.`,
        requestId: headerRequestId,
        details: undefined,
      };
    }

    return {
      ok: false,
      kind: 'network',
      status: undefined,
      code: 'NETWORK_ERROR',
      message:
        'Unable to reach the server. Check your connection and try again.',
      requestId: fallbackRequestId,
      details: undefined,
    };
  }

  return {
    ok: false,
    kind: 'unknown',
    status: undefined,
    code: 'UNEXPECTED_CLIENT_ERROR',
    message: 'An unexpected error occurred while processing the response.',
    requestId: fallbackRequestId,
    details: undefined,
  };
}

function normalizePath(path: string, stripV1Prefix: boolean): string {
  const withLeadingSlash = path.startsWith('/') ? path : `/${path}`;
  if (stripV1Prefix && withLeadingSlash.startsWith('/api/v1')) {
    const stripped = withLeadingSlash.slice('/api/v1'.length);
    return stripped.length > 0 ? stripped : '/';
  }
  return withLeadingSlash;
}

export class ApiClient {
  private readonly env: MobileEnvConfig;
  private readonly http: AxiosInstance;
  private getAccessToken: ApiClientOptions['getAccessToken'];
  private onUnauthorized: ApiClientOptions['onUnauthorized'];

  constructor(options: ApiClientOptions = {}) {
    this.env = options.env ?? MOBILE_ENV;
    this.getAccessToken = options.getAccessToken;
    this.onUnauthorized = options.onUnauthorized;
    this.http = axios.create({
      timeout: this.env.requestTimeoutMs,
      adapter: options.httpAdapter,
      headers: {
        Accept: 'application/json',
      },
    });
  }

  public setAuthHandlers(handlers: {
    getAccessToken?: ApiClientOptions['getAccessToken'];
    onUnauthorized?: ApiClientOptions['onUnauthorized'];
  }): void {
    this.getAccessToken = handlers.getAccessToken;
    this.onUnauthorized = handlers.onUnauthorized;
  }

  public getEnvConfig(): MobileEnvConfig {
    return this.env;
  }

  public async requestRoot<TResponse = unknown, TBody = unknown>(
    path: string,
    options: ApiRequestOptions<TBody> = {},
  ): Promise<ApiClientResult<TResponse>> {
    const normalizedPath = normalizePath(path, false);
    return this.execute<TResponse, TBody>(
      `${this.env.apiOrigin}${normalizedPath}`,
      { ...options, retryOnUnauthorized: false },
      false,
    );
  }

  public async requestV1<TResponse = unknown, TBody = unknown>(
    path: string,
    options: ApiRequestOptions<TBody> = {},
  ): Promise<ApiClientResult<TResponse>> {
    const normalizedPath = normalizePath(path, true);
    const suffix = normalizedPath === '/' ? '' : normalizedPath;
    return this.execute<TResponse, TBody>(
      `${this.env.apiV1BaseUrl}${suffix}`,
      options,
      false,
    );
  }

  public probeHealthLive(
    signal?: AbortSignal,
  ): Promise<ApiClientResult<HealthLiveData>> {
    return this.requestRoot<HealthLiveData>('/health/live', {
      method: 'GET',
      signal,
      skipAuth: true,
    });
  }

  public probeHealthReady(
    signal?: AbortSignal,
  ): Promise<ApiClientResult<HealthReadyData>> {
    return this.requestRoot<HealthReadyData>('/health/ready', {
      method: 'GET',
      signal,
      skipAuth: true,
    });
  }

  private async execute<TResponse, TBody>(
    url: string,
    options: ApiRequestOptions<TBody>,
    hasRetriedAfterRefresh: boolean,
  ): Promise<ApiClientResult<TResponse>> {
    const method = options.method ?? 'GET';
    const requestId = options.requestId ?? generateClientRequestId();
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'X-Request-Id': requestId,
      ...options.headers,
    };

    if (options.data !== undefined && headers['Content-Type'] === undefined) {
      headers['Content-Type'] = 'application/json';
    }

    let sentAccessToken: string | undefined;
    if (
      !options.skipAuth &&
      this.getAccessToken !== undefined &&
      headers.Authorization === undefined
    ) {
      const token = await this.getAccessToken();
      if (token !== null && token.length > 0) {
        sentAccessToken = token;
        headers.Authorization = `Bearer ${token}`;
      }
    } else if (typeof headers.Authorization === 'string') {
      sentAccessToken = headers.Authorization.replace(/^Bearer\s+/i, '').trim();
    }

    try {
      const response: AxiosResponse<unknown> = await this.http.request({
        url,
        method,
        data: options.data,
        params: options.params,
        headers,
        signal: options.signal,
        timeout: options.timeoutMs ?? this.env.requestTimeoutMs,
      });

      const resolvedRequestId =
        extractHeaderRequestId(response.headers) ?? requestId;

      if (response.status === 204) {
        return {
          ok: true,
          status: 204,
          message: 'No content',
          data: undefined as unknown as TResponse,
          requestId: resolvedRequestId,
        };
      }

      if (isApiSuccessEnvelope<TResponse>(response.data)) {
        return {
          ok: true,
          status: response.status,
          message: response.data.message,
          data: response.data.data as TResponse,
          requestId: resolvedRequestId,
        };
      }

      return {
        ok: false,
        kind: 'unknown',
        status: response.status,
        code: 'INVALID_RESPONSE_ENVELOPE',
        message: 'Server response did not match the expected API contract.',
        requestId: resolvedRequestId,
        details: undefined,
      };
    } catch (err) {
      const normalized = normalizeError(err, requestId);

      const canAttemptRefresh =
        !hasRetriedAfterRefresh &&
        !options.skipAuth &&
        (options.retryOnUnauthorized ?? true) &&
        (IDEMPOTENT_METHODS.has(method) || options.retrySafeOn401 === true) &&
        normalized.status === 401 &&
        this.onUnauthorized !== undefined &&
        !options.signal?.aborted;

      if (canAttemptRefresh && this.onUnauthorized !== undefined) {
        const refreshedAccessToken = await this.onUnauthorized(
          sentAccessToken,
          options.signal,
        );
        if (options.signal?.aborted) {
          return {
            ok: false,
            kind: 'cancelled',
            status: undefined,
            code: 'REQUEST_CANCELLED',
            message: 'Request was cancelled.',
            requestId,
            details: undefined,
          };
        }
        if (refreshedAccessToken !== null && refreshedAccessToken.length > 0) {
          const nextHeaders = { ...(options.headers ?? {}) };
          nextHeaders.Authorization = `Bearer ${refreshedAccessToken}`;
          return this.execute<TResponse, TBody>(
            url,
            {
              ...options,
              headers: nextHeaders,
            },
            true,
          );
        }
      }

      return normalized;
    }
  }
}

export const apiClient = new ApiClient();
