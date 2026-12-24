// Publish the fresh Vite build into the repository root, where GitHub Pages
// (branch: main, folder: /root) serves it. `portals/` lives directly at the
// repository root so we don't duplicate 84 MB inside git.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');

const need = path.join(dist, 'index.html');
if (!fs.existsSync(need)) {
  throw new Error(`Vite build output is missing: ${need}. Run vite build first.`);
}

const rootAssets = path.join(root, 'assets');
const rootWasm = path.join(root, 'wasm');

for (const target of [rootAssets, rootWasm]) {
  if (!path.resolve(target).startsWith(root + path.sep)) {
    throw new Error(`Refusing to clean unexpected path ${target}`);
  }
  fs.rmSync(target, { recursive: true, force: true });
}

fs.cpSync(path.join(dist, 'assets'), rootAssets, { recursive: true });
if (fs.existsSync(path.join(dist, 'wasm'))) {
  fs.cpSync(path.join(dist, 'wasm'), rootWasm, { recursive: true });
}
fs.copyFileSync(path.join(dist, 'index.html'), path.join(root, 'index.html'));
for (const file of [
  'favicon.svg',
  'icon-192.png',
  'icon-512.png',
  'manifest.webmanifest',
  'PORTALS-LICENSE',
  'PORTALS-THIRD-PARTY-NOTICES.txt',
]) {
  const src = path.join(dist, file);
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, path.join(root, file));
  }
}
fs.writeFileSync(path.join(root, '.nojekyll'), '');

// For `vite preview` convenience, symlink root portals/ into dist/portals (never committed).
const distPortals = path.join(dist, 'portals');
const rootPortals = path.join(root, 'portals');
if (fs.existsSync(rootPortals)) {
  fs.rmSync(distPortals, { recursive: true, force: true });
  try {
    fs.symlinkSync(rootPortals, distPortals, 'dir');
  } catch {
    fs.cpSync(rootPortals, distPortals, { recursive: true });
  }
}

const bytes = (p) => {
  let sum = 0;
  for (const e of fs.readdirSync(p, { withFileTypes: true })) {
    const q = path.join(p, e.name);
    sum += e.isDirectory() ? bytes(q) : fs.statSync(q).size;
  }
  return sum;
};
console.log(
  `Published production WebGPU build to repository root (${(bytes(rootAssets) / 1024 / 1024).toFixed(2)} MB app assets` +
    (fs.existsSync(rootWasm) ? ` + ${(bytes(rootWasm) / 1024).toFixed(1)} KB wasm` : '') +
    ').',
);
