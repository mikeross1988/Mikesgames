#!/usr/bin/env python3
"""Cut the few tiles we use from Kenney's Roguelike Modern City sheet (CC0) into a tiny atlas,
and write src/render/cityart.ts (PNG data URI + named rects). Re-run after changing PICK."""
import base64, io, json
from pathlib import Path
from PIL import Image
ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'assets/kenney-roguelike-modern-city/roguelikeCity_transparent.png'
T = 16
sheet = Image.open(SRC).convert('RGBA')
px = sheet.load()
for y in range(sheet.height):
    for x in range(sheet.width):
        p = px[x, y]
        if p[0] > 240 and p[1] < 20 and p[2] > 240: px[x, y] = (0, 0, 0, 0)  # magenta key
def tile(c, r): return sheet.crop((c * 17, r * 17, c * 17 + T, r * 17 + T))
def clean():  # sheet with the 1px gutters removed, for multi-tile sprites
    cols, rows = 37, 28
    im = Image.new('RGBA', (cols * T, rows * T))
    for r in range(rows):
        for c in range(cols): im.paste(tile(c, r), (c * T, r * T))
    return im
CLEAN = clean()
PICK = {}
# ground
for name, (c, r) in {'grass': (0, 24), 'walk': (1, 20), 'asphalt': (11, 19)}.items(): PICK[name] = tile(c, r)
# 4 roof styles as 9-slices from their 4x4 roof blocks
for i, k in enumerate([0, 8, 16, 24]):
    for nm, (dc, dr) in {'tl': (0, 0), 't': (1, 0), 'tr': (3, 0), 'l': (0, 1), 'c': (1, 1), 'r': (3, 1), 'bl': (0, 3), 'b': (1, 3), 'br': (3, 3)}.items():
        PICK[f'roof{i}_{nm}'] = tile(k + dc, dr)
# facades (wall with windows) + door
for i, (c, r) in enumerate([(1, 6), (5, 6), (9, 6), (13, 7)]): PICK[f'wall{i}'] = tile(c, r)
PICK['door'] = tile(9, 11)
PICK['tree'] = tile(31, 11)
# cars (top-down-ish, from the gutter-free sheet)
for name, box in {'carH_g_a': (503, 264, 36, 24), 'carH_g_b': (549, 264, 36, 24), 'carV_g_a': (501, 290, 22, 29), 'carV_g_b': (533, 290, 22, 29),
                  'carH_s_a': (503, 328, 36, 24), 'carH_s_b': (549, 328, 36, 24), 'carV_s_a': (501, 354, 22, 29), 'carV_s_b': (533, 354, 22, 29),
                  'carH_o_a': (503, 392, 36, 24), 'carH_o_b': (549, 392, 36, 24), 'carV_o_a': (501, 418, 22, 29), 'carV_o_b': (533, 418, 22, 29)}.items():
    x, y, w, h = box
    PICK[name] = CLEAN.crop((x, y, x + w, y + h))
# pack in rows
W = 256; x = y = rowh = 0; rects = {}
order = sorted(PICK, key=lambda n: -PICK[n].height)
for n in order:
    im = PICK[n]
    if x + im.width > W: x, y, rowh = 0, y + rowh + 1, 0
    rects[n] = [x, y, im.width, im.height]; x += im.width + 1; rowh = max(rowh, im.height)
atlas = Image.new('RGBA', (W, y + rowh))
for n, (ax, ay, w, h) in rects.items(): atlas.paste(PICK[n], (ax, ay))
buf = io.BytesIO(); atlas.save(buf, 'PNG', optimize=True)
b64 = base64.b64encode(buf.getvalue()).decode()
out = ROOT / 'src/render/cityart.ts'
out.write_text('// Kenney "Roguelike Modern City" (CC0) - only the tiles we use, packed by tools/make-atlas.py. See CREDITS.md.\n'
               f'export const CITY_ATLAS = \'data:image/png;base64,{b64}\';\n'
               f'export const CITY_RECTS: Record<string, [number, number, number, number]> = {json.dumps(rects)};\n')
atlas.save('/tmp/art/atlas.png')
print('atlas', atlas.size, len(buf.getvalue()), 'bytes')
