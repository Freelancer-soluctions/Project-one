import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { visualizer } from 'rollup-plugin-visualizer';
import path from 'path';

import { fileURLToPath } from 'url';

// ✅ Crear __dirname manualmente
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Informe de análisis de bundle (change `ci-bundle-analysis`): treemap HTML +
// JSON `raw-data`. Solo se activa con `ANALYZE=true` para no pagar el coste en
// builds normales ni en el build de `frontend-budgets`.
// Se escribe en `reports/bundle/` (gitignored) y NO en `dist/`: `dist/` es el
// artifact desplegable y el informe no debe publicarse. `open: false` evita
// abrir un navegador en CI.
const analyzePlugins =
  process.env.ANALYZE === 'true'
    ? [
        visualizer({
          filename: 'reports/bundle/stats.html',
          template: 'treemap',
          gzipSize: true,
          brotliSize: true,
          open: false,
        }),
        visualizer({
          filename: 'reports/bundle/stats.json',
          template: 'raw-data',
          gzipSize: true,
          brotliSize: true,
          open: false,
        }),
      ]
    : [];

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react(), ...analyzePlugins],
  build: {
    // Source maps "hidden" (PRD §Frontend): se emiten los `.map` en
    // `dist/assets/` pero el bundle NO lleva el comentario `sourceMappingURL`,
    // así el navegador nunca los pide. Se suben al sistema de errores y no se
    // publican en el servidor estático — ver docs/frontend/frontend-sourcemaps-y-cache.md.
    sourcemap: 'hidden',
    rollupOptions: {
      output: {
        manualChunks: {
          'vendor-react': ['react', 'react-dom'],
          'vendor-redux': ['react-redux', '@reduxjs/toolkit', 'redux-persist'],
          'vendor-sentry': ['@sentry/react'],
        },
      },
    },
  },
  server: {
    host: true,
    hmr: {
      host: 'localhost',
      protocol: 'ws',
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
});
