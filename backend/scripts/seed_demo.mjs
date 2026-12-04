/**
 * Synthetic demo seed script for Friday presentation against running API.
 * Uses synthetic demo credentials and tasks (zero secrets committed).
 * Usage:
 *   API_BASE_URL=http://127.0.0.1:5000 node scripts/seed_demo.mjs
 */
const baseUrl = (process.env.API_BASE_URL ?? 'http://127.0.0.1:5000').replace(/\/+$/, '');
const demoEmail = process.env.DEMO_USER_EMAIL ?? 'demo.presenter@nuhvin.example';
const demoPassword = process.env.DEMO_USER_PASSWORD ?? 'DemoPresenterPass2026';
const demoName = process.env.DEMO_USER_NAME ?? 'Aarav Demo';
const demoPhone = process.env.DEMO_USER_PHONE ?? '+919876543210';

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
  const health = await requestJson('/health/ready');
  if (health.status !== 200) {
    throw new Error(`API not ready at ${baseUrl}: ${health.status}`);
  }

  // Register synthetic user (ignore 409 if already seeded)
  await requestJson('/api/v1/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      name: demoName,
      email: demoEmail,
      password: demoPassword,
      phone: demoPhone,
    }),
  });

  const login = await requestJson('/api/v1/auth/login', {
    method: 'POST',
    body: JSON.stringify({
      email: demoEmail,
      password: demoPassword,
      deviceId: 'demo-seed-cli',
    }),
  });
  if (login.status !== 200 || !login.body?.data?.accessToken) {
    throw new Error(`Demo login failed: ${login.status} ${JSON.stringify(login.body)}`);
  }

  const authHeaders = { Authorization: `Bearer ${login.body.data.accessToken}` };
  const now = Date.now();
  const isoOffset = (deltaMs) => new Date(now + deltaMs).toISOString();

  const existing = await requestJson('/api/v1/tasks?limit=20&includeSummary=true', {
    headers: authHeaders,
  });
  if ((existing.body?.data?.items?.length ?? 0) > 0) {
    process.stdout.write(
      `${JSON.stringify({ ok: true, alreadySeeded: true, summary: existing.body.data.summary })}\n`,
    );
    return;
  }

  const seedSpecs = [
    {
      key: 'demo-seed-overdue-1',
      title: 'Finalize sprint release notes',
      description: 'Review open tasks and publish summary for Friday demo.',
      category: 'Work',
      priority: 'high',
      dueDate: isoOffset(-3 * 60 * 60 * 1000),
      complete: false,
    },
    {
      key: 'demo-seed-pending-1',
      title: 'Prepare architecture walkthrough deck',
      description: 'Verify API, worker, and local alert flow.',
      category: 'Work',
      priority: 'high',
      dueDate: isoOffset(4 * 60 * 60 * 1000),
      complete: false,
    },
    {
      key: 'demo-seed-inprogress-1',
      title: 'Review weekly groceries checklist',
      description: 'Personal errands before evening.',
      category: 'Personal',
      priority: 'medium',
      dueDate: isoOffset(26 * 60 * 60 * 1000),
      complete: false,
      inProgress: true,
    },
    {
      key: 'demo-seed-completed-1',
      title: 'Verify MongoDB demo database indexes',
      description: 'Confirmed additive indexes for tasks and reminders.',
      category: 'Ops',
      priority: 'low',
      dueDate: isoOffset(-24 * 60 * 60 * 1000),
      complete: true,
    },
  ];

  const createdTasks = [];
  for (const spec of seedSpecs) {
    const res = await requestJson('/api/v1/tasks', {
      method: 'POST',
      headers: { ...authHeaders, 'Idempotency-Key': spec.key },
      body: JSON.stringify({
        title: spec.title,
        description: spec.description,
        category: spec.category,
        priority: spec.priority,
        dueDate: spec.dueDate,
      }),
    });
    if (res.status !== 201 && res.status !== 200) {
      throw new Error(`Seed task failed: ${res.status} ${JSON.stringify(res.body)}`);
    }
    const task = res.body.data.task;
    if (spec.inProgress && task.status === 'pending') {
      await requestJson(`/api/v1/tasks/${task.id}`, {
        method: 'PATCH',
        headers: authHeaders,
        body: JSON.stringify({ version: task.version, status: 'in_progress' }),
      });
    }
    if (spec.complete && task.status !== 'completed') {
      await requestJson(`/api/v1/tasks/${task.id}/complete`, {
        method: 'PATCH',
        headers: authHeaders,
        body: JSON.stringify({ version: task.version }),
      });
    }
    createdTasks.push(task);
  }

  // Seed one recurring DAILY reminder on the upcoming high-priority task
  const recurringTarget = createdTasks[1];
  if (recurringTarget) {
    await requestJson('/api/v1/reminders', {
      method: 'POST',
      headers: { ...authHeaders, 'Idempotency-Key': 'demo-seed-rem-daily-1' },
      body: JSON.stringify({
        taskId: recurringTarget.id,
        scheduledAt: isoOffset(60 * 60 * 1000),
        timezone: 'Asia/Kolkata',
        repeatRule: 'DAILY',
      }),
    });
  }

  const finalDashboard = await requestJson('/api/v1/tasks?limit=20&includeSummary=true', {
    headers: authHeaders,
  });
  process.stdout.write(
    `${JSON.stringify({ ok: true, alreadySeeded: false, email: demoEmail, summary: finalDashboard.body?.data?.summary })}\n`,
  );
}

main().catch((err) => {
  process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
