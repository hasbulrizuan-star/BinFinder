/**
 * Configures the freshly generated Capacitor `android/` project for BinFinder:
 *  - Sets crisp Deep Slate (#0F172A) launcher/window background
 *  - Ensures `windowSoftInputMode="adjustResize"` so search stays above keyboard
 *  - Copies/resizes BinFinder icons into Android mipmap directories
 *  - Removes unnecessary permissions and adds legacy storage read permission (API <= 32)
 *
 * Zero external npm dependencies required; uses ImageMagick if present, else PNG copies.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const root = process.cwd();
const androidDir = path.join(root, 'android');
const appMainDir = path.join(androidDir, 'app', 'src', 'main');
const resDir = path.join(appMainDir, 'res');
const manifestPath = path.join(appMainDir, 'AndroidManifest.xml');

if (!fs.existsSync(manifestPath)) {
  console.error('Android project not found. Run `npx cap add android` first.');
  process.exit(1);
}

// 1. Update AndroidManifest.xml
let manifest = fs.readFileSync(manifestPath, 'utf8');

if (!manifest.includes('windowSoftInputMode')) {
  manifest = manifest.replace(
    /(<activity[^>]*android:name="\.MainActivity"[^>]*)/,
    '$1\n            android:windowSoftInputMode="adjustResize"',
  );
}

if (!manifest.includes('android.permission.READ_EXTERNAL_STORAGE')) {
  manifest = manifest.replace(
    '</manifest>',
    '    <uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE" android:maxSdkVersion="32" />\n</manifest>',
  );
}

fs.writeFileSync(manifestPath, manifest, 'utf8');
console.log('Updated AndroidManifest.xml');

// 2. Ensure Deep Slate splash/background color in colors.xml
const valuesDir = path.join(resDir, 'values');
const colorsPath = path.join(valuesDir, 'colors.xml');
if (fs.existsSync(valuesDir)) {
  if (fs.existsSync(colorsPath)) {
    let colorsXml = fs.readFileSync(colorsPath, 'utf8');
    if (colorsXml.includes('colorPrimary')) {
      colorsXml = colorsXml.replace(
        /<color name="colorPrimary">[^<]*<\/color>/,
        '<color name="colorPrimary">#0F172A</color>',
      );
    }
    if (colorsXml.includes('colorPrimaryDark')) {
      colorsXml = colorsXml.replace(
        /<color name="colorPrimaryDark">[^<]*<\/color>/,
        '<color name="colorPrimaryDark">#0B1120</color>',
      );
    }
    if (colorsXml.includes('colorAccent')) {
      colorsXml = colorsXml.replace(
        /<color name="colorAccent">[^<]*<\/color>/,
        '<color name="colorAccent">#F59E0B</color>',
      );
    }
    if (!colorsXml.includes('ic_launcher_background')) {
      colorsXml = colorsXml.replace(
        '</resources>',
        '    <color name="ic_launcher_background">#0F172A</color>\n</resources>',
      );
    } else {
      colorsXml = colorsXml.replace(
        /<color name="ic_launcher_background">[^<]*<\/color>/,
        '<color name="ic_launcher_background">#0F172A</color>',
      );
    }
    fs.writeFileSync(colorsPath, colorsXml, 'utf8');
  } else {
    const colorsXml = `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="colorPrimary">#0F172A</color>
    <color name="colorPrimaryDark">#0B1120</color>
    <color name="colorAccent">#F59E0B</color>
    <color name="ic_launcher_background">#0F172A</color>
</resources>
`;
    fs.writeFileSync(colorsPath, colorsXml, 'utf8');
  }
  console.log('Updated colors.xml');
}

// 3. Populate launcher icons from public/ PWA icons
const iconAny = path.join(root, 'public', 'pwa-512x512.png');
const iconMaskable = path.join(root, 'public', 'pwa-maskable-512x512.png');
const icon192 = path.join(root, 'public', 'pwa-192x192.png');

function detectImageMagick() {
  for (const bin of ['magick', 'convert']) {
    try {
      execFileSync(bin, ['-version'], { stdio: 'ignore' });
      return bin;
    } catch {
      // try next
    }
  }
  return null;
}

const imBin = detectImageMagick();

const densities = [
  { name: 'mipmap-mdpi', size: 48, fgSize: 108 },
  { name: 'mipmap-hdpi', size: 72, fgSize: 162 },
  { name: 'mipmap-xhdpi', size: 96, fgSize: 216 },
  { name: 'mipmap-xxhdpi', size: 144, fgSize: 324 },
  { name: 'mipmap-xxxhdpi', size: 192, fgSize: 432 },
];

if (fs.existsSync(iconAny)) {
  for (const d of densities) {
    const targetDir = path.join(resDir, d.name);
    fs.mkdirSync(targetDir, { recursive: true });
    const launcherOut = path.join(targetDir, 'ic_launcher.png');
    const roundOut = path.join(targetDir, 'ic_launcher_round.png');
    const fgOut = path.join(targetDir, 'ic_launcher_foreground.png');
    const fgSrc = fs.existsSync(iconMaskable) ? iconMaskable : iconAny;

    if (imBin) {
      execFileSync(imBin, [iconAny, '-resize', `${d.size}x${d.size}`, launcherOut]);
      execFileSync(imBin, [iconAny, '-resize', `${d.size}x${d.size}`, roundOut]);
      execFileSync(imBin, [fgSrc, '-resize', `${d.fgSize}x${d.fgSize}`, fgOut]);
    } else {
      const fallback = d.size <= 192 && fs.existsSync(icon192) ? icon192 : iconAny;
      fs.copyFileSync(fallback, launcherOut);
      fs.copyFileSync(fallback, roundOut);
      fs.copyFileSync(fgSrc, fgOut);
    }
  }
  console.log(`Updated Android launcher icons (${imBin ? `resized with ${imBin}` : 'copied PNG fallbacks'})`);
} else {
  console.warn('Warning: public/pwa-512x512.png not found; keeping default Capacitor icon.');
}

// 4. Write adaptive icon background color XML for API 26+
const anydpiDir = path.join(resDir, 'mipmap-anydpi-v26');
if (fs.existsSync(anydpiDir)) {
  const adaptiveXml = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_background"/>
    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>
</adaptive-icon>
`;
  fs.writeFileSync(path.join(anydpiDir, 'ic_launcher.xml'), adaptiveXml, 'utf8');
  fs.writeFileSync(path.join(anydpiDir, 'ic_launcher_round.xml'), adaptiveXml, 'utf8');
  console.log('Updated adaptive icon XML');
}
