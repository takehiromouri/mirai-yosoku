import { mkdirSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

function resolveDatabasePath(databaseUrlInput = process.env.DATABASE_URL ?? './data/phase1.sqlite') {
  if (!databaseUrlInput) {
    throw new Error('DATABASE_URL is required');
  }

  if (databaseUrlInput.startsWith('file:')) {
    const parsed = new URL(databaseUrlInput);
    return decodeURIComponent(parsed.pathname);
  }

  if (databaseUrlInput.includes('://')) {
    throw new Error(`Unsupported DATABASE_URL format for local runtime: ${databaseUrlInput}`);
  }

  return path.resolve(databaseUrlInput);
}

function ensureMigrationTable(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL
    );
  `);
}

function appliedMigrations(db) {
  const rows = db.prepare('SELECT version FROM schema_migrations ORDER BY version').all();
  return new Set(rows.map((row) => row.version));
}

function applyMigration(db, migrationFileName, migrationSql) {
  db.exec('BEGIN;');
  try {
    db.exec(migrationSql);
    db.prepare(
      'INSERT INTO schema_migrations(version, applied_at) VALUES(?, ?)'
    ).run(migrationFileName, new Date().toISOString());
    db.exec('COMMIT;');
  } catch (error) {
    db.exec('ROLLBACK;');
    throw error;
  }
}

export function runMigrations(options = {}) {
  const migrationDir = path.resolve('db/migrations');
  const files = readdirSync(migrationDir)
    .filter((name) => name.endsWith('.sql'))
    .sort();

  if (files.length === 0) {
    throw new Error('No migration files found in db/migrations');
  }

  const databasePath = resolveDatabasePath(options.databaseUrl ?? process.env.DATABASE_URL ?? './data/phase1.sqlite');
  mkdirSync(path.dirname(databasePath), { recursive: true });

  const db = new DatabaseSync(databasePath);
  db.exec('PRAGMA journal_mode=WAL;');
  db.exec('PRAGMA foreign_keys=ON;');

  ensureMigrationTable(db);
  const applied = appliedMigrations(db);

  let appliedCount = 0;
  for (const file of files) {
    if (applied.has(file)) {
      continue;
    }
    const sql = readFileSync(path.join(migrationDir, file), 'utf8');
    applyMigration(db, file, sql);
    appliedCount += 1;
  }

  db.close();

  // eslint-disable-next-line no-console
  console.log(`db:migrate ok (applied ${appliedCount}, total ${files.length})`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  runMigrations();
}
