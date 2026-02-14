import path from 'node:path';
import express from 'express';
import { createApiApp } from './app.js';
import { Phase1Engine } from '../../../packages/core/src/engine.js';
import { createApiPersistence } from './persistence.js';

const persistence = createApiPersistence();
const engine = new Phase1Engine();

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
