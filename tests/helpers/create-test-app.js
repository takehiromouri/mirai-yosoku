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
    beforeEachRequest: ({ engine: activeEngine }) => {
      persistence.hydrateEngine(activeEngine);
    },
    afterEachRequest: ({ request, response, engine: activeEngine }) => {
      if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method)) {
        persistence.persistEngine(activeEngine);
      }
      persistence.appendRequestTrace(request, response);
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
