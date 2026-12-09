import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

function runVerifyCorrelation(smokeJson: string, workerLogs: string) {
  return spawnSync(
    process.execPath,
    [resolve(process.cwd(), 'scripts/verifySmokeCorrelation.mjs'), '--smoke-json', smokeJson],
    {
      input: workerLogs,
      encoding: 'utf8',
    },
  );
}

describe('verifySmokeCorrelation CLI', () => {
  const reminderId = '6b117eca00fe324e681b3206';
  const occurrenceId = '6b117eca00fe324e681b3207';

  it('passes when receipt and delivered logs match the same reminderId and occurrenceId via bullmq_worker', () => {
    const smokeJson = JSON.stringify({ ok: true, reminderId });
    const workerLogs = [
      JSON.stringify({
        event: 'reminder.bullmq_job_received',
        reminderId,
        occurrenceId,
        bullmqJobId: `occ_${occurrenceId}`,
      }),
      JSON.stringify({
        event: 'reminder.delivered',
        reminderId,
        occurrenceId,
        dispatchSource: 'bullmq_worker',
        deliveryOutcome: 'no_active_devices',
      }),
    ].join('\n');

    const res = runVerifyCorrelation(smokeJson, workerLogs);
    expect(res.status).toBe(0);
    expect(JSON.parse(res.stdout)).toEqual({
      ok: true,
      reminderId,
      occurrenceId,
      bullmqJobId: `occ_${occurrenceId}`,
      dispatchSource: 'bullmq_worker',
      deliveryOutcome: 'no_active_devices',
    });
  });

  it('rejects missing reminderId, unrelated reminder logs, and mongo_poll_reconciler fallback', () => {
    const missingId = runVerifyCorrelation(JSON.stringify({ ok: true, reminderId: '' }), '');
    expect(missingId.status).toBe(1);
    expect(missingId.stderr).toMatch(/missing a non-empty reminderId/i);

    const unrelatedLogs = [
      JSON.stringify({
        event: 'reminder.bullmq_job_received',
        reminderId: 'other-reminder',
        occurrenceId: 'other-occ',
      }),
      JSON.stringify({
        event: 'reminder.delivered',
        reminderId: 'other-reminder',
        occurrenceId: 'other-occ',
        dispatchSource: 'bullmq_worker',
        deliveryOutcome: 'no_active_devices',
      }),
    ].join('\n');
    const unrelated = runVerifyCorrelation(JSON.stringify({ ok: true, reminderId }), unrelatedLogs);
    expect(unrelated.status).toBe(1);
    expect(unrelated.stderr).toMatch(/No worker log records matched/);

    const fallbackLogs = [
      JSON.stringify({
        event: 'reminder.bullmq_job_received',
        reminderId,
        occurrenceId,
      }),
      JSON.stringify({
        event: 'reminder.delivered',
        reminderId,
        occurrenceId,
        dispatchSource: 'mongo_poll_reconciler',
        deliveryOutcome: 'no_active_devices',
      }),
    ].join('\n');
    const fallback = runVerifyCorrelation(JSON.stringify({ ok: true, reminderId }), fallbackLogs);
    expect(fallback.status).toBe(1);
    expect(fallback.stderr).toMatch(/non-BullMQ dispatchSource "mongo_poll_reconciler"/);
  });
});
