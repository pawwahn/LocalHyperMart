import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { viteCapacitorAliases } from '../shared/native/viteCapacitorAliases';

const portalRoot = new URL('.', import.meta.url);

// Dev server proxies /api to the Spring Gateway so the browser stays same-origin (no CORS hassle).
export default defineConfig({
  plugins: [react()],
  base: process.env.VITE_BASE || '/',
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
  resolve: {
    alias: {
      ...viteCapacitorAliases(portalRoot),
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      '@hlm-theme': fileURLToPath(new URL('../shared/theme', import.meta.url)),
      '@hlm-legal': fileURLToPath(new URL('../shared/legal', import.meta.url)),
      '@hlm-brand': fileURLToPath(new URL('../shared/brand/index.ts', import.meta.url)),
      '@hlm-laundry': fileURLToPath(new URL('../shared/laundry/index.ts', import.meta.url)),
      '@hlm-beauty': fileURLToPath(new URL('../shared/beauty/index.ts', import.meta.url)),
      '@hlm-diagnostics': fileURLToPath(new URL('../shared/diagnostics/index.ts', import.meta.url)),
      '@hlm-catalog': fileURLToPath(new URL('../shared/catalog/index.ts', import.meta.url)),
      '@hlm-dates': fileURLToPath(new URL('../shared/dates', import.meta.url)),
      '@hlm-otp': fileURLToPath(new URL('../shared/otp', import.meta.url)),
      '@hlm-money-flow': fileURLToPath(new URL('../shared/moneyFlow', import.meta.url)),
      '@hlm-native': fileURLToPath(new URL('../shared/native', import.meta.url)),
      '@hlm-ui': fileURLToPath(new URL('../shared/ui/index.ts', import.meta.url)),
      react: fileURLToPath(new URL('./node_modules/react', import.meta.url)),
      'react-dom': fileURLToPath(new URL('./node_modules/react-dom', import.meta.url)),
      'react-router-dom': fileURLToPath(new URL('./node_modules/react-router-dom', import.meta.url)),
    },
    dedupe: ['react', 'react-dom', 'react-router-dom'],
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:8080',
        changeOrigin: true,
      },
    },
  },
});
