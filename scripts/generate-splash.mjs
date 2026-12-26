import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const splashDir = path.join(root, 'public', 'splash');

// CSS pixels × device pixel ratio → exact PNG size iOS expects for a portrait launch image.
export const devices = [
  { width: 440, height: 956, ratio: 3 }, // iPhone 16/17 Pro Max
  { width: 430, height: 932, ratio: 3 }, // iPhone 14 Pro Max / 15 Plus / 16 Plus
  { width: 428, height: 926, ratio: 3 }, // iPhone 12 Pro Max / 13 Pro Max
  { width: 420, height: 912, ratio: 3 }, // iPhone Air
  { width: 414, height: 896, ratio: 3 }, // iPhone XS Max / 11 Pro Max
  { width: 414, height: 896, ratio: 2 }, // iPhone XR / 11
  { width: 402, height: 874, ratio: 3 }, // iPhone 16 Pro
  { width: 393, height: 852, ratio: 3 }, // iPhone 14 Pro / 15 / 15 Pro / 16
  { width: 390, height: 844, ratio: 3 }, // iPhone 12 / 13 / 14
  { width: 375, height: 812, ratio: 3 }, // iPhone X / XS / 11 Pro / 12 mini / 13 mini
  { width: 414, height: 736, ratio: 3 }, // iPhone 6s Plus / 7 Plus / 8 Plus
  { width: 375, height: 667, ratio: 2 }, // iPhone SE (2nd/3rd gen) / 8
  { width: 320, height: 568, ratio: 2 }, // iPhone SE (1st gen)
];

function splashSvg(width, height) {
  const markSize = Math.round(Math.min(width * 0.29, 150));
  const markX = (width - markSize) / 2;
  const markY = height * 0.42 - markSize / 2;
  const scale = markSize / 512;
  const nameSize = Math.round(width * 0.098);
  const nameY = markY + markSize + nameSize * 1.18;
  const tagSize = Math.max(9, Math.round(width * 0.026));

  return `
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <defs>
    <radialGradient id="glowA" cx="18%" cy="8%" r="75%">
      <stop offset="0%" stop-color="#F9BFD5" stop-opacity="0.55"/>
      <stop offset="100%" stop-color="#FFF1F7" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="glowB" cx="88%" cy="92%" r="70%">
      <stop offset="0%" stop-color="#F0BEA8" stop-opacity="0.45"/>
      <stop offset="100%" stop-color="#FFF1F7" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="markBg" cx="80%" cy="12%" r="95%">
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
  <rect width="${width}" height="${height}" fill="#FFF1F7"/>
  <rect width="${width}" height="${height}" fill="url(#glowA)"/>
  <rect width="${width}" height="${height}" fill="url(#glowB)"/>

  <g transform="translate(${markX} ${markY}) scale(${scale})">
    <rect width="512" height="512" rx="118" fill="#FFFAFD"/>
    <rect x="6" y="6" width="500" height="500" rx="113" fill="url(#markBg)"/>
    <circle cx="188" cy="256" r="98" fill="none" stroke="url(#peach)" stroke-width="40"/>
    <circle cx="324" cy="256" r="98" fill="none" stroke="url(#pink)" stroke-width="40"/>
    <path d="M280.1 289.5A98 98 0 0 1 213.4 350.7" fill="none" stroke="#D4856A" stroke-width="40" stroke-linecap="round"/>
    <path d="M256 308C242 294 206 269 206 239C206 220 221 205 239 205C246 205 253 208 256 214C259 208 266 205 273 205C291 205 306 220 306 239C306 269 270 294 256 308Z" fill="url(#heart)"/>
  </g>

  <text x="${width / 2}" y="${nameY}" text-anchor="middle"
        font-family="Georgia, 'Times New Roman', serif" font-size="${nameSize}" font-weight="600"
        letter-spacing="-0.5" fill="#4A0727">Kimmie</text>
  <text x="${width / 2}" y="${nameY + tagSize * 2.4}" text-anchor="middle"
        font-family="Helvetica, Arial, sans-serif" font-size="${tagSize}" font-weight="700"
        letter-spacing="${tagSize * 0.22}" fill="#B53B70">THE LONG WAY HOME</text>
</svg>`;
}

await fs.mkdir(splashDir, { recursive: true });

for (const device of devices) {
  const pixelWidth = device.width * device.ratio;
  const pixelHeight = device.height * device.ratio;
  const name = `apple-splash-${pixelWidth}-${pixelHeight}.png`;
  await sharp(Buffer.from(splashSvg(device.width, device.height)))
    .resize(pixelWidth, pixelHeight)
    .png({ compressionLevel: 9 })
    .toFile(path.join(splashDir, name));
  console.log(`wrote ${name}`);
}
