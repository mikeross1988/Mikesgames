#!/usr/bin/env python3
"""Pack PixelLab sprites (assets/pixellab) into one atlas for the iso city: src/render/isoart.ts.
Map sprites (b_*, van_*) are cropped to their pixels and packed into ISO_ATLAS with ISO_RECTS.
DOM icons (icon_*, mike_*) are written as separate data URLs in ICONS (kept at native size)."""
import base64, io, json, os
from PIL import Image
ROOT = os.path.join(os.path.dirname(__file__), '..')
SRC = os.path.join(ROOT, 'assets', 'pixellab')
HAND = os.path.join(ROOT, 'assets', 'handpixel')
names = sorted(f[:-4] for f in os.listdir(SRC) if f.endswith('.png'))
hand = sorted(f[:-4] for f in os.listdir(HAND) if f.endswith('.png')) if os.path.isdir(HAND) else []
sprites = []
icons = {}
for n in names + hand:
    im = Image.open(os.path.join(HAND if n in hand else SRC, n + '.png')).convert('RGBA')
    if n.startswith(('b_', 'van_')):
        bb = im.getbbox()
        sprites.append((n, im.crop(bb)))
    else:
        buf = io.BytesIO(); im.save(buf, 'PNG', optimize=True)
        icons[n] = 'data:image/png;base64,' + base64.b64encode(buf.getvalue()).decode()
# simple shelf packing, 1px gap
W = 256; x = y = shelf = 0; rects = {}
for n, im in sorted(sprites, key=lambda t: -t[1].height):
    if x + im.width > W: x = 0; y += shelf + 1; shelf = 0
    rects[n] = [x, y, im.width, im.height]; x += im.width + 1; shelf = max(shelf, im.height)
H = y + shelf
atlas = Image.new('RGBA', (W, H), (0, 0, 0, 0))
for n, im in sprites: atlas.paste(im, tuple(rects[n][:2]))
buf = io.BytesIO(); atlas.save(buf, 'PNG', optimize=True)
out = ['// PixelLab pixel art (generated for this game, see CREDITS.md). Packed by tools/make-iso-atlas.py. Do not edit.',
       "export const ISO_ATLAS = 'data:image/png;base64," + base64.b64encode(buf.getvalue()).decode() + "';",
       'export const ISO_RECTS: Record<string, [number, number, number, number]> = ' + json.dumps(rects) + ';',
       'export const ICONS: Record<string, string> = ' + json.dumps(icons) + ';', '']
open(os.path.join(ROOT, 'src', 'render', 'isoart.ts'), 'w').write('\n'.join(out))
print(f'atlas {W}x{H}, {len(rects)} sprites, {len(icons)} icons, {len(buf.getvalue())} bytes')
