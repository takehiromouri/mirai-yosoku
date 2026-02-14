import { readFileSync } from 'node:fs';
import { globSync } from 'node:fs';
import path from 'node:path';
const roots = ['apps', 'packages', 'tests', 'scripts'];
const fileList = roots
    .flatMap((root) => globSync(path.join(root, '**/*.{js,ts,tsx,md,sql,json,css,html}')))
    .filter((filePath) => !filePath.includes('/node_modules/') && !filePath.includes('\\node_modules\\'))
    .filter((filePath) => !filePath.includes('/web-dist/') && !filePath.includes('\\web-dist\\'));
const violations = [];
for (const filePath of fileList) {
    const content = readFileSync(filePath, 'utf8');
    const lines = content.split('\n');
    lines.forEach((line, index) => {
        if (/\s+$/.test(line)) {
            violations.push(`${filePath}:${index + 1} trailing whitespace`);
        }
        if (/\t/.test(line)) {
            violations.push(`${filePath}:${index + 1} tab character`);
        }
    });
    if (filePath !== 'scripts/lint.js' && /TODO(?!\()/i.test(content)) {
        violations.push(`${filePath}: contains TODO without tracked metadata`);
    }
}
if (violations.length > 0) {
    // eslint-disable-next-line no-console
    console.error('Lint violations:');
    for (const violation of violations) {
        // eslint-disable-next-line no-console
        console.error(`- ${violation}`);
    }
    process.exit(1);
}
// eslint-disable-next-line no-console
console.log(`lint ok (${fileList.length} files checked)`);
