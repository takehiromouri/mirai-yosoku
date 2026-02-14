import { describe, expect, it } from 'vitest';
import { createHarness } from '../helpers/harness.js';
import { drainWorkerJobsForEngine } from '../helpers/run-worker-jobs.js';

describe('worker ingestion pipeline', () => {
  it('retries OpenRouter up to 3 times and drops candidate on persistent failure', async () => {
    const { engine } = createHarness({
      ffEnableEventIngestion: true,
      openRouterApiKey: 'test-openrouter-key',
      openRouterMaxRetries: 3,
      openRouterBaseUrl: 'https://openrouter.ai/api/v1'
    });
    const source = engine.state.eventSources.get('source:nhk:top');
    for (const row of engine.state.eventSources.values()) {
      row.enabled = row.id === source.id;
    }
    source.type = 'json';
    source.sendToLlm = true;
    source.fetchArticle = true;
    source.feedUrl = 'https://example.com/feed.json';

    let openRouterCallCount = 0;
    const fetchImpl = async (url) => {
      if (url === 'https://example.com/feed.json') {
        return new Response(
          JSON.stringify([
            {
              title: 'Feed item',
              url: 'https://example.com/news/1',
              summary: 'Feed summary',
              published_at: '2026-02-14T00:00:00.000Z'
            }
          ]),
          {
            status: 200,
            headers: { 'content-type': 'application/json' }
          }
        );
      }
      if (url === 'https://example.com/news/1') {
        return new Response('<html><body>article body</body></html>', {
          status: 200,
          headers: { 'content-type': 'text/html' }
        });
      }
      if (url === 'https://openrouter.ai/api/v1/chat/completions') {
        openRouterCallCount += 1;
        return new Response('upstream failure', { status: 500 });
      }
      throw new Error(`unexpected URL: ${url}`);
    };

    await drainWorkerJobsForEngine(engine, { fetchImpl });

    expect(openRouterCallCount).toBe(3);
    expect(engine.state.eventCandidates.size).toBe(0);
    expect(engine.state.operationalMetrics.get('ingest.llm_drop_count')?.value ?? 0).toBe(1);
  });

  it('auto-disables source and emits alert when failure threshold is reached', async () => {
    const { engine } = createHarness({
      ffEnableEventIngestion: true,
      ingestFailureDisableThreshold: 1
    });
    const source = engine.state.eventSources.get('source:nhk:top');
    for (const row of engine.state.eventSources.values()) {
      row.enabled = row.id === source.id;
    }
    source.type = 'json';
    source.feedUrl = 'https://example.com/feed.json';

    const fetchImpl = async (url) => {
      if (url === 'https://example.com/feed.json') {
        return new Response('upstream failed', { status: 500 });
      }
      throw new Error(`unexpected URL: ${url}`);
    };

    await drainWorkerJobsForEngine(engine, { fetchImpl });

    expect(source.enabled).toBe(false);
    expect(source.failureStreak).toBe(1);
    const alerts = [...engine.state.operationalAlerts.values()].filter(
      (alert) => alert.type === 'ingestion_source_auto_disabled'
    );
    expect(alerts.length).toBe(1);
  });
});
