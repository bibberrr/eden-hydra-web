import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

const CRATE_DIR = path.join(REPO_ROOT, 'native', 'windows-rust');
const ICON_PATH = path.join(REPO_ROOT, 'native', 'icons', 'eden-hydra.ico');
const WWW_ZIP = path.join(REPO_ROOT, 'native', 'build-cache', 'www.zip');
const TARGET_TRIPLE = 'x86_64-pc-windows-gnu';
const RAW_EXE = path.join(CRATE_DIR, 'target', TARGET_TRIPLE, 'release', 'eden-hydra-windows.exe');

const RELEASES_DIR = path.join(REPO_ROOT, 'releases');
const OUT_EXE = path.join(RELEASES_DIR, 'EDEN-HYDRA-Windows-x64.exe');
const OUT_ZIP = path.join(RELEASES_DIR, 'EDEN-HYDRA-Windows-x64.zip');

const README_WINDOWS = `EDEN // HYDRA v7.0.0 — Windows Standalone (x64)
================================================

Self-contained single-file Windows desktop executable powered by a pure-Rust
localhost HTTP/1.1 server and a dedicated GPU-accelerated Chromium app window
(Microsoft Edge, Google Chrome, or Brave — zero temp-file extraction!).

QUICK START
-----------
Double-click EDEN-HYDRA-Windows-x64.exe to launch.

All web assets, WASM cores (Zig/Rust), and all 477 AI Portals worlds are
embedded directly inside the executable and served strictly from 127.0.0.1.

COMMAND-LINE OPTIONS
--------------------
  EDEN-HYDRA-Windows-x64.exe [OPTIONS]

  --port <N>      Preferred localhost port (default: 41877; falls back to an
                  ephemeral port if occupied so localStorage/Genesis saves
                  persist cleanly on the default port).
  --vr            Launch with the Meta Quest 3 / VR preset (?quest3=1).
  --webgl         Force Three.js r187 WebGL 2 backend (?webgl=1) instead of
                  WebGPU.
  --server-only   Run as a headless HTTP server only (for PCVR / external
                  browser access). Prints the http://127.0.0.1:<port>/ URL
                  to stdout.
  -h, --help      Display CLI usage information.

WEBGPU & WEBGL2 NOTES
---------------------
- Planet Eden runs natively on Three.js r187 WebGPURenderer + TSL via Edge,
  Chrome, or Brave (launched with --enable-unsafe-webgpu).
- If WebGPU is unavailable, initialization fails, or the GPU device is lost,
  Planet Eden automatically falls back to Three.js r187 WebGL 2. You can also
  force WebGL 2 at any time with --webgl.
- The 477 AI Portals run on Three.js r187 WebGLRenderer preserving every
  handcrafted GLSL shader world intact.
- Dedicated browser profile & saves live under:
  %LOCALAPPDATA%\\EDEN-HYDRA\\profile

KEY CONTROLS
------------
  1 - 8           Exosuit Explorer tools or Arsenal weapons (context-sensitive)
  G               Toggle Dual-Loadout (Explorer <-> Arsenal)
  R               8-weapon Radial Weapon Wheel (Arsenal) / cycle variant
  LMB / RMB       Primary Fire (hold for auto) / Secondary Alt-Fire
  Q / V           Portal Gun / Voxel Tool radial dials
  X               Cycle tactical visor (Off / NVG / Thermal FLIR / Bio-Sonar)
  F3 / Shift+F3   Tracy live profiler (shows WEBGPU/WEBGL2) / BVH debug
  H / Ctrl+Shift+H  Zen clean stage toggle
  Ctrl+K          Command Palette
  ~               Runtime Dev Console
  Tab             Mode menu / pause

NOTES
-----
- Requires Windows 10/11 (x64) with Microsoft Edge (pre-installed on Windows),
  Google Chrome, or Brave. If none are found, your default browser is opened.
- Because the app is not EV Authenticode code-signed, Windows SmartScreen may
  show "More info -> Run anyway" on first launch.
`;

function ensureExists(filePath, hint) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Missing required input: ${filePath}\n${hint}`);
  }
}

function fmtMB(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB (${bytes.toLocaleString()} bytes)`;
}

function main() {
  ensureExists(WWW_ZIP, 'Run `node scripts/prepare-native-assets.mjs` first.');
  if (!fs.existsSync(ICON_PATH)) {
    console.warn(`Warning: ${ICON_PATH} not found; PE icon/versioninfo will be skipped by build.rs.`);
  }

  console.log(`[1/4] Building Rust host for ${TARGET_TRIPLE} (release)...`);
  execFileSync('cargo', ['build', '--release', '--target', TARGET_TRIPLE], {
    cwd: CRATE_DIR,
    stdio: 'inherit',
  });

  ensureExists(RAW_EXE, 'Cargo release binary was not produced.');
  fs.mkdirSync(RELEASES_DIR, { recursive: true });

  console.log(`[2/4] Appending www.zip onto PE32+ binary -> ${path.relative(REPO_ROOT, OUT_EXE)}...`);
  const exeBuf = fs.readFileSync(RAW_EXE);
  const zipBuf = fs.readFileSync(WWW_ZIP);
  const combined = Buffer.concat([exeBuf, zipBuf]);
  fs.writeFileSync(OUT_EXE, combined);
  console.log(`      Stub EXE: ${fmtMB(exeBuf.length)}`);
  console.log(`      www.zip : ${fmtMB(zipBuf.length)}`);
  console.log(`      Final   : ${fmtMB(combined.length)}`);

  console.log(`[3/4] Packaging ${path.relative(REPO_ROOT, OUT_ZIP)} with README-WINDOWS.txt...`);
  const readmeTmp = path.join(RELEASES_DIR, 'README-WINDOWS.txt');
  fs.writeFileSync(readmeTmp, README_WINDOWS, 'utf8');

  try {
    execFileSync(
      'python3',
      [
        '-c',
        `
import zipfile, sys
out_zip, exe_path, readme_path = sys.argv[1], sys.argv[2], sys.argv[3]
with zipfile.ZipFile(out_zip, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=6) as zf:
    zf.write(exe_path, arcname='EDEN-HYDRA-Windows-x64.exe')
    zf.write(readme_path, arcname='README-WINDOWS.txt')
`,
        OUT_ZIP,
        OUT_EXE,
        readmeTmp,
      ],
      { stdio: 'inherit' }
    );
  } finally {
    if (fs.existsSync(readmeTmp)) {
      fs.unlinkSync(readmeTmp);
    }
  }

  const outZipStat = fs.statSync(OUT_ZIP);
  console.log(`      ZIP     : ${fmtMB(outZipStat.size)}`);

  console.log('[4/4] Verifying embedded ZIP inside EXE and release ZIP...');
  execFileSync(
    'python3',
    [
      '-c',
      `
import zipfile, sys
exe_path, zip_path = sys.argv[1], sys.argv[2]
with zipfile.ZipFile(exe_path, 'r') as zf:
    bad = zf.testzip()
    names = [n for n in zf.namelist() if not n.endswith('/')]
    assert bad is None, f'EXE embedded zip failed CRC: {bad}'
    assert len(names) >= 1700, f'Expected >= 1700 files in EXE, got {len(names)}'
    print(f'      EXE ZIP OK: {len(names)} files, testzip()=None')
with zipfile.ZipFile(zip_path, 'r') as zf:
    bad = zf.testzip()
    assert bad is None, f'Release zip failed CRC: {bad}'
    print(f'      Release ZIP OK: {zf.namelist()}, testzip()=None')
`,
      OUT_EXE,
      OUT_ZIP,
    ],
    { stdio: 'inherit' }
  );

  console.log('Windows standalone build complete.');
}

main();
