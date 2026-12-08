# Live Life Like Legends

A Spore-like 3D evolution game that runs in the browser, built with Three.js, TypeScript and Vite.

## Features
- **Creature editor**: spine bones you drag to shape the body, arrows to grow/shrink the spine, drag-and-drop parts, mirror symmetry and center-line snapping, editable limb joints, undo, randomize, save/load creature code.
- **Procedural animation**: waving flagella and tails, beating cilia, flapping fins and wings, blinking eyes that track a target, IK legs that plant their feet and step, arms that swing and strike.
- **Tide pool stage**: swim in 3D, eat plants or meat, fight or swallow other species, earn DNA.
- **Land stage**: terrain with trees and fruit, land species with legs, walking, sprinting, jumping and gliding.
- Synthesized sound effects (Web Audio), main menu, hover info cards for parts.

## Run
```
npm install
npm run dev
```
Then open the URL Vite prints. `npm run build` type-checks and builds a static site into `dist/`.

## Controls
- **Editor**: drag parts from the left onto the cell, drag bones/joints, scroll on a part or bone to resize, drag a part off the body to remove it, Alt to place without snapping.
- **Swim**: W where the camera looks, S back, A/D steer, drag to look, scroll to zoom.
- **Land**: W/A/S/D relative to camera, Shift sprint, Space jump (hold in the air to glide with wings).
