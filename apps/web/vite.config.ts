import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const apiPort = process.env.API_PORT ?? '3000';

// Serve from a sub-path, e.g. MISE_BASE=/tater_cooks/ for GitHub Pages project sites.
const base = process.env.MISE_BASE ?? '/';

export default defineConfig({
  base,
  plugins: [react()],
  server: {
    port: 5173,
    proxy: { '/api': { target: `http://127.0.0.1:${apiPort}`, changeOrigin: false } },
  },
  preview: {
    port: 4173,
    proxy: { '/api': { target: `http://127.0.0.1:${apiPort}`, changeOrigin: false } },
  },
  build: {
    target: 'es2022',
    sourcemap: false,
    // No manual chunks: three.js is only reached through a dynamic import, so it splits on its own.
    // (Rolldown's manualChunks pulls shared deps such as React into the named chunk, which forced a preload of three.js.)
  },
});
