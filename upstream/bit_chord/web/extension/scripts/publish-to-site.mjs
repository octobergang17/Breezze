// Zips the built extension for the site's Extension page and writes the
// manifest the page checks for updates:
//
//   web/app/public/downloads/breezze-extension-chrome.zip
//   web/app/public/downloads/breezze-extension-firefox.zip
//   web/app/public/downloads/extension.json    { version, builtAt, files }
//
// Each zip holds a single folder (breezze-extension-<browser> (<version>)/) rather than
// loose files, so "Extract here" leaves one tidy folder to load unpacked.
//
//   corepack pnpm --dir web/extension package   (builds both, then runs this)

import { mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { zipSync } from 'fflate';

const output = fileURLToPath(new URL('../.output/', import.meta.url));
const target = fileURLToPath(new URL('../../app/public/downloads/', import.meta.url));
mkdirSync(target, { recursive: true });

function filesUnder(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? filesUnder(path) : [path];
  });
}

const builds = { chrome: 'chrome-mv3', firefox: 'firefox-mv3' };
const files = {};
const archives = {};
let version;

for (const [browser, folder] of Object.entries(builds)) {
  const root = join(output, folder);
  const manifest = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8'));
  if (version && manifest.version !== version) {
    throw new Error(`Chrome and Firefox builds disagree on the version (${version} vs ${manifest.version}); rebuild both`);
  }
  version = manifest.version;

  const basename = `breezze-extension-${browser}`;
  const parent = `${basename} (${manifest.version})`;
  const entries = {};
  for (const file of filesUnder(root)) {
    entries[`${parent}/${relative(root, file).split(sep).join('/')}`] = readFileSync(file);
  }
  const name = `${basename}.zip`;
  archives[name] = zipSync(entries, { level: 9 });
  files[browser] = name;
}

for (const [name, bytes] of Object.entries(archives)) {
  writeFileSync(join(target, name), bytes);
  console.log(`app/public/downloads/${name} (v${version})`);
}
for (const name of readdirSync(target)) {
  if (/^bitchord-extension-(chrome|firefox)(?: \([\d.]+\))?\.zip$/.test(name)) rmSync(join(target, name));
}

writeFileSync(
  join(target, 'extension.json'),
  `${JSON.stringify({ version, builtAt: new Date().toISOString(), files }, null, 2)}\n`,
);
console.log(`app/public/downloads/extension.json (v${version})`);
