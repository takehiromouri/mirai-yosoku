import { defineConfig } from 'vitest/config';
import path from 'node:path';

export default defineConfig({
  resolve: {
    alias: {
      '@core': path.resolve(__dirname, 'packages/core/src'),
      '@api': path.resolve(__dirname, 'apps/api/src'),
      '@mobile': path.resolve(__dirname, 'apps/mobile/src'),
      '@admin': path.resolve(__dirname, 'apps/admin/src')
    }
  },
  test: {
    environment: 'node'
  }
});
