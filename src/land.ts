import * as THREE from 'three';
import { buildCreatureMesh } from './assembly';
import { SFX } from './audio';
import { bodyMesh } from './body';
import { C, calcStats, persist, randomCreature, statsOf } from './creature';
import { clearEdLegs, marker, renderSel, setPlacing, spineViz } from './editor';
import { mesh } from './parts';
import { makeWalker, strikeAt, updateWalker } from './rig';
import { camera, controls, cre, dish, partsGroup, pool, scene } from './scene';
import { game } from './state';
import { W, earn, hurt, keys, meatGeo, meatMat, stopSwim, tp } from './swim';
import { hideTip, toast } from './ui';
import { $, PI, V, angTo, clamp, rand, ri } from './util';

// =====================================================================
// LAND STAGE: terrain, trees and fruit, land species, procedural IK legs
// =====================================================================
export const landWorld = new THREE.Group(); scene.add(landWorld);
export const LD: any = {food:[], npcs:[], walker:null, pos:new V(), vel:new V(), y:0, vy:0, yaw:0, turn:0, grounded:true, H:1, rP:1, spawn:new V()};
export const WATER_Y = -1.7, LBOUND = 140, STAND_H = 1.54;
export const landH = (x,z) => Math.sin(x*0.045)*2.6 + Math.cos(z*0.05)*2.4 + Math.sin((x+z)*0.11)*0.9 + Math.cos(x*0.13 - z*0.09)*0.6;
export const groundAt = (x,z) => Math.max(landH(x,z), WATER_Y - 0.6);
export const fruitGeo = new THREE.SphereGeometry(0.22,12,10), fruitMat = new THREE.MeshStandardMaterial({color:0xff7a3a, emissive:0x3a1200, roughness:0.4});
export const unitCyl = new THREE.CylinderGeometry(1,1,1,10), unitSph = new THREE.SphereGeometry(1,12,10);
export function landPoint(minD, maxD){
  for(let i=0;i<400;i++){ const a = rand(0,2*PI), d = rand(minD,maxD), x = Math.cos(a)*d, z = Math.sin(a)*d; if(landH(x,z) > WATER_Y + 0.6) return new V(x,0,z); }
  return new V(0,0,0);
}

// ---- world
export let landSpecies = null;
export function makeLandSpecies(){
  const defs = [
    {role:'grazer', diet:'herb', size:[0.45,0.6], count:8, weapons:0, budget:90},
    {role:'grazer', diet:'herb', size:[0.75,0.95], count:6, weapons:2, budget:140},
    {role:'grazer', diet:'herb', size:[1.2,1.5], count:3, weapons:3, budget:190},
    {role:'hunter', diet:'carn', size:[1.0,1.3], count:4, weapons:3, budget:180},
  ];
  return defs.map(d => { const data = randomCreature({diet:d.diet, weapons:d.weapons, budget:d.budget, legs:true}); return Object.assign({data, st:statsOf(data.parts)}, d); });
}
export function buildLand(){
  clearLand();
  // terrain with vertex colors
  const geo = new THREE.PlaneGeometry(320,320,150,150); geo.rotateX(-PI/2);
  const pos = geo.attributes.position, cols = [], c = new THREE.Color();
  for(let i=0;i<pos.count;i++){
    const x = pos.getX(i), z = pos.getZ(i), h = landH(x,z); pos.setY(i, h);
    if(h < WATER_Y + 0.5) c.setHex(0xd7c48c); else if(h > 3.6) c.setHex(0x8a8f7c); else c.setHSL(0.26 + Math.sin(x*0.2)*0.015, 0.42, 0.28 + h*0.02);
    cols.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(cols,3)); geo.computeVertexNormals();
  landWorld.add(mesh(geo, new THREE.MeshLambertMaterial({vertexColors:true})));
  const water = mesh(new THREE.PlaneGeometry(320,320), new THREE.MeshStandardMaterial({color:0x3a8fc0, transparent:true, opacity:0.7, roughness:0.15}));
  water.rotation.x = -PI/2; water.position.y = WATER_Y; landWorld.add(water);
  // trees with fruit underneath
  const trunkM = new THREE.MeshStandardMaterial({color:0x6e4b2e, roughness:0.9}), tg = new THREE.CylinderGeometry(0.28,0.42,3.2,8);
  for(let i=0;i<80;i++){
    const p = landPoint(10, LBOUND-8), h = landH(p.x,p.z);
    const tr = mesh(tg, trunkM); tr.position.set(p.x, h+1.6, p.z); landWorld.add(tr);
    const leaf = mesh(new THREE.IcosahedronGeometry(rand(1.8,2.6),1), new THREE.MeshStandardMaterial({color:new THREE.Color().setHSL(rand(0.22,0.33),0.5,rand(0.28,0.38)), flatShading:true, roughness:0.8}));
    leaf.position.set(p.x, h+4.1, p.z); landWorld.add(leaf);
    for(let k=0;k<3;k++){ const a = rand(0,2*PI), d = rand(1.3,2.6), fp = new V(p.x+Math.cos(a)*d, 0, p.z+Math.sin(a)*d); fp.y = groundAt(fp.x,fp.z) + 0.22;
      const m = mesh(fruitGeo, fruitMat); m.position.copy(fp); landWorld.add(m); LD.food.push({m, pos:fp, type:'plant', alive:true, t:0}); }
  }
  const rockM = new THREE.MeshStandardMaterial({color:0x7d8079, flatShading:true, roughness:0.9});
  for(let i=0;i<45;i++){ const p = landPoint(8, LBOUND), r = mesh(new THREE.DodecahedronGeometry(rand(0.4,1.4),0), rockM); r.position.set(p.x, landH(p.x,p.z), p.z); r.rotation.set(rand(0,3),rand(0,3),0); landWorld.add(r); }
  // creatures
  if(!landSpecies) landSpecies = makeLandSpecies();
  for(const sp of landSpecies){ const home = landPoint(25, LBOUND-25); for(let i=0;i<sp.count;i++) LD.npcs.push(spawnLandNpc(sp, {home})); }
  // player
  bodyMesh.geometry.computeBoundingSphere(); LD.rP = bodyMesh.geometry.boundingSphere.radius*0.85;
  LD.spawn = landPoint(0, 12); LD.pos.copy(LD.spawn); LD.vel.set(0,0,0); LD.vy = 0; LD.yaw = 0; LD.turn = 0;
  cre.position.set(LD.pos.x, groundAt(LD.pos.x,LD.pos.z) + 2, LD.pos.z); cre.rotation.set(0,0,0);
  LD.walker = makeWalker(cre); LD.H = LD.walker.H; LD.y = groundAt(LD.pos.x, LD.pos.z) + LD.H;
  W.hp = 100; W.hurtT = 9; W.earned = 0; W.atkCd = 0; $('swimDna').textContent = 0;
}
export function spawnLandNpc(sp, n){
  if(n.root){ landWorld.remove(n.root); n.root.traverse((x: any) => { if(x.geometry) x.geometry.dispose(); if(x.material) x.material.dispose(); }); }
  if(n.walker) for(const l of [...n.walker.legs, ...n.walker.arms]) for(const k in l.m){ landWorld.remove(l.m[k]); }
  const root = buildCreatureMesh(sp.data), sc = rand(sp.size[0], sp.size[1]);
  root.scale.setScalar(sc); landWorld.add(root);
  const home = n.home || landPoint(25, LBOUND-25), p = home.clone().add(new V(rand(-8,8),0,rand(-8,8)));
  root.position.set(p.x, groundAt(p.x,p.z) + 2, p.z);
  const walker = makeWalker(root);
  const maxHp = 30*sc*sc + sp.st.atk*5;
  Object.assign(n, {sp, root, walker, sc, home, pos:p, vel:new V(), yaw:rand(0,2*PI), r:root.userData.radius*sc, hp:maxHp, maxHp, cd:0, wt:0, wdir:new V(), flash:0, dead:false, respawn:0,
    speed:(2.6 + sp.st.walk*0.75)*(sp.role==='hunter'?1.25:1), c:{t:0, ph:rand(0,10), turn:0, dt:0, swim:0, look:new V()}});
  return n;
}
export function clearLand(){
  for(const o of landWorld.children.slice() as any[]){ landWorld.remove(o); }
  LD.food = []; LD.npcs = [];
  // bring back the editor pose of the player's legs
  partsGroup.traverse((o: any) => { if(o.userData.isLeg || o.userData.isArm) o.visible = true; });
  LD.walker = null;
}
export function startLand(){
  if(game.swimming) stopSwim();
  if(!C.parts.some(p => p.type==='leg')) toast('No legs yet: your creature will crawl. Add legs in the editor!');
  game.swimming = true; game.mode = 'land'; setPlacing(null); game.selected = null; game.selBone = null; renderSel(); marker.visible = false; hideTip();
  for(const id of ['top','left','right','hint']) $(id).classList.add('hidden');
  $('swimUI').classList.remove('hidden');
  $('playHint').textContent = 'W walks where the camera looks · Shift sprint · S back · A/D sidestep · Space jump · drag to look · scroll to zoom';
  dish.visible = false; pool.visible = false; spineViz.visible = false;
  (scene.background as THREE.Color).set(0x9cc9e6); scene.fog = new THREE.Fog(0x9cc9e6, 45, 170);
  controls.enabled = false; cre.rotation.order = 'YXZ'; if(document.activeElement) (document.activeElement as HTMLElement).blur();
  tp.yaw = 0; tp.pitch = 0.38; tp.dist = 8; tp.idle = 0;
  clearEdLegs(); game.edDirty = true;
  buildLand();
  camera.position.copy(landCamTarget());
}
export function landCamTarget(){
  const cp = Math.cos(tp.pitch)*tp.dist, t = new V(LD.pos.x, LD.y + 0.6, LD.pos.z);
  const c = new V(t.x - Math.sin(tp.yaw)*cp, t.y + Math.sin(tp.pitch)*tp.dist, t.z - Math.cos(tp.yaw)*cp);
  c.y = Math.max(c.y, groundAt(c.x, c.z) + 0.8);
  return c;
}
export function updateLand(dt){
  const {s} = calcStats(), mst = statsOf(C.parts), w = LD.walker, hasLegs = w.legs.length > 0;
  let maxSp = hasLegs ? 4 + s.Walk*0.9 + s.Agility*0.25 : 1.4;
  if(keys.shift && hasLegs) maxSp *= 1.6; // sprint
  const ground = groundAt(LD.pos.x, LD.pos.z);
  if(landH(LD.pos.x, LD.pos.z) < WATER_Y) maxSp *= 0.55;
  // movement relative to the camera (horizontal)
  const f = (keys.w||keys.arrowup?1:0) - (keys.s||keys.arrowdown?1:0), r = (keys.d||keys.arrowright?1:0) - (keys.a||keys.arrowleft?1:0);
  const cf = new V(Math.sin(tp.yaw),0,Math.cos(tp.yaw)), cr = new V(-Math.cos(tp.yaw),0,Math.sin(tp.yaw));
  const mv = cf.multiplyScalar(f).addScaledVector(cr, r), want = mv.lengthSq() > 1e-4;
  if(want){
    mv.normalize();
    const step = clamp(angTo(LD.yaw, Math.atan2(mv.x, mv.z)), -(3 + s.Agility*0.3)*dt, (3 + s.Agility*0.3)*dt);
    LD.yaw += step; LD.turn += (step/Math.max(dt,1e-3) - LD.turn)*(1 - Math.exp(-6*dt));
  } else LD.turn *= Math.exp(-6*dt);
  LD.vel.lerp(mv.multiplyScalar(want ? maxSp : 0), 1 - Math.exp(-6*dt));
  LD.pos.addScaledVector(LD.vel, dt);
  LD.pos.x = clamp(LD.pos.x, -LBOUND, LBOUND); LD.pos.z = clamp(LD.pos.z, -LBOUND, LBOUND);
  // jump + gravity
  const g2 = groundAt(LD.pos.x, LD.pos.z) + LD.H;
  if(keys[' '] && LD.grounded){ LD.vy = 6.5; LD.grounded = false; SFX.jump(); }
  const glide = statsOf(C.parts).glide;
  LD.vy -= 20*dt;
  if(glide && !LD.grounded && keys[' '] && LD.vy < -1.5){ LD.vy = Math.max(LD.vy, -1.5 - 1/glide); LD.gliding = true; } else LD.gliding = false;
  LD.y += LD.vy*dt;
  if(LD.y <= g2){ LD.y = g2; LD.vy = 0; LD.grounded = true; } else if(LD.y > g2 + 0.05) LD.grounded = false;
  // body follows the slope and bobs with the steps
  const fx = Math.sin(LD.yaw), fz = Math.cos(LD.yaw), slope = groundAt(LD.pos.x + fx, LD.pos.z + fz) - groundAt(LD.pos.x - fx, LD.pos.z - fz);
  const sp = Math.min(1, Math.hypot(LD.vel.x, LD.vel.z)/maxSp);
  cre.position.set(LD.pos.x, LD.y, LD.pos.z);
  cre.rotation.set(-Math.atan2(slope, 2)*0.7, LD.yaw, -LD.turn*0.04);
  const lift = updateWalker(w, LD.vel, dt, !LD.grounded, true);
  cre.position.y += hasLegs ? lift*0.03*sp - 0.02 : Math.sin(game.time*6)*0.03*sp;
  // camera
  tp.idle += dt;
  if(!tp.drag && tp.idle > 0.8 && sp > 0.2 && f >= 0) tp.yaw += angTo(tp.yaw, LD.yaw)*(1 - Math.exp(-1.4*dt*sp));
  camera.position.lerp(landCamTarget(), 1 - Math.exp(-6*dt));
  camera.lookAt(LD.pos.x + fx*0.8*sp, LD.y + 0.4, LD.pos.z + fz*0.8*sp);
  updateLandLife(dt, mst, s);
  return sp;
}
export function updateLandLife(dt, mst, s){
  const P = LD.pos, rP = LD.rP;
  W.warnT -= dt; W.atkCd = (W.atkCd||0) - dt;
  for(const f of LD.food){
    if(!f.alive){ f.t -= dt; if(f.t <= 0 && f.type==='plant'){ f.alive = true; f.m.visible = true; } continue; }
    if(f.type==='meat'){ f.t -= dt; if(f.t < -60){ f.alive = false; f.m.visible = false; continue; } }
    if(Math.hypot(f.pos.x-P.x, f.pos.z-P.z) < rP + 0.4 && Math.abs(f.pos.y - LD.y) < LD.H + 1.2){
      const ok = f.type==='plant' ? mst.herb : mst.carn;
      if(!ok){ if(W.warnT <= 0){ toast(f.type==='plant' ? 'You need a filter mouth to eat fruit' : 'You need a jaw, proboscis or sucker to eat meat'); W.warnT = 4; SFX.nope(); } continue; }
      f.alive = false; f.m.visible = false; f.t = 25;
      earn(f.type==='plant' ? 4 : 6); W.hp = Math.min(100, W.hp + 8);
      if(f.type==='plant') SFX.eatPlant(); else SFX.eatMeat();
    }
  }
  LD.food = LD.food.filter(f => f.alive || f.type==='plant' || (landWorld.remove(f.m), false));
  for(const n of LD.npcs){
    if(n.dead){ n.respawn -= dt; if(n.respawn <= 0) spawnLandNpc(n.sp, n); continue; }
    n.cd -= dt; n.wt -= dt;
    const toP = new V(P.x - n.pos.x, 0, P.z - n.pos.z), d = toP.length();
    let dir = null, spd = n.speed;
    if(n.sp.role==='hunter' && d < 16 && n.r > rP*0.75) dir = toP.normalize();
    else if(n.sp.role==='grazer' && d < 10 && mst.carn && rP > n.r*0.9){ dir = toP.normalize().negate(); spd *= 1.15; }
    else if(n.sp.role==='grazer'){
      let best = null, bd = 12;
      for(const f of LD.food) if(f.alive && f.type==='plant'){ const fd = Math.hypot(f.pos.x-n.pos.x, f.pos.z-n.pos.z); if(fd < bd){ bd = fd; best = f; } }
      if(best){ dir = new V(best.pos.x-n.pos.x, 0, best.pos.z-n.pos.z).normalize(); spd *= 0.55; if(bd < n.r + 0.3){ best.alive = false; best.m.visible = false; best.t = 25; } }
    }
    if(!dir){
      if(n.wt <= 0){ const home = n.home.clone().sub(n.pos); home.y = 0;
        n.wdir = home.length() > 20 ? home.normalize() : (Math.random() < 0.35 ? new V() : new V(rand(-1,1),0,rand(-1,1)).normalize()); n.wt = rand(2,5); }
      dir = n.wdir; spd *= 0.4;
    }
    n.vel.lerp(dir.clone().multiplyScalar(spd), 1 - Math.exp(-4*dt));
    n.pos.addScaledVector(n.vel, dt); n.pos.x = clamp(n.pos.x,-LBOUND,LBOUND); n.pos.z = clamp(n.pos.z,-LBOUND,LBOUND);
    const v = Math.hypot(n.vel.x, n.vel.z);
    if(v > 0.15) n.yaw += angTo(n.yaw, Math.atan2(n.vel.x, n.vel.z))*(1 - Math.exp(-6*dt));
    // contact with the player
    const rr = rP + n.r;
    if(d < rr){
      const push = new V(n.pos.x-P.x, 0, n.pos.z-P.z); if(push.lengthSq() < 1e-6) push.set(1,0,0); push.normalize();
      const ov = rr - d; n.pos.addScaledVector(push, ov*0.6); P.addScaledVector(push, -ov*0.4);
      if(mst.carn && n.r < rP*0.45){ landKill(n, true); continue; }
      if(mst.drain){ const dr = 9*mst.drain*(rP/n.r)*dt; n.hp -= dr; W.hp = Math.min(100, W.hp + dr*0.7); n.flash = 0.1;
        W.slurpT = (W.slurpT||0) - dt; if(W.slurpT <= 0){ SFX.slurp(); W.slurpT = 0.45; } if(n.hp <= 0){ landKill(n, false); continue; } }
      if(W.atkCd <= 0){ const dmg = (s.Attack*5 + (mst.carn?6:0))*(rP/n.r); if(dmg > 0){ strikeAt(LD.walker, new V(n.pos.x, groundAt(n.pos.x,n.pos.z) + n.walker.H, n.pos.z)); n.hp -= dmg; n.flash = 0.2; W.atkCd = 0.6; if(n.hp <= 0){ landKill(n, false); continue; } SFX.hit(); } }
      if(n.cd <= 0){ const dmg = n.sp.role==='hunter' ? (6 + n.sp.st.atk*3)*(n.r/rP) : n.sp.st.atk*1.5; if(dmg > 0){ strikeAt(n.walker, new V(P.x, LD.y, P.z)); hurt(dmg); n.cd = 1; } }
    }
    const gy = groundAt(n.pos.x, n.pos.z) + n.walker.H;
    n.root.position.set(n.pos.x, gy, n.pos.z); n.root.rotation.set(0, n.yaw, 0);
    const lift = updateWalker(n.walker, n.vel, dt, false, false);
    n.root.position.y += lift*0.03 - 0.02;
    const c = n.c; c.t = game.time; c.dt = dt; c.land = true; c.air = false; c.swim = Math.min(1, v/n.speed); c.ph += dt*(1 + c.swim*1.3); c.look.set(P.x, LD.y, P.z);
    n.root.traverse((o: any) => { if(o.userData.anim) o.userData.anim(c); });
    n.flash -= dt; const on = n.flash > 0;
    for(const m of n.root.userData.mats) if(m.emissive && !m.userData.glow) m.emissive.setHex(on ? 0x8a1010 : 0x000000);
  }
  W.hurtT += dt; if(W.hurtT > 3) W.hp = Math.min(100, W.hp + 4*dt);
  if(W.hp <= 0){
    const lost = Math.min(W.earned, 15); W.earned -= lost; C.earned = Math.max(0, (C.earned||0) - lost); $('swimDna').textContent = W.earned; persist();
    W.hp = 100; LD.pos.copy(LD.spawn); LD.vel.set(0,0,0); LD.y = groundAt(LD.pos.x, LD.pos.z) + LD.H + 1; SFX.death();
    toast(lost ? `You were eaten! Lost ${lost} DNA` : 'You were eaten!');
  }
  $('swimHp').style.width = Math.max(0, W.hp) + '%';
}
export function landKill(n, engulfed){
  n.dead = true; n.respawn = 25; n.root.visible = false;
  for(const l of [...n.walker.legs, ...n.walker.arms]) for(const k in l.m) l.m[k].visible = false;
  if(engulfed){ SFX.gulp(); earn(8); }
  else {
    SFX.kill(); earn(5);
    for(let i=0;i<ri(2,3);i++){ const p = n.pos.clone().add(new V(rand(-0.9,0.9),0,rand(-0.9,0.9))); p.y = groundAt(p.x,p.z) + 0.2;
      const m = mesh(meatGeo, meatMat); m.position.copy(p); landWorld.add(m); LD.food.push({m, pos:p, type:'meat', alive:true, t:0}); }
  }
}
