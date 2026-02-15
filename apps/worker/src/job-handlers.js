import { nowUtcIso } from '../../../packages/core/src/time.js';
import { createOpenRouterClient } from '../../../packages/core/src/openrouter.js';
import { fetchArticleText, fetchFeedEntries, ingestWindowKey } from './ingestion.js';
import { deliverPushNotification, isPermanentTokenError } from './push.js';

function jobBackoffMs(job) {
  return Math.min(60_000, 2 ** Math.max(job.attempts, 0) * 1_000);
}

function participantUserIds(engine, marketId) {
  return [...engine.state.positionSnapshots.values()]
    .filter((snapshot) => snapshot.marketId === marketId && snapshot.sharesAtClose > 0)
    .map((snapshot) => snapshot.userId)
    .filter((value, index, all) => all.indexOf(value) === index);
}

export function scheduleRecurringJobs(engine) {
  const now = engine.now();
  for (const market of engine.state.markets.values()) {
    if (market.status !== 'open') {
      continue;
    }
    engine.enqueueJob({
      jobKey: `market.close:${market.id}`,
      jobType: 'market.close',
      payload: { market_id: market.id },
      scheduledAt: market.closeAt,
      maxAttempts: 5
    });
  }
  if (!engine.config.ffEnableEventIngestion) {
    return;
  }
  for (const source of engine.state.eventSources.values()) {
    if (!source.enabled || !source.feedUrl) {
      continue;
    }
    const window = ingestWindowKey(now, source);
    engine.enqueueJob({
      jobKey: `ingest.feed:${source.id}:${window}`,
      jobType: 'ingest.feed',
      payload: {
        source_id: source.id,
        window
      },
      scheduledAt: nowUtcIso(now),
      maxAttempts: 3
    });
  }
}

async function handleIngestFeedJob(engine, job, services) {
  const source = engine.state.eventSources.get(String(job.payload?.source_id ?? ''));
  if (!source || !source.enabled || !source.feedUrl) {
    return;
  }
  let entries;
  try {
    entries = await fetchFeedEntries(source, {
      fetchImpl: services.fetchImpl,
      timeoutMs: engine.config.evidenceFetchTimeoutMs
    });
  } catch (error) {
    source.failureStreak += 1;
    if (source.failureStreak >= engine.config.ingestFailureDisableThreshold) {
      source.enabled = false;
      engine.createAlert({
        type: 'ingestion_source_auto_disabled',
        severity: 'critical',
        message: `Ingestion source auto-disabled after failures: ${source.id}`,
        details: {
          source_id: source.id,
          failure_streak: source.failureStreak
        }
      });
    }
    throw error;
  }
  source.failureStreak = 0;
  source.lastFetchedAt = nowUtcIso(engine.now());
  for (const entry of entries) {
    let articleText = '';
    let llmInputSha256 = null;
    if (source.fetchArticle) {
      const article = await fetchArticleText(entry.canonicalUrl, {
        fetchImpl: services.fetchImpl,
        timeoutMs: engine.config.evidenceFetchTimeoutMs,
        maxBytes: engine.config.evidenceMaxBytes
      });
      articleText = article.text;
      llmInputSha256 = article.sha256;
    }
    let title = entry.title;
    let summary = entry.summary;
    let category = source.categoryTags?.[0] ?? 'top';
    let llmOutputJson = null;
    let llmOutputSha256 = null;
    let llmPromptHash = null;
    let llmModel = null;
    if (source.sendToLlm) {
      try {
        // LLM output is optional enrichment; failures should not poison the queue.
        const llm = await services.openRouterClient.generateCandidateDraft({
          sourceId: source.id,
          sourceDomain: source.domain,
          sourceUrl: entry.canonicalUrl,
          publishedAt: entry.publishedAt,
          feedTitle: entry.title,
          feedSummary: entry.summary,
          articleText
        });
        title = llm.draft.market_question;
        summary = llm.draft.market_description;
        category = llm.draft.category;
        llmOutputJson = llm.draft;
        llmOutputSha256 = llm.llmOutputSha256;
        llmPromptHash = llm.promptHash;
        llmModel = llm.model;
      } catch (_error) {
        engine.recordMetric('ingest.llm_drop_count', 1);
        continue;
      }
    }
    engine.ingestCandidate({
      sourceId: source.id,
      title,
      url: entry.canonicalUrl,
      publishedAt: new Date(entry.publishedAt).toISOString(),
      summary,
      category,
      llmInputSha256,
      llmModel,
      llmPromptHash,
      llmOutputSha256,
      llmOutputJson
    });
    engine.recordMetric('ingest.candidate_created_count', 1);
  }
}

async function handleEvidenceCaptureJob(engine, job, services) {
  const evidenceId = String(job.payload?.evidence_id ?? '');
  const evidence = engine.state.resolutionEvidence.get(evidenceId);
  if (!evidence) {
    return;
  }
  const result = await fetchArticleText(evidence.sourceUrl, {
    fetchImpl: services.fetchImpl,
    timeoutMs: engine.config.evidenceFetchTimeoutMs,
    maxBytes: engine.config.evidenceMaxBytes
  });
  if (result.status >= 400) {
    throw new Error(`Evidence fetch failed with HTTP ${result.status}`);
  }
  evidence.httpStatus = result.status;
  evidence.contentType = result.contentType;
  evidence.contentSha256 = result.sha256;
  evidence.captureStatus = 'succeeded';
  evidence.captureError = null;
  evidence.capturedAtUtc = nowUtcIso(engine.now());
  const resolutionId = String(job.payload?.resolution_id ?? '');
  const settlementRunId = String(job.payload?.settlement_run_id ?? '');
  const allEvidenceRows = engine.evidenceForResolution(resolutionId);
  // Settlement is strictly gated: only enqueue once every evidence capture succeeded.
  if (allEvidenceRows.length > 0 && allEvidenceRows.every((row) => row.captureStatus === 'succeeded')) {
    const run = engine.state.settlementRuns.get(settlementRunId);
    if (run && run.status === 'queued') {
      engine.enqueueJob({
        jobKey: `market.settle:${run.marketId}:${run.id}`,
        jobType: 'market.settle',
        payload: {
          market_id: run.marketId,
          settlement_run_id: run.id
        },
        scheduledAt: nowUtcIso(engine.now()),
        maxAttempts: 5
      });
    }
  }
}

function participantIdsForEvent(engine, event) {
  if (Array.isArray(event.payload?.affected_users) && event.payload.affected_users.length > 0) {
    return [...new Set(event.payload.affected_users)];
  }
  const marketId = String(event.payload?.market_id ?? '');
  if (!marketId) {
    return [];
  }
  const participants = participantUserIds(engine, marketId);
  const settlement = engine.state.settlementByMarketId.get(marketId);
  const settledUsers = settlement
    ? [
      ...Object.keys(settlement.payoutByUserId ?? {}),
      ...Object.keys(settlement.voidPayoutByUserId ?? {})
    ]
    : [];
  return [...new Set([...participants, ...settledUsers])];
}

export async function deliverOutboxEvents(engine, services) {
  let delivered = 0;
  let failed = 0;
  const now = engine.now();
  const batchLimit = Math.max(1, Number(engine.config.outboxDeliveryBatchSize ?? 200));
  let attempted = 0;
  for (const event of engine.state.outboxEvents.values()) {
    if (event.status === 'delivered' || event.status === 'failed') {
      continue;
    }
    if (attempted >= batchLimit) {
      break;
    }
    // Backoff gate for retry attempts.
    if (event.nextAttemptAt && new Date(event.nextAttemptAt) > now) {
      continue;
    }
    attempted += 1;
    try {
      const recipients = participantIdsForEvent(engine, event);
      // Phase 1 delivery scope is intentionally narrow: participants/affected users only.
      for (const userId of recipients) {
        const notificationId = engine.createRequestId();
        engine.state.notifications.set(notificationId, {
          id: notificationId,
          userId,
          type: event.eventType,
          title: 'マーケット結果が更新されました',
          body: `market_id=${String(event.payload.market_id ?? '')}`,
          createdAt: nowUtcIso(engine.now()),
          readAt: null
        });
        if (!engine.config.ffEnablePushNotifications) {
          continue;
        }
        const userTokens = [...engine.state.pushTokens.values()].filter((row) => row.userId === userId && !row.disabledAt);
        for (const token of userTokens) {
          try {
            await deliverPushNotification({
              pushProvider: engine.config.pushProvider,
              expoAccessToken: engine.config.expoAccessToken,
              token: token.token,
              title: 'マーケット結果が更新されました',
              body: `market_id=${String(event.payload.market_id ?? '')}`,
              payload: event.payload,
              fetchImpl: services.fetchImpl
            });
          } catch (error) {
            if (engine.config.pushProvider !== 'noop' && isPermanentTokenError(error)) {
              token.disabledAt = nowUtcIso(engine.now());
              continue;
            }
            throw error;
          }
        }
      }
      event.status = 'delivered';
      event.deliveredAt = nowUtcIso();
      event.nextAttemptAt = null;
      event.lastError = null;
      delivered += 1;
    } catch (error) {
      const attempts = (event.attempts ?? 0) + 1;
      event.attempts = attempts;
      event.lastError = error instanceof Error ? error.message : 'unknown error';
      if (attempts >= engine.config.outboxMaxAttempts) {
        event.status = 'failed';
        event.deliveredAt = nowUtcIso();
        event.nextAttemptAt = null;
      } else {
        const delayMs = Math.min(60_000, engine.config.outboxBaseBackoffMs * (2 ** (attempts - 1)));
        event.status = 'pending';
        event.nextAttemptAt = nowUtcIso(new Date(engine.now().getTime() + delayMs));
      }
      failed += 1;
    }
  }
  return { delivered, failed };
}

export async function handleJob(engine, job, services) {
  if (job.jobType === 'market.close') {
    engine.closeMarketById(String(job.payload?.market_id ?? ''));
    return;
  }
  if (job.jobType === 'ingest.feed') {
    await handleIngestFeedJob(engine, job, services);
    return;
  }
  if (job.jobType === 'evidence.capture') {
    await handleEvidenceCaptureJob(engine, job, services);
    return;
  }
  if (job.jobType === 'market.settle') {
    const settlementRunId = String(job.payload?.settlement_run_id ?? '');
    engine.executeSettlementRun(settlementRunId);
    return;
  }
  throw new Error(`Unknown job type: ${job.jobType}`);
}

export function handleJobFailure(engine, job, error) {
  const errorMessage = error instanceof Error ? error.message : 'unknown job error';
  const isTerminal = job.attempts + 1 >= job.maxAttempts;
  if (isTerminal && job.jobType === 'evidence.capture') {
    const evidenceId = String(job.payload?.evidence_id ?? '');
    const runId = String(job.payload?.settlement_run_id ?? '');
    const evidence = engine.state.resolutionEvidence.get(evidenceId);
    if (evidence) {
      evidence.captureStatus = 'failed';
      evidence.captureError = errorMessage;
    }
    engine.markSettlementRunFailed(runId, `Evidence capture failed: ${errorMessage}`);
    engine.createAlert({
      type: 'evidence_capture_failed',
      severity: 'critical',
      message: 'Evidence capture exhausted retries and blocked settlement',
      details: {
        settlement_run_id: runId,
        evidence_id: evidenceId
      }
    });
  }
  if (isTerminal && job.jobType === 'market.settle') {
    const runId = String(job.payload?.settlement_run_id ?? '');
    engine.markSettlementRunFailed(runId, errorMessage);
    engine.createAlert({
      type: 'settlement_job_failed',
      severity: 'critical',
      message: 'Settlement job failed after retries',
      details: {
        settlement_run_id: runId
      }
    });
  }
  return {
    isTerminal,
    errorMessage,
    delayMs: jobBackoffMs(job)
  };
}

export function createWorkerServices(engine, options = {}) {
  return {
    fetchImpl: options.fetchImpl ?? fetch,
    openRouterClient: createOpenRouterClient(engine.config, options.fetchImpl ?? fetch)
  };
}
