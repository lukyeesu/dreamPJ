import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

function redirectRootToStudio3DBase() {
  return {
    name: 'redirect-root-to-studio3d-base',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = req.url || '';
        if (url === '/' || url.startsWith('/?')) {
          const query = url.startsWith('/?') ? url.slice(1) : '';
          res.statusCode = 302;
          res.setHeader('Location', `/studio-3d-app/${query}`);
          res.end();
          return;
        }
        next();
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), redirectRootToStudio3DBase()],
  envDir: '..',
  base: '/studio-3d-app/',
  server: {
    port: 5175,
    host: true,
    cors: true,
    allowedHosts: true,
  },
  build: {
    outDir: '../dist/studio-3d-app',
    emptyOutDir: true,
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        manualChunks(id) {
          const normalized = id.replace(/\\/g, '/');
          if (!normalized.includes('/node_modules/')) return;
          if (
            normalized.includes('/node_modules/react/') ||
            normalized.includes('/node_modules/react-dom/') ||
            normalized.includes('/node_modules/scheduler/')
          ) {
            return 'vendor-react';
          }
          if (normalized.includes('/node_modules/three/')) {
            return 'vendor-three';
          }
          if (
            normalized.includes('/node_modules/@react-three/') ||
            normalized.includes('/node_modules/postprocessing/')
          ) {
            return 'vendor-r3f';
          }
          if (
            normalized.includes('/node_modules/@supabase/') ||
            normalized.includes('/node_modules/dexie/')
          ) {
            return 'vendor-db';
          }
        },
      },
    },
  },
});
