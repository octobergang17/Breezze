import { readdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join, relative, sep } from 'node:path';

const dist = new URL('../dist/', import.meta.url);
const root = new URL('../dist/', import.meta.url).pathname;
async function walk(dir) {
  const result = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) result.push(...await walk(path));
    else if (entry.isFile()) result.push(path);
  }
  return result;
}

// Cache only the built application code, styles, and its own icons; never catalog,
// account data, stream URLs, media blobs, or external resources.
const shellFiles = ['index.html', 'manifest.webmanifest', 'favicon.svg', 'breezze-app-icon.png', 'breezze-symbol-white.svg'];
const assets = (await walk(root)).map(path => relative(root, path).split(sep).join('/'))
  .filter(path => shellFiles.includes(path) ||
    (path.startsWith('assets/') && /\.(?:js|css|woff2?)$/.test(path))).sort();
if (!assets.includes('index.html') || !assets.some(path => path.endsWith('.js'))) {
  throw new Error('Missing built application shell');
}
const template = await readFile(new URL('./offline-shell-worker.js', import.meta.url), 'utf8');
const hash = createHash('sha256').update(template);
for (const path of assets) {
  hash.update(path);
  hash.update(await readFile(new URL(path, dist)));
}
const version = hash.digest('hex').slice(0, 24);
const worker = template.replace('__CACHE_VERSION__', version)
  .replace('__PRECACHE_PATHS__', JSON.stringify(assets.map(path => '/' + path)));
await writeFile(new URL('offline-shell.js', dist), worker);
console.log('Breezze offline shell:', version, assets.length, 'static files');
