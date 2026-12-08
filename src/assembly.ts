// Attaches parts to bodies by surface coordinates and builds whole creature meshes.
import * as THREE from 'three';
import { XA, frame, makeBodyGeo, withCreature } from './body';
import { C } from './creature';
import { PARTS, mesh } from './parts';
import { partsGroup } from './scene';
import { game } from './state';
import { UP, V, discard } from './util';

// ---------- part instances ----------
export const inst = new Map(); // id -> {main, twin}
export function colors(){ const c2 = new THREE.Color(C.body.c2), l = new THREE.Color(C.body.c1).lerp(new THREE.Color(0xffffff),0.45); return {c2, light:l}; }
export function makeGroup(p, twin?){ const g = PARTS[p.type].build(colors(), p, twin); g.userData.partId = p.id; g.traverse((o: any) => o.userData.partId = p.id); return g; }
export function syncParts(full){
  if(full){ for(const v of inst.values()){ discard(v.main); discard(v.twin); } inst.clear(); }
  for(const [id,v] of inst){ if(!C.parts.find(p => p.id===id)){ discard(v.main); discard(v.twin); inst.delete(id); } }
  for(const p of C.parts){
    let v = inst.get(p.id);
    if(!v){ v = {main:makeGroup(p)}; partsGroup.add(v.main); inst.set(p.id,v); }
    if(p.sym && !v.twin){ v.twin = makeGroup(p, true); v.twin.userData.isTwin = true; v.twin.traverse((o: any) => o.userData.isTwin = true); partsGroup.add(v.twin); }
    if(!p.sym && v.twin){ discard(v.twin); v.twin = null; }
    place(v.main, p, false); if(v.twin) place(v.twin, p, true);
    v.main.userData.deco = !!p.deco; if(v.twin) v.twin.userData.deco = !!p.deco;
  }
  game.edDirty = true;
}
export function place(g, p, mirror){
  const th = mirror ? -p.th : p.th, f = frame(p.u, th), b = PARTS[p.type].bias;
  const bias = new V().addScaledVector(XA, mirror?-b[0]:b[0]).addScaledVector(f.up, b[1]).addScaledVector(f.T, b[2]);
  const dir = f.n.clone().addScaledVector(bias, 0.5).normalize();
  g.position.copy(f.p).addScaledVector(f.n, -0.03);
  g.quaternion.setFromUnitVectors(UP, dir);
  // spin the part around its own axis: fins keep their local z along the body (forward),
  // everything else keeps its local x on the creature's left-right axis
  const alignT = PARTS[p.type].alignT;
  const ref = alignT ? f.T : XA, la = new V(alignT?0:1, 0, alignT?1:0).applyQuaternion(g.quaternion);
  const want = ref.clone().addScaledVector(dir, -ref.dot(dir));
  if(want.lengthSq() > 0.02){ want.normalize();
    const ang = Math.atan2(new V().crossVectors(la, want).dot(dir), la.dot(want));
    g.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(dir, ang)); }
  g.scale.setScalar(p.s);
}
// build any creature's mesh with the same body + part code the editor uses
export function buildCreatureMesh(data){
  return withCreature(data, () => {
    const root = new THREE.Group(), inner = new THREE.Group(); root.add(inner);
    const {g, sg} = makeBodyGeo(); g.computeBoundingSphere();
    const body = mesh(g, new THREE.MeshPhysicalMaterial({vertexColors:true, roughness:0.38, clearcoat:0.7}));
    const sh = mesh(sg, new THREE.MeshPhysicalMaterial({color:0xbfe6dc, transparent:true, opacity:0.07, depthWrite:false}));
    inner.add(body, sh);
    for(const p of data.parts){
      const a = PARTS[p.type].build(colors(), p, false); place(a, p, false); a.userData.deco = !!p.deco; inner.add(a);
      if(p.sym){ const b = PARTS[p.type].build(colors(), p, true); place(b, p, true); b.userData.deco = !!p.deco; inner.add(b); }
    }
    const mats = [], anims = []; root.traverse((o: any) => { if(o.material && o.material.emissive) mats.push(o.material); if(o.userData.anim) anims.push(o.userData.anim); });
    root.rotation.order = 'YXZ';
    root.userData = {radius: g.boundingSphere.radius*0.85, mats, anims};
    return root;
  });
}
// per-frame update shared by both stages: run the part animations and the red hit flash
export function animateNpc(n, dt){
  for(const a of n.root.userData.anims) a(n.c);
  n.flash -= dt; const on = n.flash > 0;
  for(const m of n.root.userData.mats) if(m.emissive && !m.userData.glow) m.emissive.setHex(on ? 0x8a1010 : 0x000000);
}
