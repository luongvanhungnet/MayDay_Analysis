import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, 'public');
const DIST_DIR = path.join(__dirname, 'dist');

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

function checkJsSyntax(filePath) {
  execFileSync(process.execPath, ['--check', filePath], { stdio: 'inherit' });
}

if (!fs.existsSync(PUBLIC_DIR)) {
  throw new Error('Missing apps/web/public directory');
}

const serverFiles = ['server.mjs', 'build.mjs', 'typecheck.mjs', 'verify.mjs', 'test-local.mjs']
  .map((f) => path.join(__dirname, f))
  .filter((f) => fs.existsSync(f));

const publicFiles = walkFiles(PUBLIC_DIR);
const jsFiles = [...serverFiles, ...publicFiles.filter((f) => f.endsWith('.js') || f.endsWith('.mjs'))];

for (const file of jsFiles) {
  checkJsSyntax(file);
}

fs.rmSync(DIST_DIR, { recursive: true, force: true });
fs.mkdirSync(DIST_DIR, { recursive: true });
fs.cpSync(PUBLIC_DIR, DIST_DIR, { recursive: true });

const manifest = {
  name: '@mayday/web',
  builtAt: new Date().toISOString(),
  files: publicFiles.map((f) => path.relative(PUBLIC_DIR, f).replace(/\\/g, '/')).sort(),
};
fs.writeFileSync(path.join(DIST_DIR, 'build-manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');

console.log(`Built @mayday/web (${manifest.files.length} static assets, ${jsFiles.length} JS modules syntax-checked) -> apps/web/dist`);
