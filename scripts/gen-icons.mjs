// Erzeugt PNG-Icons aus public/willis-dart-icon.svg
import sharp from 'sharp';
import { mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const svg = readFileSync(fileURLToPath(new URL('../public/willis-dart-icon.svg', import.meta.url)));
const out = fileURLToPath(new URL('../public/icons/', import.meta.url));
mkdirSync(out, { recursive: true });

const targets = [
  ['icon-192.png', 192],
  ['icon-512.png', 512],
  ['maskable-512.png', 512], // Motiv liegt bereits in der sicheren Zone, Hintergrund vollflächig
  ['apple-touch-icon.png', 180],
  ['favicon-32.png', 32],
];

for (const [name, size] of targets) {
  await sharp(svg, { density: 300 }).resize(size, size).png().toFile(join(out, name));
}
console.log('Icons erzeugt:', targets.map((t) => t[0]).join(', '));
