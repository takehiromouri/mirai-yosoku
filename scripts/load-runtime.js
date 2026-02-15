import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { deserialize } from 'node:v8';
import { DatabaseSync } from 'node:sqlite';
import { Phase1Engine } from '../packages/core/src/engine.js';
import { createApiPersistence } from '../apps/api/src/persistence.js';

const root = path.resolve('.');
const runStartedAt = new Date();
const runId = runStartedAt.toISOString().replace(/[:.]/g, '-');
const artifactDir = path.join(root, 'artifacts/load', runId);

function parsePositiveIntList(value, fallback) {
  const source = typeof value === 'string' && value.trim() ? value : fallback;
  const parsed = source
    .split(',')
    .map((item) => Number(item.trim()))
    .filter((item) => Number.isFinite(item) && item > 0)
    .map((item) => Math.floor(item));
  if (parsed.length === 0) {
    throw new Error(`Invalid integer list: ${source}`);
  }
  return [...new Set(parsed)];
}

const config = {
  port: Number(process.env.LOAD_PORT ?? '3205'),
  users: Number(process.env.LOAD_USERS ?? '200'),
  durationSeconds: Number(process.env.LOAD_DURATION_SECONDS ?? '20'),
  warmupSeconds: Number(process.env.LOAD_WARMUP_SECONDS ?? '5'),
  sharesPerTrade: Number(process.env.LOAD_SHARES_PER_TRADE ?? '1'),
  outboxPrimeUsers: Number(process.env.LOAD_OUTBOX_PRIME_USERS ?? '200'),
  outboxWaitSeconds: Number(process.env.LOAD_OUTBOX_WAIT_SECONDS ?? '60'),
  tradeRateLimitPerUserPerMinute: Number(process.env.LOAD_TRADE_RATE_LIMIT_PER_USER_PER_MINUTE ?? '20'),
  initialGrantPoints: Number(process.env.LOAD_INITIAL_GRANT_POINTS ?? '5000'),
  workerPollMs: Number(process.env.LOAD_WORKER_POLL_MS ?? '200'),
  workerJobBatchSize: Number(process.env.LOAD_WORKER_JOB_BATCH_SIZE ?? '100'),
  workerMetricsIntervalSeconds: Number(process.env.LOAD_WORKER_METRICS_INTERVAL_SECONDS ?? '15'),
  outboxDeliveryBatchSize: Number(process.env.LOAD_OUTBOX_DELIVERY_BATCH_SIZE ?? '1000'),
  housekeepingScanLimit: Number(process.env.LOAD_HOUSEKEEPING_SCAN_LIMIT ?? '20000'),
  targetDau: Number(process.env.LOAD_TARGET_DAU ?? '1000000'),
  assumedTradesPerDauPerDay: Number(process.env.LOAD_ASSUMED_TRADES_PER_DAU_PER_DAY ?? '6'),
  assumedPeakFactor: Number(process.env.LOAD_ASSUMED_PEAK_FACTOR ?? '8'),
  tradeWorkerStages: parsePositiveIntList(
    process.env.LOAD_WORKER_STAGES,
    process.env.LOAD_WORKERS ?? '5,8,12,16,20'
  ),
  apiInstances: Number(process.env.LOAD_API_INSTANCES ?? '12'),
  requiredCapacityFactor: Number(process.env.LOAD_REQUIRED_CAPACITY_FACTOR ?? '1.15')
};

for (const [key, value] of Object.entries(config)) {
  if (Array.isArray(value)) {
    continue;
  }
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`Invalid numeric config: ${key}=${value}`);
  }
}

const databasePath = path.join(root, 'data', `load-${runId}.sqlite`);
const apiLogPath = path.join(artifactDir, 'api.log');
const workerLogPath = path.join(artifactDir, 'worker.log');
const summaryPath = path.join(artifactDir, 'summary.json');
const requestsPath = path.join(artifactDir, 'failed-requests.json');

const serviceEnv = {
  ...process.env,
  DATABASE_URL: databasePath,
  APP_ENV: 'local',
  PORT: String(config.port),
  REQUEST_TRACE_ENABLED: 'false',
  FF_ENABLE_EVENT_INGESTION: 'false',
  FF_ENABLE_PUSH_NOTIFICATIONS: 'false',
  PUSH_PROVIDER: 'noop',
  ALLOWLIST_STRICT_MODE: 'false',
  WORKER_POLL_MS: String(config.workerPollMs),
  WORKER_JOB_BATCH_SIZE: String(config.workerJobBatchSize),
  WORKER_METRICS_INTERVAL_SECONDS: String(config.workerMetricsIntervalSeconds),
  OUTBOX_DELIVERY_BATCH_SIZE: String(config.outboxDeliveryBatchSize),
  HOUSEKEEPING_SCAN_LIMIT: String(config.housekeepingScanLimit),
  INITIAL_GRANT_POINTS: String(config.initialGrantPoints)
};

function spawnService(command, args, logPath, env) {
  const child = spawn(command, args, {
    cwd: root,
    env,
    stdio: ['ignore', 'pipe', 'pipe']
  });

  child.stdout.on('data', (chunk) => {
    writeFileSync(logPath, chunk, { flag: 'a' });
  });
  child.stderr.on('data', (chunk) => {
    writeFileSync(logPath, chunk, { flag: 'a' });
  });

  return child;
}

async function stopService(child) {
  if (!child || child.exitCode !== null) {
    return;
  }
  child.kill('SIGTERM');
  await Promise.race([
    new Promise((resolve) => child.once('exit', resolve)),
    sleep(5_000)
  ]);
  if (child.exitCode === null) {
    child.kill('SIGKILL');
    await new Promise((resolve) => child.once('exit', resolve));
  }
}

async function waitForHealth(baseUrl, timeoutMs = 30_000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const response = await fetch(`${baseUrl}/healthz`);
      if (response.ok) {
        return;
      }
    } catch {
      // ignore while booting
    }
    await sleep(250);
  }
  throw new Error('API health check timed out');
}

function idem() {
  return randomUUID();
}

function ipForIndex(index) {
  const a = Math.floor(index / (255 * 255)) % 255;
  const b = Math.floor(index / 255) % 255;
  const c = (index % 255) + 1;
  return `10.${a}.${b}.${c}`;
}

function phoneForIndex(index) {
  const suffix = String(index + 1).padStart(8, '0').slice(-8);
  return `+8190${suffix}`;
}

function percentile(values, p) {
  if (values.length === 0) {
    return 0;
  }
  const sorted = [...values].sort((a, b) => a - b);
  const position = Math.max(0, Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[position];
}

function classifyStatus(status) {
  if (status >= 500) {
    return '5xx';
  }
  if (status >= 400) {
    return '4xx';
  }
  if (status >= 300) {
    return '3xx';
  }
  if (status >= 200) {
    return '2xx';
  }
  if (status > 0) {
    return '1xx';
  }
  return 'network';
}

function readStateSummary() {
  const db = new DatabaseSync(databasePath);
  try {
    const row = db.prepare('SELECT state_blob, updated_at FROM engine_state_snapshots WHERE id = 1').get();
    if (!row) {
      return {
        outbox: { pending: 0, delivered: 0, failed: 0 },
        notifications: 0,
        jobsQueued: 0,
        stateUpdatedAt: null
      };
    }
    const blob = row.state_blob instanceof Uint8Array ? row.state_blob : Buffer.from(String(row.state_blob));
    const state = deserialize(blob);
    const outboxRows = [...state.outboxEvents.values()];
    const pending = outboxRows.filter((event) => event.status === 'pending').length;
    const delivered = outboxRows.filter((event) => event.status === 'delivered').length;
    const failed = outboxRows.filter((event) => event.status === 'failed').length;
    const jobsQueued = [...state.jobs.values()].filter((job) => job.status === 'queued').length;
    return {
      outbox: { pending, delivered, failed },
      notifications: state.notifications.size,
      jobsQueued,
      stateUpdatedAt: String(row.updated_at ?? null)
    };
  } finally {
    db.close();
  }
}

function seededEngineConfig() {
  return {
    allowlistStrictMode: false,
    ffEnableEventIngestion: false,
    ffEnablePushNotifications: false,
    pushProvider: 'noop',
    requestTraceEnabled: false,
    initialGrantPoints: config.initialGrantPoints,
    housekeepingScanLimit: config.housekeepingScanLimit,
    outboxDeliveryBatchSize: config.outboxDeliveryBatchSize
  };
}

function seedDataset() {
  const persistence = createApiPersistence({ databaseUrl: databasePath });
  const engine = new Phase1Engine(seededEngineConfig());

  const admin = [...engine.state.adminUsers.values()].find((row) => row.email === 'market@example.com');
  if (!admin) {
    throw new Error('market admin seed missing');
  }

  const adminLogin = engine.adminAuthLogin({
    email: 'market@example.com',
    password: 'market-pass',
    ip: '127.0.0.1',
    idempotencyKey: 'seed-admin-login'
  });

  const now = Date.now();
  const created = engine.createMarket({
    adminId: admin.id,
    requestId: 'load-seed-market',
    idempotencyKey: 'load-seed-market',
    title: 'Load Harness Market',
    description: 'Synthetic market for reproducible trade load tests',
    category: 'スポーツ',
    options: [
      { label: 'はい', display_order: 1 },
      { label: 'いいえ', display_order: 2 }
    ],
    closeAt: new Date(now + 24 * 60 * 60 * 1000).toISOString(),
    resolutionDate: new Date(now + 25 * 60 * 60 * 1000).toISOString(),
    resolutionCriteria: 'official result',
    resolutionSourceHint: 'https://news.web.nhk/articles/load-harness',
    status: 'open',
    reason: 'load harness seed'
  });

  const marketId = created.market_id;
  const marketOptions = engine.marketOptionsForMarket(marketId);
  if (marketOptions.length < 2) {
    throw new Error('seed market options missing');
  }

  const users = [];
  for (let i = 0; i < config.users; i += 1) {
    const auth = engine.authSocial({
      idempotencyKey: `seed-auth-${i}`,
      provider: 'google',
      providerToken: JSON.stringify({
        provider_user_id: `load-user-${i}`,
        email: `load-user-${i}@example.com`
      }),
      inviteCode: null,
      ip: ipForIndex(i)
    });

    const userId = auth.user.id;
    engine.onboardingComplete({
      idempotencyKey: `seed-onboarding-${i}`,
      userId,
      displayName: `Load User ${i}`,
      avatarUrl: null,
      gender: 'no_answer',
      birthDate: '1990-01-01',
      inviteCode: null,
      deviceId: `load-device-${i}`
    });

    const start = engine.phoneStart({
      idempotencyKey: `seed-phone-start-${i}`,
      userId,
      phoneE164: phoneForIndex(i),
      ip: `172.${Math.floor(i / 255) % 255}.${i % 255}.10`
    });

    engine.phoneConfirm({
      idempotencyKey: `seed-phone-confirm-${i}`,
      userId,
      verificationId: start.verification_id,
      otp: engine.config.smsOtpTestCode
    });

    users.push({
      userId,
      accessToken: auth.access_token,
      openShares: 0,
      nextTradeAtMs: 0
    });
  }

  persistence.persistEngine(engine);
  persistence.close();

  return {
    adminAccessToken: adminLogin.access_token,
    marketId,
    optionId: marketOptions[0].id,
    users
  };
}

async function postJson(baseUrl, pathName, body, accessToken) {
  const started = process.hrtime.bigint();
  let response = null;
  let payload = {};
  let status = 0;

  try {
    response = await fetch(`${baseUrl}${pathName}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': idem(),
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {})
      },
      body: JSON.stringify(body)
    });
    status = response.status;
    payload = await response.json().catch(() => ({}));
  } catch (error) {
    payload = {
      error: {
        code: 'NETWORK_ERROR',
        message: error instanceof Error ? error.message : String(error)
      }
    };
  }

  const latencyMs = Number(process.hrtime.bigint() - started) / 1_000_000;
  return { status, payload, latencyMs, ok: response?.ok ?? false };
}

function resetTradeSessions(sessions) {
  for (const session of sessions) {
    session.openShares = 0;
    session.nextTradeAtMs = 0;
  }
}

async function runTradeLoad(baseUrl, sessions, workers) {
  const failedRequestsByKey = new Map();
  const statusCounts = new Map();
  const statusFamilies = new Map();
  const errorCodeCounts = new Map();
  const latencies = [];
  let total = 0;
  let successes = 0;

  async function runWorker(workerIndex, durationEndMs) {
    let step = 0;
    const minSpacingMs = Math.ceil(60_000 / config.tradeRateLimitPerUserPerMinute);

    while (Date.now() < durationEndMs) {
      let session = null;
      let earliestNextTradeAtMs = Number.POSITIVE_INFINITY;

      for (let attempts = 0; attempts < sessions.length; attempts += 1) {
        const candidate = sessions[(workerIndex + step * workers + attempts) % sessions.length];
        earliestNextTradeAtMs = Math.min(earliestNextTradeAtMs, candidate.nextTradeAtMs);
        if (Date.now() >= candidate.nextTradeAtMs) {
          candidate.nextTradeAtMs = Date.now() + minSpacingMs;
          session = candidate;
          step += attempts;
          break;
        }
      }

      if (!session) {
        const waitMs = Math.max(1, Math.min(50, earliestNextTradeAtMs - Date.now()));
        await sleep(waitMs);
        step += 1;
        continue;
      }

      const requestStartedAtMs = Date.now();
      const side = session.openShares > 0 ? 'sell' : 'buy';
      const tradeBody = side === 'buy'
        ? {
          option_id: config.optionId,
          side,
          shares: config.sharesPerTrade,
          max_cost_points: 100_000
        }
        : {
          option_id: config.optionId,
          side,
          shares: config.sharesPerTrade,
          min_proceeds_points: 0
        };

      const result = await postJson(baseUrl, '/api/trades', tradeBody, session.accessToken);
      total += 1;
      latencies.push(result.latencyMs);

      statusCounts.set(result.status, (statusCounts.get(result.status) ?? 0) + 1);
      const family = classifyStatus(result.status);
      statusFamilies.set(family, (statusFamilies.get(family) ?? 0) + 1);

      if (result.status >= 200 && result.status < 300) {
        successes += 1;
        session.openShares += side === 'buy' ? config.sharesPerTrade : -config.sharesPerTrade;
        if (session.openShares < 0) {
          session.openShares = 0;
        }
      } else {
        const code = String(result.payload?.error?.code ?? `HTTP_${result.status || '0'}`);
        errorCodeCounts.set(code, (errorCodeCounts.get(code) ?? 0) + 1);
        const failedKey = `${result.status}:${code}`;
        const existingExample = failedRequestsByKey.get(failedKey) ?? {
          status: result.status,
          code,
          message: String(result.payload?.error?.message ?? ''),
          side,
          shares: config.sharesPerTrade,
          count: 0
        };
        existingExample.count += 1;
        if (failedRequestsByKey.size < 50 || failedRequestsByKey.has(failedKey)) {
          failedRequestsByKey.set(failedKey, existingExample);
        }
        if (code === 'INSUFFICIENT_SHARES') {
          session.openShares = 0;
        } else if (code === 'RATE_LIMITED') {
          session.nextTradeAtMs = Math.max(session.nextTradeAtMs, requestStartedAtMs + 2 * minSpacingMs);
        }
      }

      step += 1;
    }
  }

  resetTradeSessions(sessions);
  const warmupEndMs = Date.now() + config.warmupSeconds * 1000;
  await Promise.all(Array.from({ length: workers }, (_, index) => runWorker(index, warmupEndMs)));

  total = 0;
  successes = 0;
  latencies.length = 0;
  statusCounts.clear();
  statusFamilies.clear();
  errorCodeCounts.clear();
  failedRequestsByKey.clear();
  resetTradeSessions(sessions);

  const measuredEndMs = Date.now() + config.durationSeconds * 1000;
  await Promise.all(Array.from({ length: workers }, (_, index) => runWorker(index, measuredEndMs)));

  const durationSeconds = config.durationSeconds;
  const networkErrors = statusFamilies.get('network') ?? 0;
  const serverErrors = statusFamilies.get('5xx') ?? 0;
  const availability = total > 0 ? (total - serverErrors) / total : 0;

  return {
    workers,
    total_requests: total,
    successful_requests: successes,
    success_rate: total > 0 ? successes / total : 0,
    server_error_rate: total > 0 ? serverErrors / total : 0,
    network_error_rate: total > 0 ? networkErrors / total : 0,
    availability,
    throughput_rps: total / durationSeconds,
    latency_ms: {
      p50: percentile(latencies, 50),
      p95: percentile(latencies, 95),
      p99: percentile(latencies, 99),
      max: latencies.length > 0 ? Math.max(...latencies) : 0
    },
    status_counts: Object.fromEntries([...statusCounts.entries()].sort((a, b) => a[0] - b[0])),
    status_family_counts: Object.fromEntries([...statusFamilies.entries()].sort((a, b) => a[0].localeCompare(b[0]))),
    error_code_counts: Object.fromEntries([...errorCodeCounts.entries()].sort((a, b) => b[1] - a[1])),
    failed_request_examples: [...failedRequestsByKey.values()]
  };
}

function isLatencySafeStage(stage) {
  return (
    stage.latency_ms.p95 < 400
    && stage.server_error_rate < 0.001
    && stage.network_error_rate < 0.001
  );
}

function summarizeTradeStages(tradeStages) {
  // Capacity is anchored to the fastest stage that still meets latency/error SLOs.
  const passingStages = tradeStages.filter((stage) => isLatencySafeStage(stage));
  const bestStage = passingStages.length > 0
    ? passingStages.reduce((current, candidate) => (
      candidate.throughput_rps > current.throughput_rps ? candidate : current
    ))
    : null;

  return {
    stages: tradeStages,
    passing_stages: passingStages.map((stage) => stage.workers),
    best_latency_safe_stage: bestStage
  };
}

async function runOutboxFanoutScenario(baseUrl, sessions, adminAccessToken) {
  const primeCount = Math.min(config.outboxPrimeUsers, sessions.length);
  for (let i = 0; i < primeCount; i += 1) {
    const session = sessions[i];
    if (session.openShares > 0) {
      continue;
    }
    const trade = await postJson(
      baseUrl,
      '/api/trades',
      {
        option_id: config.optionId,
        side: 'buy',
        shares: 1,
        max_cost_points: 100_000
      },
      session.accessToken
    );
    if (trade.status >= 200 && trade.status < 300) {
      session.openShares = 1;
    }
  }

  const before = readStateSummary();
  const beforeOutboxTotal = before.outbox.pending + before.outbox.delivered + before.outbox.failed;

  const voidResponse = await postJson(
    baseUrl,
    `/api/admin/markets/${config.marketId}/void`,
    { reason: 'load harness outbox fanout scenario' },
    adminAccessToken
  );

  const waitedAt = Date.now();
  const timeoutMs = config.outboxWaitSeconds * 1000;
  let after = before;

  while (Date.now() - waitedAt < timeoutMs) {
    after = readStateSummary();
    const outboxTotal = after.outbox.pending + after.outbox.delivered + after.outbox.failed;
    const outboxCreated = outboxTotal >= beforeOutboxTotal + 1;
    if (outboxCreated && after.outbox.pending === 0) {
      break;
    }
    await sleep(Math.max(100, config.workerPollMs));
  }

  const outboxAfterTotal = after.outbox.pending + after.outbox.delivered + after.outbox.failed;
  const drainCompleted = outboxAfterTotal >= beforeOutboxTotal + 1 && after.outbox.pending === 0;

  return {
    prime_participants: primeCount,
    void_status: voidResponse.status,
    void_error_code: voidResponse.payload?.error?.code ?? null,
    void_latency_ms: voidResponse.latencyMs,
    before,
    after,
    drain_completed: drainCompleted
  };
}

async function run() {
  mkdirSync(artifactDir, { recursive: true });
  writeFileSync(apiLogPath, '');
  writeFileSync(workerLogPath, '');

  for (const pathToRemove of [databasePath, `${databasePath}-shm`, `${databasePath}-wal`]) {
    rmSync(pathToRemove, { force: true });
  }

  const seeded = seedDataset();
  config.marketId = seeded.marketId;
  config.optionId = seeded.optionId;

  const baseUrl = `http://127.0.0.1:${config.port}`;
  const api = spawnService('node', ['apps/api/src/server.js'], apiLogPath, serviceEnv);
  const worker = spawnService('node', ['apps/worker/src/worker.js'], workerLogPath, serviceEnv);

  let summary = null;
  try {
    await waitForHealth(baseUrl);

    // Probe several concurrency levels and keep the best latency-safe stage.
    const tradeStages = [];
    for (const stageWorkers of config.tradeWorkerStages) {
      // eslint-disable-next-line no-console
      console.log(`running trade load stage with workers=${stageWorkers}`);
      const stageMetrics = await runTradeLoad(baseUrl, seeded.users, stageWorkers);
      tradeStages.push(stageMetrics);
    }
    const tradeStageSummary = summarizeTradeStages(tradeStages);
    const tradeMetrics = tradeStageSummary.best_latency_safe_stage ?? tradeStages[tradeStages.length - 1];

    const outboxMetrics = await runOutboxFanoutScenario(baseUrl, seeded.users, seeded.adminAccessToken);

    const requiredAverageRps = (config.targetDau * config.assumedTradesPerDauPerDay) / 86_400;
    const requiredPeakRps = requiredAverageRps * config.assumedPeakFactor;
    // Convert single-instance sustainable throughput into cluster headroom.
    const requiredPeakRpsWithBuffer = requiredPeakRps * config.requiredCapacityFactor;
    const sustainableRpsPerInstance = tradeStageSummary.best_latency_safe_stage?.throughput_rps ?? 0;
    const estimatedClusterPeakRps = sustainableRpsPerInstance * config.apiInstances;
    const requiredInstanceCount = sustainableRpsPerInstance > 0
      ? Math.ceil(requiredPeakRpsWithBuffer / sustainableRpsPerInstance)
      : null;
    const peakHeadroomRatio = requiredPeakRpsWithBuffer > 0
      ? estimatedClusterPeakRps / requiredPeakRpsWithBuffer
      : 0;
    const perInstanceRateLimitCapRps = (config.users * config.tradeRateLimitPerUserPerMinute) / 60;

    const gates = {
      trade_latency_safe_stage_found: Boolean(tradeStageSummary.best_latency_safe_stage),
      trade_server_error_rate_under_0_1_percent: tradeMetrics.server_error_rate < 0.001,
      trade_network_error_rate_under_0_1_percent: tradeMetrics.network_error_rate < 0.001,
      outbox_drain_completed: outboxMetrics.drain_completed,
      cluster_peak_headroom_at_or_above_1x: estimatedClusterPeakRps >= requiredPeakRpsWithBuffer
    };

    summary = {
      run_id: runId,
      started_at: runStartedAt.toISOString(),
      completed_at: new Date().toISOString(),
      config,
      assumptions: {
        target_dau: config.targetDau,
        assumed_trades_per_dau_per_day: config.assumedTradesPerDauPerDay,
        assumed_peak_factor: config.assumedPeakFactor,
        required_average_rps: requiredAverageRps,
        required_peak_rps: requiredPeakRps,
        required_peak_rps_with_buffer: requiredPeakRpsWithBuffer
      },
      trade_stage_metrics: tradeStageSummary.stages,
      trade_stage_pass_workers: tradeStageSummary.passing_stages,
      trade_metrics: tradeMetrics,
      capacity_model: {
        api_instances: config.apiInstances,
        required_capacity_factor: config.requiredCapacityFactor,
        per_instance_rate_limit_cap_rps: perInstanceRateLimitCapRps,
        sustainable_rps_per_instance: sustainableRpsPerInstance,
        estimated_cluster_peak_rps: estimatedClusterPeakRps,
        estimated_instances_required: requiredInstanceCount,
        peak_headroom_ratio: peakHeadroomRatio
      },
      outbox_fanout_metrics: outboxMetrics,
      gates,
      overall_pass: Object.values(gates).every(Boolean),
      artifacts: {
        api_log: apiLogPath,
        worker_log: workerLogPath,
        failed_requests: requestsPath
      }
    };

    writeFileSync(
      requestsPath,
      JSON.stringify(
        tradeStageSummary.stages.map((stage) => ({
          workers: stage.workers,
          failed_request_examples: stage.failed_request_examples
        })),
        null,
        2
      )
    );
    writeFileSync(summaryPath, JSON.stringify(summary, null, 2));

    // eslint-disable-next-line no-console
    console.log(`load harness complete: ${summary.overall_pass ? 'PASS' : 'FAIL'}`);
    // eslint-disable-next-line no-console
    console.log(`summary: ${summaryPath}`);
  } finally {
    await stopService(worker);
    await stopService(api);
  }

  if (!summary?.overall_pass) {
    process.exitCode = 1;
  }
}

run().catch((error) => {
  const crashSummary = {
    run_id: runId,
    started_at: runStartedAt.toISOString(),
    failed_at: new Date().toISOString(),
    error: error instanceof Error ? error.message : String(error),
    config
  };
  mkdirSync(artifactDir, { recursive: true });
  writeFileSync(summaryPath, JSON.stringify(crashSummary, null, 2));
  // eslint-disable-next-line no-console
  console.error('load harness failed', error);
  process.exit(1);
});
