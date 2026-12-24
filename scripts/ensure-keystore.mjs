// Ensure a release signing keystore exists for Android / Quest 3 APK signing.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const keystoreDir = path.join(root, 'native', 'keystore');
const keystorePath = path.join(keystoreDir, 'eden-hydra-release.jks');
const alias = 'eden-hydra';
const password = process.env.EDEN_KEYSTORE_PASS || 'edenhydra2026';
const dname = 'CN=EDEN HYDRA, OU=Native, O=bibberrr, L=World, C=BE';

if (fs.existsSync(keystorePath)) {
  const size = fs.statSync(keystorePath).size;
  console.log(`Keystore already exists: ${path.relative(root, keystorePath)} (${size} bytes)`);
  process.exit(0);
}

fs.mkdirSync(keystoreDir, { recursive: true });

const args = [
  '-genkeypair',
  '-v',
  '-keystore',
  keystorePath,
  '-storetype',
  'JKS',
  '-alias',
  alias,
  '-keyalg',
  'RSA',
  '-keysize',
  '2048',
  '-validity',
  '10000',
  '-storepass',
  password,
  '-keypass',
  password,
  '-dname',
  dname,
  '-noprompt',
];

const result = spawnSync('keytool', args, {
  stdio: 'inherit',
  encoding: 'utf8',
});

if (result.status !== 0) {
  throw new Error(`keytool failed with exit code ${result.status ?? 'signal'}`);
}

const size = fs.statSync(keystorePath).size;
console.log(`Generated keystore: ${path.relative(root, keystorePath)} (${size} bytes)`);
