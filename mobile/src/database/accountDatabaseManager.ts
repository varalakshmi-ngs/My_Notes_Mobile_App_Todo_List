import { open, type DB, type Transaction } from '@op-engineering/op-sqlite';
import { appLogger } from '../services/logging/logger';
import {
  deriveOpaqueAccountRef,
  getAccountDatabaseName,
  getOrCreateAccountDatabaseKey,
} from './accountKeyManager';
import { runAccountDatabaseMigrations } from './migrations/schemaMigrations';

class AccountDatabaseManager {
  private activeDb: DB | null = null;
  private activeUserId: string | null = null;
  private openingPromise: Promise<DB> | null = null;
  private writeQueue: Promise<unknown> = Promise.resolve();

  public getActiveUserId(): string | null {
    return this.activeUserId;
  }

  public isOpenForUser(userId: string): boolean {
    return this.activeDb !== null && this.activeUserId === userId;
  }

  public async openForAccount(userId: string): Promise<DB> {
    if (this.activeDb !== null && this.activeUserId === userId) {
      return this.activeDb;
    }

    if (this.openingPromise !== null && this.activeUserId === userId) {
      return this.openingPromise;
    }

    // Close any previous account's database before opening another account
    await this.closeCurrent();

    this.activeUserId = userId;
    const promise = (async () => {
      const dbName = getAccountDatabaseName(userId);
      const encryptionKey = await getOrCreateAccountDatabaseKey(userId);

      const db = open({
        name: dbName,
        encryptionKey,
      });

      await runAccountDatabaseMigrations(db);

      if (this.activeUserId !== userId) {
        db.close();
        throw new Error('Account changed while opening local database.');
      }

      this.activeDb = db;
      appLogger.info({
        event: 'sqlite.account_db_opened',
        userRef: deriveOpaqueAccountRef(userId),
      });
      return db;
    })();

    this.openingPromise = promise;
    try {
      return await promise;
    } catch (err) {
      if (this.activeUserId === userId) {
        this.activeUserId = null;
        this.activeDb = null;
      }
      appLogger.error({
        event: 'sqlite.account_db_open_failed',
        userRef: deriveOpaqueAccountRef(userId),
        error: err,
      });
      throw err;
    } finally {
      if (this.openingPromise === promise) {
        this.openingPromise = null;
      }
    }
  }

  public requireDbForUser(userId: string): DB {
    if (this.activeDb === null || this.activeUserId !== userId) {
      throw new Error('Encrypted local database is not open for the active account.');
    }
    return this.activeDb;
  }

  /**
   * Coordinates serialized writes on the active account's SQLite connection
   * to prevent concurrent write lock contention.
   */
  public runSerializedWrite<T>(
    userId: string,
    fn: (tx: Transaction) => Promise<T>,
  ): Promise<T> {
    const db = this.requireDbForUser(userId);
    const task = this.writeQueue.then(async () => {
      let result!: T;
      await db.transaction(async (tx) => {
        result = await fn(tx);
      });
      return result;
    });
    this.writeQueue = task.catch(() => undefined);
    return task;
  }

  public async closeCurrent(): Promise<void> {
    const prevUserId = this.activeUserId;
    const prevDb = this.activeDb;
    this.activeUserId = null;
    this.activeDb = null;
    this.openingPromise = null;

    if (prevDb !== null) {
      try {
        prevDb.close();
        if (prevUserId !== null) {
          appLogger.info({
            event: 'sqlite.account_db_closed',
            userRef: deriveOpaqueAccountRef(prevUserId),
          });
        }
      } catch (err) {
        appLogger.warn({
          event: 'sqlite.account_db_close_warning',
          error: err,
        });
      }
    }
  }
}

export const accountDatabaseManager = new AccountDatabaseManager();
