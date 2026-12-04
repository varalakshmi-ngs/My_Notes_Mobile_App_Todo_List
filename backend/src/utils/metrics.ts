import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { ReminderQueuePort } from '../jobs/reminderQueue.js';
import type { OccurrenceMetricsSnapshot } from '../repositories/reminderOccurrence.repository.js';

const LATENCY_BUCKETS_MS = [10, 25, 50, 100, 250, 500, 1000, 2500] as const;

export class AppMetricsRegistry {
  private readonly requestCounts = new Map<string, number>();
  private readonly bucketCounts: number[] = LATENCY_BUCKETS_MS.map(() => 0);
  private totalDurationCount = 0;
  private totalDurationSumMs = 0;
  private total429Count = 0;
  private total5xxCount = 0;
  private totalAuth401Count = 0;

  recordHttpResponse(input: { method: string; status: number; durationMs: number }): void {
    const method = input.method.toUpperCase();
    const statusClass = `${Math.floor(input.status / 100)}xx`;
    const key = `${method}|${statusClass}`;
    this.requestCounts.set(key, (this.requestCounts.get(key) ?? 0) + 1);

    if (input.status === 429) {
      this.total429Count += 1;
    }
    if (input.status >= 500) {
      this.total5xxCount += 1;
    }
    if (input.status === 401) {
      this.totalAuth401Count += 1;
    }

    const boundedDuration = Math.max(0, input.durationMs);
    this.totalDurationCount += 1;
    this.totalDurationSumMs += boundedDuration;
    for (let i = 0; i < LATENCY_BUCKETS_MS.length; i += 1) {
      const bound = LATENCY_BUCKETS_MS[i];
      if (bound !== undefined && boundedDuration <= bound) {
        this.bucketCounts[i] = (this.bucketCounts[i] ?? 0) + 1;
      }
    }
  }

  middleware(): RequestHandler {
    return (req: Request, res: Response, next: NextFunction): void => {
      if (req.path === '/metrics') {
        next();
        return;
      }
      const startNs = process.hrtime.bigint();
      res.on('finish', () => {
        const durationMs = Number(process.hrtime.bigint() - startNs) / 1_000_000;
        this.recordHttpResponse({
          method: req.method,
          status: res.statusCode,
          durationMs,
        });
      });
      next();
    };
  }

  renderPrometheusText(input: {
    dbReady: boolean;
    queueReady: boolean;
    queueWaiting: number;
    queueDelayed: number;
    queueActive: number;
    occurrences: OccurrenceMetricsSnapshot | null;
  }): string {
    const lines: string[] = [
      '# HELP nuhvin_http_requests_total Total HTTP requests by method and status class',
      '# TYPE nuhvin_http_requests_total counter',
    ];

    for (const [key, count] of this.requestCounts.entries()) {
      const [method, statusClass] = key.split('|');
      lines.push(
        `nuhvin_http_requests_total{method="${method}",status_class="${statusClass}"} ${count}`,
      );
    }

    lines.push(
      '# HELP nuhvin_http_429_total Total HTTP 429 rate-limited responses',
      '# TYPE nuhvin_http_429_total counter',
      `nuhvin_http_429_total ${this.total429Count}`,
      '# HELP nuhvin_http_5xx_total Total HTTP 5xx server error responses',
      '# TYPE nuhvin_http_5xx_total counter',
      `nuhvin_http_5xx_total ${this.total5xxCount}`,
      '# HELP nuhvin_auth_401_total Total HTTP 401 unauthorized responses',
      '# TYPE nuhvin_auth_401_total counter',
      `nuhvin_auth_401_total ${this.totalAuth401Count}`,
      '# HELP nuhvin_http_request_duration_ms HTTP request duration histogram in milliseconds',
      '# TYPE nuhvin_http_request_duration_ms histogram',
    );

    for (let i = 0; i < LATENCY_BUCKETS_MS.length; i += 1) {
      lines.push(
        `nuhvin_http_request_duration_ms_bucket{le="${LATENCY_BUCKETS_MS[i]}"} ${this.bucketCounts[i] ?? 0}`,
      );
    }
    lines.push(
      `nuhvin_http_request_duration_ms_bucket{le="+Inf"} ${this.totalDurationCount}`,
      `nuhvin_http_request_duration_ms_sum ${Math.round(this.totalDurationSumMs * 100) / 100}`,
      `nuhvin_http_request_duration_ms_count ${this.totalDurationCount}`,
      '# HELP nuhvin_db_ready MongoDB readiness status (1 = ready, 0 = unavailable)',
      '# TYPE nuhvin_db_ready gauge',
      `nuhvin_db_ready ${input.dbReady ? 1 : 0}`,
      '# HELP nuhvin_reminder_queue_ready Reminder queue readiness status (1 = ready, 0 = degraded)',
      '# TYPE nuhvin_reminder_queue_ready gauge',
      `nuhvin_reminder_queue_ready ${input.queueReady ? 1 : 0}`,
      '# HELP nuhvin_reminder_queue_jobs Reminder queue job depth by state',
      '# TYPE nuhvin_reminder_queue_jobs gauge',
      `nuhvin_reminder_queue_jobs{state="waiting"} ${input.queueWaiting}`,
      `nuhvin_reminder_queue_jobs{state="delayed"} ${input.queueDelayed}`,
      `nuhvin_reminder_queue_jobs{state="active"} ${input.queueActive}`,
    );

    if (input.occurrences !== null) {
      lines.push(
        '# HELP nuhvin_reminder_occurrences Reminder occurrences by status',
        '# TYPE nuhvin_reminder_occurrences gauge',
        `nuhvin_reminder_occurrences{status="scheduled"} ${input.occurrences.scheduledCount}`,
        `nuhvin_reminder_occurrences{status="retry_wait"} ${input.occurrences.retryWaitCount}`,
        `nuhvin_reminder_occurrences{status="processing"} ${input.occurrences.processingCount}`,
        `nuhvin_reminder_occurrences{status="dead_letter"} ${input.occurrences.deadLetterCount}`,
        '# HELP nuhvin_reminder_pending_outbox Pending outbox occurrences awaiting queue enqueue',
        '# TYPE nuhvin_reminder_pending_outbox gauge',
        `nuhvin_reminder_pending_outbox ${input.occurrences.pendingOutboxCount}`,
        '# HELP nuhvin_reminder_oldest_due_age_ms Age in milliseconds of oldest overdue occurrence',
        '# TYPE nuhvin_reminder_oldest_due_age_ms gauge',
        `nuhvin_reminder_oldest_due_age_ms ${input.occurrences.oldestDueAgeMs}`,
      );
    }

    return `${lines.join('\n')}\n`;
  }
}

export async function collectOperationalMetricsText(input: {
  registry: AppMetricsRegistry;
  checkDatabaseReady: () => Promise<boolean>;
  reminderQueue: ReminderQueuePort;
  getOccurrenceMetrics: (now: Date) => Promise<OccurrenceMetricsSnapshot>;
}): Promise<string> {
  const [dbReady, queueMetrics] = await Promise.all([
    input.checkDatabaseReady().catch(() => false),
    input.reminderQueue.getMetrics().catch(() => ({
      mode: input.reminderQueue.mode,
      connected: false,
      waiting: 0,
      delayed: 0,
      active: 0,
    })),
  ]);

  let occurrences: OccurrenceMetricsSnapshot | null = null;
  if (dbReady) {
    occurrences = await input.getOccurrenceMetrics(new Date()).catch(() => null);
  }

  return input.registry.renderPrometheusText({
    dbReady,
    queueReady: queueMetrics.connected,
    queueWaiting: queueMetrics.waiting,
    queueDelayed: queueMetrics.delayed,
    queueActive: queueMetrics.active,
    occurrences,
  });
}
