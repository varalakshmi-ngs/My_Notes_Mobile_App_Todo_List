import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

const missing = [];
if (!process.env.TEST_MONGODB_URI || process.env.TEST_MONGODB_URI.trim().length === 0) {
  missing.push('TEST_MONGODB_URI');
}
if (!process.env.REDIS_URL || process.env.REDIS_URL.trim().length === 0) {
  missing.push('REDIS_URL');
}

if (missing.length > 0) {
  console.error(
    `Release verification failed: missing required integration dependency environment variable(s): ${missing.join(', ')}.`,
  );
  process.exit(1);
}

const reportPath = resolve(process.cwd(), '.vitest-release-report.json');
rmSync(reportPath, { force: true });

try {
  const result = spawnSync(
    process.execPath,
    [
      resolve(process.cwd(), 'node_modules/vitest/vitest.mjs'),
      'run',
      '--reporter=default',
      '--reporter=json',
      `--outputFile=${reportPath}`,
    ],
    {
      stdio: 'inherit',
      env: process.env,
    },
  );

  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }

  if (!existsSync(reportPath)) {
    console.error('Release verification failed: Vitest JSON report was not generated.');
    process.exit(1);
  }

  const report = JSON.parse(readFileSync(reportPath, 'utf8'));
  const pending = Number(report.numPendingTests ?? 0) + Number(report.numTodoTests ?? 0);
  const failed = Number(report.numFailedTests ?? 0);
  const passed = Number(report.numPassedTests ?? 0);

  if (failed > 0 || pending > 0 || !report.success) {
    console.error(
      `Release verification failed: passed=${passed}, failed=${failed}, skipped=${pending}. Zero skipped or failed tests are allowed in release verification.`,
    );
    process.exit(1);
  }

  console.log(`Release verification passed with 0 skipped tests (${passed} passed).`);
} finally {
  rmSync(reportPath, { force: true });
}
