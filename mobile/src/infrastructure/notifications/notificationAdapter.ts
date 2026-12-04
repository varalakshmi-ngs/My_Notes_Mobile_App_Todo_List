import { NativeEventEmitter, NativeModules } from 'react-native';

export type NotificationPermissionStatus = 'granted' | 'denied' | 'blocked';

export interface NotificationPreferences {
  remindersEnabled: boolean;
  hideContentOnLockScreen: boolean;
  preferredTimezone: string | null;
  lastKnownTimezone: string | null;
}

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  remindersEnabled: true,
  // Privacy default per Mobile PDF §9: mask task title on lock screen unless explicitly enabled
  hideContentOnLockScreen: true,
  preferredTimezone: null,
  lastKnownTimezone: null,
};

export interface LocalScheduleRequest {
  id: string;
  triggerAtMs: number;
  title: string;
  body: string;
  taskId: string;
  reminderId: string;
}

export interface NotificationTapPayload {
  type: 'task_reminder';
  taskId: string | null;
  reminderId: string;
  occurrenceKey?: string;
}

export interface NotificationAdapter {
  getPermissionStatus(): Promise<NotificationPermissionStatus>;
  requestPermission(): Promise<NotificationPermissionStatus>;
  scheduleNotification(request: LocalScheduleRequest): Promise<void>;
  cancelNotification(id: string): Promise<void>;
  cancelAllNotifications(): Promise<void>;
  getInitialNotification(): Promise<NotificationTapPayload | null>;
  addTapListener(
    listener: (payload: NotificationTapPayload) => void,
  ): () => void;
  getPreferences(userId?: string): Promise<NotificationPreferences>;
  setPreferences(
    prefs: NotificationPreferences,
    userId?: string,
  ): Promise<void>;
}

const OBJECT_ID_PATTERN = /^[0-9a-fA-F]{24}$/;

export function parseAndValidateTapPayload(
  raw: unknown,
): NotificationTapPayload | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return null;
  }
  const record = raw as Record<string, unknown>;
  if (record.type !== 'task_reminder') {
    return null;
  }
  if (
    typeof record.reminderId !== 'string' ||
    !OBJECT_ID_PATTERN.test(record.reminderId)
  ) {
    return null;
  }

  let validatedTaskId: string | null = null;
  if (record.taskId !== undefined && record.taskId !== null) {
    if (typeof record.taskId !== 'string') {
      return null;
    }
    if (record.taskId.length > 0) {
      if (!OBJECT_ID_PATTERN.test(record.taskId)) {
        return null;
      }
      validatedTaskId = record.taskId;
    }
  }

  return {
    type: 'task_reminder',
    taskId: validatedTaskId,
    reminderId: record.reminderId,
    ...(typeof record.occurrenceKey === 'string' &&
    record.occurrenceKey.length > 0
      ? { occurrenceKey: record.occurrenceKey }
      : {}),
  };
}

interface NativeBridgeInterface {
  getPermissionStatus(): Promise<NotificationPermissionStatus>;
  requestPermission(): Promise<NotificationPermissionStatus>;
  scheduleNotification(options: LocalScheduleRequest): Promise<void>;
  cancelNotification(id: string): Promise<void>;
  cancelAllNotifications(): Promise<void>;
  getInitialNotification(): Promise<unknown>;
  getPreferences(): Promise<string | null>;
  setPreferences(json: string): Promise<void>;
  addListener?(eventName: string): void;
  removeListeners?(count: number): void;
}

function getNativeBridge(): NativeBridgeInterface | null {
  const mod = NativeModules.NuhvinNotificationBridge as
    | NativeBridgeInterface
    | undefined;
  return mod ?? null;
}

function sanitizePreferences(
  candidate: Partial<NotificationPreferences> | undefined,
): NotificationPreferences {
  if (candidate === undefined) {
    return { ...DEFAULT_NOTIFICATION_PREFERENCES };
  }
  return {
    remindersEnabled:
      typeof candidate.remindersEnabled === 'boolean'
        ? candidate.remindersEnabled
        : DEFAULT_NOTIFICATION_PREFERENCES.remindersEnabled,
    hideContentOnLockScreen:
      typeof candidate.hideContentOnLockScreen === 'boolean'
        ? candidate.hideContentOnLockScreen
        : DEFAULT_NOTIFICATION_PREFERENCES.hideContentOnLockScreen,
    preferredTimezone:
      typeof candidate.preferredTimezone === 'string' &&
      candidate.preferredTimezone.length > 0
        ? candidate.preferredTimezone
        : null,
    lastKnownTimezone:
      typeof candidate.lastKnownTimezone === 'string' &&
      candidate.lastKnownTimezone.length > 0
        ? candidate.lastKnownTimezone
        : null,
  };
}

interface StoredPreferencesEnvelope {
  v: 2;
  byUser: Record<string, NotificationPreferences>;
}

const ANONYMOUS_PREFS_BUCKET = '__default__';

function resolveUserBucket(userId?: string): string {
  const trimmed = userId?.trim() ?? '';
  return trimmed.length > 0 ? trimmed : ANONYMOUS_PREFS_BUCKET;
}

function parsePreferencesEnvelope(
  raw: string | null,
): StoredPreferencesEnvelope {
  if (raw === null || raw.trim().length === 0) {
    return { v: 2, byUser: {} };
  }
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (
      typeof parsed !== 'object' ||
      parsed === null ||
      Array.isArray(parsed)
    ) {
      return { v: 2, byUser: {} };
    }
    const record = parsed as Record<string, unknown>;
    if (
      record.v === 2 &&
      typeof record.byUser === 'object' &&
      record.byUser !== null &&
      !Array.isArray(record.byUser)
    ) {
      const sanitized: Record<string, NotificationPreferences> = {};
      for (const [key, val] of Object.entries(
        record.byUser as Record<string, unknown>,
      )) {
        if (typeof val === 'object' && val !== null && !Array.isArray(val)) {
          sanitized[key] = sanitizePreferences(
            val as Partial<NotificationPreferences>,
          );
        }
      }
      return { v: 2, byUser: sanitized };
    }
    // Legacy un-scoped preferences stay strictly in the anonymous bucket so
    // authenticated users never inherit another user's lock-screen or timezone prefs.
    return {
      v: 2,
      byUser: {
        [ANONYMOUS_PREFS_BUCKET]: sanitizePreferences(
          record as Partial<NotificationPreferences>,
        ),
      },
    };
  } catch {
    return { v: 2, byUser: {} };
  }
}

export class NativeNotificationAdapter implements NotificationAdapter {
  private memoryFallbackByUser: Record<string, NotificationPreferences> = {};

  async getPermissionStatus(): Promise<NotificationPermissionStatus> {
    const bridge = getNativeBridge();
    if (bridge === null) {
      return 'denied';
    }
    return bridge.getPermissionStatus();
  }

  async requestPermission(): Promise<NotificationPermissionStatus> {
    const bridge = getNativeBridge();
    if (bridge === null) {
      return 'denied';
    }
    return bridge.requestPermission();
  }

  async scheduleNotification(request: LocalScheduleRequest): Promise<void> {
    const bridge = getNativeBridge();
    if (bridge === null) {
      return;
    }
    await bridge.scheduleNotification(request);
  }

  async cancelNotification(id: string): Promise<void> {
    const bridge = getNativeBridge();
    if (bridge === null) {
      return;
    }
    await bridge.cancelNotification(id);
  }

  async cancelAllNotifications(): Promise<void> {
    const bridge = getNativeBridge();
    if (bridge === null) {
      return;
    }
    await bridge.cancelAllNotifications();
  }

  async getInitialNotification(): Promise<NotificationTapPayload | null> {
    const bridge = getNativeBridge();
    if (bridge === null) {
      return null;
    }
    const raw = await bridge.getInitialNotification();
    return parseAndValidateTapPayload(raw);
  }

  addTapListener(
    listener: (payload: NotificationTapPayload) => void,
  ): () => void {
    const bridge = getNativeBridge();
    if (bridge === null) {
      return () => undefined;
    }
    const emitter = new NativeEventEmitter(bridge as never);
    const sub = emitter.addListener('NuhvinNotificationTapped', raw => {
      const validated = parseAndValidateTapPayload(raw);
      if (validated !== null) {
        listener(validated);
      }
    });
    return () => {
      sub.remove();
    };
  }

  async getPreferences(userId?: string): Promise<NotificationPreferences> {
    const bucket = resolveUserBucket(userId);
    const bridge = getNativeBridge();
    if (bridge === null) {
      return {
        ...(this.memoryFallbackByUser[bucket] ??
          DEFAULT_NOTIFICATION_PREFERENCES),
      };
    }
    const raw = await bridge.getPreferences();
    const envelope = parsePreferencesEnvelope(raw);
    return {
      ...(envelope.byUser[bucket] ?? DEFAULT_NOTIFICATION_PREFERENCES),
    };
  }

  async setPreferences(
    prefs: NotificationPreferences,
    userId?: string,
  ): Promise<void> {
    const bucket = resolveUserBucket(userId);
    const sanitized = sanitizePreferences(prefs);
    this.memoryFallbackByUser[bucket] = sanitized;
    const bridge = getNativeBridge();
    if (bridge === null) {
      return;
    }
    const raw = await bridge.getPreferences();
    const envelope = parsePreferencesEnvelope(raw);
    envelope.byUser[bucket] = sanitized;
    await bridge.setPreferences(JSON.stringify(envelope));
  }
}

export const defaultNotificationAdapter: NotificationAdapter =
  new NativeNotificationAdapter();
