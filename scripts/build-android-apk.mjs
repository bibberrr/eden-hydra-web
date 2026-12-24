#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

const androidRoot = path.join(repoRoot, 'native', 'android');
const buildDir = path.join(androidRoot, 'build');
const resStageDir = path.join(buildDir, 'res');
const compiledResZip = path.join(buildDir, 'compiled_res.zip');
const genDir = path.join(buildDir, 'gen');
const classesDir = path.join(buildDir, 'classes');
const dexDir = path.join(buildDir, 'dex');
const baseApk = path.join(buildDir, 'base.apk');
const unsignedApk = path.join(buildDir, 'unsigned.apk');
const alignedApk = path.join(buildDir, 'aligned.apk');

const wwwDir = path.join(repoRoot, 'native', 'build-cache', 'www');
const iconsDir = path.join(repoRoot, 'native', 'icons');
const keystorePath = path.join(repoRoot, 'native', 'keystore', 'eden-hydra-release.jks');
const keystorePass = process.env.EDEN_KEYSTORE_PASS || 'edenhydra2026';
const keystoreAlias = 'eden-hydra';

const releasesDir = path.join(repoRoot, 'releases');
const outputApk = path.join(releasesDir, 'EDEN-HYDRA-Android.apk');

const sdkRoot = process.env.ANDROID_SDK_ROOT || process.env.ANDROID_HOME || '/opt/android-sdk';
const buildToolsDir = path.join(sdkRoot, 'build-tools', '35.0.0');
const androidJar = path.join(sdkRoot, 'platforms', 'android-35', 'android.jar');

const aapt2 = path.join(buildToolsDir, 'aapt2');
const d8 = path.join(buildToolsDir, 'd8');
const zipalign = path.join(buildToolsDir, 'zipalign');
const apksigner = path.join(buildToolsDir, 'apksigner');

function run(cmd, args, opts = {}) {
  console.log(`> ${path.basename(cmd)} ${args.join(' ')}`);
  return execFileSync(cmd, args, { stdio: 'inherit', ...opts });
}

function runCapture(cmd, args) {
  return execFileSync(cmd, args, { encoding: 'utf8' });
}

function assertExists(target, label) {
  if (!fs.existsSync(target)) {
    throw new Error(`Missing required ${label}: ${target}`);
  }
}

function collectFiles(dir, ext) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFiles(full, ext));
    } else if (!ext || entry.name.endsWith(ext)) {
      results.push(full);
    }
  }
  return results.sort();
}

function copyDirRecursive(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const dstPath = path.join(dst, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(srcPath, dstPath);
    } else {
      fs.copyFileSync(srcPath, dstPath);
    }
  }
}

function main() {
  assertExists(aapt2, 'aapt2');
  assertExists(d8, 'd8');
  assertExists(zipalign, 'zipalign');
  assertExists(apksigner, 'apksigner');
  assertExists(androidJar, 'android.jar');
  assertExists(wwwDir, 'staged web bundle (native/build-cache/www/)');
  assertExists(path.join(wwwDir, 'index.html'), 'staged index.html');
  assertExists(path.join(wwwDir, 'wasm', 'planet-eden.wasm'), 'staged planet-eden.wasm');
  assertExists(path.join(wwwDir, 'portals', 'embed.html'), 'staged portals/embed.html');
  assertExists(iconsDir, 'native icons directory (native/icons/)');
  assertExists(keystorePath, 'release keystore (native/keystore/eden-hydra-release.jks)');

  // Clean build workspace
  fs.rmSync(buildDir, { recursive: true, force: true });
  fs.mkdirSync(resStageDir, { recursive: true });
  fs.mkdirSync(genDir, { recursive: true });
  fs.mkdirSync(classesDir, { recursive: true });
  fs.mkdirSync(dexDir, { recursive: true });
  fs.mkdirSync(releasesDir, { recursive: true });

  // 1. Stage resources + mipmap icons
  copyDirRecursive(path.join(androidRoot, 'res'), resStageDir);
  const mipmapDirs = fs
    .readdirSync(iconsDir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && d.name.startsWith('mipmap-'));
  if (mipmapDirs.length === 0) {
    throw new Error(`No mipmap-* directories found under ${iconsDir}`);
  }
  for (const dir of mipmapDirs) {
    copyDirRecursive(path.join(iconsDir, dir.name), path.join(resStageDir, dir.name));
  }

  // 2. Compile resources with aapt2
  run(aapt2, ['compile', '--dir', resStageDir, '-o', compiledResZip]);

  // 3. Link resources and generate R.java
  const manifestPath = path.join(androidRoot, 'AndroidManifest.xml');
  run(aapt2, [
    'link',
    '--manifest',
    manifestPath,
    '-I',
    androidJar,
    '--java',
    genDir,
    '--auto-add-overlay',
    '-o',
    baseApk,
    compiledResZip,
  ]);

  // 4. Compile Java sources (gen + src) with JDK javac --release 11
  const javaSources = [
    ...collectFiles(genDir, '.java'),
    ...collectFiles(path.join(androidRoot, 'src'), '.java'),
  ];
  if (javaSources.length === 0) {
    throw new Error('No Java source files found to compile.');
  }
  run('javac', ['--release', '11', '-Xlint:all', '-cp', androidJar, '-d', classesDir, ...javaSources]);

  // 5. Convert compiled .class files into classes.dex via d8
  const classFiles = collectFiles(classesDir, '.class');
  run(d8, ['--lib', androidJar, '--min-api', '26', '--output', dexDir, ...classFiles]);

  const classesDex = path.join(dexDir, 'classes.dex');
  assertExists(classesDex, 'classes.dex');

  // 6. Assemble unsigned APK preserving uncompressed resources.arsc
  const pyPacker = `
import os, sys, zipfile

base_apk, classes_dex, www_dir, out_apk = sys.argv[1:5]
STORE_EXTS = {'.png', '.jpg', '.jpeg', '.webp', '.ico', '.gif', '.mp3', '.ogg', '.mp4', '.arsc'}

file_count = 0
with zipfile.ZipFile(base_apk, 'r') as src, zipfile.ZipFile(out_apk, 'w') as dst:
    for info in src.infolist():
        data = src.read(info.filename)
        new_info = zipfile.ZipInfo(info.filename, date_time=info.date_time)
        new_info.compress_type = info.compress_type
        new_info.create_system = info.create_system
        new_info.external_attr = info.external_attr
        dst.writestr(new_info, data)

    dex_info = zipfile.ZipInfo('classes.dex', date_time=(2026, 1, 1, 0, 0, 0))
    dex_info.compress_type = zipfile.ZIP_DEFLATED
    with open(classes_dex, 'rb') as f:
        dst.writestr(dex_info, f.read(), compress_type=zipfile.ZIP_DEFLATED, compresslevel=6)

    for root, dirs, files in os.walk(www_dir):
        dirs.sort()
        files.sort()
        for fname in files:
            full = os.path.join(root, fname)
            rel = os.path.relpath(full, www_dir).replace(os.sep, '/')
            arcname = f'assets/www/{rel}'
            ext = os.path.splitext(fname)[1].lower()
            ctype = zipfile.ZIP_STORED if ext in STORE_EXTS else zipfile.ZIP_DEFLATED
            zinfo = zipfile.ZipInfo(arcname, date_time=(2026, 1, 1, 0, 0, 0))
            zinfo.compress_type = ctype
            with open(full, 'rb') as f:
                data = f.read()
            if ctype == zipfile.ZIP_DEFLATED:
                dst.writestr(zinfo, data, compress_type=ctype, compresslevel=6)
            else:
                dst.writestr(zinfo, data, compress_type=ctype)
            file_count += 1

with zipfile.ZipFile(out_apk, 'r') as chk:
    bad = chk.testzip()
    if bad is not None:
        raise RuntimeError(f'Corrupt zip entry: {bad}')
    arsc = chk.getinfo('resources.arsc')
    if arsc.compress_type != zipfile.ZIP_STORED:
        raise RuntimeError('resources.arsc must remain ZIP_STORED!')
print(f'Packed {file_count} assets into unsigned.apk (resources.arsc STORED, testzip OK)')
`;
  run('python3', ['-c', pyPacker, baseApk, classesDex, wwwDir, unsignedApk]);

  // 7. Zipalign (page-aligned -p 4 for stored resources & optimal mmap)
  run(zipalign, ['-f', '-p', '4', unsignedApk, alignedApk]);

  // 8. Sign with apksigner (v1+v2+v3)
  run(apksigner, [
    'sign',
    '--ks',
    keystorePath,
    '--ks-key-alias',
    keystoreAlias,
    '--ks-pass',
    `pass:${keystorePass}`,
    '--key-pass',
    `pass:${keystorePass}`,
    '--out',
    outputApk,
    alignedApk,
  ]);

  // 9. Verify signed APK
  console.log('\n--- apksigner verify --verbose ---');
  const signOut = runCapture(apksigner, ['verify', '--verbose', outputApk]);
  console.log(signOut.trim());

  console.log('\n--- zipalign -c -v 4 (summary) ---');
  const alignOut = runCapture(zipalign, ['-c', '-v', '4', outputApk]);
  const alignLines = alignOut.trim().split('\n');
  console.log(alignLines.slice(-3).join('\n'));

  console.log('\n--- aapt2 dump badging ---');
  const badgingOut = runCapture(aapt2, ['dump', 'badging', outputApk]);
  console.log(
    badgingOut
      .split('\n')
      .filter((l) =>
        /^(package:|sdkVersion:|targetSdkVersion:|uses-permission:|application-label:|application-icon-|launchable-activity:|supports-screens:|densities:)/.test(
          l
        )
      )
      .join('\n')
  );

  const stat = fs.statSync(outputApk);
  const mb = (stat.size / (1024 * 1024)).toFixed(2);
  console.log(`\nSUCCESS: ${outputApk} (${stat.size} bytes / ${mb} MB)`);
}

main();
