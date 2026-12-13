import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { modelsGalleryPlugin } from './scripts/viteModelsPlugin.mjs';

export default defineConfig(({ command, mode }) => ({
  plugins: [
    react(),
    ...(command === 'serve' && mode !== 'production' ? [modelsGalleryPlugin()] : []),
  ],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/three') || id.includes('node_modules/@react-three')) {
            return 'vendor-three';
          }
          if (
            id.includes('node_modules/react/') ||
            id.includes('node_modules/react-dom/') ||
            id.includes('node_modules/zustand/')
          ) {
            return 'vendor-react';
          }
          return undefined;
        },
      },
    },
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
