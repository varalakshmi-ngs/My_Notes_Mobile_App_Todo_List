import mongoose from 'mongoose';
import type { Logger } from 'pino';

export interface DatabaseConnectOptions {
  uri: string;
  connectTimeoutMs: number;
  logger: Logger;
}

export async function connectDatabase(options: DatabaseConnectOptions): Promise<void> {
  const { uri, connectTimeoutMs, logger } = options;

  mongoose.connection.removeAllListeners('connected');
  mongoose.connection.removeAllListeners('disconnected');
  mongoose.connection.removeAllListeners('reconnected');
  mongoose.connection.removeAllListeners('error');

  mongoose.connection.on('connected', () => {
    logger.info({ component: 'mongodb' }, 'MongoDB connected');
  });
  mongoose.connection.on('disconnected', () => {
    logger.warn({ component: 'mongodb' }, 'MongoDB disconnected');
  });
  mongoose.connection.on('reconnected', () => {
    logger.info({ component: 'mongodb' }, 'MongoDB reconnected');
  });
  mongoose.connection.on('error', (err) => {
    logger.error({ component: 'mongodb', err }, 'MongoDB connection error');
  });

  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: connectTimeoutMs,
    connectTimeoutMS: connectTimeoutMs,
  });
}

export async function pingDatabase(timeoutMs: number): Promise<boolean> {
  if (
    mongoose.connection.readyState !== mongoose.ConnectionStates.connected ||
    mongoose.connection.db === undefined
  ) {
    return false;
  }

  let timer: NodeJS.Timeout | undefined;
  try {
    const pingPromise = mongoose.connection.db.admin().command({ ping: 1 });
    const timeoutPromise = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        reject(new Error('Database health ping timed out'));
      }, timeoutMs);
    });

    const result = await Promise.race([pingPromise, timeoutPromise]);
    return typeof result === 'object' && result !== null && result.ok === 1;
  } catch {
    return false;
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

export async function disconnectDatabase(): Promise<void> {
  if (mongoose.connection.readyState !== mongoose.ConnectionStates.disconnected) {
    await mongoose.disconnect();
  }
}
