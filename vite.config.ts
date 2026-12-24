import { defineConfig } from 'vite';

// Source lives in src/ and builds into dist/. `npm run build` then runs
// scripts/publish-dist.mjs to publish the production site to the repo root
// for GitHub Pages (branch: main, folder: /root).
export default defineConfig({
  root: 'src',
  base: './',
  publicDir: '../public',
  resolve: {
    // Keep Three.js core and addons on the exact same three/webgpu module identity
    // without rewriting three/tsl or three/addons/* imports.
    alias: [{ find: /^three$/, replacement: 'three/webgpu' }],
  },
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    target: 'esnext',
    chunkSizeWarningLimit: 5000,
    assetsDir: 'assets',
    rollupOptions: {
      output: {
        manualChunks(id) {
          const norm = id.replace(/\\/g, '/');
          if (norm.includes('/node_modules/three/')) return 'three-webgpu';
          if (norm.includes('/node_modules/@dgreenheck/three-pinata/') || norm.includes('/node_modules/plinkfx/')) return 'destroy-vendor';
          if (norm.includes('/src/shaders/')) return 'eden-shaders';
          if (norm.includes('/src/vendor/')) return 'hydra-vendor';
          if (norm.includes('/src/modules/')) return 'eden-modules';
          return undefined;
        },
      },
    },
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
    fs: { allow: ['..'] },
    watch: {
      ignored: ['**/portals/**', '**/legacy/**', '**/dist/**', '**/node_modules/**', '**/.devtools/**'],
    },
  },
  preview: {
    host: '127.0.0.1',
    port: 4173,
  },
});
