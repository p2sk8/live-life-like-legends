import * as THREE from 'three';
import { buildCreatureMesh } from './assembly';
import { SFX } from './audio';
import { bodyMesh } from './body';
import { C, calcStats, persist, randomCreature, statsOf } from './creature';
import { clearEdLegs, marker, renderSel, setPlacing, spineViz } from './editor';
import { clearLand, startLand } from './land';
import { mesh } from './parts';
import { camera, controls, cre, cv, dish, pool, scene } from './scene';
import { ctx, game } from './state';
import { renderStats, toast } from './ui';
import { $, PI, V, clamp, rand, ri } from './util';

// ---------- swim test ----------
export const sw = {pos:new V(), vel:new V(), yaw:0, look:new V(), turn:0, vy:0, pitch:0};
export const keys: any = {};
// third-person camera: orbits behind the cell, drag to look around, scroll to zoom
export const tp = {yaw:0, pitch:0.32, dist:6.5, drag:null, idle:0};
export function startSwim(){
  clearEdLegs(); game.edDirty = true;
  game.swimming = true; game.mode = 'swim'; $('playHint').textContent = 'W swims where the camera looks · S back · A/D steer · drag to aim · scroll to zoom'; setPlacing(null); game.selected = null; renderSel(); marker.visible = false;
  for(const id of ['top','left','right','hint']) $(id).classList.add('hidden');
  $('swimUI').classList.remove('hidden');
  dish.visible = false; pool.visible = true; spineViz.visible = false; game.selBone = null; scene.fog = new THREE.Fog(0x05304a, 18, 70); (scene.background as THREE.Color).set(0x05304a);
  controls.enabled = false; sw.pos.set(0,0,0); sw.vel.set(0,0,0); sw.yaw = 0; sw.turn = 0; sw.vy = 0; sw.pitch = 0;
  cre.rotation.order = 'YXZ'; if(document.activeElement) (document.activeElement as HTMLElement).blur();
  tp.yaw = 0; tp.pitch = 0.32; tp.idle = 0;
  camera.position.copy(tpCamTarget()); camera.lookAt(0,0.3,0);
  buildWorld(); SFX.ambStart();
}
export function tpCamTarget(){
  const cp = Math.cos(tp.pitch)*tp.dist;
  return new V(sw.pos.x - Math.sin(tp.yaw)*cp, sw.pos.y + Math.sin(tp.pitch)*tp.dist + 0.6, sw.pos.z - Math.cos(tp.yaw)*cp);
}
export function stopSwim(){
  const wasLand = game.mode === 'land';
  game.swimming = false; game.mode = null;
  if(wasLand) clearLand();
  for(const id of ['top','left','right','hint']) $(id).classList.remove('hidden');
  $('swimUI').classList.add('hidden');
  dish.visible = true; pool.visible = false; spineViz.visible = $('showBones').checked; renderSel(); scene.fog = null; (scene.background as THREE.Color).set(0x121418);
  cre.position.set(0,0,0); cre.rotation.set(0,0,0); cre.rotation.order = 'XYZ';
  camera.position.set(4.2,3.2,5.2); controls.target.set(0,0,0); controls.enabled = true;
  (scene.background as THREE.Color).set(0x121418);
  clearWorld(); renderStats(); SFX.ambStop();
}
export function updateSwim(dt){
  const {s} = calcStats(), maxSp = 1.5 + s.Speed*0.55, turn = 1.6 + s.Speed*0.12 + s.Agility*0.35;
  // input follows the camera in 3D: W swims where the camera looks (up, down or level), S back, A/D strafe-steer
  const f = (keys.w||keys.arrowup?1:0) - (keys.s||keys.arrowdown?1:0), r = (keys.d||keys.arrowright?1:0) - (keys.a||keys.arrowleft?1:0);
  // the default slightly-from-above view counts as level, so W doesn't slowly sink
  const aim = tp.pitch - 0.32, cp = Math.cos(aim);
  const cf = new V(Math.sin(tp.yaw)*cp, -Math.sin(aim), Math.cos(tp.yaw)*cp), cr = new V(-Math.cos(tp.yaw),0,Math.sin(tp.yaw));
  const mv = cf.multiplyScalar(f).addScaledVector(cr, r);
  const want = mv.lengthSq() > 1e-4;
  if(want){
    mv.normalize();
    if(Math.hypot(mv.x, mv.z) > 0.05){
      const target = Math.atan2(mv.x, mv.z);
      const d = ((target - sw.yaw + PI) % (2*PI) + 2*PI) % (2*PI) - PI;
      const step = clamp(d, -turn*dt, turn*dt);
      sw.yaw += step; sw.turn += (step/Math.max(dt,1e-3) - sw.turn)*(1 - Math.exp(-6*dt));
    }
    const tPitch = clamp(Math.asin(clamp(-mv.y,-1,1)), -1.3, 1.3);
    sw.pitch += clamp(tPitch - sw.pitch, -turn*dt, turn*dt);
  } else { sw.turn *= Math.exp(-6*dt); sw.pitch *= Math.exp(-1.5*dt); }
  const c = Math.cos(sw.pitch);
  const fwd = new V(Math.sin(sw.yaw)*c, -Math.sin(sw.pitch), Math.cos(sw.yaw)*c);
  sw.vel.lerp(fwd.clone().multiplyScalar(want ? maxSp : 0), 1 - Math.exp(-2.5*dt));
  sw.pos.addScaledVector(sw.vel, dt);
  if(sw.pos.y < -4 || sw.pos.y > 8){ sw.pos.y = clamp(sw.pos.y,-4,8); sw.vel.y = 0; }
  const hz = Math.hypot(sw.pos.x, sw.pos.z); if(hz > 80){ sw.pos.x *= 80/hz; sw.pos.z *= 80/hz; }
  const sp = Math.min(1, sw.vel.length()/maxSp);
  cre.position.copy(sw.pos);
  // body counter-sways in time with the tail beat, and banks into turns
  cre.rotation.set(sw.pitch, sw.yaw - Math.sin(ctx.ph*7 + 0.6)*0.035*sp, Math.sin(ctx.ph*3.5)*0.04*sp - sw.turn*0.06);
  // camera drifts back behind the cell while swimming forward and not being dragged
  tp.idle += dt;
  if(!tp.drag && tp.idle > 0.8 && sp > 0.2 && f >= 0){
    const d2 = ((sw.yaw - tp.yaw + PI) % (2*PI) + 2*PI) % (2*PI) - PI;
    tp.yaw += d2*(1 - Math.exp(-1.6*dt*sp));
  }
  camera.position.lerp(tpCamTarget(), 1 - Math.exp(-6*dt));
  const look = sw.pos.clone().addScaledVector(fwd, 0.8*sp); look.y += 0.3;
  camera.lookAt(look);
  return sp;
}

// ---------- swim world: food and other species ----------
export const world = new THREE.Group(); scene.add(world);
export const W: any = {food:[], npcs:[], hp:100, hurtT:0, earned:0, rP:1, warnT:0};
export const plantGeo = new THREE.IcosahedronGeometry(0.22,0), meatGeo = new THREE.DodecahedronGeometry(0.24,0);
export const plantMat = new THREE.MeshStandardMaterial({color:0x7ee05a, emissive:0x1f5a10, roughness:0.5, flatShading:true});
export const meatMat = new THREE.MeshStandardMaterial({color:0xd04a3a, emissive:0x3a0c06, roughness:0.5, flatShading:true});
export function randWorldPos(minD=0){
  for(;;){ const a = rand(0,2*PI), d = rand(minD,58), p = new V(Math.cos(a)*d, rand(-3.5,7), Math.sin(a)*d); if(p.distanceTo(sw.pos) > minD) return p; }
}
export function spawnFood(type, at?){
  const m = mesh(type==='plant' ? plantGeo : meatGeo, type==='plant' ? plantMat : meatMat);
  const p = at ? at.clone().add(new V(rand(-0.8,0.8),rand(-0.5,0.5),rand(-0.8,0.8))) : randWorldPos(6);
  m.position.copy(p); m.rotation.set(rand(0,6),rand(0,6),0); world.add(m);
  W.food.push({m, type, pos:p, ph:rand(0,6)});
}
export function removeFood(f){ world.remove(f.m); W.food.splice(W.food.indexOf(f),1); }
export let speciesList = null;
export function makeSpecies(){
  const defs = [
    {role:'grazer', diet:'herb', size:[0.35,0.5], count:8, weapons:0, budget:60},
    {role:'grazer', diet:'herb', size:[0.6,0.85], count:6, weapons:2, budget:110},
    {role:'grazer', diet:'herb', size:[0.95,1.15], count:4, weapons:3, budget:150},
    {role:'hunter', diet:'carn', size:[1.15,1.45], count:3, weapons:3, budget:160},
  ];
  return defs.map(d => { const data = randomCreature({diet:d.diet, weapons:d.weapons, budget:d.budget}); return Object.assign({data, st:statsOf(data.parts)}, d); });
}
export function spawnNpc(sp, n){
  const root = buildCreatureMesh(sp.data), sc = rand(sp.size[0], sp.size[1]);
  root.scale.setScalar(sc); world.add(root);
  const r = root.userData.radius*sc, maxHp = 25*sc*sc + sp.st.atk*4;
  const pos = randWorldPos(14);
  Object.assign(n, {sp, root, r, sc, pos, vel:new V(), yaw:rand(0,2*PI), pitch:0, hp:maxHp, maxHp, cd:0, wt:0, wdir:new V(1,0,0), flash:0, dead:false, respawn:0,
    speed:1.1 + sp.st.spd*0.4 + (sp.role==='hunter'?0.5:0), c:{t:0, ph:rand(0,10), turn:0, dt:0, swim:0, look:new V()}});
  root.position.copy(pos);
  return n;
}
export function buildWorld(){
  clearWorld();
  if(!speciesList) speciesList = makeSpecies();
  for(let i=0;i<70;i++) spawnFood('plant');
  for(let i=0;i<20;i++) spawnFood('meat');
  for(const sp of speciesList) for(let i=0;i<sp.count;i++) W.npcs.push(spawnNpc(sp, {}));
  bodyMesh.geometry.computeBoundingSphere();
  W.rP = bodyMesh.geometry.boundingSphere.radius*0.85;
  W.hp = 100; W.hurtT = 9; W.earned = 0; $('swimDna').textContent = 0;
}
export function clearWorld(){
  for(const o of world.children.slice() as any[]){ world.remove(o); if(o.isGroup) o.traverse((x: any) => { if(x.geometry) x.geometry.dispose(); if(x.material) x.material.dispose(); }); }
  W.food = []; W.npcs = [];
}
export function earn(n){ W.earned += n; C.earned = (C.earned||0) + n; $('swimDna').textContent = W.earned; persist(); }
export function hurt(dmg){ SFX.hurt(); W.hp -= dmg; W.hurtT = 0; const h = $('hurt'); h.style.opacity = 1; setTimeout(() => h.style.opacity = 0, 150); }
export const ups = new V();
export function steer(n, dir, spd, dt){
  n.vel.lerp(dir.clone().multiplyScalar(spd), 1 - Math.exp(-2*dt));
  n.pos.addScaledVector(n.vel, dt);
  n.pos.y = clamp(n.pos.y, -3.8, 7.5);
  const hz = Math.hypot(n.pos.x, n.pos.z); if(hz > 75){ n.pos.x *= 75/hz; n.pos.z *= 75/hz; }
  const v = n.vel.length();
  if(v > 0.15){
    const ty = Math.atan2(n.vel.x, n.vel.z), d = ((ty - n.yaw + PI) % (2*PI) + 2*PI) % (2*PI) - PI;
    n.yaw += d*(1 - Math.exp(-4*dt));
    n.pitch += (-Math.asin(clamp(n.vel.y/v,-1,1))*0.8 - n.pitch)*(1 - Math.exp(-4*dt));
  }
  return v;
}
export function updateWorld(dt){
  const P = sw.pos, rP = W.rP, me = calcStats(), mst = statsOf(C.parts);
  W.warnT -= dt;
  // food
  for(const f of W.food.slice()){
    f.m.position.y = f.pos.y + Math.sin(game.time*1.3 + f.ph)*0.15; f.m.rotation.y += dt*0.6;
    if(f.pos.distanceTo(P) < rP + 0.35){
      const ok = f.type==='plant' ? mst.herb : mst.carn;
      if(!ok){ if(W.warnT <= 0){ toast(f.type==='plant' ? 'You need a filter mouth to eat plants' : 'You need a jaw or proboscis to eat meat'); W.warnT = 4; SFX.nope(); } continue; }
      removeFood(f); earn(f.type==='plant' ? 3 : 5); if(f.type==='plant') SFX.eatPlant(); else SFX.eatMeat(); W.hp = Math.min(100, W.hp + 6);
      if(f.type==='plant' || W.food.filter(x => x.type==='meat').length < 20) spawnFood(f.type);
    }
  }
  // other species
  for(const n of W.npcs){
    if(n.dead){ n.respawn -= dt; if(n.respawn <= 0){ clearNpc(n); spawnNpc(n.sp, n); } continue; }
    n.cd -= dt; n.wt -= dt;
    const toP = P.clone().sub(n.pos), d = toP.length();
    let dir = null, spd = n.speed;
    if(n.sp.role==='hunter' && d < 14 && n.r > rP*0.8) dir = toP.normalize();
    else if(n.sp.role==='grazer' && d < 9 && mst.carn && rP > n.r*0.9){ dir = toP.normalize().negate(); spd *= 1.1; }
    else if(n.sp.role==='grazer'){
      let best = null, bd = 10;
      for(const f of W.food) if(f.type==='plant'){ const fd = f.pos.distanceTo(n.pos); if(fd < bd){ bd = fd; best = f; } }
      if(best){ dir = best.pos.clone().sub(n.pos).normalize(); spd *= 0.6; if(bd < n.r + 0.3){ removeFood(best); spawnFood('plant'); } }
    }
    if(!dir){
      if(n.wt <= 0 || Math.hypot(n.pos.x,n.pos.z) > 70){
        n.wdir.set(rand(-1,1), rand(-0.3,0.3), rand(-1,1)).normalize();
        if(Math.hypot(n.pos.x,n.pos.z) > 70) n.wdir.set(-n.pos.x, 0, -n.pos.z).normalize();
        n.wt = rand(3,6);
      }
      dir = n.wdir; spd *= 0.4;
    }
    const v = steer(n, dir, spd, dt);
    n.root.position.copy(n.pos);
    n.root.rotation.set(n.pitch, n.yaw + Math.sin(n.c.ph*7)*0.03, 0);
    // contact with the player
    const rr = rP + n.r;
    if(d < rr){
      const push = n.pos.clone().sub(P); if(push.lengthSq() < 1e-6) push.set(1,0,0); push.normalize();
      const ov = rr - d; n.pos.addScaledVector(push, ov*0.6); sw.pos.addScaledVector(push, -ov*0.4);
      if(mst.carn && n.r < rP*0.5){ killNpc(n, true); continue; }
      // sucker: latch on and drain health while touching
      if(mst.drain){
        const dr = 9*mst.drain*(rP/n.r)*dt; n.hp -= dr; W.hp = Math.min(100, W.hp + dr*0.7); n.flash = 0.1;
        W.slurpT = (W.slurpT||0) - dt; if(W.slurpT <= 0){ SFX.slurp(); W.slurpT = 0.45; }
        if(n.hp <= 0){ killNpc(n, false); continue; }
      }
      if(W.atkCd <= 0){
        const dmg = (me.s.Attack*5 + (mst.carn?6:0)) * (rP/n.r);
        if(dmg > 0){ n.hp -= dmg; n.flash = 0.2; W.atkCd = 0.6; if(n.hp <= 0){ killNpc(n, false); continue; } SFX.hit(); }
      }
      if(n.cd <= 0){
        let dmg = n.sp.role==='hunter' ? (6 + n.sp.st.atk*3)*(n.r/rP) : n.sp.st.atk*1.5;
        if(dmg > 0){ hurt(dmg); n.cd = 1; }
      }
    }
    // procedural animation driven by the cell's own motion; eyes watch the player
    const c = n.c; c.t = game.time; c.dt = dt; c.swim = Math.min(1, v/n.speed); c.ph += dt*(1 + c.swim*1.3); c.look.copy(P);
    n.root.traverse((o: any) => { if(o.userData.anim) o.userData.anim(c); });
    n.flash -= dt; const on = n.flash > 0;
    for(const m of n.root.userData.mats) if(m.emissive && !m.userData.glow) m.emissive.setHex(on ? 0x8a1010 : 0x000000);
  }
  W.atkCd = (W.atkCd||0) - dt;
  // health
  W.hurtT += dt; if(W.hurtT > 3) W.hp = Math.min(100, W.hp + 4*dt);
  if(W.hp <= 0){
    const lost = Math.min(W.earned, 15); W.earned -= lost; C.earned = Math.max(0, (C.earned||0) - lost); $('swimDna').textContent = W.earned; persist();
    W.hp = 100; sw.pos.set(0,0,0); sw.vel.set(0,0,0); SFX.death(); toast(lost ? `You were eaten! Lost ${lost} DNA` : 'You were eaten!');
  }
  $('swimHp').style.width = Math.max(0,W.hp) + '%';
}
export function killNpc(n, engulfed){
  if(engulfed) SFX.gulp(); else SFX.kill();
  n.dead = true; n.respawn = 20; n.root.visible = false;
  if(engulfed) earn(8);
  else { earn(4); for(let i=0;i<ri(2,3);i++) spawnFood('meat', n.pos); }
}
export function clearNpc(n){ world.remove(n.root); n.root.traverse((x: any) => { if(x.geometry) x.geometry.dispose(); if(x.material) x.material.dispose(); }); }

export function initPlay(){
addEventListener('keydown', (e: any) => { keys[e.key.toLowerCase()] = true; if(game.swimming && (e.key.startsWith('Arrow') || e.key===' ')) e.preventDefault(); });
addEventListener('keyup', (e: any) => { if(e.key==='Shift') keys.shift = false; });
addEventListener('blur', () => { for(const k in keys) keys[k] = false; });
addEventListener('keyup', (e: any) => { keys[e.key.toLowerCase()] = false; });
cv.addEventListener('pointerdown', (e: any) => { if(game.swimming){ tp.drag = {x:e.clientX, y:e.clientY}; cv.setPointerCapture(e.pointerId); } });
addEventListener('pointermove', (e: any) => {
  if(!game.swimming || !tp.drag) return;
  tp.yaw -= (e.clientX - tp.drag.x)*0.006; tp.pitch = clamp(tp.pitch + (e.clientY - tp.drag.y)*0.004, -1.2, 1.25);
  tp.drag.x = e.clientX; tp.drag.y = e.clientY; tp.idle = 0;
});
addEventListener('pointerup', () => { tp.drag = null; });
cv.addEventListener('wheel', (e: any) => { if(!game.swimming) return; e.preventDefault(); tp.dist = clamp(tp.dist*(e.deltaY>0?1.1:1/1.1), 3, 16); }, {passive:false});
$('swimBtn').onclick = startSwim;
$('landBtn').onclick = () => startLand();
}
