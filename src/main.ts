// Entry point: wires up the modules in order and runs the frame loop.
import * as THREE from 'three';
import { SFX } from './audio';
import { drag, edWalker, initEditor, ndc, ray, rebuildAll, rebuildEdLegs, updateEditorOverlays, updateMarker } from './editor';
import { LD, updateLand } from './land';
import { updateWalker } from './rig';
import { R, bodyGroup, camera, controls, cre, partsGroup, scene } from './scene';
import { ctx, game } from './state';
import { initPlay, sw, updateSwim, updateWorld } from './swim';
import { buildPalette, initUI, openMenu, setHint } from './ui';
import { V } from './util';

// ---------- loop ----------
const clock = new THREE.Clock();
function loop(){
  requestAnimationFrame(loop);
  const dt = Math.min(clock.getDelta(), 0.05); game.time += dt;
  ctx.t = game.time; ctx.dt = dt;
  ctx.ph += dt*(1 + ctx.swim*1.3);
  ctx.land = game.swimming && game.mode==='land'; ctx.air = ctx.land && !LD.grounded;
  if(game.swimming && game.mode==='land'){ ctx.swim = updateLand(dt); ctx.turn = LD.turn; ctx.look.copy(ray.ray.origin).addScaledVector(ray.ray.direction, camera.position.distanceTo(cre.position)); }
  else if(game.swimming){ ctx.swim = updateSwim(dt); updateWorld(dt); SFX.ambUpdate(ctx.swim, dt); cre.position.copy(sw.pos); ctx.turn = sw.turn; ctx.look.copy(ray.ray.origin).addScaledVector(ray.ray.direction, camera.position.distanceTo(cre.position)); }
  else {
    controls.update(); ctx.swim = 0; ctx.turn = 0;
    if(game.edDirty && !(drag && drag.off)) rebuildEdLegs();
    if(edWalker) updateWalker(edWalker, new V(), dt, false, false);
    ctx.look.copy(ray.ray.origin).addScaledVector(ray.ray.direction, camera.position.length()*0.8);
    cre.rotation.z = Math.sin(game.time*1.2)*0.03; cre.position.y = Math.sin(game.time*1.4)*0.06;
  }
  updateEditorOverlays(dt);
  const br = 1 + Math.sin(game.time*2.2)*0.015; bodyGroup.scale.set(br, 1/br, br);
  partsGroup.traverse((o: any) => { if(o.userData.anim) o.userData.anim(ctx); });
  updateMarker();
  R.render(scene, camera);
}
ray.setFromCamera(ndc, camera);
buildPalette(); initEditor(); initPlay(); initUI();
setHint(); rebuildAll(true); openMenu(); loop();
// dev-only handle for debugging in the browser console (stripped from production builds)
if(import.meta.env.DEV) (window as any).__lll = {R, scene, game};
