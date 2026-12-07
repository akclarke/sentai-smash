# AGENTS.md

This folder is the Sentai Smash project root. The agent operating manual lives one
level up at [`../AGENTS.md`](../AGENTS.md) — read it before touching anything:
project layout, build/test commands, hard rules, and the delegation strategy for
`explore` / `general` agents.

Current work order: [`../ROADMAP.md`](../ROADMAP.md).

Quick rules if you read nothing else:
- **Never edit** `atlases.js`, `SENTAI-SMASH.html`, `SENTAI-LAB.html` — they are generated.
- Run `python build.py` after every code/asset change (`python`, not `python3`, on this machine).
- Headless tests must run past the 180-frame match-open invulnerability before measuring hits.
- One writer on `game.js` at a time; parallel agents take separate characters/assets/tests.
- Where docs disagree with code, code wins — then fix the doc.
