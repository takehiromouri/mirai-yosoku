import { Phase1Engine } from '../../../packages/core/src/engine.js';
import { nowUtcIso } from '../../../packages/core/src/time.js';
import { createApiPersistence } from '../../api/src/persistence.js';
import {
  createWorkerServices,
  deliverOutboxEvents,
  handleJob,
  handleJobFailure,
  scheduleRecurringJobs
} from './job-handlers.js';

const pollMs = Number(process.env.WORKER_POLL_MS ?? 5000);
const jobBatchSize = Number(process.env.WORKER_JOB_BATCH_SIZE ?? 20);
const metricsIntervalSeconds = Number(process.env.WORKER_METRICS_INTERVAL_SECONDS ?? 15);
const databaseUrl = process.env.DATABASE_URL ?? './data/phase1.sqlite';
const isPostgresMode = databaseUrl.startsWith('postgres://') || databaseUrl.startsWith('postgresql://');

const engine = new Phase1Engine();
const services = createWorkerServices(engine);
const persistence = isPostgresMode ? null : createApiPersistence();
let lastMetricsAtMs = 0;

function updateOperationalMetrics() {
  const now = Date.now();
  const queuedJobs = [...engine.state.jobs.values()].filter((job) => job.status === 'queued');
  const queuedByType = new Map();
  const knownJobTypes = new Set(
    [...engine.state.operationalMetrics.keys()]
      .filter((name) => name.startsWith('jobs.queue_depth.'))
      .map((name) => name.slice('jobs.queue_depth.'.length))
      .filter((jobType) => jobType.length > 0)
  );
  let oldestJobAgeSeconds = 0;
  for (const job of queuedJobs) {
    knownJobTypes.add(job.jobType);
    const current = queuedByType.get(job.jobType) ?? 0;
    queuedByType.set(job.jobType, current + 1);
    const age = Math.floor((now - new Date(job.createdAt).getTime()) / 1000);
    oldestJobAgeSeconds = Math.max(oldestJobAgeSeconds, age);
  }
  for (const jobType of knownJobTypes) {
    engine.setMetric(`jobs.queue_depth.${jobType}`, queuedByType.get(jobType) ?? 0);
  }
  engine.setMetric('jobs.oldest_age_seconds', oldestJobAgeSeconds);
  const settlementStatusCounts = ['queued', 'running', 'succeeded', 'failed']
    .map((status) => ({
      status,
      count: [...engine.state.settlementRuns.values()].filter((run) => run.status === status).length
    }));
  for (const row of settlementStatusCounts) {
    engine.setMetric(`settlement_runs.status.${row.status}`, row.count);
  }
}

async function runJobs() {
  const dueJobs = engine.claimDueJobs(jobBatchSize);
  for (const job of dueJobs) {
    try {
      await handleJob(engine, job, services);
      engine.completeJob(job.id);
    } catch (error) {
      const failed = handleJobFailure(engine, job, error);
      engine.failJob(job.id, failed.errorMessage, failed.delayMs);
    }
  }
  return dueJobs.length;
}

async function tick() {
  if (persistence) {
    // Share the same write-serialization model as the API process.
    persistence.beginWriteTransaction();
  }
  try {
    if (persistence) {
      persistence.hydrateEngine(engine, { force: true });
    }
    engine.runHousekeeping();
    scheduleRecurringJobs(engine);
    const processedJobs = await runJobs();
    const outbox = await deliverOutboxEvents(engine, services);
    const nowMs = Date.now();
    if (
      lastMetricsAtMs === 0
      || nowMs - lastMetricsAtMs >= Math.max(1, metricsIntervalSeconds) * 1000
    ) {
      updateOperationalMetrics();
      lastMetricsAtMs = nowMs;
    }
    if (persistence) {
      persistence.persistEngine(engine);
      persistence.commitWriteTransaction();
    }
    // eslint-disable-next-line no-console
    console.log(
      JSON.stringify({
        at: nowUtcIso(),
        mode: isPostgresMode ? 'postgres' : 'sqlite',
        processed_jobs: processedJobs,
        outbox_delivered: outbox.delivered,
        outbox_failed: outbox.failed,
        queued_jobs: engine.jobsByType('ingest.feed', ['queued']).length
          + engine.jobsByType('market.close', ['queued']).length
          + engine.jobsByType('evidence.capture', ['queued']).length
          + engine.jobsByType('market.settle', ['queued']).length
      })
    );
  } catch (error) {
    if (persistence) {
      persistence.rollbackWriteTransaction();
    }
    throw error;
  }
}

let timer = null;
let graphileRunner = null;

async function startGraphileWorker() {
  try {
    // @ts-expect-error graphile-worker types are not resolved in JS check mode for this workspace.
    const { run } = await import('graphile-worker');
    graphileRunner = await run({
      connectionString: databaseUrl,
      concurrency: Number(process.env.GRAPHILE_WORKER_CONCURRENCY ?? 10),
      taskList: {
        'phase1.noop': async () => {}
      }
    });
    // eslint-disable-next-line no-console
    console.log('graphile worker started');
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error('graphile worker unavailable, continuing with in-process queue only', error);
  }
}

async function start() {
  await tick();
  timer = setInterval(() => {
    tick().catch((error) => {
      // eslint-disable-next-line no-console
      console.error('worker tick failed', error);
    });
  }, pollMs);
  if (isPostgresMode) {
    await startGraphileWorker();
  }
}

function shutdown() {
  if (timer) {
    clearInterval(timer);
  }
  if (graphileRunner?.stop) {
    graphileRunner.stop().catch(() => {});
  }
  if (persistence) {
    persistence.close();
  }
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

start().catch((error) => {
  // eslint-disable-next-line no-console
  console.error('worker failed to start', error);
  process.exit(1);
});
