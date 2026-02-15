import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Phase1Engine } from '../../packages/core/src/engine.js';
import { createApiApp } from '../../apps/api/src/app.js';
import { createApiPersistence } from '../../apps/api/src/persistence.js';

export function createTestApp() {
  const tempRoot = mkdtempSync(path.join(os.tmpdir(), 'mirai-yosoku-'));
  const databaseUrl = path.join(tempRoot, 'phase1.sqlite');
  const persistence = createApiPersistence({ databaseUrl });
  const engine = new Phase1Engine({
    ffEnableEventIngestion: false
  });

  const app = createApiApp(engine, {
    beforeEachRequest: ({ request, engine: activeEngine }) => {
      const isWrite = !['GET', 'HEAD', 'OPTIONS'].includes(request.method);
      if (isWrite) {
        persistence.beginWriteTransaction();
      }
      try {
        persistence.hydrateEngine(activeEngine);
      } catch (error) {
        persistence.rollbackWriteTransaction();
        throw error;
      }
    },
    afterEachRequest: ({ request, response, engine: activeEngine }) => {
      const isWrite = !['GET', 'HEAD', 'OPTIONS'].includes(request.method);
      try {
        if (isWrite) {
          const canCommit = response.writableEnded && response.statusCode < 500;
          if (!canCommit) {
            persistence.rollbackWriteTransaction();
            persistence.hydrateEngine(activeEngine, { force: true });
          } else {
            persistence.persistEngine(activeEngine);
            persistence.commitWriteTransaction();
          }
        }
      } catch {
        persistence.rollbackWriteTransaction();
        persistence.hydrateEngine(activeEngine, { force: true });
      }
      if (activeEngine.config.requestTraceEnabled) {
        persistence.appendRequestTrace(request, response);
      }
    },
    analyticsSink: (events) => {
      persistence.appendAnalyticsEvents(events);
    }
  });

  return {
    app,
    engine,
    persistence,
    databaseUrl,
    cleanup() {
      persistence.close();
      rmSync(tempRoot, { recursive: true, force: true });
    }
  };
}

export function idempotencyKey() {
  return crypto.randomUUID();
}
