// Creature editor: bones, parts, mirroring, snapping, limb joints, undo.
import * as THREE from 'three';
import { inst, makeGroup, place, syncParts } from './assembly';
import { SFX } from './audio';
import { NT, NU, bodyMesh, boneR, buildBody, curve, frame, surf } from './body';
import { C, DEFAULT, MAX_BONES, MAX_PARTS, MIN_BONES, budget, newId, persist, randomCreature, setC, spent } from './creature';
import { STAND_H } from './land';
import { LIMB_J, PARTS, jointsOf, mesh } from './parts';
import { makeWalker } from './rig';
import { R, camera, cre, cv, dish, partsGroup, scene } from './scene';
import { game } from './state';
import { stopSwim } from './swim';
import { hideTip, queueThumbs, renderStats, setHint, showTip, syncInputs, toast } from './ui';
import { $, PI, UP, V, clamp, discard, keep } from './util';

export const edLegs = new THREE.Group(); scene.add(edLegs);
export let edWalker = null, edGroundY = -1.54;
export function clearEdLegs(){
  for(const o of edLegs.children.slice() as any[]) discard(o);
  partsGroup.traverse((o: any) => { if(o.userData.isLeg || o.userData.isArm) o.visible = true; });
  edWalker = null;
}
export function rebuildEdLegs(){
  clearEdLegs(); game.edDirty = false;
  const y0 = cre.position.y; cre.position.y = 0; cre.updateMatrixWorld(true);
  // the body stays put on its dish; legs stretch or shrink to reach it
  edGroundY = -STAND_H; dish.position.y = 0;
  const w = makeWalker(cre, {parent:edLegs, ground:() => edGroundY, legsOnly:true, H:STAND_H});
  cre.position.y = y0;
  if(w.legs.length) edWalker = w;
}
// undo
export const undoStack = [];
export function pushUndo(){ undoStack.push(JSON.stringify(C)); if(undoStack.length > 60) undoStack.shift(); }
export function undo(){ if(!undoStack.length) return; setC(JSON.parse(undoStack.pop())); game.selected = null; game.selBone = null; rebuildAll(true); }
export function rebuildAll(fullParts){ buildBody(); syncParts(fullParts); syncInputs(); renderStats(); renderSel(); persist(); queueThumbs(); }
export function bodyChanged(){ buildBody(); syncParts(false); persist(); }

// body inputs: one undo step per drag
export let bodyEditing = false;
export function beginBody(){ if(!bodyEditing){ pushUndo(); bodyEditing = true; } }
// ---------- selection panel ----------
export let hoverBone = null; // bone index
export const marker = mesh(new THREE.TorusGeometry(0.24,0.025,8,32), new THREE.MeshBasicMaterial({color:0xffd25a}));
marker.visible = false; cre.add(marker);
export function renderSel(){
  updateHandleColors();
  if(game.selBone!=null && C.body.spine[game.selBone]){
    const n = C.body.spine.length, b = C.body.spine[game.selBone];
    const label = game.selBone===n-1 ? 'Head bone' : game.selBone===0 ? 'Tail bone' : `Spine bone ${game.selBone+1} of ${n}`;
    $('sel').innerHTML = `<h3>Selected bone</h3><b>${label}</b>
      <label class="sl">Thickness <input type="range" id="bsize" min="0.2" max="1.6" step="0.01" value="${b.r}"></label>
      <div class="cols" style="margin-top:8px"><button id="bsplit" ${n>=MAX_BONES||game.selBone===n-1?'disabled':''}>Split toward head</button><button id="bdel" style="color:var(--coral)" ${n<=MIN_BONES?'disabled':''}>Delete</button></div>`;
    $('bsize').oninput = (e: any) => { beginBody(); b.r = +e.target.value; spineChanged(false); };
    $('bsplit').onclick = () => { const a = C.body.spine[game.selBone], c = C.body.spine[game.selBone+1]; pushUndo();
      C.body.spine.splice(game.selBone+1, 0, {y:(a.y+c.y)/2, z:(a.z+c.z)/2, r:(a.r+c.r)/2}); game.selBone++; spineChanged(true); };
    $('bdel').onclick = deleteBone;
    return;
  }
  const p = C.parts.find(x => x.id===game.selected);
  if(!p){ $('sel').innerHTML = '<h3>Selected part</h3><p style="font-size:13px;color:var(--mute);margin:4px 0">Click a part on the cell to move or delete it. Scroll over a part to resize it. Drag it off the cell to remove it.</p>'; return; }
  const d = PARTS[p.type];
  $('sel').innerHTML = `<h3>Selected part</h3><b>${d.name}</b>${p.sym?' <small style="display:inline;color:var(--mute)">(mirrored pair)</small>':''}
    <label class="sl">Size <input type="range" id="psize" min="0.5" max="1.8" step="0.01" value="${p.s}"></label>
    ${p.type==='leg' ? `<label class="sl" style="display:flex;gap:8px;align-items:center;margin-top:8px"><input type="checkbox" id="pdeco" ${p.deco?'checked':''} style="width:18px;height:18px;accent-color:var(--accent)"> Decoration only (doesn't reach the ground or help walking)</label>` : ''}
    ${LIMB_J[p.type] ? `<p style="font-size:12.5px;color:var(--mute);margin:8px 0 0">Drag the gold joint handles to shape this ${d.name.toLowerCase()}.</p><button id="pjr" style="margin-top:6px;width:100%">Reset joints</button>` : ''}
    <div class="cols" style="margin-top:8px"><button id="psym">${p.sym?'Unmirror':'Mirror'}</button><button id="pdel" style="color:var(--coral)">Delete</button></div>`;
  if($('pdeco')) $('pdeco').onchange = (e: any) => { pushUndo(); p.deco = e.target.checked; syncParts(false); renderStats(); persist(); };
  $('psize').oninput = (e: any) => { beginBody(); p.s = +e.target.value; syncParts(false); persist(); };
  $('psym').onclick = () => {
    if(!p.sym && budget() - spent() < d.cost) return toast('Not enough DNA to mirror');
    pushUndo(); p.sym = !p.sym; if(p.sym && Math.abs(Math.sin(p.th)) < 0.12) p.th = 0.5; rebuildAll(false);
  };
  $('pdel').onclick = deleteSelected;
  if($('pjr')) $('pjr').onclick = () => { if(!p.joints) return; pushUndo(); delete p.joints; rebuildPart(p.id); persist(); SFX.click(); };
}
export function deleteBone(){
  if(game.selBone==null || C.body.spine.length<=MIN_BONES) return;
  pushUndo(); C.body.spine.splice(game.selBone,1); game.selBone = null; spineChanged(true); SFX.boneDel();
}
export function spineChanged(panel){ buildBody(); syncParts(false); persist(); if(panel) renderSel(); else updateHandleColors(); }
export function addEndBone(side){
  SFX.boneAdd();
  const sp = C.body.spine, n = sp.length;
  if(n>=MAX_BONES) return toast('Spine is at its maximum length');
  const e = side>0 ? sp[n-1] : sp[0], q = side>0 ? sp[n-2] : sp[1];
  const d = new V(0, e.y-q.y, e.z-q.z); if(d.lengthSq()<1e-4) d.set(0,0,side); d.setLength(0.55);
  pushUndo();
  const nb = {y:+(e.y+d.y).toFixed(3), z:+(e.z+d.z).toFixed(3), r:+(e.r*0.85).toFixed(2)};
  if(side>0){ sp.push(nb); game.selBone = sp.length-1; } else { sp.unshift(nb); game.selBone = 0; }
  game.selected = null; spineChanged(true);
}
export function deleteSelected(){ if(game.selected==null) return; SFX.remove(); pushUndo(); C.parts = C.parts.filter(p => p.id!==game.selected); game.selected = null; rebuildAll(false); }

// ---------- placing / picking ----------
export let placing = null, ghost = null, ghostTwin = null, mirror = true;
export function setPlacing(type?){
  clearGhost();
  document.querySelectorAll<HTMLElement>('.pbtn').forEach(b => b.classList.toggle('on', b.dataset.type===type));
  placing = type;
  if(!type){ setHint(); return; }
  const fake = {id:-1,type};
  ghost = makeGroup(fake); ghostTwin = makeGroup(fake, true);
  for(const g of [ghost, ghostTwin]){ g.traverse((o: any) => { o.raycast = () => {}; if(o.material){ o.material = o.material.clone(); o.material.transparent = true; o.material.opacity = 0.55; } }); g.visible = false; partsGroup.add(g); }
  setHint(`Click on the cell to place a ${PARTS[type].name.toLowerCase()} · Shift-click to keep placing · Right-click or Esc to cancel`);
}
export function clearGhost(){ discard(ghost); discard(ghostTwin); ghost = ghostTwin = null; }
export const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
export function setNdc(e){ ndc.set(e.clientX/innerWidth*2-1, -(e.clientY/innerHeight)*2+1); ray.setFromCamera(ndc, camera); }
// surface hit -> (u, th) from the grid coordinates of the hit triangle
export function hitBody(){
  const h = ray.intersectObject(bodyMesh)[0]; if(!h || !h.face) return null;
  const loc = bodyMesh.worldToLocal(h.point.clone()), pa = bodyMesh.geometry.attributes.position;
  const ids = [h.face.a, h.face.b, h.face.c];
  const tri = new THREE.Triangle(...ids.map(i => new V().fromBufferAttribute(pa,i)));
  const bc = new V(); tri.getBarycoord(loc, bc);
  const g = ids.map(i => ({u:Math.floor(i/NT)/NU, th:(i%NT)/NT*2*PI}));
  for(let k=1;k<3;k++){ while(g[k].th-g[0].th > PI) g[k].th -= 2*PI; while(g[k].th-g[0].th < -PI) g[k].th += 2*PI; }
  const w = [bc.x, bc.y, bc.z];
  let u = 0, th = 0; for(let k=0;k<3;k++){ u += g[k].u*w[k]; th += g[k].th*w[k]; }
  return {u:clamp(u,0,1), th:Math.atan2(Math.sin(th), Math.cos(th)), dist:h.distance};
}
export const shown = o => { for(; o; o = o.parent) if(!o.visible) return false; return true; };
export function hitPart(){
  const h = ray.intersectObjects([...partsGroup.children, ...edLegs.children], true).find(h => h.object.userData.partId > 0 && shown(h.object));
  return h ? {id:h.object.userData.partId, twin:!!h.object.userData.isTwin, dist:h.distance} : null;
}

// dragging a part off the body: it floats with the cursor, tinted red, and is removed on release
export function tintPart(id, on){
  const v = inst.get(id); if(!v) return;
  for(const g of [v.main, v.twin]) if(g) g.traverse((o: any) => { if(o.material && o.material.emissive) o.material.emissive.setHex(on ? 0x8a1010 : 0x000000); });
}
export function floatPart(d){
  const v = inst.get(d.id); if(!v) return;
  if(!d.off){ d.off = true; clearEdLegs(); tintPart(d.id, true); setHint('Release to remove this part · move back onto the cell to keep it'); }
  const pt = ray.ray.origin.clone().addScaledVector(ray.ray.direction, camera.position.distanceTo(cre.position));
  const l = cre.worldToLocal(pt);
  const a = d.twin ? v.twin : v.main, b = d.twin ? v.main : v.twin;
  a.position.copy(l);
  if(b){ b.position.set(-l.x, l.y, l.z); }
}

// ---------- limb joints: gold handles on the selected leg or arm ----------
export const jointViz = new THREE.Group(); scene.add(jointViz);
export const jGeo = keep(new THREE.SphereGeometry(0.085,16,12));
export let jHandles = [], hoverJoint = null;
export function rebuildPart(id){ const v = inst.get(id); if(v){ discard(v.main); discard(v.twin); inst.delete(id); } syncParts(false); }
export function selectedLimb(){ const p = !game.swimming && !game.inMenu && C.parts.find(x => x.id===game.selected); return p && LIMB_J[p.type] ? p : null; }
export function updateJointViz(){ try { updateJointVizInner(); } catch(err){ jointViz.visible = false; jHandles = []; console.warn(err); } }
export function updateJointVizInner(){
  const p = selectedLimb();
  jointViz.visible = !!p && !(drag && drag.off);
  if(!jointViz.visible){ jHandles = []; return; }
  const v = inst.get(p.id), keys = Object.keys(LIMB_J[p.type]);
  const groups = [[v.main, false]]; if(v.twin) groups.push([v.twin, true]);
  const need = groups.length*keys.length;
  while(jointViz.children.length < need*2){
    const h = mesh(jGeo, new THREE.MeshBasicMaterial({color:0xffd25a, depthTest:false, transparent:true})); h.renderOrder = 15; jointViz.add(h);
    const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new V(), new V()]), new THREE.LineBasicMaterial({color:0xffd25a, transparent:true, opacity:0.7, depthTest:false})); l.renderOrder = 14; jointViz.add(l);
  }
  jHandles = []; let n = 0;
  for(const [g, tw] of groups){
    g.updateWorldMatrix(true, false);
    const rec = legRecord(p.id, tw);
    // handles sit exactly on the drawn leg (hip, IK knee, planted foot)
    let prev = rec && rec.hipW ? rec.hipW.clone() : g.getWorldPosition(new V());
    g.userData.joints.forEach((j, i) => {
      const w = rec && rec.kneeW ? (i === 0 ? rec.kneeW : rec.footW).clone() : g.localToWorld(j.clone());
      const h = jointViz.children[n*2] as any, l = jointViz.children[n*2+1] as any;
      h.position.copy(w); h.visible = true; h.userData = {key:keys[i], twin:tw, id:p.id};
      h.material.color.setHex(hoverJoint && hoverJoint.key===keys[i] && hoverJoint.twin===tw ? 0x8ab4f8 : 0xffd25a);
      const la = l.geometry.attributes.position; la.setXYZ(0, prev.x, prev.y, prev.z); la.setXYZ(1, w.x, w.y, w.z); la.needsUpdate = true; l.geometry.computeBoundingSphere(); l.visible = true; prev = w;
      jHandles.push(h); n++;
    });
  }
  for(let i=n*2;i<jointViz.children.length;i++) jointViz.children[i].visible = false;
}
export function legRecord(id, twin){ return edWalker ? edWalker.legs.find(l => l.id===id && l.twin===twin) : null; }
// forgiving pick: the nearest handle within a few pixels of the cursor ray
export function hitJoint(){
  if(!jointViz.visible || !jHandles.length) return null;
  let best = null, bd = Infinity;
  for(const h of jHandles){
    const camD = h.position.distanceTo(camera.position), d = ray.ray.distanceToPoint(h.position);
    if(d < Math.max(0.1, 0.03*camD) && camD < bd){ bd = camD; best = h; }
  }
  return best ? best.userData : null;
}
export function dragJoint(d){
  const p = C.parts.find(x => x.id===d.id); if(!p) return;
  const rec = p.type==='leg' ? legRecord(p.id, d.twin) : null;
  // a fitted foot slides along the ground; everything else moves in the plane facing the camera
  const plane = rec && d.joint==='foot' ? new THREE.Plane(new V(0,1,0), -edGroundY) : d.plane;
  const pt = new V(); if(!ray.ray.intersectPlane(plane, pt)) return;
  const v = inst.get(p.id), g = d.twin ? v.twin : v.main; if(!g) return;
  const loc = g.worldToLocal(pt.clone()).multiplyScalar(1/(rec ? rec.k : 1)); if(d.twin) loc.x = -loc.x;
  const keys = Object.keys(LIMB_J[p.type]), J = jointsOf(p, p.type, false), i = keys.indexOf(d.joint);
  const base = i === 0 ? new V() : J[keys[i-1]];
  const off = loc.clone().sub(base), len = clamp(off.length(), 0.08, 3); off.setLength(len);
  const nv = base.clone().add(off);
  // only the dragged joint moves; the foot/hand stays where it is, so a knee or elbow can go anywhere
  p.joints = p.joints || {};
  keys.forEach((k, idx) => { const cur = J[k]; if(idx === i) cur.copy(nv); p.joints[k] = [+cur.x.toFixed(3), +cur.y.toFixed(3), +cur.z.toFixed(3)]; });
  rebuildPart(p.id); rebuildEdLegs();
}

// ---------- spine bones ----------
export const spineViz = new THREE.Group(); spineViz.renderOrder = 10; cre.add(spineViz);
export const handleGeo = new THREE.SphereGeometry(0.1,16,12), ringGeo = new THREE.TorusGeometry(1,0.012,6,48), FWD = new V(0,0,1);
export let handles = [], arrows = [];
export const arrowGeo = new THREE.ConeGeometry(0.11,0.26,16);
export function buildSpineViz(){
  for(const o of spineViz.children.slice() as any[]){ spineViz.remove(o); if(o.isLine) o.geometry.dispose(); if(o.material) o.material.dispose(); }
  handles = []; arrows = [];
  const sp = C.body.spine, n = sp.length;
  for(const side of [-1,1]){
    const {e, ep, dir} = endInfo(side);
    const a = mesh(arrowGeo, new THREE.MeshBasicMaterial({color:0xffd25a, transparent:true, opacity:0.9, depthTest:false}));
    a.material.userData.base = 0.9;
    a.position.copy(ep).addScaledVector(dir, e.r*0.9 + 0.32);
    a.quaternion.setFromUnitVectors(UP, dir); a.renderOrder = 13; a.userData.side = side;
    spineViz.add(a); arrows.push(a);
  }
  const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(curve.getPoints(80)), new THREE.LineBasicMaterial({color:0xcfe0dc, transparent:true, opacity:0.35, depthTest:false}));
  line.material.userData.base = 0.35; line.renderOrder = 10; spineViz.add(line);
  sp.forEach((b,i) => {
    const end = i===0 || i===n-1;
    const m = mesh(handleGeo, new THREE.MeshBasicMaterial({color:0xffffff, transparent:true, opacity:0.85, depthTest:false}));
    m.material.userData.base = 0.85;
    m.position.set(0,b.y,b.z); m.scale.setScalar(end?1.25:1); m.renderOrder = 12; m.userData.bone = i;
    spineViz.add(m); handles.push(m);
    const ring = mesh(ringGeo, new THREE.MeshBasicMaterial({color:0xffffff, transparent:true, opacity:0.18, depthTest:false}));
    ring.material.userData.base = 0.18;
    ring.position.copy(m.position); ring.quaternion.setFromUnitVectors(FWD, curve.getTangent(i/(n-1)).normalize());
    ring.scale.set(b.r, b.r*C.body.flat, 1); ring.renderOrder = 11; ring.raycast = () => {};
    spineViz.add(ring);
  });
  updateHandleColors();
}
export function updateHandleColors(){
  handles.forEach((m,i) => m.material.color.setHex(i===game.selBone ? 0xffd25a : i===hoverBone ? 0x8ab4f8 : 0xe6eeec));
  arrows.forEach(a => a.material.color.setHex(a.userData.side===hoverArrow ? 0x8ab4f8 : 0xffd25a));
}
export let overBody = false, boneFade = 0, hoverArrow = null;
export function hitArrow(){
  if(!$('showBones').checked) return null;
  const h = ray.intersectObjects(arrows)[0];
  return h ? h.object.userData.side : null;
}
export function nearArrow(){
  for(const a of arrows){ const w = a.getWorldPosition(new V()); if(ray.ray.distanceToPoint(w) < 0.45) return true; }
  return false;
}
export function hitBone(){
  if(!$('showBones').checked) return null;
  const h = ray.intersectObjects(handles)[0];
  return h ? {i:h.object.userData.bone, dist:h.distance} : null;
}
// ray -> point on the creature's mid-plane (local x = 0)
export function rayOnMidPlane(){
  const o = cre.worldToLocal(ray.ray.origin.clone()), d = cre.worldToLocal(ray.ray.origin.clone().add(ray.ray.direction)).sub(o);
  if(Math.abs(d.x) < 1e-4) return null;
  const s = -o.x/d.x; if(s < 0) return null;
  return o.addScaledVector(d, s);
}
export function dragBone(i){
  const p = rayOnMidPlane(); if(!p) return i;
  const sp = C.body.spine, b = sp[i];
  b.y = +clamp(p.y,-2.5,2.5).toFixed(3); b.z = +clamp(p.z,-4.5,4.5).toFixed(3);
  game.selBone = i;
  return i;
}
// end arrows: drag outward to add bones, drag inward to remove them
export const STEP = 0.55;
export function endInfo(side){
  const sp = C.body.spine, n = sp.length, e = side>0 ? sp[n-1] : sp[0], q = side>0 ? sp[n-2] : sp[1];
  const dir = new V(0, e.y-q.y, e.z-q.z); if(dir.lengthSq() < 1e-6) dir.set(0,0,side); dir.normalize();
  return {e, ep:new V(0,e.y,e.z), dir};
}
export function dragArrow(side){
  const p = rayOnMidPlane(); if(!p) return false;
  p.x = 0;
  const sp = C.body.spine;
  let changed = false;
  for(let guard=0; guard<12; guard++){
    const {e, ep, dir} = endInfo(side), off = p.clone().sub(ep), proj = off.dot(dir);
    if(proj > STEP + 0.12 && sp.length < MAX_BONES){
      const step = off.clone(); step.setLength(STEP);
      if(step.dot(dir) < STEP*0.3) step.copy(dir).multiplyScalar(STEP); // don't fold back on itself
      const nb = {y:+(e.y+step.y).toFixed(3), z:+(e.z+step.z).toFixed(3), r:+Math.max(0.2, e.r*0.9).toFixed(2)};
      if(side>0) sp.push(nb); else sp.unshift(nb);
      changed = true;
    } else if(proj < -STEP*0.5 && sp.length > MIN_BONES){
      if(side>0) sp.pop(); else sp.shift();
      changed = true;
    } else break;
  }
  return changed;
}
export let wheelUndo = false, wheelT;
export const symOK = th => Math.abs(Math.sin(th)) > 0.12;
// snap to the center line (top or bottom) so single, unmirrored parts sit exactly in the middle; hold Alt to place freely
export const SNAP = 0.24;
export let altHeld = false, snapOn = false, snapWas = false;
export function snapTh(th){
  if(!altHeld && Math.abs(Math.sin(th)) < SNAP){ snapOn = true; return Math.cos(th) >= 0 ? 0 : PI; }
  return th;
}
// snap to the very tip of the head (center of the face) or the tail, then to the center line
export function snapUV(h){
  if(altHeld) return h;
  const p = surf(h.u, h.th);
  for(const end of [1, 0]){
    if(Math.abs(h.u - end) > 0.2) continue;
    const tip = surf(end, 0), rEnd = boneR(end);
    if(p.distanceTo(tip) < Math.max(0.2, 0.45*rEnd)){ h.u = end; h.th = 0; snapOn = true; return h; }
  }
  h.th = snapTh(h.th);
  return h;
}
export function snapFeedback(){ if(snapOn && !snapWas) SFX.boneAdd(); snapWas = snapOn; }
// glowing center-line guide shown while snapped
export const midGuide = new THREE.Group(); midGuide.visible = false; cre.add(midGuide);
export function buildMidGuide(){
  for(const o of midGuide.children.slice() as any[]){ midGuide.remove(o); o.geometry.dispose(); o.material.dispose(); }
  for(const th of [0, PI]){
    const pts = [];
    for(let i=0;i<=60;i++){ const u = i/60, f = frame(u, th); pts.push(f.p.addScaledVector(f.n, 0.03)); }
    const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({color:0xffd25a, transparent:true, opacity:0.85, depthTest:false}));
    l.renderOrder = 14; midGuide.add(l);
  }
}
export function updateGhost(){
  if(!ghost) return;
  const h = hitBody();
  snapOn = false;
  if(!h){ ghost.visible = ghostTwin.visible = false; snapFeedback(); return; }
  snapUV(h); snapFeedback();
  const p = {type:placing, u:h.u, th:h.th, s:1};
  place(ghost, p, false); ghost.visible = true;
  const tw = mirror && symOK(h.th);
  ghostTwin.visible = tw; if(tw) place(ghostTwin, p, true);
}

// place the current part where the ray meets the body; returns true when placed
export function tryPlace(){
  const h = hitBody(); if(!h || !placing) return false;
  snapUV(h);
  const d = PARTS[placing], sym = mirror && symOK(h.th), cost = d.cost*(sym?2:1);
  if(C.parts.length >= MAX_PARTS){ toast('Part limit reached'); return false; }
  if(cost > budget() - spent()){ toast('Not enough DNA'); return false; }
  pushUndo();
  const p = {id:newId(), type:placing, u:h.u, th:h.th, s:1, sym};
  C.parts.push(p); game.selected = p.id; game.selBone = null; rebuildAll(false); SFX.pop();
  return true;
}
// drag a part straight from the palette onto the cell
export let menuDrag = null, suppressClick = false;
export let drag = null, downAt = null;
// ---------- toolbar ----------
export function toggleMirror(){ mirror = !mirror; $('mirrorBtn').classList.toggle('on', mirror); }
export function resetBlank(){
  pushUndo();
  const earned = C.earned || 0;
  // a bare starter cell: 3 small bones, no parts
  setC({ name:'Blob', earned,
    body:{ spine:[{y:0,z:-0.45,r:0.42},{y:0,z:0,r:0.55},{y:0,z:0.45,r:0.42}], flat:0.85, c1:DEFAULT.body.c1, c2:DEFAULT.body.c2, pat:'none' },
    parts:[] });
  game.selected = null; game.selBone = null; setPlacing(null); rebuildAll(true);
}
// per-frame editor overlays: bone fade, joint handles, center-line guide
export function updateEditorOverlays(dt){
  // bones fade in only while the cursor is over the body (or a bone is being dragged)
  const wantBones = $('showBones').checked && !game.swimming && !placing && (overBody || (drag && (drag.bone!=null || drag.arrow!=null)));
  boneFade += ((wantBones?1:0) - boneFade) * (1 - Math.exp(-12*dt));
  spineViz.visible = boneFade > 0.02;
  if(spineViz.visible) for(const o of spineViz.children as any[]) if(o.material) o.material.opacity = o.material.userData.base * boneFade;
  updateJointViz();
  midGuide.visible = snapOn && !game.swimming && (!!placing || !!(drag && drag.id!=null && !drag.off));
  if(!placing && !drag) snapOn = snapWas = false;
}
export function updateMarker(){
  const p = C.parts.find(x => x.id===game.selected);
  if(p && !game.swimming && !(drag && drag.off)){ const g = inst.get(p.id).main; marker.visible = true; marker.position.copy(g.position); marker.quaternion.copy(g.quaternion).multiply(new THREE.Quaternion().setFromAxisAngle(new V(1,0,0), PI/2)); marker.scale.setScalar(p.s); }
  else marker.visible = false;
}
export function initEditor(){
document.addEventListener('change', () => { bodyEditing = false; });
$('flat').addEventListener('input', (e: any) => { beginBody(); C.body.flat = +e.target.value; bodyChanged(); });
$('light').value = R.toneMappingExposure;
$('light').addEventListener('input', (e: any) => { R.toneMappingExposure = +e.target.value; try { localStorage.setItem('cellCreator.light2', e.target.value); } catch(err){} });

$('addHead').onclick = () => addEndBone(1);
$('addTail').onclick = () => addEndBone(-1);
for(const id of ['c1','c2']) $(id).addEventListener('input', (e: any) => { beginBody(); C.body[id] = e.target.value; buildBody(); syncParts(true); persist(); queueThumbs(); });
$('pat').addEventListener('change', (e: any) => { pushUndo(); C.body.pat = e.target.value; buildBody(); persist(); });
$('name').addEventListener('input', (e: any) => { C.name = e.target.value || 'Unnamed'; persist(); });
$('left').addEventListener('click', (e: any) => { if(suppressClick) return; const b = e.target.closest('.pbtn'); if(!b) return; if(b.classList.contains('dis')){ SFX.nope(); toast('Not enough DNA'); return; } setPlacing(placing===b.dataset.type ? null : b.dataset.type); });
addEventListener('wheel', (e: any) => {
  if(e.target !== cv || game.swimming) return;
  setNdc(e);
  const hp = hitPart(), hb = hitBone();
  const useBone = hb && (!hp || hb.dist < hp.dist + 0.35);
  if(!useBone && !hp) return;
  e.preventDefault(); e.stopImmediatePropagation();
  if(!wheelUndo){ pushUndo(); wheelUndo = true; }
  clearTimeout(wheelT); wheelT = setTimeout(() => wheelUndo = false, 500);
  const k = e.deltaY < 0 ? 1.06 : 1/1.06;
  if(!useBone){
    // scroll over a part resizes it (and its mirrored twin)
    const p = C.parts.find(x => x.id===hp.id); if(!p) return;
    p.s = +clamp(p.s*k, 0.5, 1.8).toFixed(3);
    game.selected = p.id; game.selBone = null; syncParts(false); renderSel(); persist();
    return;
  }
  const b = hb;
  const bone = C.body.spine[b.i];
  bone.r = +clamp(bone.r*(e.deltaY < 0 ? 1.06 : 1/1.06), 0.2, 1.6).toFixed(3);
  game.selBone = b.i; game.selected = null; spineChanged(true);
}, {capture:true, passive:false});
addEventListener('keydown', (e: any) => { if(e.key==='Alt'){ altHeld = true; e.preventDefault(); } });
addEventListener('keyup', (e: any) => { if(e.key==='Alt') altHeld = false; });
addEventListener('blur', () => { altHeld = false; });
$('left').addEventListener('pointerover', (e: any) => { const b = e.target.closest('.pbtn'); if(b && e.pointerType==='mouse' && !(menuDrag && menuDrag.active)) showTip(b); });
$('left').addEventListener('pointerout', (e: any) => { const b = e.target.closest('.pbtn'); if(b && !b.contains(e.relatedTarget)) hideTip(); });
$('left').addEventListener('focusin', (e: any) => { const b = e.target.closest('.pbtn'); if(b) showTip(b); });
$('left').addEventListener('focusout', hideTip);
$('left').addEventListener('scroll', hideTip);
$('left').addEventListener('pointerdown', (e: any) => {
  const b = e.target.closest('.pbtn'); if(!b || b.classList.contains('dis') || e.button!==0) return;
  if(b.hasPointerCapture && b.hasPointerCapture(e.pointerId)) b.releasePointerCapture(e.pointerId);
  menuDrag = {type:b.dataset.type, x:e.clientX, y:e.clientY, active:false};
});
addEventListener('pointermove', (e: any) => {
  if(!menuDrag) return;
  if(!menuDrag.active){
    if(Math.hypot(e.clientX-menuDrag.x, e.clientY-menuDrag.y) < 8) return;
    menuDrag.active = true; hideTip(); setPlacing(menuDrag.type); setHint('Drop the part on the cell · release anywhere else to cancel');
  }
  setNdc(e);
  if(document.elementFromPoint(e.clientX, e.clientY) === cv) updateGhost();
  else if(ghost){ ghost.visible = ghostTwin.visible = false; }
});
addEventListener('pointerup', (e: any) => {
  if(!menuDrag) return;
  const md = menuDrag; menuDrag = null;
  if(!md.active) return; // plain click: the click handler toggles placing mode
  suppressClick = true; setTimeout(() => suppressClick = false, 0);
  setNdc(e);
  if(document.elementFromPoint(e.clientX, e.clientY) === cv) tryPlace();
  setPlacing(e.shiftKey ? md.type : null);
});
addEventListener('pointercancel', () => { if(menuDrag && menuDrag.active) setPlacing(null); menuDrag = null; });
cv.addEventListener('contextmenu', (e: any) => e.preventDefault());
addEventListener('pointerdown', (e: any) => {
  if(e.target !== cv || game.swimming) return;
  setNdc(e); downAt = {x:e.clientX, y:e.clientY};
  if(e.button===2 && placing){ setPlacing(null); e.stopImmediatePropagation(); return; }
  if(placing && e.button===0){
    if(hitBody()){ e.stopImmediatePropagation(); if(tryPlace() && !e.shiftKey) setPlacing(null); }
    return;
  }
  if(e.button!==0) return;
  const hj = hitJoint();
  if(hj){
    e.stopImmediatePropagation();
    const h = jHandles.find(x => x.userData.key===hj.key && x.userData.twin===hj.twin);
    drag = {joint:hj.key, id:hj.id, twin:hj.twin, moved:false,
      plane:new THREE.Plane().setFromNormalAndCoplanarPoint(camera.getWorldDirection(new V()), h.position.clone())};
    cv.setPointerCapture(e.pointerId);
    return;
  }
  const ha = hitArrow();
  if(ha!=null){
    e.stopImmediatePropagation();
    game.selBone = null; game.selected = null; renderSel();
    drag = {arrow:ha, moved:false};
    cv.setPointerCapture(e.pointerId);
    return;
  }
  const hp = hitPart(), hb = hitBone();
  if(hb && (!hp || hb.dist < hp.dist + 0.35)){
    e.stopImmediatePropagation();
    game.selBone = hb.i; game.selected = null; renderSel();
    drag = {bone:hb.i, moved:false};
    cv.setPointerCapture(e.pointerId);
  } else if(hp){
    e.stopImmediatePropagation();
    game.selected = hp.id; game.selBone = null; renderSel();
    drag = {id:hp.id, twin:hp.twin, moved:false, sx:e.clientX, sy:e.clientY, wasOn:false};
    cv.setPointerCapture(e.pointerId);
  }
}, {capture:true});
cv.addEventListener('pointerleave', () => { overBody = false; });
addEventListener('pointermove', (e: any) => {
  if(e.target !== cv && !drag){ overBody = false; return; }
  setNdc(e);
  if(game.swimming) return;
  if(drag && drag.joint){
    if(!drag.moved){ pushUndo(); drag.moved = true; }
    dragJoint(drag);
  } else if(drag && drag.arrow!=null){
    const snap = JSON.stringify(C);
    const nb0 = C.body.spine.length;
    if(dragArrow(drag.arrow)){
      if(C.body.spine.length > nb0) SFX.boneAdd(); else SFX.boneDel();
      if(!drag.moved){ undoStack.push(snap); drag.moved = true; }
      spineChanged(false);
    }
    // the arrow follows the cursor along the spine's end direction
    const p = rayOnMidPlane(), a = arrows.find(x => x.userData.side===drag.arrow);
    if(p && a){ const {e: eb, ep, dir} = endInfo(drag.arrow); const proj = clamp(new V(0,p.y,p.z).sub(ep).dot(dir), -STEP*0.5, STEP+0.12);
      a.position.copy(ep).addScaledVector(dir, eb.r*0.9 + 0.32 + proj); }
  } else if(drag && drag.bone!=null){
    if(!drag.moved){ pushUndo(); drag.moved = true; }
    const n0 = C.body.spine.length;
    drag.bone = dragBone(drag.bone);
    spineChanged(C.body.spine.length !== n0);
  } else if(drag){
    // ignore tiny jitters so a click only selects
    if(!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 6) return;
    const h = hitBody();
    if(!drag.moved){ pushUndo(); drag.moved = true; }
    // only parts that were dragged across the body can be pulled off it (a click on a leg's foot never deletes it)
    if(!h){ if(drag.wasOn) floatPart(drag); return; }
    drag.wasOn = true;
    if(drag.off){ drag.off = false; tintPart(drag.id, false); setHint(); }
    const p = C.parts.find(x => x.id===drag.id);
    snapOn = false;
    if(!p.sym) snapUV(h);
    p.u = h.u; p.th = drag.twin ? -h.th : h.th;
    if(p.sym && !symOK(p.th)) p.th = Math.sign(p.th||1)*0.13;
    snapFeedback();
    syncParts(false);
  } else {
    updateGhost();
    const ha = placing ? null : hitArrow();
    const hb = placing || ha!=null ? null : hitBone(), nh = hb ? hb.i : null;
    overBody = ha!=null || !!hb || !!hitBody() || (boneFade > 0.5 && nearArrow());
    if(nh !== hoverBone || ha !== hoverArrow){ hoverBone = nh; hoverArrow = ha; updateHandleColors(); }
    const hj = placing ? null : hitJoint();
    if((hj && hoverJoint ? hj.key!==hoverJoint.key || hj.twin!==hoverJoint.twin : hj!==hoverJoint)) hoverJoint = hj;
    cv.style.cursor = placing ? 'crosshair' : hj ? 'grab' : ha!=null ? 'ew-resize' : hb ? 'grab' : (hitPart() ? 'move' : 'default');
  }
});
addEventListener('pointerup', (e: any) => {
  if(drag){
    if(drag.off){
      C.parts = C.parts.filter(x => x.id!==drag.id); game.selected = null; drag = null;
      rebuildAll(false); setHint(); SFX.remove(); toast('Part removed — DNA refunded'); return;
    }
    if(drag.arrow!=null) buildSpineViz();
    if(drag.moved){ persist(); renderSel(); } drag = null; return;
  }
  if(e.target===cv && downAt && !placing && !game.swimming && Math.hypot(e.clientX-downAt.x, e.clientY-downAt.y) < 5){ game.selected = null; game.selBone = null; renderSel(); }
  downAt = null;
});
addEventListener('keydown', (e: any) => {
  if(e.target.tagName==='INPUT' || e.target.tagName==='TEXTAREA' || e.target.tagName==='SELECT' || $('dlg').open) return;
  if(game.inMenu) return;
  if(game.swimming){ if(e.key==='Escape') stopSwim(); return; }
  if((e.ctrlKey||e.metaKey) && e.key.toLowerCase()==='z'){ e.preventDefault(); undo(); }
  else if(e.key==='Escape'){ if(placing) setPlacing(null); else { game.selected = null; game.selBone = null; renderSel(); } }
  else if(e.key==='Delete' || e.key==='Backspace'){ if(game.selBone!=null) deleteBone(); else if(game.selected!=null) deleteSelected(); }
  else if(e.key.toLowerCase()==='m') toggleMirror();
});

$('mirrorBtn').onclick = toggleMirror;
$('undoBtn').onclick = () => { if(undoStack.length) SFX.click(); undo(); };
$('resetBtn').onclick = () => { resetBlank(); SFX.remove(); toast('Reset to a blank cell — Undo to go back'); };
$('randBtn').onclick = () => {
  pushUndo();
  const earned = C.earned || 0;
  setC(randomCreature({budget: budget()})); C.earned = earned;
  game.selected = null; game.selBone = null; rebuildAll(true);
  SFX.pop(); setTimeout(() => SFX.pop(), 90); setTimeout(() => SFX.pop(), 180);
};
}
