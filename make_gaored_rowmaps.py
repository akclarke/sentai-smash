#!/usr/bin/env python3
"""Write rowmaps/gaored{,_muscle,_guardian}.json.

Cells are [band, figure] indices into slice_gaored.slice_sheet(). Written as a script
rather than by hand because the three stances share one base animation set and only
differ in their specials -- keeping BASE in one place is what stops the Guardian sheet
from quietly missing a `jumpfall` and falling back to the placeholder box mid-match.

Indices were read off `view_gaored.py <stance> out.png <bands> --zoom 3` and eyeballed
frame by frame; re-check them after any change to the band table in slice_gaored.py.
"""
import json
from pathlib import Path

ROOT = Path(__file__).parent


def cells(spec):
    """'0:0-7' -> [[0,0],...,[0,7]];  '5:0,1,2' -> [[5,0],[5,1],[5,2]]"""
    out = []
    for part in spec.split():
        band, rest = part.split(':')
        for chunk in rest.split(','):
            if '-' in chunk:
                a, b = chunk.split('-')
                out += [[int(band), i] for i in range(int(a), int(b) + 1)]
            else:
                out.append([int(band), int(chunk)])
    return out


FPS = {
    'idle': 6, 'walk': 10, 'run': 12, 'jumpstart': 14, 'jump': 8, 'jumpapex': 8,
    'jumpfall': 10, 'landing': 16, 'block': 6, 'stance': 6, 'hurt': 10,
    'hurtheavy': 10, 'downed': 6, 'getup': 10, 'light1': 14, 'light2': 14,
    'light3': 13, 'crouchatk': 13, 'dashatk': 13, 'heavy': 11, 'nair': 12,
    'fair': 12, 'bair': 12, 'uair': 12, 'dair': 11, 'grab': 12, 'throw': 12,
    'taunt': 7, 'victory': 8,
}

# ---------------------------------------------------------------- KING (base)
KING = {
    'idle': '0:0-7',
    'walk': '1:0-7',
    'run': '1:8-13',
    'jumpstart': '2:0,1',
    'jump': '2:2',
    'jumpapex': '2:3',
    'jumpfall': '2:4,5',
    'landing': '2:6',
    'stance': '3:0,1',
    'crouchatk': '3:3,4,5',
    'block': '4:0,1,2',
    'light1': '5:0,1,2',
    'light2': '5:4,5',
    'light3': '5:6,7',
    'heavy': '6:0,2,4,8,9',        # f3 is a bare blade, f1 a 14px sliver
    'nair': '7:0,1',
    'fair': '7:2,3',
    'bair': '7:5,6',
    'uair': '7:7,8',
    'dair': '7:11,12',
    'dashatk': '8:0,1,2,5,6',
    'grab': '9:0,1,2',
    'throw': '9:3,4,5,6',          # B9 is gutter-cut: 7 cells, the throw ends at f6
    'hurt': '10:0,1,2',
    'hurtheavy': '10:3,4,5',
    'downed': '11:0,1,2',
    'getup': '11:4,5,6',           # B11 is gutter-cut: 7 cells, not 16
    'taunt': '12:0-5',
    'victory': '12:2-5',
    # GROUND SPECIALS -- the fighter's own poses; the beast itself flies as a projectile
    'gaolion': '13:0,1',           # f5/f6 are the LION itself -- it flies as a
                                   # projectile, so putting it in his cast pose drew
                                   # a 78px fire-head clipped to the cell instead
    'gaoeagle': '14:0,1',
    'gaoshark': '15:0,1',
    'gaobison': '16:0',
    'gaotiger': '17:0,1',
    # AERIAL SPECIALS
    'airlion': '18:0,1',
    'aireagle': '19:0,1',
    'airshark': '20:0,1',
    'airbison': '21:0,1',
    'airtiger': '22:0,1',
    # OTHER SPECIALS
    'falcon': '23:0',
    'gorilla': '24:0',
    'gattai': '25:0-5',       # HYAKUJUU GATTAI LEVEL UP -- the finisher's summon
    'awaken': '26:0-5',       # GAO MUSCLE POWER UP -- the Beast Awakening install
    'recovery': '27:1 28:2 29:1 30:0',
}
KING_FPS = dict(FPS, gaolion=12, gaoeagle=12, gaoshark=12, gaobison=10, gaotiger=12,
                airlion=12, aireagle=12, airshark=12, airbison=10, airtiger=12,
                falcon=10, gorilla=10, gattai=9, awaken=9, recovery=10)

# ---------------------------------------------------------------- MUSCLE
MUSCLE = {
    'idle': '0:0-6',
    'walk': '1:0-4',
    'run': '2:0-6',
    'jumpstart': '3:0,1',
    'jump': '3:2,3',
    'jumpapex': '4:0,1',
    'jumpfall': '4:5,6',
    'landing': '4:7,8',
    'stance': '11:0,1',
    'crouchatk': '6:9,10',
    'block': '11:0,1',
    'light1': '5:0,1',
    'light2': '5:2,3',
    'light3': '5:5,6',
    # SWORD CLEAVE. f0 draw -> f3 raise -> f6 set -> f7 THRUST. The old map ran
    # 0,1,2,3,5,6 and never reached f7, so the heavy was all wind-up and no swing.
    'heavy': '8:0,3,6,7',
    'upsmash': '9:0,3,5,7',        # f6 is empty on this row
    'nair': '10:0,1',
    'fair': '10:2,3',
    'bair': '10:4,5',
    'uair': '10:6,7',
    'dair': '10:8,9',
    'dashatk': '7:0,1,3,5,6',      # f4 comes out headless
    'grab': '6:0,1',
    'throw': '6:3,5,6',        # f2 is empty on this row
    'hurt': '11:2,3',
    'hurtheavy': '11:4,5',
    'downed': '11:8,9',
    'getup': '11:10,11,12',
    'taunt': '22:0,1,2',
    'victory': '22:3,5,7',
    # SPECIALS
    # ...same defect: f7 is the RELEASE, where the green blast leaves his fists.
    'musclebomber': '12:0,2,4,6,7',
    'bearcharge': '13:0,1,3,4',
    'rhinokick': '14:0,1,2,3',
    'majiroshoot': '15:0,1,2,4',
    # DIVE-BOMB: stance -> leap -> descent -> the eruption he lands inside (f5).
    # f4 is the eruption WITHOUT him in it, which read as him vanishing mid-move.
    'muscleimpact': '17:0,1,3,5',
    # STRONG-SHACK RHINO SHOT is a wind-up soccer kick; f6/f7 are the kick. The old
    # map took f0-f5, which are the six standing frames before it.
    'musclefinish': '16:0,3,5,6,7',
    'awaken': '22:0,1,3,5,7,9',
}
MUSCLE_FPS = dict(FPS, upsmash=12, musclebomber=12, bearcharge=12, rhinokick=12,
                  majiroshoot=12, muscleimpact=11, musclefinish=9, awaken=9)

# ---------------------------------------------------------------- GUARDIAN
GUARDIAN = {
    'idle': '0:0-3',
    'walk': '1:0-7',
    'run': '2:0-7',
    'jumpstart': '3:0,1',
    'jump': '3:2,3',
    'jumpapex': '4:1,2',           # f0 is a fragment
    'jumpfall': '4:3,4',
    'landing': '4:6,7',
    'stance': '11:0,1',
    'block': '11:0,1',
    'crouchatk': '6:2,3',
    'light1': '5:0,1',
    'light2': '5:2,3',
    'light3': '5:6,7',
    'heavy': '8:1,3,4,5,6',      # f0 and f2 are FX-only on this row
    'dashatk': '7:0,1,2',
    'nair': '10:1,2',
    'fair': '10:0,1',
    'bair': '9:1,2',
    'uair': '9:0,1',
    'dair': '10:2 9:2',
    'grab': '6:0,1',
    'throw': '6:2,3,4',
    'hurt': '11:2,3',
    'hurtheavy': '11:3,4',
    'downed': '11:4',
    'getup': '11:5 16:1',
    'taunt': '18:0,3',
    'victory': '18:1,3',
    # SPECIALS
    'peacock': '12:0,2,4',
    'toppyturtle': '13:0,1,2',
    'wallabyvault': '14:0,1 16:0,1',
    # (no `joeyshoot`: band 15 is ALL wallaby and holds no pose of him at all, so it
    # was three frames of him disappearing. KoWallaby ships as the `gaojoey` FX instead.)
    'guardianbarrier': '17:0,1,3',
    'barrierburst': '18:0,1,2,3',
    # DIVINE BEAM: he raises his arms (B20 f0), charges (f1), the Hyakujuu Gattai forms
    # around him (B19 f2), GaoGuardian assembles (B20 f2). The BEAM itself is B20 f3 and
    # is 220px wide -- it flies as the projectile, not as one of his poses.
    'guardianfinish': '20:0,1 19:2 20:2',
    'awaken': '18:1,3',
}
GUARDIAN_FPS = dict(FPS, peacock=12, toppyturtle=12, wallabyvault=11,
                    guardianbarrier=10, barrierburst=12, guardianfinish=9, awaken=8)

SOURCES = {
    'gaored': ('gaored v1-4.png (1024x1536). 37 bands: 13 animation rows, 5 ground + 5 '
               'aerial special rows, 4 summon rows, 4 aerial-recovery poses, 5 projectile '
               'rows and the impact strip.', KING, KING_FPS),
    'gaored_muscle': ('gaored muscle v1-1.png (916x1717). 24 ruled rows x 16 columns.',
                      MUSCLE, MUSCLE_FPS),
    'gaored_guardian': ('gaored guardian v1.jpg (338x1024). 24 rows x 16 columns. Only '
                        'ever delivered at a third the linear resolution of the other two '
                        'sheets, so these frames are ~15x35 and draw at ~2.4x.',
                        GUARDIAN, GUARDIAN_FPS),
}

for cid, (src, anims, fps) in SOURCES.items():
    doc = {
        '_source': src,
        '_indexing': ('[band, figure] -- the figure index is the column of that band\'s '
                      'own lattice, as cut by slice_gaored.py. Bands are NOT the sheet\'s '
                      'printed row numbers where a sheet stacks side-by-side panels.'),
        'anims': {k: cells(v) for k, v in anims.items()},
        'fps': {k: fps.get(k, 12) for k in anims},
    }
    out = ROOT / 'rowmaps' / f'{cid}.json'
    out.write_text(json.dumps(doc, indent=1), encoding='utf-8', newline='\n')
    print(f'{out}  {len(doc["anims"])} anims, '
          f'{sum(len(v) for v in doc["anims"].values())} frames')
