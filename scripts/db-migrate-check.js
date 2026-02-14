import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
const migrationDir = path.resolve('db/migrations');
const files = readdirSync(migrationDir)
    .filter((name) => name.endsWith('.sql'))
    .sort();
if (files.length === 0) {
    throw new Error('No migration files found in db/migrations');
}
const requiredPatterns = [
    /CHECK \(close_at < resolution_date\)/,
    /CHECK \(q_points >= 0\)/,
    /CHECK \(\(q_points % 100\) = 0\)/,
    /CHECK \(points_balance >= 0\)/,
    /CHECK \(points_debt >= 0\)/,
    /UNIQUE \(dedupe_hash\)/,
    /UNIQUE INDEX uq_settlement_active_run[\s\S]*status IN \('queued', 'running'\)/,
    /UNIQUE INDEX uq_ledger_entries_idempotency_key/
];
const unsafePatterns = [
    /ALTER TABLE[^;]+SET NOT NULL/gi,
    /UPDATE\s+\w+\s+SET\s+[^;]+;/gi
];
const contentByFile = files.map((file) => ({
    file,
    content: readFileSync(path.join(migrationDir, file), 'utf8')
}));
const mergedContent = contentByFile.map((entry) => entry.content).join('\n');
for (const requiredPattern of requiredPatterns) {
    if (!requiredPattern.test(mergedContent)) {
        throw new Error(`Migration check failed: missing required pattern ${requiredPattern}`);
    }
}
for (const { file, content } of contentByFile) {
    for (const pattern of unsafePatterns) {
        const matches = content.match(pattern);
        if (!matches || matches.length === 0) {
            continue;
        }
        const allowedUpdate = pattern.source.startsWith('UPDATE')
            ? matches.every((match) => /UPDATE\s+\w+\s+SET\s+updated_at\s*=\s*NOW\(\)/i.test(match))
            : false;
        if (allowedUpdate) {
            continue;
        }
        throw new Error(`Migration check failed: unsafe pattern ${pattern} found in ${file}`);
    }
}
// eslint-disable-next-line no-console
console.log(`db:migrate:check ok (${files.length} files)`);