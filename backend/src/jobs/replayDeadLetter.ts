import mongoose from 'mongoose';
import type { Logger } from 'pino';
import type { ReminderRepository } from '../repositories/reminder.repository.js';
import type { ReminderOccurrenceRepository } from '../repositories/reminderOccurrence.repository.js';
import type { ReminderQueuePort } from './reminderQueue.js';

/**
 * Operator-only replay control for dead-lettered reminder occurrences.
 * Restores the occurrence to retry_wait and re-arms the parent reminder if failed.
 */
export async function replayDeadLetterOccurrence(input: {
  occurrenceId: string;
  occurrences: ReminderOccurrenceRepository;
  reminders: ReminderRepository;
  queue: ReminderQueuePort;
  logger: Logger;
  now?: Date;
}): Promise<boolean> {
  if (!mongoose.Types.ObjectId.isValid(input.occurrenceId)) {
    return false;
  }
  const now = input.now ?? new Date();
  const replayed = await input.occurrences.replayDeadLetter(input.occurrenceId, now);
  if (replayed === null) {
    return false;
  }

  const reminder = await input.reminders.findByIdForOwner(replayed.reminderId, replayed.userId);
  if (reminder !== null && reminder.deletedAt === null && reminder.status === 'failed') {
    await input.reminders.rearmFailedReminderForReplay(
      reminder._id,
      reminder.userId,
      replayed.reminderVersion,
    );
  }

  const enqueued = await input.queue.enqueueOccurrence({
    occurrenceId: String(replayed._id),
    reminderId: String(replayed.reminderId),
    userId: String(replayed.userId),
    runAt: now,
    attempt: 0,
  });
  if (enqueued) {
    await input.occurrences.markOutboxEnqueued(replayed._id);
  }

  input.logger.info(
    {
      event: 'reminder.dead_letter_replayed',
      occurrenceId: String(replayed._id),
      reminderId: String(replayed.reminderId),
    },
    'Dead-letter occurrence replayed by operator control',
  );
  return true;
}
