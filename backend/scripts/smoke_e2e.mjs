/**
 * End-to-end HTTP -> API -> Worker reminder delivery smoke check.
 * Works against both REMINDER_QUEUE_MODE=bullmq (Docker/CI Redis) and mongo_poll (local).
 * Usage:
 *   API_BASE_URL=http://127.0.0.1:5000 node scripts/smoke_e2e.mjs
 */
const baseUrl = (process.env.API_BASE_URL ?? 'http://127.0.0.1:5000').replace(/\/+$/, '');
const timeoutMs = Number.parseInt(process.env.SMOKE_TIMEOUT_MS ?? '25000', 10);

async function requestJson(path, options = {}) {
  const resp = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers ?? {}),
    },
  });
  const text = await resp.text();
  let body = null;
  try {
    body = text.length > 0 ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  return { status: resp.status, body };
}

async function main() {
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const email = `smoke-${suffix}@example.com`;
  const password = 'SmokePassphrase2026!';
  const phone = '+919876543210';

  let health = null;
  const readyDeadline = Date.now() + 10_000;
  while (Date.now() < readyDeadline) {
    try {
      health = await requestJson('/health/ready');
      if (health.status === 200) {
        break;
      }
    } catch {
      // Server may still be starting up
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  if (health === null || health.status !== 200) {
    throw new Error(`Health ready check failed: ${health?.status} ${JSON.stringify(health?.body)}`);
  }

  const reg = await requestJson('/api/v1/auth/register', {
    method: 'POST',
    body: JSON.stringify({ name: 'Smoke User', email, password, phone }),
  });
  if (reg.status !== 201) {
    throw new Error(`Register failed: ${reg.status} ${JSON.stringify(reg.body)}`);
  }

  const login = await requestJson('/api/v1/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password, deviceId: `smoke-dev-${suffix}` }),
  });
  if (login.status !== 200 || !login.body?.data?.accessToken) {
    throw new Error(`Login failed: ${login.status} ${JSON.stringify(login.body)}`);
  }
  const token = login.body.data.accessToken;
  const authHeaders = { Authorization: `Bearer ${token}` };

  const taskRes = await requestJson('/api/v1/tasks', {
    method: 'POST',
    headers: { ...authHeaders, 'Idempotency-Key': `smoke-task-${suffix}` },
    body: JSON.stringify({
      title: 'Smoke E2E Reminder Task',
      priority: 'high',
      dueDate: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    }),
  });
  if (taskRes.status !== 201) {
    throw new Error(`Task create failed: ${taskRes.status} ${JSON.stringify(taskRes.body)}`);
  }
  const taskId = taskRes.body.data.task.id;

  const remRes = await requestJson('/api/v1/reminders', {
    method: 'POST',
    headers: { ...authHeaders, 'Idempotency-Key': `smoke-rem-${suffix}` },
    body: JSON.stringify({
      taskId,
      scheduledAt: new Date(Date.now() + 250).toISOString(),
      timezone: 'UTC',
      repeatRule: 'DAILY',
    }),
  });
  if (remRes.status !== 201) {
    throw new Error(`Reminder create failed: ${remRes.status} ${JSON.stringify(remRes.body)}`);
  }
  const reminderId = remRes.body.data.reminder.id;

  const deadline = Date.now() + timeoutMs;
  let detailBody = null;
  let processed = false;
  while (Date.now() < deadline) {
    const detail = await requestJson(`/api/v1/reminders/${reminderId}`, {
      headers: authHeaders,
    });
    if (detail.status === 200) {
      detailBody = detail.body?.data;
      if (
        detailBody?.reminder?.version >= 2 ||
        detailBody?.latestOccurrence?.status === 'sent'
      ) {
        processed = true;
        break;
      }
    }
    await new Promise((r) => setTimeout(r, 300));
  }

  if (!processed) {
    throw new Error(
      `Timed out waiting for worker to process reminder ${reminderId}: ${JSON.stringify(detailBody)}`,
    );
  }

  const cleanupDel = await requestJson(`/api/v1/reminders/${reminderId}`, {
    method: 'DELETE',
    headers: authHeaders,
  });
  if (cleanupDel.status !== 204) {
    throw new Error(`Cleanup delete reminder failed: ${cleanupDel.status}`);
  }

  process.stdout.write(
    JSON.stringify({
      ok: true,
      taskId,
      reminderId,
      reminderVersion: detailBody.reminder.version,
      lastTriggeredAt: detailBody.reminder.lastTriggeredAt,
      latestOccurrenceStatus: detailBody.latestOccurrence?.status ?? null,
      deliveryOutcome: detailBody.latestOccurrence?.deliveryOutcome ?? null,
    }) + '\n',
  );
}

main().catch((err) => {
  process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
