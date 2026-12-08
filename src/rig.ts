// Two-bone IK walker for legs and arms (used on land and in the editor).
import * as THREE from 'three';
import { SFX } from './audio';
import { STAND_H, groundAt, landWorld, unitCyl, unitSph } from './land';
import { BONE, makeHand, mesh } from './parts';
import { PI, UP, V, clamp } from './util';

// ---- two-bone IK: hip H, foot target F, segment lengths a, b; the knee bends toward `pole`
export function solveIK(H, F, a, b, pole){
  const d = F.clone().sub(H); let len = d.length(); const dir = len > 1e-5 ? d.divideScalar(len) : new V(0,-1,0);
  len = clamp(len, Math.abs(a-b) + 1e-3, a + b - 1e-3);
  const cosA = clamp((a*a + len*len - b*b)/(2*a*len), -1, 1), sinA = Math.sqrt(1 - cosA*cosA);
  const p = pole.clone().addScaledVector(dir, -pole.dot(dir)); if(p.lengthSq() < 1e-6) p.set(0,1,0); p.normalize();
  return {K: H.clone().addScaledVector(dir, a*cosA).addScaledVector(p, a*sinA), F: H.clone().addScaledVector(dir, len)};
}
export function placeSeg(m, A, B, r){ const d = B.clone().sub(A), l = d.length(); m.position.copy(A).addScaledVector(d, 0.5); m.scale.set(r, l, r); if(l > 1e-5) m.quaternion.setFromUnitVectors(UP, d.multiplyScalar(1/l)); }

// ---- walker: finds the leg parts on a creature, hides their editor pose and drives live legs
export function makeWalker(root, opt: any = {}){
  const parent = opt.parent || landWorld, ground = opt.ground || groundAt;
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert(), rs = root.scale.x;
  const legs = [];
  const arms = [];
  root.traverse((o: any) => {
    if(o.userData.partId === -1) return; // placement ghosts
    if(o.userData.isLeg && !o.userData.deco && !(opt.skipId != null && o.userData.partId === opt.skipId)) legs.push(o);
    if(o.userData.isArm && !opt.legsOnly) arms.push(o);
  });
  const w = {root, legs:[], arms:[], H:0.6, phase:0, strike:null, ground};
  const tag = (m, g) => { const id = g.userData.partId, tw = !!g.userData.isTwin; for(const k in m) m[k].traverse((o: any) => { o.userData.partId = id; o.userData.isTwin = tw; }); };
  const toRoot = (g, v) => g.localToWorld(v.clone()).applyMatrix4(inv);
  // the knee/elbow side of the hip-foot line is the direction the joint should bend
  const poleOf = (A, K, F) => { const d = F.clone().sub(A).normalize(), pv = K.clone().sub(A); pv.addScaledVector(d, -pv.dot(d)); return pv.lengthSq() > 1e-6 ? pv.normalize() : new V(0,1,0); };
  for(const g of arms){
    g.visible = false;
    const shL = g.getWorldPosition(new V()).applyMatrix4(inv), s = g.getWorldScale(new V()).x;
    const [Ej, Hj] = g.userData.joints, elL = toRoot(g, Ej), handL = toRoot(g, Hj);
    const mat = new THREE.MeshStandardMaterial({color:g.userData.legCol, roughness:0.5}), jm = new THREE.MeshStandardMaterial({color:g.userData.jointCol, roughness:0.4});
    const hand = makeHand(mat, new THREE.MeshStandardMaterial({color:BONE, roughness:0.35}));
    const m = {upper:mesh(unitCyl, mat), fore:mesh(unitCyl, mat), elbow:mesh(unitSph, jm), sh:mesh(unitSph, jm), hand};
    for(const k in m) parent.add(m[k]); tag(m, g);
    w.arms.push({shL, s, a:Ej.length()*s, b:Hj.clone().sub(Ej).length()*s, restL:handL, poleL:poleOf(shL, elL, handL), side:Math.abs(shL.x) < 0.05 ? 0 : Math.sign(shL.x), hand:new V(), init:false, m});
  }
  for(const g of legs){
    g.visible = false;
    const hipL = g.getWorldPosition(new V()).applyMatrix4(inv);
    const [Kj, Fj] = g.userData.joints, kneeL = toRoot(g, Kj), footL = toRoot(g, Fj);
    const s = g.getWorldScale(new V()).x, a = Kj.length()*s, b = Fj.clone().sub(Kj).length()*s, side = Math.abs(hipL.x) < 0.05 ? 0 : Math.sign(hipL.x);
    const restL = new V(footL.x, footL.y, footL.z), poleL = poleOf(hipL, kneeL, footL);
    const mat = new THREE.MeshStandardMaterial({color:g.userData.legCol, roughness:0.5}), jm = new THREE.MeshStandardMaterial({color:g.userData.jointCol, roughness:0.4});
    const m = {thigh:mesh(unitCyl, mat), shin:mesh(unitCyl, mat), knee:mesh(unitSph, jm), hip:mesh(unitSph, jm), foot:mesh(unitSph, mat)};
    for(const k in m) parent.add(m[k]); tag(m, g);
    w.legs.push({hipL, restL, poleL, kneeD:kneeL, footD:footL, k:1, g, id:g.userData.partId, twin:!!g.userData.isTwin, side, a, b, s, foot:new V(), from:new V(), to:new V(), t:0, stepping:false, init:false, m});
  }
  // gait: alternate legs diagonally so the body is always supported
  for(const side of [-1,0,1]){
    w.legs.filter(l => l.side===side).sort((p,q) => q.hipL.z - p.hipL.z).forEach((l,i) => l.group = (i + (side>0?1:0)) % 2);
  }
  if(w.legs.length){
    // the body keeps its height; every leg grows or shrinks (keeping its designed shape) so the foot reaches the ground
    w.H = (opt.H != null ? opt.H : STAND_H)*rs;
    const gy = -w.H/rs;
    for(const l of w.legs){
      const drop = l.hipL.y - l.footD.y;
      l.k = drop > 0.02 ? clamp((l.hipL.y - gy)/drop, 0.2, 6) : 1;
      const K = l.hipL.clone().addScaledVector(l.kneeD.clone().sub(l.hipL), l.k), F = l.hipL.clone().addScaledVector(l.footD.clone().sub(l.hipL), l.k);
      l.kneeR = K; l.restL = F;
      l.a = K.distanceTo(l.hipL)*rs; l.b = F.distanceTo(K)*rs;
    }
  } else {
    const bb = new THREE.Box3().setFromObject(root); w.H = (root.position.y - bb.min.y)*0.9; // no legs: belly on the ground
  }
  return w;
}
export function strikeAt(w, p){ if(!w || !w.arms.length) return; const loc = p.clone().applyMatrix4(new THREE.Matrix4().copy(w.root.matrixWorld).invert()); w.strike = {p:p.clone(), t:0, side:Math.sign(loc.x) || 1}; }
export function updateWalker(w, vel, dt, airborne, isPlayer){
  const root = w.root; root.updateMatrixWorld(true);
  const right = new V(1,0,0).applyQuaternion(root.quaternion), fwd = new V(0,0,1).applyQuaternion(root.quaternion), spd = Math.hypot(vel.x, vel.z);
  let lift = 0;
  for(const l of w.legs){
    const hipW = l.hipL.clone().applyMatrix4(root.matrixWorld);
    const rest = l.restL.clone().applyMatrix4(root.matrixWorld).addScaledVector(vel, 0.13);
    rest.y = w.ground(rest.x, rest.z);
    if(!l.init){ l.foot.copy(rest); l.init = true; }
    const reach = l.a + l.b;
    if(airborne){
      // tuck feet under the body while in the air
      const hang = hipW.clone().addScaledVector(right, l.side*0.2*reach); hang.y -= 0.75*reach;
      l.foot.lerp(hang, 1 - Math.exp(-12*dt)); l.stepping = false;
    } else if(l.stepping){
      l.t += dt/l.dur; l.to.copy(rest);
      const t = Math.min(1, l.t), e = t*t*(3 - 2*t);
      l.foot.lerpVectors(l.from, l.to, e); l.foot.y += Math.sin(PI*t)*0.28*reach;
      lift += Math.sin(PI*t);
      if(l.t >= 1){ l.stepping = false; l.foot.copy(l.to); if(isPlayer) SFX.step(); }
    } else {
      const far = l.foot.distanceTo(rest) > 0.3*reach + spd*0.05 || l.foot.y > w.ground(l.foot.x, l.foot.z) + 0.05;
      if(far && !w.legs.some(o => o.stepping && o.group !== l.group)){
        l.stepping = true; l.t = 0; l.dur = clamp(0.26 - spd*0.016, 0.08, 0.26); l.from.copy(l.foot);
      }
    }
    const pole = l.poleL.clone().transformDirection(root.matrixWorld);
    const ik = solveIK(hipW, l.foot, l.a, l.b, pole);
    l.hipW = hipW; l.kneeW = ik.K; l.footW = ik.F; // what is actually drawn, for the joint handles
    const r = 0.075*l.s;
    placeSeg(l.m.thigh, hipW, ik.K, r*1.1); placeSeg(l.m.shin, ik.K, ik.F, r*0.85);
    l.m.knee.position.copy(ik.K); l.m.knee.scale.setScalar(r*1.15);
    l.m.hip.position.copy(hipW); l.m.hip.scale.setScalar(r*1.5);
    l.m.foot.position.copy(ik.F); l.m.foot.scale.set(r*1.4, r*0.8, r*2.1); l.m.foot.rotation.set(0, Math.atan2(fwd.x, fwd.z), 0);
  }
  // arms: swing against the gait, reach forward to strike, dangle in the air
  const up = new V(0,1,0).applyQuaternion(root.quaternion);
  w.phase += spd*dt*2.4;
  if(w.strike){ w.strike.t += dt/0.28; if(w.strike.t >= 1) w.strike = null; }
  for(const a of w.arms){
    const shW = a.shL.clone().applyMatrix4(root.matrixWorld), reach = a.a + a.b;
    const swing = Math.sin(w.phase + (a.side > 0 ? 0 : PI))*Math.min(1, spd/2.5);
    const tgt = a.restL.clone().applyMatrix4(root.matrixWorld).addScaledVector(fwd, swing*0.4*reach).addScaledVector(up, airborne ? 0.2*reach : 0);
    if(w.strike && (w.strike.side === a.side || a.side === 0 || !w.arms.some(o => o.side === w.strike.side))){
      const k = Math.sin(PI*w.strike.t); tgt.lerp(w.strike.p, k*0.9);
    }
    tgt.y = Math.max(tgt.y, w.ground(tgt.x, tgt.z) + 0.08);
    if(!a.init){ a.hand.copy(tgt); a.init = true; }
    a.hand.lerp(tgt, 1 - Math.exp(-(w.strike ? 30 : 12)*dt));
    const pole = a.poleL.clone().transformDirection(root.matrixWorld);
    const ik = solveIK(shW, a.hand, a.a, a.b, pole), r = 0.065*a.s;
    placeSeg(a.m.upper, shW, ik.K, r*1.05); placeSeg(a.m.fore, ik.K, ik.F, r*0.8);
    a.m.elbow.position.copy(ik.K); a.m.elbow.scale.setScalar(r*1.1);
    a.m.sh.position.copy(shW); a.m.sh.scale.setScalar(r*1.4);
    a.m.hand.position.copy(ik.F); a.m.hand.scale.setScalar(a.s);
    a.m.hand.quaternion.setFromUnitVectors(UP, ik.F.clone().sub(ik.K).normalize());
    a.m.hand.userData.open(w.strike ? 1 - Math.sin(PI*w.strike.t) : 0.6);
  }
  return lift;
}

