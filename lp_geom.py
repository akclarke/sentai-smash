"""Grid geometry for the Lupinranger / Patranger reference sheets.

The stock detector mis-reads these four: lupin_a carries 375px of dead magenta on
its right edge, and the header tick marks are only drawn on one of them. Row
boundaries come off the white separator lines *inside the black label column*,
where no sprite can ever overlap them; columns come off the header digit centres.
"""
SHEETS = {
  # name: (path, [row separator ys...] + bottom, col0, colpitch)
  'lupin_a': dict(path='refsheets/lupin_a.png',
                  seps=[30,114,197,279,348,418,499,583,670,759,861,949,1067,1207],
                  c0=104.0, cp=(1158-104)/16.0),
  'lupin_b': dict(path='refsheets/lupin_b.png',
                  seps=[38,132,225,322,420,510,604,696,793,886,983,1086,1200],
                  c0=114.3, cp=64.45),
  # lupin-red-1.png -- the other v1 pass. Fifteen labelled rows instead of twelve,
  # with dedicated walk / run / jump / hurt rows and a row per weapon. Row pitch is
  # not uniform here, so the separators are the measured ones, not a division.
  'lupin_c': dict(path='refsheets/lupin_c.png',
                  seps=[37,110,184,252,335,413,502,589,676,764,848,934,1021,1094,1164,1253],
                  c0=132.8, cp=64.47),
  # MagiRed / BoukenRed v1. These draw a real 16-column grid, but the walk and run
  # poses overhang their cells, so the frames still have to be cut on content gaps
  # -- the drawn lines are painted out as chrome first (see lp_prep._strip_gridlines).
  'magired': dict(path='refsheets/magired_v1.png',
                  seps=[44,146,254,380,512,650,766,878,996,1122,1252,1372,1512],
                  c0=96.0, cp=(1018-96)/16.0, gridlines=True),
  'boukenred': dict(path='refsheets/boukenred_v1.png',
                    seps=[46,158,282,396,496,614,732,845,960,1060,1168,1298,1400,1522],
                    c0=90.0, cp=(1023-90)/16.0, gridlines=True),
  'five_0': dict(path='refsheets/fivered_v1.png',
               seps=[24, 90, 150, 215, 274, 327, 394, 450, 516, 578, 632, 686, 740, 806, 862, 914, 972, 1025, 1076, 1134, 1190, 1246, 1306, 1369, 1438, 1591, 1603],
               c0=110.0, cp=(982-110)/16.0, gridlines=True),
  'five_1': dict(path='refsheets/fivered_v1-1.png',
               seps=[28, 90, 151, 215, 274, 327, 397, 452, 518, 579, 637, 690, 746, 808, 866, 921, 981, 1028, 1083, 1138, 1197, 1253, 1313, 1383, 1443, 1502, 1591, 1599],
               c0=110.0, cp=(984-110)/16.0, gridlines=True),
  'five_2': dict(path='refsheets/fivered_v1-2.png',
               seps=[36, 95, 173, 245, 312, 377, 443, 591, 658, 722, 799, 863, 943, 1007, 1075, 1139, 1213, 1284, 1349, 1421, 1491, 1577, 1649, 1791, 1840, 1846],
               c0=76.0, cp=(852-76)/16.0, gridlines=True),
  'five_3': dict(path='refsheets/fivered_v1-3.png',
               seps=[34, 97, 163, 227, 289, 352, 418, 478, 540, 600, 659, 713, 772, 888, 952, 1009, 1078, 1137, 1197, 1269, 1342, 1407, 1479, 1563, 1655, 1727, 1841],
               c0=81.0, cp=(850-81)/16.0, gridlines=True),
  # ShiShiRed v1, both hand-edited 28 Jul. No numbered column header -- the top band
  # is an info panel (Lucky Star meter, Kyutama swatches, mechanic legend), excluded
  # outright. The columns entry only carries the sprite area's left and right bounds
  # for the gap segmenter; these rows are not on a fixed pitch.
  'shishi_a': dict(path='refsheets/shishi_red.png',
                   seps=[136,232,330,455,565,696,836,1032,1206],
                   c0=90.0, cp=(1247-90)/16.0, captions=True),
  'shishi_b': dict(path='refsheets/shishi_red2.png',
                   seps=[130,222,317,430,527,643,757,838,960,1088,1244],
                   c0=92.0, cp=(1386-92)/16.0, captions=True),
  'patren_a': dict(path='refsheets/patren_a.png',
                   seps=[43,137,230,323,416,510,602,699,803,907,1009,1117,1218],
                   c0=86.3, cp=68.35),
  'patren_b': dict(path='refsheets/patren_b.png',
                   seps=[43,137,229,322,416,509,602,699,803,907,1009,1117,1221],
                   c0=86.3, cp=68.35),
}

def geom(name):
    s = SHEETS[name]
    rows = [(s['seps'][i]+1, s['seps'][i+1]) for i in range(len(s['seps'])-1)]
    cols = [int(round(s['c0'] + s['cp']*k)) for k in range(17)]
    return s['path'], rows, cols


def has_captions(name): return bool(SHEETS[name].get('captions'))

def has_gridlines(name): return bool(SHEETS[name].get('gridlines'))
