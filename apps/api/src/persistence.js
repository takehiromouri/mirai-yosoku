import path from 'node:path';
import { mkdirSync } from 'node:fs';
import { serialize, deserialize } from 'node:v8';
import { DatabaseSync } from 'node:sqlite';
import { runMigrations } from '../../../scripts/db-migrate.js';
import { reconcileStateSchema } from '../../../packages/core/src/state.js';

function resolveDatabasePath(databaseUrlInput = process.env.DATABASE_URL ?? './data/phase1.sqlite') {
  if (!databaseUrlInput) {
    throw new Error('DATABASE_URL is required');
  }

  if (databaseUrlInput.startsWith('file:')) {
    const parsed = new URL(databaseUrlInput);
    return decodeURIComponent(parsed.pathname);
  }

  if (databaseUrlInput.includes('://')) {
    throw new Error(`Unsupported DATABASE_URL for local runtime: ${databaseUrlInput}`);
  }

  return path.resolve(databaseUrlInput);
}

function safeJson(value) {
  if (value === undefined) {
    return null;
  }
  try {
    return JSON.stringify(value);
  } catch {
    return JSON.stringify({ serialization_error: true });
  }
}

export function createApiPersistence(options = {}) {
  const databasePath = resolveDatabasePath(options.databaseUrl ?? process.env.DATABASE_URL ?? './data/phase1.sqlite');
  runMigrations({ databaseUrl: databasePath });
  mkdirSync(path.dirname(databasePath), { recursive: true });
  const db = new DatabaseSync(databasePath);
  db.exec('PRAGMA journal_mode=WAL;');
  db.exec('PRAGMA foreign_keys=ON;');

  const loadStateStatement = db.prepare('SELECT state_blob FROM engine_state_snapshots WHERE id = 1');
  const upsertStateStatement = db.prepare(`
    INSERT INTO engine_state_snapshots(id, state_blob, updated_at)
    VALUES(1, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      state_blob=excluded.state_blob,
      updated_at=excluded.updated_at
  `);
  const insertTraceStatement = db.prepare(`
    INSERT INTO request_traces(request_id, method, path, status_code, request_json, response_json, created_at)
    VALUES(?, ?, ?, ?, ?, ?, ?)
  `);
  const upsertAnalyticsStatement = db.prepare(`
    INSERT INTO analytics_events(
      event_id,
      session_id,
      screen_id,
      event_name,
      platform,
      app_version,
      auth_state,
      user_id,
      timestamp_utc,
      payload_json,
      created_at
    ) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(event_id) DO UPDATE SET
      payload_json=excluded.payload_json,
      created_at=excluded.created_at
  `);

  function hydrateEngine(engine) {
    const row = loadStateStatement.get();
    if (!row) {
      persistEngine(engine);
      return;
    }
    const rawBlob = row.state_blob;
    const blob = rawBlob instanceof Uint8Array ? rawBlob : Buffer.from(String(rawBlob));
    engine.state = deserialize(blob);
    reconcileStateSchema(engine.state);
  }

  function persistEngine(engine) {
    const blob = serialize(engine.state);
    upsertStateStatement.run(blob, new Date().toISOString());
  }

  function appendRequestTrace(request, response) {
    insertTraceStatement.run(
      String(response.locals.requestId ?? ''),
      request.method,
      request.originalUrl ?? request.url,
      Number(response.statusCode),
      safeJson(request.body),
      safeJson(response.locals.responseBody),
      new Date().toISOString()
    );
  }

  function appendAnalyticsEvents(events) {
    const now = new Date().toISOString();
    for (const event of events) {
      if (typeof event !== 'object' || event === null) {
        continue;
      }
      upsertAnalyticsStatement.run(
        String(event.event_id ?? ''),
        String(event.session_id ?? ''),
        String(event.screen_id ?? ''),
        String(event.event_name ?? ''),
        String(event.platform ?? ''),
        String(event.app_version ?? ''),
        String(event.auth_state ?? ''),
        event.user_id ? String(event.user_id) : null,
        String(event.timestamp_utc ?? now),
        safeJson(event),
        now
      );
    }
  }

  function recentTraces(limit = 100) {
    return db
      .prepare('SELECT * FROM request_traces ORDER BY id DESC LIMIT ?')
      .all(limit);
  }

  function close() {
    db.close();
  }

  return {
    db,
    hydrateEngine,
    persistEngine,
    appendRequestTrace,
    appendAnalyticsEvents,
    recentTraces,
    close
  };
}
