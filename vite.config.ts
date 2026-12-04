import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { modelsGalleryPlugin } from './scripts/viteModelsPlugin.mjs';

export default defineConfig(({ command, mode }) => ({
  plugins: [
    react(),
    ...(command === 'serve' && mode !== 'production' ? [modelsGalleryPlugin()] : []),
  ],
  optimizeDeps: {
    exclude: ['@dimforge/rapier3d-compat'],
  },
  server: {
    host: true,
    allowedHosts: true,
    proxy: {
      '/ws': {
        target: 'ws://127.0.0.1:3001',
        ws: true,
        changeOrigin: true,
      },
      '/api': {
        target: 'http://127.0.0.1:3001',
        changeOrigin: true,
      },
    },
  },
}));
