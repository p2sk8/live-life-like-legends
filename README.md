# Live Life Like Legends

A Spore-like 3D evolution game for the browser. Sculpt a creature, give it mouths, fins, eyes, legs and weapons, then set it loose in a tide pool or on land to eat, fight and earn DNA for a bigger build.

No downloads or assets needed: every mesh is generated in code and every sound is synthesized live.

## Quick start

Requires [Node.js](https://nodejs.org) 20.19 or newer.

```
npm install
npm run dev
```

Open the URL Vite prints (usually http://localhost:5173).

| Command | What it does |
|---|---|
| `npm run dev` | Start the dev server with hot reload |
| `npm run build` | Type-check and build a static site into `dist/` |
| `npm run preview` | Serve the built site locally |
| `npm run typecheck` | Type-check only |

## How to play

1. **Build** your creature in the editor. Parts cost DNA from your budget.
2. **Play** in the tide pool (swim in 3D) or on land (walk, jump, glide).
3. **Eat and fight.** A filter mouth eats plants; a jaw, proboscis or sucker eats meat. Ram or bite smaller creatures and avoid hunters.
4. **Earn DNA** to raise your budget, then go back and evolve.

Your creature saves automatically in the browser. Use **Save code** / **Load code** to copy or share one.

## Controls

| Where | Controls |
|---|---|
| **Editor** | Drag parts from the left onto the body · drag a part to move it, or off the body to remove it · scroll on a part or bone to resize · drag white bones to reshape · pull the yellow end arrows to add or remove bones · drag gold handles to bend legs and arms · **Alt** places without snapping · **M** mirror · **Ctrl+Z** undo · **Delete** remove selection |
| **Tide pool** | **W** swim where the camera looks · **S** back · **A/D** steer · drag to look · scroll to zoom · **Esc** back to editor |
| **Land** | **W/A/S/D** move relative to the camera · **Shift** sprint · **Space** jump (hold in the air to glide with wings) · drag to look · scroll to zoom |

## Features

- **Body sculpting:** a smooth body swept through draggable spine bones, with flatness, colors and skin patterns.
- **19 parts** across mouths, movement, limbs, weapons and senses. Each one is animated: whipping flagella, beating cilia, flapping wings, blinking eyes that follow you.
- **IK legs and arms:** feet plant and step with a diagonal gait, and arms swing and strike. Knees and elbows can be reshaped.
- **Two stages,** each with four randomly generated species of grazers and hunters.
- **Synthesized audio** through the Web Audio API.

## Tech

[three.js](https://threejs.org) (r128) · TypeScript · [Vite](https://vite.dev). Source lives in `src/`, split by concern (body, parts, editor, rig, swim, land, UI and more). See [CLAUDE.md](CLAUDE.md) for an architecture map.
