// Stage the latest production web bundle for native packagers (Windows Rust,
// Android APK, Meta Quest 3 APK) and generate Windows ICO + Android mipmap icons.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const buildCacheDir = path.join(root, 'native', 'build-cache');
const wwwDir = path.join(buildCacheDir, 'www');
const wwwZipPath = path.join(buildCacheDir, 'www.zip');
const iconsDir = path.join(root, 'native', 'icons');
const iconSource = path.join(root, 'public', 'icon-512.png');

const BUNDLE_FILES = [
  'index.html',
  'favicon.svg',
  'icon-192.png',
  'icon-512.png',
  'manifest.webmanifest',
  'PORTALS-LICENSE',
  'PORTALS-THIRD-PARTY-NOTICES.txt',
];

const BUNDLE_DIRS = ['assets', 'wasm', 'portals'];

const REQUIRED_STAGED = [
  path.join(wwwDir, 'index.html'),
  path.join(wwwDir, 'wasm', 'planet-eden.wasm'),
  path.join(wwwDir, 'portals', 'embed.html'),
];

function ensureInside(target, parent) {
  const resolvedTarget = path.resolve(target);
  const resolvedParent = path.resolve(parent);
  if (resolvedTarget !== resolvedParent && !resolvedTarget.startsWith(resolvedParent + path.sep)) {
    throw new Error(`Refusing to operate on unexpected path: ${target}`);
  }
}

function stageWebBundle() {
  for (const file of BUNDLE_FILES) {
    const src = path.join(root, file);
    if (!fs.existsSync(src)) {
      throw new Error(`Missing required production bundle file: ${src}`);
    }
  }
  for (const dir of BUNDLE_DIRS) {
    const src = path.join(root, dir);
    if (!fs.existsSync(src) || !fs.statSync(src).isDirectory()) {
      throw new Error(`Missing required production bundle directory: ${src}`);
    }
  }

  fs.mkdirSync(buildCacheDir, { recursive: true });
  ensureInside(wwwDir, buildCacheDir);
  fs.rmSync(wwwDir, { recursive: true, force: true });
  fs.mkdirSync(wwwDir, { recursive: true });

  for (const file of BUNDLE_FILES) {
    fs.copyFileSync(path.join(root, file), path.join(wwwDir, file));
  }
  for (const dir of BUNDLE_DIRS) {
    fs.cpSync(path.join(root, dir), path.join(wwwDir, dir), { recursive: true });
  }

  for (const req of REQUIRED_STAGED) {
    if (!fs.existsSync(req)) {
      throw new Error(`Staged bundle is missing required file: ${req}`);
    }
  }
}

function buildAndVerifyZip() {
  const py = `
import os, sys, zipfile

www_dir = sys.argv[1]
zip_path = sys.argv[2]
tmp_path = zip_path + '.tmp'

if os.path.exists(tmp_path):
    os.remove(tmp_path)

file_paths = []
for dirpath, dirnames, filenames in os.walk(www_dir):
    dirnames.sort()
    filenames.sort()
    for fname in filenames:
        full = os.path.join(dirpath, fname)
        rel = os.path.relpath(full, www_dir).replace(os.sep, '/')
        file_paths.append((full, rel))

file_paths.sort(key=lambda item: item[1])

raw_bytes = 0
with zipfile.ZipFile(tmp_path, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=6) as zf:
    for full, rel in file_paths:
        raw_bytes += os.path.getsize(full)
        zf.write(full, arcname=rel)

os.replace(tmp_path, zip_path)

with zipfile.ZipFile(zip_path, 'r') as zf:
    bad = zf.testzip()
    if bad is not None:
        raise RuntimeError(f'Corrupt zip entry detected: {bad}')
    count = len(zf.infolist())

zip_bytes = os.path.getsize(zip_path)
print(f'ZIP_OK count={count} raw_mb={raw_bytes / (1024 * 1024):.2f} zip_mb={zip_bytes / (1024 * 1024):.2f} zip_bytes={zip_bytes}')
`;

  const result = spawnSync('python3', ['-c', py, wwwDir, wwwZipPath], {
    stdio: 'inherit',
    encoding: 'utf8',
  });
  if (result.status !== 0) {
    throw new Error(`Failed to create/verify ${wwwZipPath} (exit ${result.status ?? 'signal'})`);
  }
}

function generateAndVerifyIcons() {
  if (!fs.existsSync(iconSource)) {
    throw new Error(`Missing source icon: ${iconSource}`);
  }
  fs.mkdirSync(iconsDir, { recursive: true });

  const py = `
import io, os, struct, sys
from PIL import Image, ImageDraw

src_path = sys.argv[1]
icons_dir = sys.argv[2]

base = Image.open(src_path).convert('RGBA')
if base.size != (512, 512):
    base = base.resize((512, 512), Image.Resampling.LANCZOS)

os.makedirs(icons_dir, exist_ok=True)

# Write multi-size Windows ICO:
# - 256x256 embedded as PNG (standard Vista+ PNG-in-ICO)
# - 64, 48, 32, 16 embedded as 32-bit BGRA BMP/DIB for maximum compatibility
#   with windres, Explorer, and legacy tooling.
ico_sizes = [256, 64, 48, 32, 16]
ico_path = os.path.join(icons_dir, 'eden-hydra.ico')

def encode_png(img):
    buf = io.BytesIO()
    img.save(buf, format='PNG', optimize=True)
    return buf.getvalue()

def encode_dib_bgra(img):
    w, h = img.size
    rgba = img.transpose(Image.Transpose.FLIP_TOP_BOTTOM).tobytes('raw', 'BGRA')
    # 1-bit AND mask, rows padded to 4-byte boundary
    mask_row_bytes = ((w + 31) // 32) * 4
    and_mask = b'\\x00' * (mask_row_bytes * h)
    # BITMAPINFOHEADER: biSize=40, biWidth=w, biHeight=h*2 (color+AND mask),
    # biPlanes=1, biBitCount=32, biCompression=BI_RGB(0)
    header = struct.pack('<IIIHHIIIIII', 40, w, h * 2, 1, 32, 0, len(rgba) + len(and_mask), 0, 0, 0, 0)
    return header + rgba + and_mask

payloads = []
for sz in ico_sizes:
    resized = base.resize((sz, sz), Image.Resampling.LANCZOS)
    if sz >= 256:
        data = encode_png(resized)
    else:
        data = encode_dib_bgra(resized)
    payloads.append((sz, data))

header = struct.pack('<HHH', 0, 1, len(payloads))
offset = 6 + 16 * len(payloads)
entries = bytearray()
for sz, data in payloads:
    dim = 0 if sz >= 256 else sz
    entries += struct.pack('<BBBBHHII', dim, dim, 0, 0, 1, 32, len(data), offset)
    offset += len(data)

ico_tmp = ico_path + '.tmp'
with open(ico_tmp, 'wb') as f:
    f.write(header)
    f.write(entries)
    for _, data in payloads:
        f.write(data)
os.replace(ico_tmp, ico_path)

# Verify ICO header and decoded frames
with Image.open(ico_path) as check_ico:
    found_sizes = sorted(check_ico.info.get('sizes', set()), reverse=True)
    expected_sizes = sorted([(s, s) for s in ico_sizes], reverse=True)
    if found_sizes != expected_sizes:
        raise RuntimeError(f'ICO sizes mismatch: found={found_sizes} expected={expected_sizes}')

# Android mipmap launcher icons (square + supersampled circular-masked round)
mipmaps = [
    ('mipmap-mdpi', 48),
    ('mipmap-hdpi', 72),
    ('mipmap-xhdpi', 96),
    ('mipmap-xxhdpi', 144),
    ('mipmap-xxxhdpi', 192),
]

def make_round(img):
    w, h = img.size
    scale = 4
    mask = Image.new('L', (w * scale, h * scale), 0)
    draw = ImageDraw.Draw(mask)
    draw.ellipse((0, 0, w * scale - 1, h * scale - 1), fill=255)
    mask = mask.resize((w, h), Image.Resampling.LANCZOS)
    out = img.copy()
    r, g, b, a = out.split()
    # Combine original alpha with circular mask
    from PIL import ImageChops
    out.putalpha(ImageChops.multiply(a, mask))
    return out

generated_pngs = 0
for folder, sz in mipmaps:
    out_dir = os.path.join(icons_dir, folder)
    os.makedirs(out_dir, exist_ok=True)
    square = base.resize((sz, sz), Image.Resampling.LANCZOS)
    square_path = os.path.join(out_dir, 'ic_launcher.png')
    square.save(square_path, format='PNG', optimize=True)

    round_img = make_round(square)
    round_path = os.path.join(out_dir, 'ic_launcher_round.png')
    round_img.save(round_path, format='PNG', optimize=True)

    for p in (square_path, round_path):
        with Image.open(p) as im:
            if im.size != (sz, sz) or im.mode != 'RGBA':
                raise RuntimeError(f'Bad icon {p}: size={im.size} mode={im.mode}')
        generated_pngs += 1

    # Verify round icon corners are transparent
    with Image.open(round_path) as rim:
        if rim.getpixel((0, 0))[3] != 0 or rim.getpixel((sz - 1, sz - 1))[3] != 0:
            raise RuntimeError(f'Round icon corners not transparent: {round_path}')

print(f'ICONS_OK ico={ico_path} ico_bytes={os.path.getsize(ico_path)} ico_sizes={ico_sizes} mipmaps={generated_pngs}')
`;

  const result = spawnSync('python3', ['-c', py, iconSource, iconsDir], {
    stdio: 'inherit',
    encoding: 'utf8',
  });
  if (result.status !== 0) {
    throw new Error(`Failed to generate/verify native icons (exit ${result.status ?? 'signal'})`);
  }
}

stageWebBundle();
buildAndVerifyZip();
generateAndVerifyIcons();
console.log(`Prepared native assets in ${path.relative(root, buildCacheDir)} and ${path.relative(root, iconsDir)}.`);
