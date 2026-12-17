import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, 'public');

function walkFiles(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkFiles(full));
    else out.push(full);
  }
  return out;
}

const rootScripts = ['server.mjs', 'build.mjs', 'typecheck.mjs', 'verify.mjs', 'test-local.mjs']
  .map((f) => path.join(__dirname, f))
  .filter((f) => fs.existsSync(f));

const publicJs = walkFiles(PUBLIC_DIR).filter((f) => f.endsWith('.js') || f.endsWith('.mjs'));
const allJs = [...rootScripts, ...publicJs];

for (const file of allJs) {
  execFileSync(process.execPath, ['--check', file], { stdio: 'inherit' });
}

// Verify all static ES module relative imports resolve to existing files
const importRe = /(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"](\.[^'"]+)['"]/g;
const missing = [];
for (const file of allJs) {
  const src = fs.readFileSync(file, 'utf8');
  for (const m of src.matchAll(importRe)) {
    const spec = m[1];
    const resolved = path.resolve(path.dirname(file), spec);
    if (!fs.existsSync(resolved)) {
      missing.push(`${path.relative(__dirname, file)} -> ${spec}`);
    }
  }
}

if (missing.length > 0) {
  throw new Error(`Unresolved relative imports in @mayday/web:\n  - ${missing.join('\n  - ')}`);
}

console.log(`Typecheck/syntax & import check passed for @mayday/web (${allJs.length} files).`);
