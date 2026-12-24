#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

const sdkRoot = process.env.ANDROID_SDK_ROOT || '/opt/android-sdk';
const buildToolsDir = path.join(sdkRoot, 'build-tools', '35.0.0');
const androidJar = path.join(sdkRoot, 'platforms', 'android-35', 'android.jar');

const aapt2 = path.join(buildToolsDir, 'aapt2');
const d8 = path.join(buildToolsDir, 'd8');
const zipalign = path.join(buildToolsDir, 'zipalign');
const apksigner = path.join(buildToolsDir, 'apksigner');

const questDir = path.join(repoRoot, 'native', 'quest3');
const manifestPath = path.join(questDir, 'AndroidManifest.xml');
const questResDir = path.join(questDir, 'res');
const questSrcDir = path.join(questDir, 'src');

const iconsDir = path.join(repoRoot, 'native', 'icons');
const wwwCacheDir = path.join(repoRoot, 'native', 'build-cache', 'www');
const keystorePath = path.join(repoRoot, 'native', 'keystore', 'eden-hydra-release.jks');
const keystoreAlias = 'eden-hydra';
const keystorePass = process.env.EDEN_KEYSTORE_PASS || 'edenhydra2026';

const buildDir = path.join(questDir, 'build');
const stagedResDir = path.join(buildDir, 'res');
const genDir = path.join(buildDir, 'gen');
const classesDir = path.join(buildDir, 'classes');
const dexDir = path.join(buildDir, 'dex');
const compiledResZip = path.join(buildDir, 'compiled_res.zip');
const baseApk = path.join(buildDir, 'base.apk');
const unsignedApk = path.join(buildDir, 'unsigned.apk');
const alignedApk = path.join(buildDir, 'aligned.apk');

const releasesDir = path.join(repoRoot, 'releases');
const outputApk = path.join(releasesDir, 'EDEN-HYDRA-Quest3.apk');

function run(cmd, args, opts = {}) {
  console.log(`\n> ${path.basename(cmd)} ${args.join(' ')}`);
  const res = spawnSync(cmd, args, {
    stdio: opts.capture ? ['ignore', 'pipe', 'pipe'] : 'inherit',
    encoding: 'utf8',
    ...opts,
  });
  if (res.error) {
    throw res.error;
  }
  if (res.status !== 0) {
    if (opts.capture) {
      if (res.stdout) process.stdout.write(res.stdout);
      if (res.stderr) process.stderr.write(res.stderr);
    }
    throw new Error(`Command failed (${res.status}): ${cmd}`);
  }
  return res;
}

function assertExists(targetPath, label) {
  if (!fs.existsSync(targetPath)) {
    throw new Error(`Missing required ${label}: ${targetPath}`);
  }
}

function copyDirRecursive(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(srcPath, destPath);
    } else if (entry.isFile()) {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

function collectFiles(dir, predicate) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  const stack = [dir];
  while (stack.length > 0) {
    const current = stack.pop();
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const fullPath = path.join(current, entry.name);
      if (entry.isDirectory()) {
        stack.push(fullPath);
      } else if (entry.isFile() && predicate(fullPath)) {
        results.push(fullPath);
      }
    }
  }
  results.sort();
  return results;
}

function main() {
  console.log('=== Building EDEN // HYDRA VR — Meta Quest 3 APK ===');

  assertExists(aapt2, 'aapt2');
  assertExists(d8, 'd8');
  assertExists(zipalign, 'zipalign');
  assertExists(apksigner, 'apksigner');
  assertExists(androidJar, 'android.jar');
  assertExists(manifestPath, 'Quest 3 AndroidManifest.xml');
  assertExists(wwwCacheDir, 'staged web bundle (run scripts/prepare-native-assets.mjs first)');
  assertExists(path.join(wwwCacheDir, 'index.html'), 'staged index.html');
  assertExists(path.join(wwwCacheDir, 'wasm', 'planet-eden.wasm'), 'staged planet-eden.wasm');
  assertExists(path.join(wwwCacheDir, 'portals', 'embed.html'), 'staged portals/embed.html');
  assertExists(keystorePath, 'release keystore (run scripts/ensure-keystore.mjs first)');

  // Clean build directory
  fs.rmSync(buildDir, { recursive: true, force: true });
  fs.mkdirSync(stagedResDir, { recursive: true });
  fs.mkdirSync(genDir, { recursive: true });
  fs.mkdirSync(classesDir, { recursive: true });
  fs.mkdirSync(dexDir, { recursive: true });
  fs.mkdirSync(releasesDir, { recursive: true });

  // 1. Stage Quest 3 resources + generated mipmap icons
  copyDirRecursive(questResDir, stagedResDir);
  let iconDirsCopied = 0;
  for (const entry of fs.readdirSync(iconsDir, { withFileTypes: true })) {
    if (entry.isDirectory() && entry.name.startsWith('mipmap-')) {
      copyDirRecursive(path.join(iconsDir, entry.name), path.join(stagedResDir, entry.name));
      iconDirsCopied++;
    }
  }
  if (iconDirsCopied === 0) {
    throw new Error(`No mipmap-* directories found under ${iconsDir}`);
  }
  console.log(`Staged ${iconDirsCopied} mipmap-* icon directories.`);

  // 2. Compile & link resources with aapt2
  run(aapt2, ['compile', '--dir', stagedResDir, '-o', compiledResZip]);
  run(aapt2, [
    'link',
    '--manifest', manifestPath,
    '-I', androidJar,
    '--java', genDir,
    '--auto-add-overlay',
    '-o', baseApk,
    compiledResZip,
  ]);

  // 3. Compile Java sources (javac --release 11)
  const javaFiles = [
    ...collectFiles(genDir, (f) => f.endsWith('.java')),
    ...collectFiles(questSrcDir, (f) => f.endsWith('.java')),
  ];
  if (javaFiles.length === 0) {
    throw new Error('No Java source files found to compile');
  }
  run('javac', [
    '--release', '11',
    '-encoding', 'UTF-8',
    '-Xlint:deprecation',
    '-cp', androidJar,
    '-d', classesDir,
    ...javaFiles,
  ]);

  // 4. Dex classes with d8 (min-api 29 for Quest 2 / Pro / 3 / 3S)
  const classFiles = collectFiles(classesDir, (f) => f.endsWith('.class'));
  if (classFiles.length === 0) {
    throw new Error('No compiled .class files found');
  }
  run(d8, ['--lib', androidJar, '--min-api', '29', '--output', dexDir, ...classFiles]);
  const dexFile = path.join(dexDir, 'classes.dex');
  assertExists(dexFile, 'classes.dex');

  // 5. Pack unsigned APK with Python zipfile (resources.arsc STORED!)
  const pyScript = `
import os, sys, zipfile

base_apk, dex_file, www_dir, out_apk = sys.argv[1:5]
STORED_EXTS = {'.png', '.jpg', '.jpeg', '.webp', '.ico', '.woff2', '.woff', '.ttf', '.arsc'}
seen = set()

with zipfile.ZipFile(base_apk, 'r') as src, zipfile.ZipFile(out_apk, 'w') as dst:
    for info in src.infolist():
        if info.filename in seen:
            continue
        seen.add(info.filename)
        data = src.read(info.filename)
        out_info = zipfile.ZipInfo(info.filename, date_time=(2026, 1, 1, 0, 0, 0))
        if info.filename == 'resources.arsc' or info.compress_type == zipfile.ZIP_STORED:
            out_info.compress_type = zipfile.ZIP_STORED
        else:
            out_info.compress_type = zipfile.ZIP_DEFLATED
        out_info.external_attr = info.external_attr
        dst.writestr(out_info, data, compresslevel=6 if out_info.compress_type == zipfile.ZIP_DEFLATED else None)

    dex_info = zipfile.ZipInfo('classes.dex', date_time=(2026, 1, 1, 0, 0, 0))
    dex_info.compress_type = zipfile.ZIP_DEFLATED
    with open(dex_file, 'rb') as f:
        dst.writestr(dex_info, f.read(), compresslevel=6)
    seen.add('classes.dex')

    asset_count = 0
    for root, dirs, files in os.walk(www_dir):
        dirs.sort()
        files.sort()
        for fname in files:
            full_path = os.path.join(root, fname)
            rel = os.path.relpath(full_path, www_dir).replace(os.sep, '/')
            arcname = 'assets/www/' + rel
            if arcname in seen:
                continue
            seen.add(arcname)
            ext = os.path.splitext(fname)[1].lower()
            info = zipfile.ZipInfo(arcname, date_time=(2026, 1, 1, 0, 0, 0))
            if ext in STORED_EXTS:
                info.compress_type = zipfile.ZIP_STORED
                with open(full_path, 'rb') as f:
                    dst.writestr(info, f.read())
            else:
                info.compress_type = zipfile.ZIP_DEFLATED
                with open(full_path, 'rb') as f:
                    dst.writestr(info, f.read(), compresslevel=6)
            asset_count += 1

with zipfile.ZipFile(out_apk, 'r') as chk:
    bad = chk.testzip()
    if bad is not None:
        raise RuntimeError(f'Corrupt zip entry: {bad}')
    arsc_info = chk.getinfo('resources.arsc')
    assert arsc_info.compress_type == zipfile.ZIP_STORED, 'resources.arsc must be STORED'
    total = len(chk.infolist())

print(f'Packed unsigned APK: {total} entries ({asset_count} assets/www files), resources.arsc=STORED, testzip=OK')
`;
  run('python3', ['-c', pyScript, baseApk, dexFile, wwwCacheDir, unsignedApk]);

  // 6. Zipalign (-f -p 4)
  run(zipalign, ['-f', '-p', '4', unsignedApk, alignedApk]);

  // 7. Sign APK (v1 + v2 + v3; no stray .idsig)
  if (fs.existsSync(outputApk)) {
    fs.rmSync(outputApk, { force: true });
  }
  run(apksigner, [
    'sign',
    '--ks', keystorePath,
    '--ks-key-alias', keystoreAlias,
    '--ks-pass', `pass:${keystorePass}`,
    '--key-pass', `pass:${keystorePass}`,
    '--v1-signing-enabled', 'true',
    '--v2-signing-enabled', 'true',
    '--v3-signing-enabled', 'true',
    '--v4-signing-enabled', 'false',
    '--out', outputApk,
    alignedApk,
  ]);

  // 8. Verify APK signature, alignment, badging, and Quest 3 manifest tree
  const sizeBytes = fs.statSync(outputApk).size;
  const sizeMb = (sizeBytes / (1024 * 1024)).toFixed(2);
  console.log(`\n=== Built ${outputApk} (${sizeBytes} bytes / ${sizeMb} MB) ===`);

  run(apksigner, ['verify', '--verbose', outputApk]);
  const alignCheck = run(zipalign, ['-c', '-v', '4', outputApk], { capture: true });
  const alignTail = alignCheck.stdout.trim().split('\n').slice(-5).join('\n');
  console.log(`\n> zipalign -c -v 4 (tail):\n${alignTail}`);

  run(aapt2, ['dump', 'badging', outputApk]);
  run(aapt2, ['dump', 'xmltree', '--file', 'AndroidManifest.xml', outputApk]);

  console.log(`\nSUCCESS: ${outputApk} (${sizeBytes} bytes, ${sizeMb} MB)`);
}

main();
