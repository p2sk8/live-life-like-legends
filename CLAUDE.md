# Live Life Like Legends

A Spore-like 3D evolution game for the browser: build a creature in an editor, then play it in a tide pool (swim stage) and on land.
Vite + TypeScript + three (pinned to r128, `three@0.128.0`). No assets: geometry is procedural and sound is synthesized.

## Commands
- `npm install` once, then `npm run dev` (Vite dev server) to play/test.
- `npm run build` type-checks (`tsc --noEmit`) and builds to `dist/`.
- `npm run typecheck` type-checks only.

## Architecture (`src/`)
| File | What lives there |
|---|---|
| `main.ts` | Entry: calls the `init*` functions in order, owns the frame loop (`loop`). |
| `state.ts` | Cross-module mutable state `game` (`selected`, `selBone`, `swimming`, `mode`, `inMenu`, `edDirty`, `time`) and the shared animation context `ctx`. |
| `util.ts` | `V` (Vector3), `PI`, `$`, `clamp`, `rand`, `pick`, `ri`, `UP`, `angTo`, GPU cleanup (`keep`, `disposeObject`, `discard`). |
| `audio.ts` | `SFX`: every sound synthesized with Web Audio (tones + filtered noise, underwater ambience). No audio files. |
| `creature.ts` | Creature data `C` (+ `setC`), defaults, `migrate`/`validCreature`, localStorage persistence, ids (`newId`), DNA budget, `calcStats`/`statsOf`, `randomCreature`. |
| `scene.ts` | Renderer `R`, `scene`, `camera`, `controls` (OrbitControls), lights, petri `dish`, tide `pool`, creature groups `cre`/`bodyGroup`/`partsGroup`, canvas `cv`. |
| `body.ts` | Body geometry: spine curve, `boneR`, `ringAt`, `surf`/`surfR`, `frame`, `makeBodyGeo`, `buildBody`, `withCreature`. |
| `parts.ts` | `PARTS` table (build + `userData.anim`), `CATS`, `DESC`, mesh helpers, `LIMB_J`/`jointsOf`, `makeHand`, eyes. |
| `assembly.ts` | Attaching parts to bodies: `place`, `colors`, `makeGroup`, `inst`/`syncParts`, `buildCreatureMesh`, `animateNpc` (per-frame part anims + hit flash for other species). |
| `rig.ts` | Two-bone IK (`solveIK`), `makeWalker`/`updateWalker` (legs + arms, diagonal gait), `strikeAt`. |
| `editor.ts` | Editor interaction: spine bones + end arrows, part drag-and-drop/placing/ghosts, mirror, snapping, limb joint handles (`dragJoint`), undo, selection panel, editor legs (`edLegs`), per-frame overlays. |
| `swim.ts` | Tide pool stage: play input (`keys`, third-person cam `tp`), `startSwim`/`stopSwim`, `updateSwim`, food + 4 species (`updateWorld`), shared play HUD state `W`, `earn`, `hurt`, `playerDied` (used by both stages). |
| `land.ts` | Land stage: terrain (`landH`, `groundAt`), trees/fruit, land species with legs, `startLand`/`updateLand`/`updateLandLife`. |
| `ui.ts` | DOM UI: palette + thumbnails, stats panel, hint, toast, part tooltip, sound buttons, save/load dialog, main menu. |
| `style.css` | All styles. Markup lives in `index.html`. |

`vite.config.ts` splits three.js into its own build chunk. `README.md` is the human-facing overview; keep it short and update its features/controls when gameplay changes.

### Core designs (keep these)
- **Creature data** `C = {name, earned, body:{spine:[{y,z,r}], flat, c1, c2, pat}, parts:[{id,type,u,th,s,sym,deco?,joints?}]}`, saved in localStorage key `cellCreator.v1`. Reassign it only through `setC()` (ES module bindings are read-only to importers).
- **Body**: spine bones lie in the x=0 mid-plane; the body is swept along a CatmullRom curve through them (`ringAt`/`surf`/`frame`/`makeBodyGeo`).
- **Parts attach by surface coordinates**: `u` along the body 0..1 (including end caps), `th` = angle around. They stay attached when the body is reshaped.
- **PARTS table**: each part has `build(colors, p, twin)` and an optional `userData.anim(ctx)`; `ctx = {t, ph, dt, swim, turn, land, air, look}`.
- **Editor**: spine bones + end arrows (add/remove bones), drag-and-drop parts, mirror symmetry, snapping to the center line and the face tip (Alt disables), limb joint handles (`LIMB_J`, `jointsOf`, `dragJoint`), undo stack, randomize, reset, save/load code, main menu.
- **Legs/arms**: `makeWalker` + `updateWalker` with two-bone IK. Legs are scaled about the hip so feet reach the ground (`STAND_H`), with a diagonal gait. The editor uses the same rig (`edLegs`).
- **Stages**: other species are made with `randomCreature` + `buildCreatureMesh` (`withCreature` temporarily swaps `C`).
- **Event listener order matters** (capture listeners call `stopImmediatePropagation` to keep OrbitControls from reacting). Listeners are registered inside `init*` functions that `main.ts` calls in a fixed order; don't register listeners at module top level.

## Conventions
- **UI theme: dark, with a blue accent (`--accent: #8ab4f8`). Do not use green for UI.** Gold (`--gold`) is for DNA, coral (`--coral`) for warnings/damage.
- **Test every change in a browser**: run `npm run dev`, open the page, exercise the feature, and check the console for errors.
- **Free GPU memory when removing meshes**: use `discard(obj)` (removes and disposes) from `util.ts`. Geometries/materials shared by many meshes must be wrapped in `keep(...)` so they are not disposed. Check with `__lll.R.info.memory.geometries` in the dev console (`window.__lll = {R, scene, game}` exists only in dev).
- TypeScript runs non-strict (the code was ported from plain JS); keep `npm run typecheck` passing.
