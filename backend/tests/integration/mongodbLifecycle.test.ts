import mongoose from 'mongoose';
import { afterAll, afterEach, describe, expect, it } from 'vitest';
import { connectDatabase, disconnectDatabase, pingDatabase } from '../../src/config/database.js';
import { createLogger } from '../../src/utils/logger.js';

const testMongoUri = process.env.TEST_MONGODB_URI;

describe('MongoDB connectivity and bounded failure', () => {
  afterEach(async () => {
    await mongoose.disconnect().catch(() => undefined);
  });

  afterAll(async () => {
    await disconnectDatabase();
  });

  it('fails cleanly within bounded timeout for an unreachable MongoDB port', async () => {
    const logger = createLogger('silent');
    await expect(
      connectDatabase({
        uri: 'mongodb://127.0.0.1:27999/unreachable_test',
        connectTimeoutMs: 700,
        logger,
      }),
    ).rejects.toThrow();

    expect(await pingDatabase(300)).toBe(false);
  });

  it.skipIf(!testMongoUri)(
    'connects, verifies readiness ping, and disconnects cleanly against isolated MongoDB',
    async () => {
      const logger = createLogger('silent');
      await connectDatabase({
        uri: testMongoUri!,
        connectTimeoutMs: 5000,
        logger,
      });

      expect(await pingDatabase(1500)).toBe(true);

      await disconnectDatabase();
      expect(await pingDatabase(500)).toBe(false);
    },
  );
});
