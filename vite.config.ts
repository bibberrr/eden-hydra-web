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
    rolldownOptions: {
      output: {
        codeSplitting: {
          includeDependenciesRecursively: false,
          groups: [
            {
              // Keep Three.js WebGPU, TSL, core, addons, and Rolldown's CJS/ESM interop runtime
              // together so module identity stays singular with zero extra runtime chunk.
              name: 'three-webgpu',
              test: /[\\/]node_modules[\\/]three[\\/]|^\0rolldown\/runtime\.js$/,
              priority: 40,
            },
            {
              name: 'destroy-vendor',
              test: /[\\/]node_modules[\\/](@dgreenheck[\\/]three-pinata|plinkfx|detect-gpu|three-mesh-bvh|three-bvh-csg|yuka)[\\/]/,
              priority: 30,
            },
            {
              name: 'eden-shaders',
              test: /[\\/]src[\\/]shaders[\\/]/,
              priority: 20,
            },
            {
              name: 'hydra-vendor',
              test: /[\\/]src[\\/]vendor[\\/]/,
              priority: 20,
            },
            {
              name: 'eden-modules',
              test: /[\\/]src[\\/]modules[\\/]/,
              priority: 10,
            },
          ],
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
