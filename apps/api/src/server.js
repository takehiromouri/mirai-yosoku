import path from 'node:path';
import express from 'express';
import { createApiApp } from './app.js';
import { Phase1Engine } from '../../../packages/core/src/engine.js';
import { createApiPersistence } from './persistence.js';

const persistence = createApiPersistence();
const engine = new Phase1Engine();

const app = createApiApp(engine, {
  beforeEachRequest: ({ request, engine: activeEngine }) => {
    const isWrite = !['GET', 'HEAD', 'OPTIONS'].includes(request.method);
    if (isWrite) {
      // Serialize non-read requests across processes to prevent snapshot write races.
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
          // Do not persist possibly partial in-memory mutations on server errors.
          persistence.rollbackWriteTransaction();
          // Restore in-memory state from durable snapshot after rollback.
          persistence.hydrateEngine(activeEngine, { force: true });
        } else {
          persistence.persistEngine(activeEngine);
          persistence.commitWriteTransaction();
        }
      }
    } catch (error) {
      persistence.rollbackWriteTransaction();
      persistence.hydrateEngine(activeEngine, { force: true });
      // eslint-disable-next-line no-console
      console.error('failed to persist request state', error);
    } finally {
      if (activeEngine.config.requestTraceEnabled) {
        persistence.appendRequestTrace(request, response);
      }
    }
  },
  analyticsSink: (events) => {
    persistence.appendAnalyticsEvents(events);
  }
});

app.use('/mobile', express.static(path.resolve('apps/mobile/web')));
app.use('/admin', express.static(path.resolve('apps/admin/web')));

app.get('/healthz', (_request, response) => {
  response.json({ ok: true, service: 'api' });
});

app.get('/', (_request, response) => {
  response.type('text/plain').send('mirai-yosoku phase1 api\n- mobile: /mobile\n- admin: /admin\n');
});

const port = Number(process.env.PORT ?? 3000);
const server = app.listen(port, () => {
  // eslint-disable-next-line no-console
  console.log(`mirai-yosoku api listening on :${port}`);
});

process.on('SIGINT', () => {
  server.close(() => {
    persistence.close();
    process.exit(0);
  });
});

process.on('SIGTERM', () => {
  server.close(() => {
    persistence.close();
    process.exit(0);
  });
});
