import type { Logger } from 'pino';
import { DevicePushTokenModel } from '../models/DevicePushToken.model.js';
import { RefreshSessionModel } from '../models/RefreshSession.model.js';
import { ReminderModel } from '../models/Reminder.model.js';
import { ReminderOccurrenceModel } from '../models/ReminderOccurrence.model.js';
import { TaskModel } from '../models/Task.model.js';
import { UserModel } from '../models/User.model.js';

export interface SyncedCollectionIndexes {
  collection: string;
  plannedCreateCount: number;
  plannedDropIndexes: string[];
  appliedDropIndexes: string[];
  indexNames: string[];
}

export interface SyncIndexesOptions {
  logger?: Logger;
  dryRun?: boolean;
  allowDrops?: boolean;
}

export class IndexDropProtectionError extends Error {
  public readonly dropsByCollection: Array<{ collection: string; indexNames: string[] }>;

  constructor(dropsByCollection: Array<{ collection: string; indexNames: string[] }>) {
    const summary = dropsByCollection
      .map((entry) => `${entry.collection}: [${entry.indexNames.join(', ')}]`)
      .join('; ');
    super(
      `Refusing unapproved index drops detected by diffIndexes(): ${summary}. Review and re-run with --allow-drops if intentional.`,
    );
    this.name = 'IndexDropProtectionError';
    this.dropsByCollection = dropsByCollection;
  }
}

const MODELS = [
  UserModel,
  RefreshSessionModel,
  TaskModel,
  ReminderModel,
  ReminderOccurrenceModel,
  DevicePushTokenModel,
] as const;

function normalizeDropNames(rawToDrop: Array<unknown>): string[] {
  return rawToDrop
    .map((item) => {
      if (typeof item === 'string') {
        return item;
      }
      if (typeof item === 'object' && item !== null && 'name' in item) {
        const name = (item as { name?: unknown }).name;
        return typeof name === 'string' ? name : String(name);
      }
      return String(item);
    })
    .filter((name) => name.length > 0 && name !== '_id_');
}

/**
 * Previews planned index creates/drops via Mongoose diffIndexes() before applying.
 * Normal runs are strictly additive (createIndexes) and fail fast without modifying
 * indexes if any unapproved drop is detected unless allowDrops=true is explicitly passed.
 */
export async function syncAllDatabaseIndexes(
  options: SyncIndexesOptions = {},
): Promise<SyncedCollectionIndexes[]> {
  const { logger, dryRun = false, allowDrops = false } = options;

  const previews: Array<{
    model: (typeof MODELS)[number];
    collection: string;
    plannedCreateCount: number;
    plannedDropIndexes: string[];
  }> = [];

  for (const model of MODELS) {
    const diff = await model.diffIndexes();
    const plannedDropIndexes = normalizeDropNames(diff.toDrop);
    const plannedCreateCount = diff.toCreate.length;
    previews.push({
      model,
      collection: model.collection.collectionName,
      plannedCreateCount,
      plannedDropIndexes,
    });

    logger?.info(
      {
        component: 'db_indexes',
        event: 'db_indexes.preview',
        collection: model.collection.collectionName,
        plannedCreateCount,
        plannedDropIndexes,
      },
      'Database index diff previewed',
    );
  }

  const pendingDrops = previews
    .filter((entry) => entry.plannedDropIndexes.length > 0)
    .map((entry) => ({
      collection: entry.collection,
      indexNames: entry.plannedDropIndexes,
    }));

  if (!dryRun && pendingDrops.length > 0 && !allowDrops) {
    throw new IndexDropProtectionError(pendingDrops);
  }

  const results: SyncedCollectionIndexes[] = [];

  for (const entry of previews) {
    let appliedDropIndexes: string[] = [];

    if (!dryRun) {
      if (allowDrops && entry.plannedDropIndexes.length > 0) {
        appliedDropIndexes = await entry.model.syncIndexes();
      } else if (entry.plannedCreateCount > 0) {
        await entry.model.createIndexes();
      }
    }

    let indexNames: string[];
    try {
      const rawIndexes = await entry.model.collection.indexes();
      indexNames = rawIndexes
        .map((idx) => idx.name)
        .filter((name): name is string => typeof name === 'string');
    } catch {
      // Collection may not exist yet during dry-run on an empty database
      indexNames = [];
    }

    results.push({
      collection: entry.collection,
      plannedCreateCount: entry.plannedCreateCount,
      plannedDropIndexes: entry.plannedDropIndexes,
      appliedDropIndexes,
      indexNames,
    });

    logger?.info(
      {
        component: 'db_indexes',
        event: dryRun ? 'db_indexes.dry_run' : 'db_indexes.applied',
        collection: entry.collection,
        plannedCreateCount: entry.plannedCreateCount,
        plannedDropIndexes: entry.plannedDropIndexes,
        appliedDropIndexes,
        indexCount: indexNames.length,
      },
      dryRun ? 'Database index dry-run complete' : 'Database indexes synchronized',
    );
  }

  return results;
}
