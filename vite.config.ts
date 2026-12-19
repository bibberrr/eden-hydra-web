import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

const repoRoot = path.dirname(fileURLToPath(import.meta.url));
const legacyRoot = path.join(repoRoot, 'legacy');

const LEGACY_MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.bin': 'application/octet-stream',
  '.hdr': 'application/octet-stream',
  '.vox': 'application/octet-stream',
  '.xml': 'application/xml',
};

/**
 * Dev-only: the Vite source root is src/, so expose the untouched legacy/
 * compatibility runtime at /legacy/* exactly like the static production
 * root does. This lets Full Studio and original-world embeds work in dev too.
 */
function legacyRuntimeForDev(): Plugin {
  return {
    name: 'eden-hydra-serve-legacy-runtime',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!req.url || !req.url.startsWith('/legacy/')) return next();
        let pathname: string;
        try {
          pathname = decodeURIComponent(req.url.split('?')[0]);
        } catch {
          return next();
        }
        const file = path.resolve(legacyRoot, `.${pathname.slice('/legacy'.length)}`);
        const rel = path.relative(legacyRoot, file);
        if (rel.startsWith('..') || path.isAbsolute(rel)) return next();
        fs.stat(file, (err, stat) => {
          if (err || !stat.isFile()) return next();
          res.statusCode = 200;
          res.setHeader('Content-Type', LEGACY_MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream');
          res.setHeader('Cache-Control', 'no-cache');
          if (req.method === 'HEAD') {
            res.end();
            return;
          }
          fs.createReadStream(file).pipe(res);
        });
      });
    },
  };
}

// The source entry lives in src/ and Vite builds into dist/. `npm run build`
// then runs scripts/publish-dist.mjs, which publishes the fresh static output
// into the repository root. That keeps GitHub Pages' branch-root deployment
// model working: root index.html + hashed assets are always the fresh build,
// while the original WebGL v6.3 site lives untouched under legacy/.
export default defineConfig({
  plugins: [legacyRuntimeForDev()],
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
