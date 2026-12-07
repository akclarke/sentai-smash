#!/usr/bin/env python3
"""Apply the three-band battle HUD to game.js.

Idempotent and self-checking: it bails if the patch is already in, and every splice
asserts its anchor is present exactly once, so a game.js that has moved on underneath
fails loudly instead of half-applying. Written as a script because game.js is edited
from more than one place -- if the HUD work ever gets clobbered again, re-run this.

  python3 apply_hud_patch.py [game.js]
"""
import sys
from pathlib import Path

NEW_HUD = r'''// ---------------- HUD ----------------
// Two layouts ship. 'zones' (the default) gives each fighter a wider panel cut into
// three banded rows -- identity, damage + signature mechanic, cooldowns -- with a rule
// between each, so nothing shares pixels with anything else. 'classic' is the original
// compact 240x88 stack, kept because it takes the least room. Switch it in MATCH SETUP.
const HUD_STYLES = ['zones', 'classic'];
let hudStyle = 'zones';
try { const s = localStorage.getItem('ss_hudStyle'); if (HUD_STYLES.indexOf(s) >= 0) hudStyle = s; } catch (e) {}
function setHudStyle(s) { hudStyle = s; try { localStorage.setItem('ss_hudStyle', s); } catch (e) {} }

// Courier New is monospace at ~0.6em a glyph, so a character count is an exact width
// budget -- and it avoids measureText, which the headless test canvas doesn't implement.
function fitText(s, size, maxw) {
  const max = Math.max(1, Math.floor(maxw / (size * 0.6)));
  return s.length <= max ? s : s.slice(0, Math.max(1, max - 1)) + '…';
}

// Draw an fx sprite letterboxed into a box. Every icon below is a sprite the engine
// already throws in-match -- the dino heads, the four kanji, the numbered gear badges,
// the clock, the garage cars, the V-Lancer, Don's gear, ShiShi's meteor -- so the HUD
// reads off the same art as the moves. Falls back to a dot while a sheet is decoding.
function drawFxIcon(name, bx, by, bw, bh, col) {
  const img = name && fxSprites[name];
  if (!img || !img.width) {
    ctx.fillStyle = col || '#555';
    ctx.beginPath(); ctx.arc(bx + bw / 2, by + bh / 2, Math.min(bw, bh) * 0.26, 0, 7); ctx.fill();
    return;
  }
  const s = Math.min(bw / img.width, bh / img.height);
  const w = img.width * s, h = img.height * s;
  ctx.drawImage(img, bx + (bw - w) / 2, by + (bh - h) / 2, w, h);
}

// Every signature mechanic collapses to one shape, so the panel draws a single layout
// instead of a fourteen-branch if-chain that used to write over its own text:
//   icon  -- fx sprite name (icons where the state is a thing you can picture)
//   label -- what the mechanic is right now
//   sub   -- the number or the prompt (text where the state is a word)
//   meter -- 0..1 when the mechanic is a gauge, null when it isn't
//   ready -- draws a tinted plate behind the icon: this is spendable NOW
function mechHUD(p) {
  const m = p.mech;
  switch (p.c.mech) {
    case 'install': {
      const t = installTier(p);
      return { icon: t > 0 ? 'drill' + Math.min(4, t) : 'drill', label: 'DATA INSTALL',
               sub: 'Lv' + t, col: t > 0 ? '#40ff80' : '#6e8a78', meter: m.meter / 100,
               mcol: t >= 4 ? '#40ff80' : '#2aa860', ready: t >= 4 };
    }
    case 'chrono':
      if (m.active > 0) return { icon: 'clock', label: 'CHRONO', sub: Math.ceil(m.active / 60) + 's left', col: '#40c8ff', ready: true };
      if (m.cool > 0)   return { icon: 'clock', label: 'CHRONO', sub: 'cooldown ' + Math.ceil(m.cool / 60) + 's', col: '#5a6470' };
      return { icon: 'clock', label: 'CHRONO', sub: 'SH+C ready', col: '#e8f4ff', ready: true };
    case 'judgement':
      if (m.active > 0) return { icon: 'judge', label: 'JUDGEMENT', sub: Math.ceil(m.active / 60) + 's left', col: '#40c8ff', ready: true };
      if (m.cool > 0)   return { icon: 'judge', label: 'JUDGEMENT', sub: 'cooldown ' + Math.ceil(m.cool / 60) + 's', col: '#5a6470' };
      return { icon: 'judge', label: 'JUDGEMENT',
               sub: m.meter >= 100 ? 'SH+C ready' : Math.floor(m.meter) + '%',
               col: m.meter >= 100 ? '#40c8ff' : '#6e808c', meter: m.meter / 100,
               mcol: m.meter >= 100 ? '#40c8ff' : '#2a80a8', ready: m.meter >= 100 };
    case 'gear': {
      const col = ['#9a9aa4', '#ff8020', '#60a0ff', '#ff3040'][m.gear - 1] || '#9a9aa4';
      return { icon: 'gearb' + m.gear, label: 'GEAR ' + m.gear,
               sub: m.lock > 0 ? 'locked in' : 'SH+C shift', col, ready: m.gear >= 3 };
    }
    case 'beast':
      return { icon: m.meter >= BEAST_BURST ? 'pack' : 'howl',
               label: m.meter >= BEAST_BURST ? 'WOLF PACK' : 'BEAST DRIVE',
               sub: Math.floor(m.meter) + '%',
               col: m.meter >= BEAST_BURST ? '#d8a0ff' : m.meter >= BEAST_COST ? '#b060ff' : '#7a6a8a',
               meter: m.meter / 100, mcol: m.meter >= BEAST_BURST ? '#d8a0ff' : '#8a40d0',
               ready: m.meter >= BEAST_BURST };
    case 'kanji': {
      const K = kanjiOf(p);
      // before he has written one, the mojikara brush is the honest icon -- and the
      // plate stays off, because 'ready' would be a lie with no kanji to spend on
      return { icon: K ? K.fx : 'shfire', label: K ? K.name : 'NO KANJI',
               sub: Math.floor(m.meter) + '%', col: K ? K.col : '#8a8a94',
               meter: m.meter / 100, mcol: K ? K.col : '#5a5a66', ready: !!K && m.meter >= 50 };
    }
    case 'ninja': {
      const st = m.stocks || 0;
      return { icon: 'huball', label: 'NINJA STOCKS',
               sub: '●'.repeat(st) + '○'.repeat(Math.max(0, 3 - st)),
               col: st >= 2 ? '#ff6040' : '#a06054', ready: st >= 2 };
    }
    case 'soul': {
      const s = p.c.souls[m.soulIdx || 0];
      return { icon: s.head, label: s.name,
               sub: m.cool <= 0 ? 'SH+C swap' : 'swap ' + Math.ceil(m.cool / 60) + 's',
               col: s.col, ready: m.cool <= 0 };
    }
    case 'garage': {
      const car = CAR_DEFS[GARAGE[m.next]];
      if (m.cool > 0) return { icon: car.sprite, label: 'GARAGE', sub: 'ready in ' + Math.ceil(m.cool / 60) + 's', col: '#8a7a4a' };
      return { icon: car.sprite, label: 'NEXT ' + car.name, sub: 'SH+C call', col: '#ffd040', ready: true };
    }
    case 'hunt':
      if (m.surge > 0) return { icon: 'wildform', label: 'WILD FORM', sub: Math.ceil(m.surge / 60) + 's left', col: '#ffd040', ready: true };
      if (m.prey >= 0) return { icon: 'preymark', label: 'PREY MARKED', sub: CHARS[players[m.prey].charId].name, col: '#ffd040', ready: true };
      if (m.cool > 0)  return { icon: 'wolf', label: 'PREDATOR MARK', sub: 'ready in ' + Math.ceil(m.cool / 60) + 's', col: '#6a6a74' };
      return { icon: 'wolf', label: 'PREDATOR MARK', sub: 'SH+C ready', col: '#e8e8f0', ready: true };
    case 'tether':
      if (m.cool > 0) return { icon: 'lancer', label: 'LIFELINE', sub: 'ready in ' + Math.ceil(m.cool / 60) + 's', col: '#5a6470' };
      return { icon: 'lancer', label: 'LIFELINE', sub: 'SH+C ready', col: '#e8e8f0', ready: true };
    case 'lucky': {
      // stars, not a percentage -- the meter banks in 20s and the super costs three
      const stars = Math.floor(m.meter / 20);
      return { icon: 'starmeteor', label: 'LUCKY STAR',
               sub: '★'.repeat(stars) + '☆'.repeat(Math.max(0, 5 - stars)),
               col: stars >= 3 ? '#ffd700' : '#a88c30', meter: m.meter / 100,
               mcol: stars >= 3 ? '#ffd700' : '#c8a020', ready: stars >= 3 };
    }
    case 'avataro': {
      const top = !!p.c.avataroTop;
      const full = m.meter >= 100;
      return { icon: top ? 'onishock' : 'robogear',
               label: full ? (top ? 'GATTAI READY' : 'CHANGE READY') : ('AVATARO Lv' + (top ? 2 : 1)),
               sub: Math.floor(m.meter) + '%',
               col: full ? (top ? '#ff5030' : '#ffd020') : '#8a7c50',
               meter: m.meter / 100, mcol: top ? '#ff5030' : '#ffd020', ready: full };
    }
  }
  return null;
}

// The special-cooldown row, shared by both layouts.
function gaugeDefs(p) {
  const gs = [[p.spCool, activeSpecialDef(p).cool, 'C', p.pal.fx],
              [p.spCool2, p.c.special2.cool, '▼+C', '#fff']];
  if (p.c.sspecial) gs.push([p.spCool3, p.c.sspecial.cool, '▶+C', '#ffd040']);
  if (p.c.side)     gs.push([p.spCoolS, p.c.side.cool,     '◀▶+C', '#ffd040']);
  if (p.c.upspec)   gs.push([p.spCoolU, p.c.upspec.cool,   '▲+C', '#ff70b0']);
  return gs;
}

function drawHUD() { if (hudStyle === 'classic') drawHUDClassic(); else drawHUDZones(); }

// Three bands, fixed heights, each drawn inside its own rectangle. Because the bands
// come from constants rather than hand-picked offsets off H, adding a fighter can no
// longer land a mechanic readout on top of a cooldown label.
const HUD_PH = 104, HUD_IDH = 21, HUD_MIDH = 45;   // panel, identity band, middle band
function drawHUDZones() {
  const n = players.length;
  const gap = 14;
  const pw = Math.round(Math.min(324, (W - 56) / n - gap));
  const total = n * pw + (n - 1) * gap;
  const x0 = Math.round((W - total) / 2);
  const py = H - HUD_PH - 14;
  for (const p of players) {
    const x = x0 + p.idx * (pw + gap);
    const dead = p.stocks <= 0;
    const ga = dead ? 0.35 : 1;
    ctx.globalAlpha = ga;
    const slot = SLOT_COLORS[p.idx];

    ctx.fillStyle = 'rgba(6,6,10,0.72)';
    ctx.fillRect(x, py, pw, HUD_PH);
    ctx.strokeStyle = slot; ctx.lineWidth = 3;
    ctx.strokeRect(x + 1.5, py + 1.5, pw - 3, HUD_PH - 3);
    ctx.strokeStyle = 'rgba(255,255,255,0.15)'; ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x + 3, py + HUD_IDH + 0.5);            ctx.lineTo(x + pw - 3, py + HUD_IDH + 0.5);
    ctx.moveTo(x + 3, py + HUD_IDH + HUD_MIDH + 0.5); ctx.lineTo(x + pw - 3, py + HUD_IDH + HUD_MIDH + 0.5);
    ctx.stroke();

    // ---- band 1: who this is ----
    ctx.fillStyle = slot;
    ctx.fillRect(x + 3, py + 3, 44, HUD_IDH - 3);
    ctx.fillStyle = '#000'; ctx.font = 'bold 12px Courier New'; ctx.textAlign = 'center';
    ctx.fillText(slotLabel(p.idx), x + 25, py + 16);
    ctx.textAlign = 'left';
    for (let s = 0; s < p.stocks; s++) {
      ctx.fillStyle = p.pal.fx;
      ctx.beginPath(); ctx.arc(x + pw - 12 - s * 13, py + 11, 4.5, 0, 7); ctx.fill();
    }
    const nm = p.c.name + (p.skin >= 0 ? ' · ' + skinName(p.charId, p.skin) : '');
    ctx.fillStyle = '#e8e8ee'; ctx.font = 'bold 12px Courier New';
    ctx.fillText(fitText(nm, 12, pw - 60 - p.stocks * 13), x + 53, py + 16);

    // ---- band 2: damage, then the signature mechanic ----
    const my = py + HUD_IDH;
    const dmgW = Math.round(pw * 0.37);
    const pct = Math.round(p.dmg);
    const heat = Math.min(1, pct / 150);
    ctx.fillStyle = 'rgb(255,' + Math.round(255 - heat * 210) + ',' + Math.round(255 - heat * 235) + ')';
    ctx.font = 'bold 30px Courier New'; ctx.textAlign = 'center';
    ctx.fillText(pct + '%', x + dmgW / 2 + 3, my + 32);
    ctx.textAlign = 'left';
    ctx.strokeStyle = 'rgba(255,255,255,0.15)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x + dmgW + 0.5, my + 5); ctx.lineTo(x + dmgW + 0.5, my + HUD_MIDH - 5); ctx.stroke();

    const mh = mechHUD(p);
    if (mh) {
      // the icon cell is wider than it is tall: the dino heads and the garage cars are
      // wide sprites, and squaring the cell threw away half their pixels
      const ix = x + dmgW + 7, iy = my + 6, iw = 40, ih = 33;
      if (mh.ready && mh.icon) {                       // a quiet plate so live reads at a glance
        ctx.globalAlpha = ga * 0.10;
        ctx.fillStyle = mh.col; ctx.fillRect(ix - 3, iy - 2, iw + 6, ih + 4);
        ctx.globalAlpha = ga * 0.40;
        ctx.strokeStyle = mh.col; ctx.lineWidth = 1;
        ctx.strokeRect(ix - 2.5, iy - 1.5, iw + 5, ih + 3);
        ctx.globalAlpha = ga;
      }
      drawFxIcon(mh.icon, ix, iy, iw, ih, mh.col);
      const tx = ix + iw + 7, tw = Math.max(20, x + pw - 8 - tx);
      ctx.fillStyle = mh.col; ctx.font = 'bold 11px Courier New';
      ctx.fillText(fitText(mh.label, 11, tw), tx, my + 17);
      if (mh.meter != null) {
        ctx.fillStyle = '#26262e'; ctx.fillRect(tx, my + 23, tw, 5);
        ctx.fillStyle = mh.mcol || mh.col;
        ctx.fillRect(tx, my + 23, Math.max(0, Math.min(1, mh.meter)) * tw, 5);
        ctx.fillStyle = '#9a9aa4'; ctx.font = '10px Courier New';
        ctx.fillText(fitText(mh.sub, 10, tw), tx, my + 39);
      } else {
        ctx.fillStyle = '#9a9aa4'; ctx.font = '10px Courier New';
        ctx.fillText(fitText(mh.sub, 10, tw), tx, my + 32);
      }
    } else {
      ctx.fillStyle = '#4a4a54'; ctx.font = '10px Courier New';
      ctx.fillText('NO SIGNATURE', x + dmgW + 8, my + 27);
    }

    // ---- band 3: shield, then the special cooldowns ----
    const gy = py + HUD_IDH + HUD_MIDH;
    const bx = x + 8, bw = pw - 16;
    ctx.fillStyle = '#7a7a86'; ctx.font = '8px Courier New';
    ctx.fillText('SHIELD', bx, gy + 10);
    ctx.fillStyle = '#26262e'; ctx.fillRect(bx + 38, gy + 4, bw - 38, 6);
    ctx.fillStyle = p.stunT > 0 ? '#ff4040' : (p.shieldHP > 30 ? '#4fd0ff' : '#ffb040');
    ctx.fillRect(bx + 38, gy + 4, Math.max(0, Math.min(1, p.shieldHP / CFG.shieldMax)) * (bw - 38), 6);

    const gs = gaugeDefs(p);
    const gw = (bw - 5 * (gs.length - 1)) / gs.length;
    ctx.textAlign = 'center';
    for (let gi = 0; gi < gs.length; gi++) {
      const cd = gs[gi][0], mx = gs[gi][1], lbl = gs[gi][2], col = gs[gi][3];
      const gx = bx + gi * (gw + 5);
      const v = 1 - Math.min(1, cd / Math.max(1, mx));
      ctx.fillStyle = '#26262e'; ctx.fillRect(gx, gy + 16, gw, 6);
      ctx.fillStyle = v >= 1 ? col : '#4a4a58'; ctx.fillRect(gx, gy + 16, gw * v, 6);
      ctx.fillStyle = v >= 1 ? '#c8c8d2' : '#6a6a76'; ctx.font = '9px Courier New';
      ctx.fillText(fitText(lbl, 9, gw), gx + gw / 2, gy + 31);
    }
    ctx.textAlign = 'left';
    ctx.globalAlpha = 1;
  }
  ctx.textAlign = 'left';
}

// The original compact panel, kept as an option for players who want the stage clear.
function drawHUDClassic() {
'''

SETUP_ROWS_DECL = (
    "// MATCH SETUP rows, addressed by name -- TODO: a 'CONTROLS' row here for gamepad\n"
    "// detection and button rebinding, so pad users aren't stuck on the keyboard map.\n"
    "const SETUP_ROWS = ['mode', 'fighters', 'humans', 'stage', 'hud', 'start'];\n"
    "let screen = 'mode';"
)

SPLICES = [
    # --- the HUD itself ---
    ("function drawHUD() {\n", NEW_HUD),

    # --- MATCH SETUP: row table, addressed by name so indices can't drift again ---
    ("let screen = 'mode';", SETUP_ROWS_DECL),

    ("  if (pressed['ArrowUp'] || pressed['KeyW']) setupRow = (setupRow + 4) % 5;\n"
     "  if (pressed['ArrowDown'] || pressed['KeyS']) setupRow = (setupRow + 1) % 5;",
     "  if (pressed['ArrowUp'] || pressed['KeyW']) setupRow = (setupRow + SETUP_ROWS.length - 1) % SETUP_ROWS.length;\n"
     "  if (pressed['ArrowDown'] || pressed['KeyS']) setupRow = (setupRow + 1) % SETUP_ROWS.length;"),

    ("  if (setupRow === 0 && (dec || inc)) {",
     "  const row = SETUP_ROWS[setupRow];\n  if (row === 'mode' && (dec || inc)) {"),
    ("  if (setupRow === 1 && (dec || inc) && !trainSetup) {",
     "  if (row === 'fighters' && (dec || inc) && !trainSetup) {"),
    ("  if (setupRow === 2 && (dec || inc) && !trainSetup) {",
     "  if (row === 'humans' && (dec || inc) && !trainSetup) {"),
    ("  if (setupRow === 3 && (dec || inc)) {",
     "  if (row === 'stage' && (dec || inc)) {"),
    ("  if ((pressed['KeyZ'] || pressed['Enter']) && setupRow === 4) {",
     "  if (row === 'hud' && (dec || inc)) setHudStyle(hudStyle === 'zones' ? 'classic' : 'zones');\n"
     "  if ((pressed['KeyZ'] || pressed['Enter']) && row === 'start') {"),

    # --- MATCH SETUP: the HUD row, and geometry retuned for six rows ---
    ("    ['START', '\\u25b6', 'Z or ENTER'],\n"
     "  ];\n"
     "  // 5 rows, 70px tall on an 80px pitch: a real 10px gutter between boxes\n"
     "  const ROW_TOP = 168, ROW_PITCH = 80, ROW_H = 70;",
     "    ['BATTLE HUD', hudStyle === 'zones' ? 'ZONES' : 'CLASSIC',\n"
     "      hudStyle === 'zones' ? 'name / damage + mechanic / cooldowns, each in its own band'\n"
     "                           : 'the original compact stack \\u2014 smallest footprint'],\n"
     "    ['START', '\\u25b6', 'Z or ENTER'],\n"
     "  ];\n"
     "  // 6 rows, 60px tall on a 70px pitch: a real 10px gutter between boxes\n"
     "  const ROW_TOP = 156, ROW_PITCH = 70, ROW_H = 60;"),

    ("    const y = top + 30;                       // label baseline inside the box",
     "    const y = top + 27;                       // label baseline inside the box"),
    ("    ctx.fillText(hint, W / 2 - 276, top + 54);",
     "    ctx.fillText(hint, W / 2 - 276, top + 48);"),
    ("ctx.fillStyle = sel ? '#fff' : '#999'; ctx.font = 'bold 24px Courier New';",
     "ctx.fillStyle = sel ? '#fff' : '#999'; ctx.font = 'bold 22px Courier New';"),
    ("ctx.fillStyle = sel ? '#ffd040' : '#888'; ctx.font = 'bold 27px Courier New';",
     "ctx.fillStyle = sel ? '#ffd040' : '#888'; ctx.font = 'bold 24px Courier New';"),
]


def main():
    path = Path(sys.argv[1] if len(sys.argv) > 1 else 'game.js')
    src = path.read_text(encoding='utf-8')
    if 'function drawHUDZones' in src:
        print(f'{path}: already patched, nothing to do')
        return 0
    for old, new in SPLICES:
        n = src.count(old)
        if n != 1:
            print(f'ABORT: anchor found {n} times, expected 1:\n  {old.splitlines()[0][:78]}')
            return 1
        src = src.replace(old, new, 1)
    path.write_text(src, encoding='utf-8')
    print(f'{path}: three-band HUD applied ({len(SPLICES)} splices)')
    return 0


if __name__ == '__main__':
    sys.exit(main())
