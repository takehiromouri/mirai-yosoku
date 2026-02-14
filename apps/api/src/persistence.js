import path from 'node:path';
import { mkdirSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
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
  db.exec('PRAGMA busy_timeout=5000;');

  const loadStateStatement = db.prepare('SELECT state_blob FROM engine_state_snapshots WHERE id = 1');
  const loadStateMetaStatement = db.prepare('SELECT updated_at FROM engine_state_snapshots WHERE id = 1');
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
  let snapshotToken = null;

  function hydrateEngine(engine, options = {}) {
    const force = options.force === true;
    const meta = loadStateMetaStatement.get();
    if (!meta) {
      persistEngine(engine);
      return true;
    }
    const nextToken = String(meta.updated_at ?? '');
    if (!force && snapshotToken && nextToken === snapshotToken) {
      return false;
    }
    const row = loadStateStatement.get();
    if (!row) {
      persistEngine(engine);
      return true;
    }
    const rawBlob = row.state_blob;
    const blob = rawBlob instanceof Uint8Array ? rawBlob : Buffer.from(String(rawBlob));
    engine.state = deserialize(blob);
    reconcileStateSchema(engine.state);
    snapshotToken = nextToken;
    return true;
  }

  function persistEngine(engine) {
    const blob = serialize(engine.state);
    const nextToken = `${new Date().toISOString()}#${randomUUID()}`;
    upsertStateStatement.run(blob, nextToken);
    snapshotToken = nextToken;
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

  function beginWriteTransaction() {
    db.exec('BEGIN IMMEDIATE;');
  }

  function commitWriteTransaction() {
    db.exec('COMMIT;');
  }

  function rollbackWriteTransaction() {
    // SQLite throws when rollback is attempted without an active transaction.
    try {
      db.exec('ROLLBACK;');
    } catch {
      // no-op
    }
  }

  return {
    db,
    beginWriteTransaction,
    commitWriteTransaction,
    rollbackWriteTransaction,
    hydrateEngine,
    persistEngine,
    appendRequestTrace,
    appendAnalyticsEvents,
    recentTraces,
    close
  };
}
