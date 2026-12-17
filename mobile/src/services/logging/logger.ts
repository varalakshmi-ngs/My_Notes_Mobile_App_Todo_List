export type LogLevel = 'debug' | 'info' | 'warn' | 'error' | 'fatal';

export interface StructuredLogFields {
  event: string;
  requestId?: string;
  operationId?: string;
  userRef?: string;
  deviceRef?: string;
  errorCode?: string;
  durationMs?: number;
  status?: string;
  [key: string]: unknown;
}

const REDACTED = '[REDACTED]';
const SENSITIVE_KEYS = new Set([
  'password',
  'confirmpassword',
  'newpassword',
  'accesstoken',
  'refreshtoken',
  'recoverytoken',
  'resettoken',
  'token',
  'authorization',
  'encryptionkey',
  'keyhex',
  'secret',
  'description',
  'pushtoken',
  'fcmtoken',
  'apnstoken',
  'connectionstring',
]);

const BEARER_PATTERN = /(Bearer\s+)[A-Za-z0-9\-._~+/]+=*/gi;

function sanitizeValue(value: unknown, depth = 0): unknown {
  if (depth > 4) {
    return '[TRUNCATED]';
  }
  if (typeof value === 'string') {
    return value.replace(BEARER_PATTERN, `$1${REDACTED}`);
  }
  if (value instanceof Error) {
    const out: Record<string, unknown> = {
      name: value.name,
      message: value.message.replace(BEARER_PATTERN, `$1${REDACTED}`),
    };
    const cause = (value as { cause?: unknown }).cause;
    if (cause !== undefined) {
      out.cause = sanitizeValue(cause, depth + 1);
    }
    return out;
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeValue(item, depth + 1));
  }
  if (typeof value === 'object' && value !== null) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEYS.has(k.toLowerCase())) {
        out[k] = REDACTED;
      } else {
        out[k] = sanitizeValue(v, depth + 1);
      }
    }
    return out;
  }
  return value;
}

function shouldEmit(level: LogLevel): boolean {
  const isDev = typeof __DEV__ !== 'undefined' ? __DEV__ : false;
  if (!isDev && level === 'debug') {
    return false;
  }
  return true;
}

function emit(level: LogLevel, fields: StructuredLogFields): void {
  if (!shouldEmit(level)) {
    return;
  }
  const entry = {
    timestamp: new Date().toISOString(),
    level,
    service: 'nuhvin-todo-mobile',
    ...(sanitizeValue(fields) as Record<string, unknown>),
  };

  const serialized = JSON.stringify(entry);
  if (level === 'error' || level === 'fatal') {
    console.error(serialized);
  } else if (level === 'warn') {
    console.warn(serialized);
  } else {
    console.log(serialized);
  }
}

export const appLogger = {
  debug(fields: StructuredLogFields): void {
    emit('debug', fields);
  },
  info(fields: StructuredLogFields): void {
    emit('info', fields);
  },
  warn(fields: StructuredLogFields): void {
    emit('warn', fields);
  },
  error(fields: StructuredLogFields): void {
    emit('error', fields);
  },
  fatal(fields: StructuredLogFields): void {
    emit('fatal', fields);
  },
};
