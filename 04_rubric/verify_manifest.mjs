#!/usr/bin/env node
/**
 * verify_manifest.mjs — Self-contained zero-dependency MANIFEST.json integrity verifier.
 * Drop into any project root (or 04_rubric/) and run: node verify_manifest.mjs
 * Supports both MANIFEST.json v2.0 (files array + root_fingerprint) and v1.0 (sha256_files).
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BINARY_EXTS = new Set([
  '.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp', '.ico', '.avif',
  '.woff', '.woff2', '.ttf', '.otf', '.eot', '.zip', '.gz', '.tar', '.tgz',
  '.7z', '.pdf', '.mp4', '.webm', '.mov', '.mp3', '.wav', '.ogg',
  '.wasm', '.glb', '.gltf', '.bin', '.exe', '.dll', '.so', '.dylib', '.db', '.sqlite',
]);

function comparePosix(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

function hashFile(fullPath) {
  const buf = fs.readFileSync(fullPath);
  const ext = path.extname(fullPath).toLowerCase();
  if (BINARY_EXTS.has(ext) || buf.includes(0)) {
    return crypto.createHash('sha256').update(buf).digest('hex');
  }
  const normalized = buf.toString('utf8').replace(/\r\n/g, '\n');
  return crypto.createHash('sha256').update(normalized, 'utf8').digest('hex');
}

function resolveRepoRoot() {
  const argDir = process.argv.slice(2).find((a) => !a.startsWith('-'));
  const candidates = argDir
    ? [path.resolve(argDir)]
    : [process.cwd(), __dirname, path.resolve(__dirname, '..')];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'MANIFEST.json'))) return dir;
  }
  return candidates[0];
}

const jsonOnly = process.argv.includes('--json');
const repoRoot = resolveRepoRoot();
const manifestPath = path.join(repoRoot, 'MANIFEST.json');

if (!fs.existsSync(manifestPath)) {
  console.error(`FAIL: MANIFEST.json not found in ${repoRoot}`);
  process.exit(1);
}

const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
const entries = Array.isArray(manifest.files)
  ? manifest.files.map((f) => ({ path: String(f.path).replace(/\\/g, '/'), sha256: String(f.sha256) }))
  : Object.entries(manifest.sha256_files || {}).map(([p, h]) => ({ path: p.replace(/\\/g, '/'), sha256: String(h) }));

entries.sort((a, b) => comparePosix(a.path, b.path));

const missing = [];
const mismatched = [];
const actualPairs = [];
let verified = 0;

for (const e of entries) {
  const full = path.join(repoRoot, ...e.path.split('/'));
  if (!fs.existsSync(full) || !fs.statSync(full).isFile()) {
    missing.push(e.path);
    continue;
  }
  const actual = hashFile(full);
  actualPairs.push({ path: e.path, sha256: actual });
  if (actual !== e.sha256) {
    mismatched.push({ path: e.path, expected: e.sha256, actual });
  } else {
    verified += 1;
  }
}

const canonical = actualPairs.sort((a, b) => comparePosix(a.path, b.path)).map((x) => `${x.path}\t${x.sha256}\n`).join('');
const rootFingerprintActual = crypto.createHash('sha256').update(canonical, 'utf8').digest('hex');
const rootFingerprintExpected = manifest.root_fingerprint || null;
const rootMismatch = Boolean(rootFingerprintExpected && rootFingerprintActual !== rootFingerprintExpected);

const passed = missing.length === 0 && mismatched.length === 0 && !rootMismatch && entries.length > 0;
const result = {
  passed,
  repo_root: repoRoot,
  schema_version: manifest.schema_version || '1.0',
  verified_files: verified,
  expected_files: entries.length,
  root_fingerprint_expected: rootFingerprintExpected,
  root_fingerprint_actual: rootFingerprintActual,
  missing_files: missing,
  mismatched_files: mismatched,
};

if (jsonOnly) {
  console.log(JSON.stringify(result, null, 2));
} else if (passed) {
  console.log(`PASS: MANIFEST.json verified (${verified}/${entries.length} files, root=${rootFingerprintActual.slice(0, 16)}...)`);
} else {
  console.error(`FAIL: MANIFEST.json verification failed (${verified}/${entries.length} ok, ${missing.length} missing, ${mismatched.length} mismatched)`);
  for (const m of missing) console.error(`  [MISSING] ${m}`);
  for (const mm of mismatched) console.error(`  [MISMATCH] ${mm.path}`);
  if (rootMismatch) console.error(`  [ROOT] expected ${rootFingerprintExpected}, got ${rootFingerprintActual}`);
}

process.exit(passed ? 0 : 1);
