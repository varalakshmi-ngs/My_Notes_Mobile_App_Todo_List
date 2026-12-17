import NetInfo, { type NetInfoState } from '@react-native-community/netinfo';
import { AppState, type AppStateStatus } from 'react-native';
import { accountDatabaseManager } from '../../database/accountDatabaseManager';
import {
  localOutboxRepository,
  type OutboxRecord,
} from '../../database/repositories/localOutboxRepository';
import { localReminderRepository } from '../../database/repositories/localReminderRepository';
import { localTaskRepository } from '../../database/repositories/localTaskRepository';
import type { ReminderDto } from '../../features/reminders/types/reminder.types';
import type { TaskDto } from '../../features/tasks/types/task.types';
import type { ApiClient } from '../../infrastructure/api/apiClient';
import { appLogger } from '../logging/logger';

export interface SyncStatusSnapshot {
  isOnline: boolean;
  isSyncing: boolean;
  pendingCount: number;
  failedCount: number;
  lastSyncedAt: string | null;
  lastError: string | null;
}

type SyncListener = (snapshot: SyncStatusSnapshot) => void;

const MAX_CONCURRENCY = 2;
const BATCH_LIMIT = 20;
const BASE_BACKOFF_MS = 2_000;
const MAX_BACKOFF_MS = 300_000;

function computeNextRetryIso(attemptCount: number): string {
  const exp = Math.min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * Math.pow(2, attemptCount));
  const jitter = Math.floor(Math.random() * Math.min(5_000, exp * 0.25));
  return new Date(Date.now() + exp + jitter).toISOString();
}

function isRetryableStatus(status: number | undefined, kind: string): boolean {
  if (kind === 'network' || kind === 'timeout') {
    return true;
  }
  if (status === 429 || (status !== undefined && status >= 500)) {
    return true;
  }
  return false;
}

class SyncEngine {
  private apiClient: ApiClient | null = null;
  private activeUserId: string | null = null;
  private onDataSynced: (() => void) | null = null;
  private listeners = new Set<SyncListener>();
  private netInfoUnsub: (() => void) | null = null;
  private appStateSub: { remove: () => void } | null = null;
  private syncInProgress = false;
  private syncEpoch = 0;

  private snapshot: SyncStatusSnapshot = {
    isOnline: true,
    isSyncing: false,
    pendingCount: 0,
    failedCount: 0,
    lastSyncedAt: null,
    lastError: null,
  };

  public getSnapshot(): SyncStatusSnapshot {
    return this.snapshot;
  }

  public subscribe(listener: SyncListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private publish(patch: Partial<SyncStatusSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...patch };
    for (const listener of this.listeners) {
      listener(this.snapshot);
    }
  }

  public start(options: {
    apiClient: ApiClient;
    userId: string;
    onDataSynced: () => void;
  }): void {
    this.apiClient = options.apiClient;
    this.activeUserId = options.userId;
    this.onDataSynced = options.onDataSynced;
    this.syncEpoch += 1;

    this.stopListeners();

    this.netInfoUnsub = NetInfo.addEventListener((state: NetInfoState) => {
      const online = Boolean(
        state.isConnected && state.isInternetReachable !== false,
      );
      const wasOffline = !this.snapshot.isOnline;
      this.publish({ isOnline: online });
      if (online && (wasOffline || this.snapshot.pendingCount > 0)) {
        void this.triggerSync('reconnect');
      }
    });

    this.appStateSub = AppState.addEventListener(
      'change',
      (nextState: AppStateStatus) => {
        if (nextState === 'active' && this.snapshot.isOnline) {
          void this.triggerSync('foreground');
        }
      },
    );

    void this.refreshCounts();
    void this.triggerSync('startup');
  }

  public stop(): void {
    this.syncEpoch += 1;
    this.activeUserId = null;
    this.onDataSynced = null;
    this.syncInProgress = false;
    this.stopListeners();
    this.publish({
      isSyncing: false,
      pendingCount: 0,
      failedCount: 0,
      lastError: null,
    });
  }

  private stopListeners(): void {
    if (this.netInfoUnsub !== null) {
      this.netInfoUnsub();
      this.netInfoUnsub = null;
    }
    if (this.appStateSub !== null) {
      this.appStateSub.remove();
      this.appStateSub = null;
    }
  }

  public async refreshCounts(): Promise<void> {
    const userId = this.activeUserId;
    if (userId === null || !accountDatabaseManager.isOpenForUser(userId)) {
      return;
    }
    try {
      const counts = await localOutboxRepository.getCounts(userId);
      this.publish({
        pendingCount: counts.pending,
        failedCount: counts.failedPermanent,
      });
    } catch {
      // Ignore if DB closed concurrently
    }
  }

  public async triggerSync(
    reason: 'startup' | 'reconnect' | 'foreground' | 'mutation' | 'manual',
  ): Promise<void> {
    const userId = this.activeUserId;
    const client = this.apiClient;
    if (
      userId === null ||
      client === null ||
      this.syncInProgress ||
      !this.snapshot.isOnline ||
      !accountDatabaseManager.isOpenForUser(userId)
    ) {
      return;
    }

    const myEpoch = this.syncEpoch;
    this.syncInProgress = true;
    this.publish({ isSyncing: true, lastError: null });
    const startedAt = Date.now();

    appLogger.info({
      event: 'task.sync.started',
      reason,
    });

    try {
      await localOutboxRepository.resetStaleInFlight(userId);
      await this.pushOutbox(userId, client, myEpoch);
      if (myEpoch !== this.syncEpoch || !accountDatabaseManager.isOpenForUser(userId)) {
        return;
      }
      await this.pullIncrementalChanges(userId, client, myEpoch);

      if (myEpoch === this.syncEpoch) {
        await this.refreshCounts();
        this.publish({
          lastSyncedAt: new Date().toISOString(),
        });
        this.onDataSynced?.();
        appLogger.info({
          event: 'task.sync.completed',
          durationMs: Date.now() - startedAt,
          status: 'success',
        });
      }
    } catch (err) {
      appLogger.error({
        event: 'task.sync.failed',
        durationMs: Date.now() - startedAt,
        error: err,
      });
      if (myEpoch === this.syncEpoch) {
        this.publish({
          lastError: 'Synchronization will retry automatically.',
        });
      }
    } finally {
      if (myEpoch === this.syncEpoch) {
        this.syncInProgress = false;
        this.publish({ isSyncing: false });
      }
    }
  }

  private async pushOutbox(
    userId: string,
    client: ApiClient,
    myEpoch: number,
  ): Promise<void> {
    for (let round = 0; round < 10; round += 1) {
      if (myEpoch !== this.syncEpoch || !accountDatabaseManager.isOpenForUser(userId)) {
        return;
      }
      const ops = await localOutboxRepository.getEligiblePendingOperations(
        userId,
        BATCH_LIMIT,
      );
      if (ops.length === 0) {
        return;
      }

      // Process in bounded concurrency chunks
      for (let i = 0; i < ops.length; i += MAX_CONCURRENCY) {
        if (myEpoch !== this.syncEpoch) {
          return;
        }
        const chunk = ops.slice(i, i + MAX_CONCURRENCY);
        await Promise.all(
          chunk.map((op) => this.processOperation(userId, client, op, myEpoch)),
        );
      }
    }
  }

  private async processOperation(
    userId: string,
    client: ApiClient,
    op: OutboxRecord,
    myEpoch: number,
  ): Promise<void> {
    if (myEpoch !== this.syncEpoch || !accountDatabaseManager.isOpenForUser(userId)) {
      return;
    }

    await localOutboxRepository.markInFlight(userId, op.operationId);
    const payload = JSON.parse(op.payload) as Record<string, unknown>;

    if (op.entityType === 'task') {
      await this.processTaskOperation(userId, client, op, payload);
    } else {
      await this.processReminderOperation(userId, client, op, payload);
    }
  }

  private async processTaskOperation(
    userId: string,
    client: ApiClient,
    op: OutboxRecord,
    payload: Record<string, unknown>,
  ): Promise<void> {
    if (op.operationType === 'create') {
      const res = await client.requestV1<{ task: TaskDto }>('/tasks', {
        method: 'POST',
        data: payload,
        headers: { 'Idempotency-Key': op.operationId },
        retrySafeOn401: true,
      });

      if (res.ok) {
        await localTaskRepository.resolveServerIdentity(
          userId,
          op.entityId,
          res.data.task,
        );
        await localOutboxRepository.markCompleted(userId, op.operationId);
        return;
      }

      await this.handleOperationFailure(userId, op, res);
      return;
    }

    const identity = await localTaskRepository.getServerIdForLocalOrServerId(
      userId,
      op.entityId,
    );
    if (identity === null || identity.serverId === null) {
      if (op.operationType === 'delete') {
        await localOutboxRepository.markCompleted(userId, op.operationId);
        return;
      }
      await localOutboxRepository.markPermanentFailure(
        userId,
        op.operationId,
        'MISSING_SERVER_ID',
        'Task has not been created on the server yet.',
      );
      return;
    }

    const headers: Record<string, string> = {
      'Idempotency-Key': op.operationId,
    };
    const versionToSend = op.baseVersion ?? identity.version;
    if (versionToSend > 0) {
      headers['If-Match'] = String(versionToSend);
    }

    if (op.operationType === 'update') {
      const res = await client.requestV1<{ task: TaskDto }>(
        `/tasks/${encodeURIComponent(identity.serverId)}`,
        {
          method: 'PATCH',
          data: { ...payload, ...(versionToSend > 0 ? { version: versionToSend } : {}) },
          headers,
          retrySafeOn401: true,
        },
      );
      if (res.ok) {
        await localTaskRepository.resolveServerIdentity(
          userId,
          identity.localId,
          res.data.task,
        );
        await localOutboxRepository.markCompleted(userId, op.operationId);
        return;
      }
      if (res.status === 404) {
        // Server deleted this task; do not resurrect deleted task
        await localTaskRepository.markDeletedFromServer(userId, [identity.serverId]);
        await localOutboxRepository.markCompleted(userId, op.operationId);
        return;
      }
      if (res.status === 409) {
        await localTaskRepository.markSyncStatus(userId, identity.localId, 'conflict');
        await localOutboxRepository.markPermanentFailure(
          userId,
          op.operationId,
          'VERSION_CONFLICT',
          res.message,
        );
        return;
      }
      await this.handleOperationFailure(userId, op, res);
      return;
    }

    if (op.operationType === 'complete') {
      const res = await client.requestV1<{ task: TaskDto }>(
        `/tasks/${encodeURIComponent(identity.serverId)}/complete`,
        {
          method: 'PATCH',
          data: { ...(versionToSend > 0 ? { version: versionToSend } : {}) },
          headers,
          retrySafeOn401: true,
        },
      );
      if (res.ok) {
        await localTaskRepository.resolveServerIdentity(
          userId,
          identity.localId,
          res.data.task,
        );
        await localOutboxRepository.markCompleted(userId, op.operationId);
        return;
      }
      if (res.status === 404) {
        await localTaskRepository.markDeletedFromServer(userId, [identity.serverId]);
        await localOutboxRepository.markCompleted(userId, op.operationId);
        return;
      }
      await this.handleOperationFailure(userId, op, res);
      return;
    }

    if (op.operationType === 'delete') {
      const res = await client.requestV1<void>(
        `/tasks/${encodeURIComponent(identity.serverId)}`,
        {
          method: 'DELETE',
          headers,
          retrySafeOn401: true,
        },
      );
      if (res.ok || res.status === 404) {
        await localOutboxRepository.markCompleted(userId, op.operationId);
        return;
      }
      await this.handleOperationFailure(userId, op, res);
    }
  }

  private async processReminderOperation(
    userId: string,
    client: ApiClient,
    op: OutboxRecord,
    payload: Record<string, unknown>,
  ): Promise<void> {
    if (op.operationType === 'create') {
      const bodyPayload = { ...payload };
      if (typeof bodyPayload.taskLocalId === 'string') {
        const taskIdent = await localTaskRepository.getServerIdForLocalOrServerId(
          userId,
          bodyPayload.taskLocalId,
        );
        if (taskIdent?.serverId) {
          bodyPayload.taskId = taskIdent.serverId;
        }
        delete bodyPayload.taskLocalId;
      }

      const res = await client.requestV1<{ reminder: ReminderDto }>('/reminders', {
        method: 'POST',
        data: bodyPayload,
        headers: { 'Idempotency-Key': op.operationId },
        retrySafeOn401: true,
      });

      if (res.ok) {
        await localReminderRepository.resolveServerIdentity(
          userId,
          op.entityId,
          res.data.reminder,
        );
        await localOutboxRepository.markCompleted(userId, op.operationId);
        return;
      }
      await this.handleOperationFailure(userId, op, res);
      return;
    }

    const identity = await localReminderRepository.getServerIdForLocalOrServerId(
      userId,
      op.entityId,
    );
    if (identity === null || identity.serverId === null) {
      if (op.operationType === 'delete') {
        await localOutboxRepository.markCompleted(userId, op.operationId);
        return;
      }
      await localOutboxRepository.markPermanentFailure(
        userId,
        op.operationId,
        'MISSING_SERVER_ID',
        'Reminder has not been created on the server yet.',
      );
      return;
    }

    const headers: Record<string, string> = {
      'Idempotency-Key': op.operationId,
    };
    const versionToSend = op.baseVersion ?? identity.version;
    if (versionToSend > 0) {
      headers['If-Match'] = String(versionToSend);
    }

    if (op.operationType === 'update') {
      const res = await client.requestV1<{ reminder: ReminderDto }>(
        `/reminders/${encodeURIComponent(identity.serverId)}`,
        {
          method: 'PATCH',
          data: { ...payload, ...(versionToSend > 0 ? { version: versionToSend } : {}) },
          headers,
          retrySafeOn401: true,
        },
      );
      if (res.ok) {
        await localReminderRepository.resolveServerIdentity(
          userId,
          identity.localId,
          res.data.reminder,
        );
        await localOutboxRepository.markCompleted(userId, op.operationId);
        return;
      }
      if (res.status === 404) {
        await localReminderRepository.markDeletedFromServer(userId, [
          identity.serverId,
        ]);
        await localOutboxRepository.markCompleted(userId, op.operationId);
        return;
      }
      await this.handleOperationFailure(userId, op, res);
      return;
    }

    if (op.operationType === 'delete') {
      const res = await client.requestV1<void>(
        `/reminders/${encodeURIComponent(identity.serverId)}`,
        {
          method: 'DELETE',
          headers,
          retrySafeOn401: true,
        },
      );
      if (res.ok || res.status === 404) {
        await localOutboxRepository.markCompleted(userId, op.operationId);
        return;
      }
      await this.handleOperationFailure(userId, op, res);
    }
  }

  private async handleOperationFailure(
    userId: string,
    op: OutboxRecord,
    err: { status?: number; kind: string; code: string; message: string },
  ): Promise<void> {
    if (isRetryableStatus(err.status, err.kind) && op.attemptCount < 8) {
      const nextAttempt = op.attemptCount + 1;
      await localOutboxRepository.scheduleRetry(
        userId,
        op.operationId,
        nextAttempt,
        computeNextRetryIso(nextAttempt),
        err.code,
        err.message,
      );
      return;
    }

    await localOutboxRepository.markPermanentFailure(
      userId,
      op.operationId,
      err.code,
      err.message,
    );
    if (op.entityType === 'task') {
      await localTaskRepository.markSyncStatus(userId, op.entityId, 'sync_failed');
    }
  }

  private async pullIncrementalChanges(
    userId: string,
    client: ApiClient,
    myEpoch: number,
  ): Promise<void> {
    // Pull tasks
    let taskCursor = await localOutboxRepository.getSyncCursor(userId, 'tasks_cursor');
    for (let page = 0; page < 10; page += 1) {
      if (myEpoch !== this.syncEpoch) {
        return;
      }
      const res = await client.requestV1<{
        items: TaskDto[];
        deletedIds: string[];
        nextCursor: string | null;
        hasMore: boolean;
      }>('/tasks/sync', {
        method: 'GET',
        params: {
          limit: 100,
          ...(taskCursor !== null ? { cursor: taskCursor } : {}),
        },
      });
      if (!res.ok || !Array.isArray(res.data?.items)) {
        break;
      }
      await localTaskRepository.upsertFromServer(userId, res.data.items);
      await localTaskRepository.markDeletedFromServer(
        userId,
        Array.isArray(res.data.deletedIds) ? res.data.deletedIds : [],
      );
      if (res.data.nextCursor !== null) {
        taskCursor = res.data.nextCursor;
        await localOutboxRepository.setSyncCursor(userId, 'tasks_cursor', taskCursor);
      }
      if (!res.data.hasMore) {
        break;
      }
    }

    // Pull reminders
    let remCursor = await localOutboxRepository.getSyncCursor(
      userId,
      'reminders_cursor',
    );
    for (let page = 0; page < 10; page += 1) {
      if (myEpoch !== this.syncEpoch) {
        return;
      }
      const res = await client.requestV1<{
        items: ReminderDto[];
        deletedIds: string[];
        nextCursor: string | null;
        hasMore: boolean;
      }>('/reminders/sync', {
        method: 'GET',
        params: {
          limit: 100,
          ...(remCursor !== null ? { cursor: remCursor } : {}),
        },
      });
      if (!res.ok || !Array.isArray(res.data?.items)) {
        break;
      }
      await localReminderRepository.upsertFromServer(userId, res.data.items);
      await localReminderRepository.markDeletedFromServer(
        userId,
        Array.isArray(res.data.deletedIds) ? res.data.deletedIds : [],
      );
      if (res.data.nextCursor !== null) {
        remCursor = res.data.nextCursor;
        await localOutboxRepository.setSyncCursor(
          userId,
          'reminders_cursor',
          remCursor,
        );
      }
      if (!res.data.hasMore) {
        break;
      }
    }
  }
}

export const syncEngine = new SyncEngine();
