#!/usr/bin/env python3
"""Hand-pixelled icons where text-to-pixel art can't get real gear right (drawn in code, same look as the
PixelLab set: 1px black outline, basic shading). Writes assets/handpixel/icon_*.png (32x32)."""
import os
from PIL import Image
OUT = os.path.join(os.path.dirname(__file__), '..', 'assets', 'handpixel'); os.makedirs(OUT, exist_ok=True)
BR, BRL, BRD = (201, 155, 52), (240, 205, 110), (138, 98, 30)
RED, REDL, REDD = (214, 48, 40), (255, 140, 120), (140, 24, 24)
def outline(im):
    px = im.load(); w, h = im.size; o = im.copy(); op = o.load()
    for y in range(h):
        for x in range(w):
            if px[x, y][3] == 0 and any(0 <= x + dx < w and 0 <= y + dy < h and px[x + dx, y + dy][3] for dx, dy in ((1,0),(-1,0),(0,1),(0,-1))):
                op[x, y] = (12, 12, 16, 255)
    return o
def sprinkler():
    im = Image.new('RGBA', (32, 32)); p = im.load()
    def put(x, y, c): p[x, y] = c + (255,)
    for y in range(2, 8):                      # threaded stub
        for x in range(13, 19): put(x, y, BRD if y % 2 else (BRL if x < 15 else BR))
    for y in range(8, 12):                     # hex wrench boss
        for x in range(10, 22): put(x, y, BRL if y == 8 else (BRD if y == 11 or x > 18 else BR))
    for i, y in enumerate(range(12, 25)):      # two frame arms converging at the deflector button
        lx = 11 + i * 3 // 12; rx = 20 - i * 3 // 12
        put(lx, y, BRL); put(lx + 1, y, BR); put(rx - 1, y, BR); put(rx, y, BRD)
    for y in range(13, 22):                    # red glass bulb
        for x in range(14, 18): put(x, y, REDD if x == 17 else (REDL if x == 15 and 14 < y < 19 else RED))
    put(15, 13, REDL)
    for x in range(14, 18): put(x, 22, BR); put(x, 23, BRD)   # bulb seat / button
    for x in range(6, 26):                     # deflector plate with teeth
        put(x, 25, BRL if x < 16 else BR); put(x, 26, BRD)
        if x % 2 == 0: put(x, 27, BRD)
    return outline(im)
sprinkler().save(os.path.join(OUT, 'icon_sprinkler.png'))

WH, GR, GRD, GRL, GY, GYD, GYL = (240, 240, 236), (34, 160, 70), (18, 100, 44), (110, 220, 130), (150, 154, 162), (92, 96, 106), (205, 208, 214)
def rect(p, x0, y0, x1, y1, c):
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1): p[x, y] = c + (255,)
def pull_station():
    im = Image.new('RGBA', (32, 32)); p = im.load()
    rect(p, 8, 3, 23, 28, RED); rect(p, 8, 3, 9, 28, REDL); rect(p, 22, 3, 23, 28, REDD); rect(p, 8, 27, 23, 28, REDD)
    rect(p, 11, 5, 20, 8, WH)                       # "FIRE" label strip
    for x in (12, 14, 16, 18): rect(p, x, 6, x, 7, REDD)
    rect(p, 12, 12, 19, 21, REDD); rect(p, 13, 13, 18, 20, WH)   # pull handle recess
    rect(p, 13, 15, 18, 17, RED); rect(p, 13, 15, 18, 15, REDL)  # the handle bar
    rect(p, 14, 23, 17, 24, WH)                     # "PULL DOWN" arrow
    p[15, 25] = WH + (255,); p[16, 25] = WH + (255,)
    return outline(im)
def exit_sign():
    im = Image.new('RGBA', (32, 32)); p = im.load()
    rect(p, 2, 8, 29, 23, GR); rect(p, 2, 8, 29, 8, GRL); rect(p, 2, 23, 29, 23, GRD)
    rect(p, 15, 6, 16, 7, GY)                       # ceiling stem
    # running man (white)
    for (x, y) in [(9,10),(10,10),(9,11),(10,11),  (9,12),(10,12),(9,13),(10,13),(9,14),(10,14),
                   (11,12),(12,13),(8,13),(7,14),  (10,15),(11,16),(12,17),(12,18),(8,15),(7,16),(6,17),(6,18)]:
        p[x, y] = WH + (255,)
    # door + arrow
    rect(p, 17, 10, 21, 20, GRD); rect(p, 18, 11, 20, 20, WH)
    rect(p, 23, 15, 27, 15, WH); p[26, 14] = WH + (255,); p[26, 16] = WH + (255,); p[25, 13] = WH + (255,); p[25, 17] = WH + (255,)
    return outline(im)
def fa_panel():
    im = Image.new('RGBA', (32, 32)); p = im.load()
    rect(p, 5, 3, 26, 28, RED); rect(p, 5, 3, 6, 28, REDL); rect(p, 25, 3, 26, 28, REDD)
    rect(p, 8, 6, 23, 12, (30, 40, 34)); rect(p, 9, 7, 19, 8, (120, 230, 140)); rect(p, 9, 10, 16, 10, (120, 230, 140))  # LCD
    for i, c in enumerate([(80, 220, 90), (255, 200, 40), (255, 70, 60)]):   # status LEDs
        rect(p, 9 + i * 5, 15, 10 + i * 5, 16, c)
    for r in range(2):                                                       # keypad
        for k in range(4): rect(p, 9 + k * 4, 19 + r * 3, 10 + k * 4, 20 + r * 3, GYL)
    rect(p, 13, 26, 18, 26, GYD)                                             # key lock
    return outline(im)
pull_station().save(os.path.join(OUT, 'icon_pull.png'))
exit_sign().save(os.path.join(OUT, 'icon_exit.png'))
fa_panel().save(os.path.join(OUT, 'icon_panel.png'))
print('ok')
