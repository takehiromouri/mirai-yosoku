import { cpSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';

const roots = ['apps', 'packages', 'scripts'];
const distRoot = path.resolve('dist');
const skipDirectories = new Set(['node_modules', '.expo', '.expo-shared', 'web-dist']);

function copyDirectory(sourceDir, targetDir) {
  mkdirSync(targetDir, { recursive: true });
  for (const name of readdirSync(sourceDir)) {
    const sourcePath = path.join(sourceDir, name);
    const targetPath = path.join(targetDir, name);
    const stat = statSync(sourcePath);
    if (stat.isDirectory()) {
      if (skipDirectories.has(name)) {
        continue;
      }
      copyDirectory(sourcePath, targetPath);
      continue;
    }
    if (sourcePath.endsWith('.js') || sourcePath.endsWith('.json') || sourcePath.endsWith('.css') || sourcePath.endsWith('.html')) {
      cpSync(sourcePath, targetPath);
    }
  }
}

rmSync(distRoot, { recursive: true, force: true });
mkdirSync(distRoot, { recursive: true });

for (const root of roots) {
  const sourceRoot = path.resolve(root);
  const targetRoot = path.join(distRoot, root);
  copyDirectory(sourceRoot, targetRoot);
}

// eslint-disable-next-line no-console
console.log('build ok');
