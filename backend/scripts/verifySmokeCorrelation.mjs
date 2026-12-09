import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/**
 * Verifies that the exact reminder created by smoke_e2e.mjs was received and
 * delivered by the BullMQ worker (`dispatchSource === 'bullmq_worker'`) with
 * no fallback dispatch (`mongo_poll_reconciler`, `direct`, etc.).
 */
export function verifySmokeCorrelation({
  smokeJson,
  workerLogs,
  expectedOutcome = 'no_active_devices',
}) {
  let smoke;
  try {
    smoke = typeof smokeJson === 'string' ? JSON.parse(smokeJson) : smokeJson;
  } catch (err) {
    throw new Error(
      `Invalid smoke JSON output: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  const reminderId =
    typeof smoke?.reminderId === 'string' ? smoke.reminderId.trim() : '';
  if (reminderId.length === 0) {
    throw new Error('Smoke output missing a non-empty reminderId');
  }

  const records = [];
  for (const rawLine of String(workerLogs ?? '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line.startsWith('{')) {
      continue;
    }
    try {
      const parsed = JSON.parse(line);
      if (parsed && typeof parsed === 'object') {
        records.push(parsed);
      }
    } catch {
      // Ignore non-JSON log lines
    }
  }

  const matchingForReminder = records.filter(
    (rec) => rec.reminderId === reminderId,
  );
  if (matchingForReminder.length === 0) {
    throw new Error(
      `No worker log records matched reminderId "${reminderId}"`,
    );
  }

  const fallbackRecord = matchingForReminder.find(
    (rec) =>
      typeof rec.dispatchSource === 'string' &&
      rec.dispatchSource !== 'bullmq_worker',
  );
  if (fallbackRecord) {
    throw new Error(
      `Reminder "${reminderId}" was processed by non-BullMQ dispatchSource "${fallbackRecord.dispatchSource}"`,
    );
  }

  const receipt = matchingForReminder.find(
    (rec) => rec.event === 'reminder.bullmq_job_received',
  );
  if (!receipt) {
    throw new Error(
      `Missing reminder.bullmq_job_received event for reminderId "${reminderId}"`,
    );
  }

  const occurrenceId =
    typeof receipt.occurrenceId === 'string' && receipt.occurrenceId.length > 0
      ? receipt.occurrenceId
      : null;
  const bullmqJobId =
    typeof receipt.bullmqJobId === 'string' && receipt.bullmqJobId.length > 0
      ? receipt.bullmqJobId
      : typeof receipt.jobId === 'string' && receipt.jobId.length > 0
        ? receipt.jobId
        : null;

  const delivered = matchingForReminder.find((rec) => {
    if (rec.event !== 'reminder.delivered') {
      return false;
    }
    if (occurrenceId !== null && rec.occurrenceId !== occurrenceId) {
      return false;
    }
    return true;
  });

  if (!delivered) {
    throw new Error(
      `Missing correlated reminder.delivered event for reminderId "${reminderId}"${occurrenceId ? ` and occurrenceId "${occurrenceId}"` : ''}`,
    );
  }

  if (delivered.dispatchSource !== 'bullmq_worker') {
    throw new Error(
      `Expected dispatchSource "bullmq_worker" for reminderId "${reminderId}", got "${String(delivered.dispatchSource)}"`,
    );
  }

  if (delivered.deliveryOutcome !== expectedOutcome) {
    throw new Error(
      `Expected deliveryOutcome "${expectedOutcome}" for reminderId "${reminderId}", got "${String(delivered.deliveryOutcome)}"`,
    );
  }

  return {
    ok: true,
    reminderId,
    occurrenceId: delivered.occurrenceId ?? occurrenceId,
    bullmqJobId: delivered.bullmqJobId ?? bullmqJobId,
    dispatchSource: delivered.dispatchSource,
    deliveryOutcome: delivered.deliveryOutcome,
  };
}

function parseCliArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--smoke-file' && argv[i + 1]) {
      args.smokeFile = argv[++i];
    } else if (token === '--smoke-json' && argv[i + 1]) {
      args.smokeJson = argv[++i];
    } else if (token === '--logs-file' && argv[i + 1]) {
      args.logsFile = argv[++i];
    } else if (token === '--expected-outcome' && argv[i + 1]) {
      args.expectedOutcome = argv[++i];
    }
  }
  return args;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    const args = parseCliArgs(process.argv.slice(2));
    const smokeJson = args.smokeFile
      ? readFileSync(args.smokeFile, 'utf8')
      : args.smokeJson;
    if (!smokeJson) {
      throw new Error('Provide --smoke-file or --smoke-json');
    }
    const workerLogs = args.logsFile
      ? readFileSync(args.logsFile, 'utf8')
      : readFileSync(0, 'utf8');
    const summary = verifySmokeCorrelation({
      smokeJson,
      workerLogs,
      ...(args.expectedOutcome
        ? { expectedOutcome: args.expectedOutcome }
        : {}),
    });
    process.stdout.write(`${JSON.stringify(summary)}\n`);
  } catch (err) {
    process.stderr.write(
      `${err instanceof Error ? err.message : String(err)}\n`,
    );
    process.exit(1);
  }
}
