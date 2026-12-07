#!/usr/bin/env python3
"""Zoomed strip of one or more GaoRed bands, boxed and numbered, for writing the rowmaps.

The cells are 11-40px on these sheets, so the contact sheet is too small to tell a
recovery pose from a hurt pose. This draws chosen bands at Nx nearest-neighbour with a
border on every cell, so a cut through artwork shows as a hard edge against the box.

Usage: view_gaored.py STANCE OUT.png B0 B1 ...   [--zoom 4]
"""
import sys

from PIL import Image, ImageDraw

import slice_gaored


def main():
    argv = sys.argv[1:]
    zoom = 4
    if '--zoom' in argv:
        i = argv.index('--zoom')
        zoom = int(argv[i + 1])
        del argv[i:i + 2]
    stance, out, bands = argv[0], argv[1], [int(v) for v in argv[2:]]
    grid, _ = slice_gaored.slice_sheet(stance)
    bands = bands or list(range(len(grid)))

    strips = []
    for b in bands:
        cells = [(i, im) for i, im in enumerate(grid[b]) if im]
        if not cells:
            continue
        h = max(im.height for _, im in cells) * zoom
        w = sum(im.width * zoom + 8 for _, im in cells) + 60
        strips.append((b, cells, w, h + 22))

    W = max(s[2] for s in strips)
    H = sum(s[3] for s in strips)
    sheet = Image.new('RGBA', (W, H), (18, 18, 24, 255))
    dr = ImageDraw.Draw(sheet)
    y = 0
    for b, cells, _, sh in strips:
        top = y + 16
        h = sh - 22
        x = 54
        for i, im in cells:
            z = im.resize((im.width * zoom, im.height * zoom), Image.NEAREST)
            py = top + h - z.height
            sheet.paste(z, (x, py), z)
            dr.rectangle([x - 1, py - 1, x + z.width, py + z.height],
                         outline=(80, 80, 110, 255))
            dr.text((x + 2, top + h + 3), str(i), fill=(120, 200, 255, 255))
            x += z.width + 8
        dr.text((4, top + h // 2), f'B{b}', fill=(255, 214, 120, 255))
        y += sh
    sheet.save(out)
    print(f'{out}  {sheet.size}  bands {bands}')


if __name__ == '__main__':
    main()
