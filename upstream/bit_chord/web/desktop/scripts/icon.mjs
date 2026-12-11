// Copies the approved Breezze app icon for electron-builder and renders the
// tray icons at 16 px, @2x and @3x from the site's official favicon SVG.
// Run this again when the official assets change:
//
//   corepack pnpm --dir web/desktop icon

import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';

const source = readFileSync(new URL('../../app/public/favicon.svg', import.meta.url), 'utf8');
mkdirSync(new URL('../build/', import.meta.url), { recursive: true });
copyFileSync(
  new URL('../../../../../public/brand/breezze-app-icon-1024.png', import.meta.url),
  new URL('../build/icon.png', import.meta.url),
);
console.log('build/icon.png');

for (const [scale, suffix] of [[1, ''], [2, '@2x'], [3, '@3x']]) {
  const tray = new Resvg(source, { fitTo: { mode: 'width', value: 16 * scale } }).render().asPng();
  writeFileSync(new URL(`../build/tray${suffix}.png`, import.meta.url), tray);
  console.log(`build/tray${suffix}.png`);
}
