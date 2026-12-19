import { defineConfig } from 'vite';

// The source entry lives in src/ and Vite builds into dist/. `npm run build`
// then runs scripts/publish-dist.mjs, which publishes the fresh static output
// into the repository root. That keeps GitHub Pages' branch-root deployment
// model working: root index.html + hashed assets are always the fresh build,
// while the original WebGL v6.3 site lives untouched under legacy/.
export default defineConfig({
  root: 'src',
  base: './',
  publicDir: '../public',
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    target: 'esnext',
    chunkSizeWarningLimit: 3500,
    assetsDir: 'assets',
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
    fs: { allow: ['..'] },
    watch: {
      ignored: ['**/legacy/**', '**/dist/**', '**/node_modules/**', '**/.devtools/**', '**/game-design-studio/**', '**/atlas/**'],
    },
  },
  preview: {
    host: '127.0.0.1',
    port: 4173,
  },
});
