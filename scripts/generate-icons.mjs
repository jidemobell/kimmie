import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const iconsDir = path.join(root, 'public', 'icons');

// Full-bleed mark for iOS / Android / maskable icons (the OS applies the rounded mask).
const iconSvg = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs>
    <radialGradient id="bg" cx="80%" cy="12%" r="95%">
      <stop offset="0%" stop-color="#6D1342"/>
      <stop offset="55%" stop-color="#4A0727"/>
      <stop offset="100%" stop-color="#35051D"/>
    </radialGradient>
    <linearGradient id="peach" x1="70" y1="132" x2="286" y2="380" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#F2B49E"/>
      <stop offset="100%" stop-color="#D4856A"/>
    </linearGradient>
    <linearGradient id="pink" x1="226" y1="132" x2="442" y2="380" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#F8A4BF"/>
      <stop offset="100%" stop-color="#F06292"/>
    </linearGradient>
    <linearGradient id="heart" x1="256" y1="200" x2="256" y2="312" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#FFFFFF"/>
      <stop offset="100%" stop-color="#FFE4E6"/>
    </linearGradient>
  </defs>
  <rect width="512" height="512" fill="url(#bg)"/>
  <circle cx="188" cy="256" r="98" fill="none" stroke="url(#peach)" stroke-width="40"/>
  <circle cx="324" cy="256" r="98" fill="none" stroke="url(#pink)" stroke-width="40"/>
  <path d="M280.1 289.5A98 98 0 0 1 213.4 350.7" fill="none" stroke="#D4856A" stroke-width="40" stroke-linecap="round"/>
  <path d="M256 308C242 294 206 269 206 239C206 220 221 205 239 205C246 205 253 208 256 214C259 208 266 205 273 205C291 205 306 220 306 239C306 269 270 294 256 308Z" fill="url(#heart)"/>
</svg>`;

await fs.mkdir(iconsDir, { recursive: true });

const targets = [
  { name: 'icon-192.png', size: 192 },
  { name: 'icon-512.png', size: 512 },
  { name: 'icon-maskable-512.png', size: 512 },
  { name: 'apple-touch-icon.png', size: 180 },
];

for (const target of targets) {
  await sharp(Buffer.from(iconSvg))
    .resize(target.size, target.size)
    .png()
    .toFile(path.join(iconsDir, target.name));
  console.log(`wrote ${target.name}`);
}
