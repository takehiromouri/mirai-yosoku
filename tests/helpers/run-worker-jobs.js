import {
  createWorkerServices,
  deliverOutboxEvents,
  handleJob,
  handleJobFailure,
  scheduleRecurringJobs
} from '../../apps/worker/src/job-handlers.js';

function defaultMockFetch() {
  return async () =>
    new Response('<html><body>ok</body></html>', {
      status: 200,
      headers: {
        'content-type': 'text/html; charset=utf-8'
      }
    });
}

export async function drainWorkerJobs(ctx, options = {}) {
  const fetchImpl = options.fetchImpl ?? defaultMockFetch();
  const services = createWorkerServices(ctx.engine, { fetchImpl });
  const maxCycles = options.maxCycles ?? 30;
  for (let cycle = 0; cycle < maxCycles; cycle += 1) {
    scheduleRecurringJobs(ctx.engine);
    const jobs = ctx.engine.claimDueJobs(100);
    if (jobs.length === 0) {
      break;
    }
    for (const job of jobs) {
      try {
        await handleJob(ctx.engine, job, services);
        ctx.engine.completeJob(job.id);
      } catch (error) {
        const failed = handleJobFailure(ctx.engine, job, error);
        ctx.engine.failJob(job.id, failed.errorMessage, failed.delayMs);
      }
    }
  }
  await deliverOutboxEvents(ctx.engine, services);
  ctx.persistence?.persistEngine?.(ctx.engine);
}

export async function drainWorkerJobsForEngine(engine, options = {}) {
  await drainWorkerJobs({ engine }, options);
}
