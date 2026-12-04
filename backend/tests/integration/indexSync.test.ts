import mongoose from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { connectDatabase, disconnectDatabase } from '../../src/config/database.js';
import { IndexDropProtectionError, syncAllDatabaseIndexes } from '../../src/config/indexes.js';
import { TaskModel } from '../../src/models/Task.model.js';
import { createLogger } from '../../src/utils/logger.js';

const testMongoUri = process.env.TEST_MONGODB_URI;

describe.skipIf(!testMongoUri)(
  'Controlled MongoDB index synchronization (Phase 6 release gate)',
  () => {
    beforeAll(async () => {
      await connectDatabase({
        uri: testMongoUri!,
        connectTimeoutMs: 5000,
        logger: createLogger('silent'),
      });
    });

    afterAll(async () => {
      await disconnectDatabase();
    });

    beforeEach(async () => {
      await TaskModel.deleteMany({});
    });

    it('previews diffIndexes, blocks unapproved drops, and preserves data across safe sync and repeat runs', async () => {
      const logger = createLogger('silent');
      const initialPass = await syncAllDatabaseIndexes({ logger });
      expect(initialPass.map((entry) => entry.collection)).toEqual([
        'users',
        'refresh_sessions',
        'tasks',
        'reminders',
        'reminder_occurrences',
        'device_push_tokens',
      ]);

      // Seed representative task data and an extra non-schema index
      const userId = new mongoose.Types.ObjectId();
      const seededTask = await TaskModel.create({
        userId,
        title: 'Index safety verification task',
        priority: 'medium',
        status: 'pending',
      });
      await TaskModel.collection.createIndex({ category: 1 }, { name: 'extra_legacy_category_1' });

      // 1. Dry-run previews the drop without modifying MongoDB
      const dryRunPreview = await syncAllDatabaseIndexes({ logger, dryRun: true });
      const tasksPreview = dryRunPreview.find((entry) => entry.collection === 'tasks');
      expect(tasksPreview?.plannedDropIndexes).toContain('extra_legacy_category_1');
      expect(tasksPreview?.appliedDropIndexes).toEqual([]);
      expect(tasksPreview?.indexNames).toContain('extra_legacy_category_1');

      // 2. Default additive execution refuses unapproved drops and leaves the extra index + data intact
      await expect(syncAllDatabaseIndexes({ logger })).rejects.toThrow(IndexDropProtectionError);
      const indexesAfterRefusal = (await TaskModel.collection.indexes()).map((idx) => idx.name);
      expect(indexesAfterRefusal).toContain('extra_legacy_category_1');
      expect(await TaskModel.findById(seededTask._id).lean().exec()).not.toBeNull();

      // 3. Reviewed migration with allowDrops=true drops only the unapproved extra index and preserves data
      const migrationPass = await syncAllDatabaseIndexes({ logger, allowDrops: true });
      const migratedTasks = migrationPass.find((entry) => entry.collection === 'tasks');
      expect(migratedTasks?.appliedDropIndexes).toContain('extra_legacy_category_1');
      expect(migratedTasks?.indexNames).not.toContain('extra_legacy_category_1');
      expect(await TaskModel.findById(seededTask._id).lean().exec()).not.toBeNull();

      // 4. Repeat execution is a clean zero-change no-op
      const repeatPass = await syncAllDatabaseIndexes({ logger });
      expect(repeatPass.every((entry) => entry.plannedCreateCount === 0)).toBe(true);
      expect(repeatPass.every((entry) => entry.plannedDropIndexes.length === 0)).toBe(true);
      expect(repeatPass.every((entry) => entry.appliedDropIndexes.length === 0)).toBe(true);

      const byName = Object.fromEntries(
        repeatPass.map((entry) => [entry.collection, entry.indexNames]),
      );
      expect(byName.users).toContain('email_1');
      expect(byName.refresh_sessions).toContain('expiresAt_1');
      expect(byName.tasks).toContain('userId_1_createIdempotencyKey_1');
      expect(byName.reminders).toContain('status_1_scheduledAt_1');
      expect(byName.reminder_occurrences).toContain('idempotencyKey_1');
      expect(byName.reminder_occurrences).toContain('reminderId_1_reminderVersion_1');
      expect(byName.device_push_tokens).toContain('userId_1_deviceId_1');
    });
  },
);
