export interface FieldErrorDetail {
  field: string;
  message: string;
}

export interface ApiSuccessEnvelope<T = unknown> {
  success: true;
  message: string;
  data?: T;
}

export interface ApiErrorEnvelope {
  success: false;
  message: string;
  error: {
    code: string;
    details?: FieldErrorDetail[];
  };
  requestId: string;
}

export type ApiErrorKind =
  | 'http'
  | 'validation'
  | 'timeout'
  | 'cancelled'
  | 'network'
  | 'unknown';

export interface NormalizedApiError {
  ok: false;
  kind: ApiErrorKind;
  status: number | undefined;
  code: string;
  message: string;
  requestId: string | undefined;
  details: FieldErrorDetail[] | undefined;
}

export interface ApiClientSuccess<T> {
  ok: true;
  status: number;
  message: string;
  data: T;
  requestId: string | undefined;
}

export type ApiClientResult<T> = ApiClientSuccess<T> | NormalizedApiError;

export interface HealthLiveData {
  status: 'live';
  uptimeSeconds: number;
}

export interface HealthReadyData {
  status: 'ready';
}
