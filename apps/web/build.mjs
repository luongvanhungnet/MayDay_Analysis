import fs from 'node:fs';
import { createHash } from 'node:crypto';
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
// Fingerprint the entire public module graph, so imports retain stable
// relative URLs and a changed dependency invalidates the entry URL as well.
const entries = publicFiles.map((full) => [
  path.relative(PUBLIC_DIR, full).split(path.sep).join('/'),
  fs.readFileSync(full),
]).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
const browserAsset = /\.(?:css|js|mjs|svg|png|webp|avif|jpe?g|ico|woff2)$/i;
const assets = entries.filter(([relative]) => browserAsset.test(relative));
const assetsByPath = new Set(assets.map(([relative]) => relative));
const hash = createHash('sha256').update('mayday-static-v1\0');
for (const [name, bytes] of assets) {
  hash.update(JSON.stringify([name, bytes.length])).update(bytes);
}
const version = hash.digest('hex').slice(0, 20);
const assetBase = `mayday-assets/${version}`;
const rewriteAssetReferences = (source) =>
  source.replace(/((?:src|href)=["'])\/([^"'?#]+)(?=["'?#])/g,
    (match, prefix, relative) => assetsByPath.has(relative) ? `${prefix}/${assetBase}/${relative}` : match);

const outputFiles = [];
for (const [relative, bytes] of entries) {
  const isAsset = assetsByPath.has(relative);
  const file = isAsset ? `${assetBase}/${relative}` : relative;
  const out = path.join(DIST_DIR, file);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, /\.(?:html|js|mjs)$/i.test(relative)
    ? rewriteAssetReferences(bytes.toString('utf8'))
    : bytes);
  outputFiles.push(file);
}

const manifest = {
  name: '@mayday/web',
  builtAt: new Date().toISOString(),
  assetVersion: version,
  files: outputFiles,
};
fs.writeFileSync(path.join(DIST_DIR, 'build-manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');

console.log(`Built @mayday/web (${manifest.files.length} static assets, ${jsFiles.length} JS modules syntax-checked) -> apps/web/dist`);
