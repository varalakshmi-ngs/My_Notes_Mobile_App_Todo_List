import { createSign } from 'node:crypto';
import mongoose from 'mongoose';
import type { Logger } from 'pino';
import type { AppEnv, PushDeliveryMode } from '../config/env.js';
import {
  toSafeDevicePushTokenDto,
  type SafeDevicePushTokenDto,
} from '../models/DevicePushToken.model.js';
import type { DeliveryOutcome } from '../models/ReminderOccurrence.model.js';
import type {
  DeviceTokenRepository,
  PersistedDevicePushToken,
} from '../repositories/deviceToken.repository.js';
import { sha256Hex } from '../utils/crypto.js';
import type { RegisterPushTokenBodyInput } from '../validators/device.validator.js';

export interface PushNotificationPayload {
  title: string;
  body: string;
  data: {
    type: 'task_reminder';
    taskId: string | null;
    reminderId: string;
    occurrenceId: string;
  };
}

export interface PushBatchTarget {
  deviceId: string;
  platform: 'android' | 'ios';
  provider: 'fcm' | 'apns';
  token: string;
  tokenHash: string;
}

export interface PushBatchResult {
  deliveredDeviceIds: string[];
  providerMessageIds: string[];
  invalidTokenHashes: string[];
  transientError?: { code: string; message: string };
  permanentError?: { code: string; message: string };
}

export interface PushDeliveryAdapter {
  readonly channel: string;
  sendBatch(input: {
    targets: PushBatchTarget[];
    payload: PushNotificationPayload;
  }): Promise<PushBatchResult>;
}

export interface CapturedPushDelivery {
  capturedAt: Date;
  deviceIds: string[];
  payload: PushNotificationPayload;
}

export class CapturePushDeliveryAdapter implements PushDeliveryAdapter {
  public readonly channel = 'capture';
  public readonly captured: CapturedPushDelivery[] = [];

  sendBatch(input: {
    targets: PushBatchTarget[];
    payload: PushNotificationPayload;
  }): Promise<PushBatchResult> {
    const providerMessageIds = input.targets.map(
      (target, idx) => `cap_${input.payload.data.occurrenceId}_${idx}_${target.deviceId}`,
    );
    this.captured.push({
      capturedAt: new Date(),
      deviceIds: input.targets.map((t) => t.deviceId),
      payload: input.payload,
    });
    return Promise.resolve({
      deliveredDeviceIds: input.targets.map((t) => t.deviceId),
      providerMessageIds,
      invalidTokenHashes: [],
    });
  }
}

export class DisabledPushDeliveryAdapter implements PushDeliveryAdapter {
  public readonly channel = 'disabled';

  sendBatch(): Promise<PushBatchResult> {
    return Promise.resolve({
      deliveredDeviceIds: [],
      providerMessageIds: [],
      invalidTokenHashes: [],
    });
  }
}

export class FcmHttpV1PushDeliveryAdapter implements PushDeliveryAdapter {
  public readonly channel = 'fcm';
  private cachedAccessToken: { token: string; expiresAtMs: number } | null = null;

  constructor(
    private readonly config: {
      projectId: string;
      clientEmail: string;
      privateKey: string;
    },
  ) {}

  private async getOAuthAccessToken(): Promise<string> {
    const nowSec = Math.floor(Date.now() / 1000);
    if (
      this.cachedAccessToken !== null &&
      this.cachedAccessToken.expiresAtMs > Date.now() + 60_000
    ) {
      return this.cachedAccessToken.token;
    }

    const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url');
    const claim = Buffer.from(
      JSON.stringify({
        iss: this.config.clientEmail,
        scope: 'https://www.googleapis.com/auth/firebase.messaging',
        aud: 'https://oauth2.googleapis.com/token',
        iat: nowSec,
        exp: nowSec + 3600,
      }),
    ).toString('base64url');

    const signer = createSign('RSA-SHA256');
    signer.update(`${header}.${claim}`);
    signer.end();
    const signature = signer
      .sign(this.config.privateKey.replace(/\\n/g, '\n'))
      .toString('base64url');
    const assertion = `${header}.${claim}.${signature}`;

    const resp = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion,
      }),
    });

    if (!resp.ok) {
      throw new Error(`FCM OAuth token request failed with status ${resp.status}`);
    }

    const data = (await resp.json()) as { access_token?: string; expires_in?: number };
    if (typeof data.access_token !== 'string') {
      throw new Error('FCM OAuth response missing access_token');
    }
    this.cachedAccessToken = {
      token: data.access_token,
      expiresAtMs: Date.now() + (data.expires_in ?? 3600) * 1000,
    };
    return data.access_token;
  }

  async sendBatch(input: {
    targets: PushBatchTarget[];
    payload: PushNotificationPayload;
  }): Promise<PushBatchResult> {
    let accessToken: string;
    try {
      accessToken = await this.getOAuthAccessToken();
    } catch (err) {
      return {
        deliveredDeviceIds: [],
        providerMessageIds: [],
        invalidTokenHashes: [],
        transientError: {
          code: 'FCM_AUTH_TRANSIENT',
          message: err instanceof Error ? err.message : 'FCM OAuth failed',
        },
      };
    }

    const deliveredDeviceIds: string[] = [];
    const providerMessageIds: string[] = [];
    const invalidTokenHashes: string[] = [];
    let transientError: { code: string; message: string } | undefined;
    let permanentError: { code: string; message: string } | undefined;

    for (const target of input.targets) {
      try {
        const resp = await fetch(
          `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(this.config.projectId)}/messages:send`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${accessToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              message: {
                token: target.token,
                notification: {
                  title: input.payload.title,
                  body: input.payload.body,
                },
                data: input.payload.data,
              },
            }),
          },
        );

        if (resp.ok) {
          const body = (await resp.json()) as { name?: string };
          deliveredDeviceIds.push(target.deviceId);
          if (typeof body.name === 'string') {
            providerMessageIds.push(body.name);
          }
          continue;
        }

        if (resp.status === 404 || resp.status === 410) {
          invalidTokenHashes.push(target.tokenHash);
          continue;
        }
        if (resp.status === 429 || resp.status >= 500) {
          transientError = {
            code: `FCM_HTTP_${resp.status}`,
            message: `Transient FCM error status ${resp.status}`,
          };
          continue;
        }
        permanentError = {
          code: `FCM_HTTP_${resp.status}`,
          message: `Permanent FCM rejection status ${resp.status}`,
        };
      } catch (err) {
        transientError = {
          code: 'FCM_NETWORK_ERROR',
          message: err instanceof Error ? err.message : 'FCM network error',
        };
      }
    }

    return {
      deliveredDeviceIds,
      providerMessageIds,
      invalidTokenHashes,
      ...(transientError !== undefined ? { transientError } : {}),
      ...(permanentError !== undefined ? { permanentError } : {}),
    };
  }
}

export function createPushDeliveryAdapter(env: AppEnv): PushDeliveryAdapter {
  const mode: PushDeliveryMode = env.PUSH_DELIVERY_MODE;
  if (mode === 'capture') {
    return new CapturePushDeliveryAdapter();
  }
  if (mode === 'fcm') {
    if (
      env.FCM_PROJECT_ID === undefined ||
      env.FCM_CLIENT_EMAIL === undefined ||
      env.FCM_PRIVATE_KEY === undefined
    ) {
      throw new Error('FCM credentials missing for PUSH_DELIVERY_MODE=fcm');
    }
    return new FcmHttpV1PushDeliveryAdapter({
      projectId: env.FCM_PROJECT_ID,
      clientEmail: env.FCM_CLIENT_EMAIL,
      privateKey: env.FCM_PRIVATE_KEY,
    });
  }
  return new DisabledPushDeliveryAdapter();
}

export type NotificationDispatchResult =
  | {
      kind: 'delivered';
      deliveryOutcome: DeliveryOutcome;
      deliveryMetadata: {
        channel: string;
        attemptedDevices: number;
        deliveredDevices: number;
        providerMessageIds?: string[];
      };
    }
  | {
      kind: 'transient_failure';
      errorCode: string;
      errorMessage: string;
    }
  | {
      kind: 'permanent_failure';
      errorCode: string;
      errorMessage: string;
    };

export class NotificationService {
  constructor(
    private readonly deviceTokens: DeviceTokenRepository,
    private readonly pushAdapter: PushDeliveryAdapter,
    private readonly logger: Logger,
  ) {}

  async registerPushToken(input: {
    userId: string;
    body: RegisterPushTokenBodyInput;
    requestId: string;
  }): Promise<SafeDevicePushTokenDto> {
    const ownerId = new mongoose.Types.ObjectId(input.userId);
    const tokenHash = sha256Hex(input.body.token);
    const doc: PersistedDevicePushToken = await this.deviceTokens.upsertToken({
      userId: ownerId,
      deviceId: input.body.deviceId,
      platform: input.body.platform,
      provider: input.body.provider,
      token: input.body.token,
      tokenHash,
      appVersion: input.body.appVersion ?? null,
      now: new Date(),
    });

    this.logger.info(
      {
        event: 'device.push_token_registered',
        userId: input.userId,
        deviceId: doc.deviceId,
        platform: doc.platform,
        provider: doc.provider,
        requestId: input.requestId,
      },
      'device_event',
    );

    return toSafeDevicePushTokenDto(doc);
  }

  async revokePushToken(input: {
    userId: string;
    deviceId: string;
    requestId: string;
  }): Promise<void> {
    const revoked = await this.deviceTokens.deactivateForDevice(
      new mongoose.Types.ObjectId(input.userId),
      input.deviceId,
      new Date(),
    );
    this.logger.info(
      {
        event: 'device.push_token_revoked',
        userId: input.userId,
        deviceId: input.deviceId,
        revoked,
        requestId: input.requestId,
      },
      'device_event',
    );
  }

  async deliverReminder(input: {
    userId: string;
    taskId: string | null;
    taskTitle: string;
    reminderId: string;
    occurrenceId: string;
    now: Date;
  }): Promise<NotificationDispatchResult> {
    const ownerId = new mongoose.Types.ObjectId(input.userId);
    const activeTokens = await this.deviceTokens.findActiveTokensForUser(ownerId);

    if (activeTokens.length === 0) {
      return {
        kind: 'delivered',
        deliveryOutcome: 'no_active_devices',
        deliveryMetadata: {
          channel: 'none_registered',
          attemptedDevices: 0,
          deliveredDevices: 0,
        },
      };
    }

    if (this.pushAdapter.channel === 'disabled') {
      return {
        kind: 'delivered',
        deliveryOutcome: 'push_disabled',
        deliveryMetadata: {
          channel: 'disabled',
          attemptedDevices: activeTokens.length,
          deliveredDevices: 0,
        },
      };
    }

    // Privacy-safe notification payload: never include task description or secrets
    const payload: PushNotificationPayload = {
      title: input.taskId !== null ? 'Task Reminder' : 'To-Do Reminder',
      body: input.taskTitle.slice(0, 120),
      data: {
        type: 'task_reminder',
        taskId: input.taskId,
        reminderId: input.reminderId,
        occurrenceId: input.occurrenceId,
      },
    };

    const result = await this.pushAdapter.sendBatch({
      targets: activeTokens.map((t) => ({
        deviceId: t.deviceId,
        platform: t.platform,
        provider: t.provider,
        token: t.token,
        tokenHash: t.tokenHash,
      })),
      payload,
    });

    if (result.invalidTokenHashes.length > 0) {
      await this.deviceTokens.deactivateByTokenHashes(result.invalidTokenHashes, input.now);
    }

    if (result.deliveredDeviceIds.length > 0) {
      return {
        kind: 'delivered',
        deliveryOutcome: this.pushAdapter.channel === 'capture' ? 'capture_delivered' : 'push_sent',
        deliveryMetadata: {
          channel: this.pushAdapter.channel,
          attemptedDevices: activeTokens.length,
          deliveredDevices: result.deliveredDeviceIds.length,
          ...(result.providerMessageIds.length > 0
            ? { providerMessageIds: result.providerMessageIds }
            : {}),
        },
      };
    }

    if (result.transientError !== undefined) {
      return {
        kind: 'transient_failure',
        errorCode: result.transientError.code,
        errorMessage: result.transientError.message,
      };
    }

    if (result.permanentError !== undefined) {
      return {
        kind: 'permanent_failure',
        errorCode: result.permanentError.code,
        errorMessage: result.permanentError.message,
      };
    }

    return {
      kind: 'permanent_failure',
      errorCode: 'ALL_TOKENS_UNREGISTERED',
      errorMessage: 'All active push tokens were rejected as unregistered',
    };
  }
}
