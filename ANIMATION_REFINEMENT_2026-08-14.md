# Sprite Animation Refinement — 2026-08-14

Built from the uploaded TimeRed, RyusoulRed, GekiViolet and RedRacer animation-reference boards plus the current Sentai Smash archive.

## Implemented
- Fixed `game.js` `gaugeDefs()` so side-special cooldowns read `spCool3` for direction/subject kits while preserving RyusoulRed’s intentional `spCoolS` Soul Swap path.
- Added `animation_refinement_manifest.json` with the four uploaded references and the animation keys actually present in their current atlases.
- Added `animation_refinement_test.js` to validate the standard animation-key contract and the cooldown routing fix.

## Asset finding
TimeRed and RedRacer currently expose the shared standard body animation set but not a unique body-animation key for every special sequence shown on their reference boards. This pass does not manufacture duplicate aliases and call them new art. The reference boards remain the target for the next sprite-generation pass. GekiViolet and RyusoulRed already contain dedicated special animation keys.
