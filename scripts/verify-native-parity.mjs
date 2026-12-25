#!/usr/bin/env node
/**
 * EDEN // HYDRA — Native Parity Verifier
 * 1. Verifies Android / Quest 3 manifest versionName="7.0.0" and Rust Cargo.toml version = "7.0.0".
 * 2. Verifies loopback diagnostic & scene-push parity (/api/logs + /api/scene-push, 64-line ring, 256 KB / 413 guard).
 * 3. Compiles native/android/src/**\/*.java and native/quest3/src/**\/*.java with javac --release 11 into a temp dir (removed after).
 * 4. Runs `cargo test` inside native/windows-rust/.
 */

import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, "..");

const ANDROID_JAR = "/opt/android-sdk/platforms/android-35/android.jar";
const ANDROID_MANIFEST = path.join(ROOT, "native/android/AndroidManifest.xml");
const QUEST3_MANIFEST = path.join(ROOT, "native/quest3/AndroidManifest.xml");
const RUST_CARGO = path.join(ROOT, "native/windows-rust/Cargo.toml");
const QUEST3_SERVER = path.join(
  ROOT,
  "native/quest3/src/com/bibberrr/edenhydra/quest3/LocalWebServerService.java",
);
const RUST_SERVER = path.join(ROOT, "native/windows-rust/src/server.rs");

function assert(cond, msg) {
  if (!cond) {
    console.error(`[FAIL] ${msg}`);
    process.exitCode = 1;
    throw new Error(msg);
  }
}

function collectJavaFiles(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...collectJavaFiles(full));
    } else if (entry.isFile() && entry.name.endsWith(".java")) {
      out.push(full);
    }
  }
  return out;
}

function verifyManifestsAndEndpoints() {
  console.log("[1/3] Checking manifest & loopback endpoint parity...");
  const androidXml = fs.readFileSync(ANDROID_MANIFEST, "utf8");
  const quest3Xml = fs.readFileSync(QUEST3_MANIFEST, "utf8");
  const cargoToml = fs.readFileSync(RUST_CARGO, "utf8");

  assert(
    androidXml.includes('android:versionName="7.0.0"'),
    'AndroidManifest.xml missing android:versionName="7.0.0"',
  );
  assert(
    quest3Xml.includes('android:versionName="7.0.0"'),
    'Quest 3 AndroidManifest.xml missing android:versionName="7.0.0"',
  );
  assert(
    /^\s*version\s*=\s*"7\.0\.0"/m.test(cargoToml),
    'native/windows-rust/Cargo.toml missing version = "7.0.0"',
  );

  const q3Java = fs.readFileSync(QUEST3_SERVER, "utf8");
  const rustSrv = fs.readFileSync(RUST_SERVER, "utf8");

  const checks = [
    ["/api/logs", (s) => s.includes('"/api/logs"')],
    ["/api/scene-push", (s) => s.includes('"/api/scene-push"')],
    ["64-line log ring buffer", (s) => /\b64\b/.test(s)],
    ["256 KB guard (262144 bytes)", (s) => s.includes("262144") || s.includes("262_144")],
    ["HTTP 413 oversized status", (s) => /\b413\b/.test(s)],
    ["HTTP 400 empty payload status", (s) => /\b400\b/.test(s)],
    ["loopback 127.0.0.1 bind", (s) => s.includes("127.0.0.1")],
  ];

  for (const [label, fn] of checks) {
    assert(fn(q3Java), `Quest 3 LocalWebServerService.java missing ${label}`);
    assert(fn(rustSrv), `Windows Rust server.rs missing ${label}`);
  }
  console.log("      OK: manifests=7.0.0, /api/logs + /api/scene-push + 64-line ring + 256KB/413 parity confirmed.");
}

function compileJavaSources() {
  console.log("[2/3] Compiling Android & Quest 3 Java sources with javac --release 11...");
  assert(fs.existsSync(ANDROID_JAR), `Missing Android SDK jar: ${ANDROID_JAR}`);

  const androidFiles = collectJavaFiles(path.join(ROOT, "native/android/src"));
  const quest3Files = collectJavaFiles(path.join(ROOT, "native/quest3/src"));
  assert(androidFiles.length > 0, "No Android Java sources found");
  assert(quest3Files.length > 0, "No Quest 3 Java sources found");

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "eden-native-javac-"));
  try {
    const groups = [
      ["android", androidFiles],
      ["quest3", quest3Files],
    ];
    for (const [label, files] of groups) {
      const outDir = path.join(tmpDir, label);
      fs.mkdirSync(outDir, { recursive: true });
      const res = spawnSync(
        "javac",
        ["--release", "11", "-Xlint:unchecked", "-cp", ANDROID_JAR, "-d", outDir, ...files],
        { stdio: "inherit", encoding: "utf8" },
      );
      assert(res.status === 0, `javac failed for ${label} (exit ${res.status})`);
      console.log(`      OK: ${label} (${files.length} file${files.length === 1 ? "" : "s"}) compiled cleanly.`);
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

function runCargoTests() {
  console.log("[3/3] Running cargo test in native/windows-rust/...");
  const cwd = path.join(ROOT, "native/windows-rust");
  const res = spawnSync("cargo", ["test"], {
    cwd,
    stdio: "inherit",
    encoding: "utf8",
  });
  assert(res.status === 0, `cargo test failed (exit ${res.status})`);
  console.log("      OK: Rust unit tests passed.");
}

function main() {
  verifyManifestsAndEndpoints();
  compileJavaSources();
  runCargoTests();
  console.log("[PASS] Native parity verification succeeded.");
}

main();
