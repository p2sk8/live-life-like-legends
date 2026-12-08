// Part library: every part's mesh builder and procedural animation.
import * as THREE from 'three';
import { game } from './state';
import { PI, UP, V, clamp, rand } from './util';

// ---------- part library ----------
export const M = (color, o?) => new THREE.MeshStandardMaterial(Object.assign({color, roughness:0.45}, o));
export const mesh = (geo, mat) => new THREE.Mesh(geo, mat);
export const sph = (r,w=14,h=10) => new THREE.SphereGeometry(r,w,h);
export const cyl = (a,b,h,s=10) => new THREE.CylinderGeometry(a,b,h,s);
export const cone = (r,h,s=10) => new THREE.ConeGeometry(r,h,s);
export const BONE = 0xf3ead0;
// editable limb joints, in the part's own space (y = out from the body, z = toward the head)
export const LIMB_J = {leg:{knee:[0,0.46,0.16], foot:[0,0.95,-0.02]}, arm:{elbow:[0,0.42,-0.08], hand:[0,0.66,0.3]}};
export function jointsOf(p, type, twin){
  const d = LIMB_J[type], j = (p && p.joints) || {}, out: any = {};
  for(const k in d){ const v = new V(...(j[k] || d[k])); if(twin) v.x = -v.x; out[k] = v; }
  return out;
}
// a small hand with three claws; open(0..1) spreads them
export function makeHand(mat, clawMat){
  const h = new THREE.Group(), palm = mesh(sph(0.075), mat); palm.scale.set(1,0.8,1.2); h.add(palm);
  const claws = [];
  for(const a of [-0.5, 0, 0.5]){ const p = new THREE.Object3D(); p.position.set(Math.sin(a)*0.05, 0.05, Math.cos(a)*0.03);
    const cl = mesh(cone(0.024,0.14,6), clawMat); cl.position.y = 0.07; p.add(cl); h.add(p); claws.push([p,a]); }
  h.userData.open = k => claws.forEach(([p,a]) => { p.rotation.z = -a*(0.4 + k*0.5); p.rotation.x = 0.3 - k*0.4; });
  h.userData.open(0.5);
  return h;
}

export function buildEye(g, c, y){
  const ball = mesh(sph(0.15,18,14), M(0xffffff,{roughness:0.2})); ball.position.y = y; g.add(ball);
  const piv = new THREE.Object3D(); ball.add(piv);
  const iris = mesh(sph(0.08,14,10), M(c.c2)); iris.scale.z = 0.5; iris.position.z = 0.115; piv.add(iris);
  const pupil = mesh(sph(0.045,10,8), M(0x080808,{roughness:0.1})); pupil.position.z = 0.15; piv.add(pupil);
  return {ball, piv, blink:rand(1,4)};
}
export function eyeAnim(e, ctx){
  e.piv.lookAt(ctx.look);
  e.blink -= ctx.dt;
  const b = e.blink < 0.12 && e.blink > 0 ? 0.15 : 1;
  if(e.blink < 0) e.blink = rand(2,5);
  e.ball.scale.y = b;
}

export const PARTS = {
  filter:{name:'Filter mouth', cat:'Mouths', cost:15, diet:'herb', bias:[0,0,1.2],
    build(c){ const g = new THREE.Group();
      const ring = mesh(new THREE.TorusGeometry(0.2,0.06,10,24), M(c.c2)); ring.rotation.x = PI/2; ring.position.y = 0.05; g.add(ring);
      const hole = mesh(cyl(0.16,0.16,0.05,20), M(0x2a0a12)); hole.position.y = 0.06; g.add(hole);
      const hairs = [];
      for(let i=0;i<12;i++){ const a = i/12*2*PI, p = new THREE.Object3D(); p.position.set(Math.cos(a)*0.2,0.08,Math.sin(a)*0.2); p.rotation.y = -a;
        const h = mesh(cyl(0.012,0.022,0.26,6), M(c.light)); h.position.y = 0.13; p.add(h); g.add(p); hairs.push(p); }
      g.userData.anim = ctx => hairs.forEach((p,i) => p.rotation.z = -(0.45 + Math.sin(ctx.t*6+i*0.9)*0.3));
      return g; }},
  jaw:{name:'Jaw', cat:'Mouths', cost:20, diet:'carn', atk:2, bias:[0,0,1.2],
    build(c){ const g = new THREE.Group();
      const base = mesh(sph(0.17), M(c.c2)); base.scale.y = 0.6; g.add(base);
      const m = [];
      for(const s of [-1,1]){ const p = new THREE.Object3D(); p.position.set(s*0.09,0.06,0);
        const md = mesh(cone(0.07,0.36,8), M(BONE)); md.position.y = 0.17; md.rotation.z = s*0.35; p.add(md);
        g.add(p); m.push([p,s]); }
      g.userData.anim = ctx => { const o = 0.1 + 0.5*Math.pow(Math.max(0,Math.sin(ctx.t*3.2)),2); m.forEach(([p,s]) => p.rotation.z = -s*o); };
      return g; }},
  proboscis:{name:'Proboscis', cat:'Mouths', cost:20, diet:'carn', atk:1, bias:[0,0,1.4],
    build(c){ const g = new THREE.Group();
      const base = mesh(cone(0.15,0.22,12), M(c.c2)); base.position.y = 0.08; g.add(base);
      const ext = new THREE.Group(); ext.position.y = 0.15; g.add(ext);
      const tube = mesh(cyl(0.035,0.055,0.55,8), M(c.light)); tube.position.y = 0.27; ext.add(tube);
      const tip = mesh(cone(0.05,0.1,8), M(0xb03040)); tip.position.y = 0.58; ext.add(tip);
      g.userData.anim = ctx => { ext.scale.y = 0.8 + 0.3*(0.5+0.5*Math.sin(ctx.t*2)); ext.rotation.x = Math.sin(ctx.t*1.3)*0.15; };
      return g; }},
  sucker:{name:'Sucker', cat:'Mouths', cost:20, diet:'carn', atk:1, drain:1, bias:[0,0,1.2],
    build(c){ const g = new THREE.Group();
      const st = mesh(cyl(0.09,0.13,0.16,14), M(c.c2)); st.position.y = 0.08; g.add(st);
      const cup = new THREE.Group(); cup.position.y = 0.17; g.add(cup);
      const rim = mesh(new THREE.TorusGeometry(0.14,0.05,10,24), M(c.light,{roughness:0.3})); rim.rotation.x = PI/2; cup.add(rim);
      const disc = mesh(cyl(0.13,0.13,0.02,20), M(0x3a0d18,{roughness:0.6})); cup.add(disc);
      const teeth = [];
      for(let i=0;i<10;i++){ const a = i/10*2*PI, t = mesh(cone(0.018,0.07,5), M(BONE));
        t.position.set(Math.cos(a)*0.1, 0.02, Math.sin(a)*0.1); t.rotation.set(0, -a, PI/2 + 0.4); cup.add(t); teeth.push(t); }
      // rhythmic suction: the cup squeezes and the inner disc pulls in
      g.userData.anim = ctx => { const k = Math.sin(ctx.t*4 + g.id);
        cup.scale.set(1 + 0.1*k, 1 - 0.08*k, 1 + 0.1*k); disc.position.y = -0.02 - 0.025*(0.5+0.5*k); };
      return g; }},
  flagellum:{name:'Flagellum', cat:'Movement', cost:20, spd:2, bias:[0,0,-1.8],
    build(c){ const g = new THREE.Group(), mat = M(c.c2,{roughness:0.35});
      const base = mesh(sph(0.11), mat); base.scale.y = 0.5; g.add(base);
      // one smooth tapered tube whose vertices are re-laid along a waving centerline every frame
      const N = 28, RS = 10, LEN = 1.35, pos = new Float32Array(((N+1)*RS+1)*3), idx = [];
      for(let i=0;i<N;i++) for(let j=0;j<RS;j++){
        const a = i*RS+j, b = i*RS+(j+1)%RS, cc = (i+1)*RS+j, d = (i+1)*RS+(j+1)%RS;
        idx.push(a,cc,b, b,cc,d);
      }
      const tip = (N+1)*RS;
      for(let j=0;j<RS;j++) idx.push(N*RS+j, tip, N*RS+(j+1)%RS);
      const geo = new THREE.BufferGeometry();
      const attr = new THREE.BufferAttribute(pos,3); attr.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('position', attr); geo.setIndex(idx);
      const tube = mesh(geo, mat); tube.frustumCulled = false; g.add(tube);
      const P = Array.from({length:N+1}, () => new V()), T = new V(), S = new V(), O = new V(), REF = new V(0,0,1);
      // ph is integrated time (speeds up smoothly with swimming), turn bends the tail against turns
      function update(ph, swim, turn){
        const a = 0.09 + swim*0.09, bend = clamp(turn, -2.5, 2.5)*0.22;
        for(let i=0;i<=N;i++){ const k = i/N, w = Math.pow(k,1.2);
          P[i].set(Math.sin(ph*7 - k*7.5)*a*w*1.6 + bend*k*k, 0.03 + k*LEN*(1 - 0.06*swim), Math.sin(ph*3.5 - k*5)*a*w*0.25); }
        for(let i=0;i<=N;i++){
          const k = i/N, r = 0.075*Math.pow(1-k,0.6) + 0.008;
          T.subVectors(P[Math.min(N,i+1)], P[Math.max(0,i-1)]).normalize();
          S.crossVectors(T, REF).normalize(); O.crossVectors(S, T);
          for(let j=0;j<RS;j++){ const an = j/RS*2*PI, cs = Math.cos(an)*r, sn = Math.sin(an)*r, o = (i*RS+j)*3;
            pos[o] = P[i].x + S.x*cs + O.x*sn; pos[o+1] = P[i].y + S.y*cs + O.y*sn; pos[o+2] = P[i].z + S.z*cs + O.z*sn; }
        }
        pos[tip*3] = P[N].x + T.x*0.02; pos[tip*3+1] = P[N].y + T.y*0.02; pos[tip*3+2] = P[N].z + T.z*0.02;
        attr.needsUpdate = true; geo.computeVertexNormals(); geo.computeBoundingSphere();
      }
      update(0,0,0);
      g.userData.anim = ctx => update(ctx.ph, ctx.swim, ctx.turn);
      return g; }},
  cilia:{name:'Cilia', cat:'Movement', cost:12, spd:1, agi:1, bias:[0,0,-0.4],
    build(c){ const g = new THREE.Group(), hs = [];
      const pad = mesh(sph(0.2), M(c.c2)); pad.scale.set(1.3,0.25,0.7); g.add(pad);
      for(let i=0;i<9;i++){ const p = new THREE.Object3D(); p.position.set((i-4)*0.055,0.03,(i%2)*0.06-0.03);
        const h = mesh(cyl(0.01,0.018,0.24,5), M(c.light)); h.position.y = 0.12; p.add(h); g.add(p); hs.push(p); }
      g.userData.anim = ctx => hs.forEach((p,i) => p.rotation.x = Math.sin(ctx.ph*10 - i*0.7)*0.7);
      return g; }},
  fin:{name:'Fin', cat:'Movement', cost:15, spd:1, agi:2, alignT:true, bias:[0,0,-0.7],
    build(c){ const g = new THREE.Group(), piv = new THREE.Group(); g.add(piv);
      // flat membrane in the part's local Y-Z plane, so it lies along the body and flaps around its base
      const sh = new THREE.Shape();
      sh.moveTo(0.2,0); sh.quadraticCurveTo(0.22,0.32,-0.02,0.58); sh.lineTo(-0.36,0.64);
      sh.quadraticCurveTo(-0.22,0.32,-0.32,0); sh.lineTo(0.2,0);
      const geo = new THREE.ShapeGeometry(sh, 12); geo.rotateY(-PI/2);
      const mem = mesh(geo, M(c.light,{transparent:true, opacity:0.78, side:THREE.DoubleSide, roughness:0.3})); piv.add(mem);
      const ribM = M(c.c2);
      for(const [y,z] of [[0.56,-0.03],[0.62,-0.22],[0.5,-0.33]]){
        const to = new V(0,y,z), len = to.length(), r = mesh(cyl(0.012,0.022,len,6), ribM);
        r.position.copy(to).multiplyScalar(0.5); r.quaternion.setFromUnitVectors(UP, to.clone().normalize()); piv.add(r); }
      const base = mesh(sph(0.08), ribM); base.scale.set(0.8,0.5,1.8); piv.add(base);
      g.userData.anim = ctx => { piv.rotation.z = Math.sin(ctx.ph*5 + g.id)*(0.22 + ctx.swim*0.35); piv.rotation.x = Math.sin(ctx.ph*5 + g.id - 0.8)*0.08; };
      return g; }},
  jet:{name:'Jet', cat:'Movement', cost:30, spd:3, bias:[0,0,-2.2],
    build(c){ const g = new THREE.Group();
      const noz = mesh(new THREE.CylinderGeometry(0.1,0.17,0.26,14,1,true), M(c.c2,{side:THREE.DoubleSide})); noz.position.y = 0.12; g.add(noz);
      const rimm = mesh(new THREE.TorusGeometry(0.1,0.03,8,20), M(BONE)); rimm.rotation.x = PI/2; rimm.position.y = 0.25; g.add(rimm);
      const bubbles = [];
      for(let i=0;i<5;i++){ const b = mesh(sph(0.045,8,6), M(0xcff7ff,{transparent:true,opacity:0.7})); g.add(b); bubbles.push(b); }
      g.userData.anim = ctx => { const k = 1 + 0.15*Math.sin(ctx.ph*7); noz.scale.set(k,1,k);
        bubbles.forEach((b,i) => { const ph = (ctx.ph*0.9 + i/5) % 1; b.position.set(Math.sin(i*2.1)*0.05, 0.28+ph*0.7, Math.cos(i*1.7)*0.05); b.material.opacity = 0.7*(1-ph); b.scale.setScalar(0.6+ph); }); };
      return g; }},
  spike:{name:'Spike', cat:'Weapons', cost:10, atk:1, bias:[0,0,0.3],
    build(c){ const g = new THREE.Group();
      const b = mesh(sph(0.1), M(c.c2)); b.scale.y = 0.5; g.add(b);
      const s = mesh(cone(0.075,0.46,10), M(BONE,{roughness:0.3})); s.position.y = 0.23; g.add(s);
      g.userData.anim = ctx => { s.rotation.z = Math.sin(ctx.t*2 + g.id)*0.05; };
      return g; }},
  poison:{name:'Poison sac', cat:'Weapons', cost:20, atk:2, bias:[0,0,-0.5],
    build(c){ const g = new THREE.Group();
      const st = mesh(cyl(0.04,0.06,0.16,8), M(c.c2)); st.position.y = 0.08; g.add(st);
      const mat = M(0x8be24a,{emissive:0x3c8a10,transparent:true,opacity:0.9,roughness:0.2}); mat.userData.glow = true;
      const bulb = mesh(sph(0.14,16,12), mat); bulb.position.y = 0.24; g.add(bulb);
      const tip = mesh(cone(0.03,0.1,6), M(BONE)); tip.position.y = 0.4; g.add(tip);
      g.userData.anim = ctx => { const k = 1 + 0.12*Math.sin(ctx.t*3 + g.id); bulb.scale.setScalar(k); mat.emissiveIntensity = 0.6 + 0.6*Math.sin(ctx.t*3 + g.id); };
      return g; }},
  electric:{name:'Electric organ', cat:'Weapons', cost:25, atk:2, bias:[0,0,0],
    build(c){ const g = new THREE.Group();
      const st = mesh(cyl(0.06,0.09,0.3,10), M(c.c2)); st.position.y = 0.15; g.add(st);
      const cm = M(0x9ff0ff,{emissive:0x2fd0ff}); cm.userData.glow = true;
      for(let i=0;i<3;i++){ const t = mesh(new THREE.TorusGeometry(0.09-i*0.01,0.018,6,16), cm); t.rotation.x = PI/2; t.position.y = 0.1+i*0.08; g.add(t); }
      const orb = mesh(sph(0.07), cm); orb.position.y = 0.36; g.add(orb);
      g.userData.anim = () => { cm.emissiveIntensity = Math.random() > 0.85 ? 2.4 : 0.5; };
      return g; }},
  leg:{name:'Leg', cat:'Limbs', cost:15, walk:1, alignT:true, bias:[0,-1.6,0],
    build(c, p, twin){ const g = new THREE.Group(), mat = M(c.c2,{roughness:0.5}), jm = M(c.light,{roughness:0.4});
      g.userData.isLeg = true; g.userData.legCol = c.c2.getHex(); g.userData.jointCol = c.light.getHex();
      // static standing pose for the editor; on land the leg is replaced by a live two-bone IK leg
      const piv = new THREE.Group(); g.add(piv);
      const hip = mesh(sph(0.11), jm); piv.add(hip);
      const J = jointsOf(p, 'leg', twin), K = J.knee, F = J.foot; g.userData.joints = [K, F];
      const seg = (A,B,r0,r1) => { const d = B.clone().sub(A), m = mesh(cyl(r1,r0,d.length(),10), mat); m.position.copy(A).addScaledVector(d,0.5); m.quaternion.setFromUnitVectors(UP, d.normalize()); piv.add(m); };
      seg(new V(), K, 0.085, 0.065); seg(K, F, 0.065, 0.045);
      const knee = mesh(sph(0.075), jm); knee.position.copy(K); piv.add(knee);
      const foot = mesh(sph(0.1), mat); foot.position.copy(F); foot.scale.set(1,0.55,1.5); piv.add(foot);
      g.userData.anim = ctx => { piv.rotation.x = g.userData.partId === game.selected && !game.swimming ? 0 : Math.sin(ctx.t*1.6 + g.id)*0.03; };
      return g; }},
  arm:{name:'Arm', cat:'Limbs', cost:15, atk:1, alignT:true, bias:[0,-0.7,0.8],
    build(c, p, twin){ const g = new THREE.Group(), mat = M(c.c2,{roughness:0.5}), jm = M(c.light,{roughness:0.4});
      g.userData.isArm = true; g.userData.legCol = c.c2.getHex(); g.userData.jointCol = c.light.getHex();
      const piv = new THREE.Group(); g.add(piv);
      const J = jointsOf(p, 'arm', twin), E = J.elbow, Hd = J.hand; g.userData.joints = [E, Hd];
      const seg = (A,B,r0,r1) => { const d = B.clone().sub(A), m = mesh(cyl(r1,r0,d.length(),10), mat); m.position.copy(A).addScaledVector(d,0.5); m.quaternion.setFromUnitVectors(UP, d.normalize()); piv.add(m); };
      piv.add(mesh(sph(0.1), jm)); seg(new V(), E, 0.075, 0.06); seg(E, Hd, 0.06, 0.045);
      const el = mesh(sph(0.07), jm); el.position.copy(E); piv.add(el);
      const hand = makeHand(mat, M(BONE)); hand.position.copy(Hd); hand.quaternion.setFromUnitVectors(UP, Hd.clone().sub(E).normalize()); piv.add(hand);
      g.userData.anim = ctx => { piv.rotation.x = g.userData.partId === game.selected && !game.swimming ? 0 : Math.sin(ctx.t*1.3 + g.id)*0.12; hand.userData.open(0.5 + 0.5*Math.sin(ctx.t*2 + g.id)); };
      return g; }},
  wing:{name:'Wing', cat:'Limbs', cost:25, agi:1, glide:1, alignT:true, bias:[0,0.5,-0.4],
    build(c){ const g = new THREE.Group(), piv = new THREE.Group(); g.add(piv);
      const sh = new THREE.Shape();
      sh.moveTo(0.22,0); sh.quadraticCurveTo(0.34,0.72,0.06,1.25); sh.lineTo(-0.12,1.12);
      sh.quadraticCurveTo(-0.26,0.92,-0.5,0.78); sh.quadraticCurveTo(-0.42,0.4,-0.46,0); sh.lineTo(0.22,0);
      const geo = new THREE.ShapeGeometry(sh, 16); geo.rotateY(-PI/2);
      piv.add(mesh(geo, M(c.light,{transparent:true, opacity:0.75, side:THREE.DoubleSide, roughness:0.35})));
      const bm = M(c.c2);
      const bone = (A,B,r) => { const d = B.clone().sub(A), m = mesh(cyl(r*0.7,r,d.length(),8), bm); m.position.copy(A).addScaledVector(d,0.5); m.quaternion.setFromUnitVectors(UP, d.normalize()); piv.add(m); };
      const k1 = new V(0,0.68,0.3), k2 = new V(0,1.25,0.06);
      bone(new V(0,0,0.15), k1, 0.05); bone(k1, k2, 0.035); bone(k1, new V(0,0.8,-0.5), 0.02); bone(k1, new V(0,0.45,-0.45), 0.02);
      piv.add(mesh(sph(0.09), bm));
      // flaps hard in the air, folds back along the body when walking, paddles gently in water
      g.userData.anim = ctx => {
        let flap, fold;
        if(ctx.land){ if(ctx.air){ flap = Math.sin(ctx.t*13)*0.85; fold = 0; } else { flap = Math.sin(ctx.t*2 + g.id)*0.04; fold = -1.15; } }
        else { flap = Math.sin(ctx.ph*4 + g.id)*(0.25 + ctx.swim*0.4); fold = -0.2; }
        const k = ctx.dt ? 1 - Math.exp(-14*ctx.dt) : 1;
        piv.rotation.z += (flap - piv.rotation.z)*k; piv.rotation.x += (fold - piv.rotation.x)*k;
      };
      return g; }},
  tail:{name:'Tail', cat:'Limbs', cost:15, agi:1, alignT:true, bias:[0,0.3,-2],
    build(c){ const g = new THREE.Group(), mat = M(c.c2,{roughness:0.45});
      // a chain that lags behind the body's motion (world-space follow-through), drawn as one smooth tube
      const N = 14, RS = 10, LEN = 1.3, pos = new Float32Array(((N+1)*RS+1)*3), idx = [];
      for(let i=0;i<N;i++) for(let j=0;j<RS;j++){ const a = i*RS+j, b = i*RS+(j+1)%RS, cc = (i+1)*RS+j, d = (i+1)*RS+(j+1)%RS; idx.push(a,cc,b, b,cc,d); }
      const tip = (N+1)*RS; for(let j=0;j<RS;j++) idx.push(N*RS+j, tip, N*RS+(j+1)%RS);
      const geo = new THREE.BufferGeometry(), attr = new THREE.BufferAttribute(pos,3); attr.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('position', attr); geo.setIndex(idx);
      const tube = mesh(geo, mat); tube.frustumCulled = false; g.add(tube);
      const base = mesh(sph(0.16), mat); base.scale.y = 0.6; g.add(base);
      const P = [], L = Array.from({length:N+1}, () => new V()), inv = new THREE.Matrix4(), bw = new V(), dw = new V(), sw2 = new V(), T = new V(), S = new V(), O = new V(), REF = new V(0,0,1);
      function update(ctx){
        g.updateWorldMatrix(true, false); inv.copy(g.matrixWorld).invert();
        const ws = new V().setFromMatrixScale(g.matrixWorld).x, seg = LEN/N*ws;
        bw.setFromMatrixPosition(g.matrixWorld); dw.set(0,1,0).transformDirection(g.matrixWorld); sw2.set(1,0,0).transformDirection(g.matrixWorld);
        if(!P.length || P[0].distanceTo(bw) > LEN*ws*2){ P.length = 0; for(let i=0;i<=N;i++) P.push(bw.clone().addScaledVector(dw, seg*i)); }
        P[0].copy(bw);
        for(let i=1;i<=N;i++){
          const want = P[i-1].clone().addScaledVector(dw, seg).addScaledVector(sw2, Math.sin(ctx.t*2.6 - i*0.45)*0.012*i*ws);
          if(ctx.land) want.y -= 0.01*i*ws;
          const k = ctx.dt ? 1 - Math.exp(-(16 - i*0.7)*ctx.dt) : 1;
          P[i].lerp(want, k);
          const d = P[i].clone().sub(P[i-1]); P[i].copy(P[i-1]).addScaledVector(d.normalize(), seg);
        }
        for(let i=0;i<=N;i++) L[i].copy(P[i]).applyMatrix4(inv);
        for(let i=0;i<=N;i++){
          const k = i/N, r = 0.13*Math.pow(1-k,0.8) + 0.012;
          T.subVectors(L[Math.min(N,i+1)], L[Math.max(0,i-1)]).normalize();
          S.crossVectors(T, REF); if(S.lengthSq() < 1e-6) S.set(1,0,0); S.normalize(); O.crossVectors(S, T);
          for(let j=0;j<RS;j++){ const an = j/RS*2*PI, cs = Math.cos(an)*r, sn = Math.sin(an)*r, o = (i*RS+j)*3;
            pos[o] = L[i].x + S.x*cs + O.x*sn; pos[o+1] = L[i].y + S.y*cs + O.y*sn; pos[o+2] = L[i].z + S.z*cs + O.z*sn; }
        }
        pos[tip*3] = L[N].x + T.x*0.02; pos[tip*3+1] = L[N].y + T.y*0.02; pos[tip*3+2] = L[N].z + T.z*0.02;
        attr.needsUpdate = true; geo.computeVertexNormals(); geo.computeBoundingSphere();
      }
      g.userData.anim = update;
      return g; }},
  horn:{name:'Horn', cat:'Weapons', cost:15, atk:2, alignT:true, bias:[0,0.4,0.9],
    build(c){ const g = new THREE.Group(), bm = M(BONE,{roughness:0.35}), dm = M(0xb9ad8f,{roughness:0.5});
      const pts = []; for(let i=0;i<=7;i++){ const a = i/7*1.0; pts.push(new V(0, Math.sin(a)*0.55, (1 - Math.cos(a))*0.45)); }
      for(let i=0;i<7;i++){ const A = pts[i], B = pts[i+1], d = B.clone().sub(A), r0 = 0.09*(1 - i/7) + 0.012, r1 = 0.09*(1 - (i+1)/7) + 0.008;
        const m = mesh(cyl(r1, r0, d.length()+0.01, 10), i%2 ? dm : bm); m.position.copy(A).addScaledVector(d,0.5); m.quaternion.setFromUnitVectors(UP, d.normalize()); g.add(m); }
      const tipc = mesh(cone(0.012,0.06,8), bm); tipc.position.copy(pts[7]); g.add(tipc);
      g.add(mesh(sph(0.1), M(c.c2)));
      return g; }},
  ear:{name:'Ear', cat:'Senses', cost:8, sight:1, alignT:true, bias:[0,0.6,-0.4],
    build(c){ const g = new THREE.Group(), piv = new THREE.Group(); g.add(piv);
      const outer = mesh(cone(0.13,0.42,14), M(c.c2)); outer.scale.z = 0.35; outer.position.y = 0.21; piv.add(outer);
      const inner = mesh(cone(0.08,0.3,12), M(0xe6a3a8,{roughness:0.6})); inner.scale.z = 0.25; inner.position.set(0,0.18,0.035); piv.add(inner);
      const st = {tw:rand(1,4), k:0};
      // twitches now and then, and slowly turns toward what the creature is looking at
      g.userData.anim = ctx => {
        st.tw -= ctx.dt; if(st.tw < 0){ st.k = 1; st.tw = rand(2,5); }
        st.k = Math.max(0, st.k - ctx.dt*5);
        piv.rotation.x = -0.2 + Math.sin(st.k*PI)*0.45;
        if(ctx.dt){ g.updateWorldMatrix(true,false); const lp = g.worldToLocal(ctx.look.clone());
          piv.rotation.y += (clamp(Math.atan2(lp.x, lp.z), -0.7, 0.7) - piv.rotation.y)*Math.min(1, ctx.dt*4); }
      };
      return g; }},
  eye:{name:'Eye', cat:'Senses', cost:5, sight:1, bias:[0,0,0.5],
    build(c){ const g = new THREE.Group(), e = buildEye(g, c, 0.04);
      g.userData.anim = ctx => eyeAnim(e, ctx); return g; }},
  stalk:{name:'Stalk eye', cat:'Senses', cost:10, sight:2, bias:[0,0,0.3],
    build(c){ const g = new THREE.Group(), p = new THREE.Object3D(); g.add(p);
      const st = mesh(cyl(0.03,0.05,0.4,8), M(c.c2)); st.position.y = 0.2; p.add(st);
      const e = buildEye(p, c, 0.44); e.ball.scale.setScalar(0.85);
      g.userData.anim = ctx => { p.rotation.z = Math.sin(ctx.t*1.7 + g.id)*0.18; p.rotation.x = Math.cos(ctx.t*1.3 + g.id)*0.12; eyeAnim(e, ctx); e.ball.scale.x = e.ball.scale.z = 0.85; e.ball.scale.y *= 0.85; };
      return g; }},
};
export const CATS = ['Mouths','Movement','Limbs','Weapons','Senses'];
export const DESC = {
  filter:'Strains drifting plant bits from the water. Lets you eat plants, making you a herbivore.',
  jaw:'Snapping mandibles that bite chunks out of other cells. Lets you eat meat.',
  proboscis:'A long piercing tube for stabbing prey. Lets you eat meat.',
  sucker:'Latches onto any cell you touch and drains its health to heal you. Lets you eat meat.',
  flagellum:'A whip-like tail that drives you forward with fast waves. Best placed at the back.',
  cilia:'Rows of tiny beating hairs that give gentle thrust and help you turn.',
  fin:'A flexible membrane that steers. Put a pair on the sides, or one on top as a dorsal fin.',
  jet:'Squirts water out the back for the biggest burst of speed.',
  spike:'A sharp spine that hurts anything you ram, and anything that bumps into you.',
  poison:'A pulsing sac of toxins that makes your rams hit much harder.',
  electric:'Stores charge and shocks cells on contact for heavy damage.',
  arm:'A jointed arm with clawed hands. On land the arms swing as you walk and swipe at whatever you attack.',
  wing:'A bat-like wing. Folds back while walking, flaps when you jump. Hold Space in the air to glide.',
  tail:'A flexible tail that swings behind you and lags through turns. Helps balance and agility.',
  horn:'A curved horn for ramming. Put one or a pair on the head.',
  ear:'An ear that twitches and turns toward whatever you are looking at.',
  leg:'A jointed leg for walking on land. Feet plant and step on their own. Place pairs on the lower sides of the body.',
  eye:'A simple eye. More eyes let you spot food and danger from farther away.',
  stalk:'An eye on a swaying stalk that sees farther than a regular eye.',
};

