import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const steps = [
  { label: 'Prepare shared native assets & icons', script: 'scripts/prepare-native-assets.mjs' },
  { label: 'Ensure Android/Quest 3 release keystore', script: 'scripts/ensure-keystore.mjs' },
  { label: 'Build Android universal APK', script: 'scripts/build-android-apk.mjs' },
  { label: 'Build Meta Quest 3 APK', script: 'scripts/build-quest3-apk.mjs' },
  { label: 'Build Windows Standalone (Rust x86_64)', script: 'scripts/build-windows-rust.mjs' },
];

for (const step of steps) {
  console.log(`\n=== ${step.label} ===`);
  execFileSync(process.execPath, [path.join(root, step.script)], {
    cwd: root,
    stdio: 'inherit',
  });
}

console.log('\nAll EDEN // HYDRA native builds completed successfully.');
