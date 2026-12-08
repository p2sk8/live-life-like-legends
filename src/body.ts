// Body geometry: a tube swept along a CatmullRom curve through the spine bones.
import * as THREE from 'three';
import { C, setC } from './creature';
import { buildMidGuide, buildSpineViz } from './editor';
import { bodyGroup } from './scene';
import { game } from './state';
import { PI, V, clamp } from './util';

// spine: bones lie in the creature's mid-plane (x = 0); the body is swept along a smooth curve through them
export let curve = null;
export const XA = new V(1,0,0), CAP = 0.12;
export function rebuildCurve(){ curve = new THREE.CatmullRomCurve3(C.body.spine.map(b => new V(0,b.y,b.z)), false, 'centripetal'); }
export function boneR(t){
  const r = C.body.spine.map(b => b.r), n = r.length;
  const x = clamp(t*(n-1), 0, n-1), i = Math.min(n-2, Math.floor(x)), f = x - i;
  const p0 = r[Math.max(0,i-1)], p1 = r[i], p2 = r[i+1], p3 = r[Math.min(n-1,i+2)];
  return Math.max(0.05, 0.5*((2*p1) + (-p0+p2)*f + (2*p0-5*p1+4*p2-p3)*f*f + (-p0+3*p1-3*p2+p3)*f*f*f));
}
// u in [0,1]: tail cap, spine, head cap
export function ringAt(u){
  let t, k = 0, end = 0;
  if(u < CAP){ t = 0; k = (CAP-u)/CAP; end = -1; }
  else if(u > 1-CAP){ t = 1; k = (u-(1-CAP))/CAP; end = 1; }
  else t = (u-CAP)/(1-2*CAP);
  const c = curve.getPoint(t), T = curve.getTangent(t).normalize();
  let r = boneR(t);
  if(end){ c.addScaledVector(T, end*r*k*0.9); r *= Math.sqrt(Math.max(0, 1-k*k)); }
  const up = new V().crossVectors(T, XA).normalize();
  return {c, T, up, r};
}
export function surfR(R, th, out=new V()){
  return out.copy(R.c).addScaledVector(XA, Math.sin(th)*R.r).addScaledVector(R.up, Math.cos(th)*R.r*C.body.flat);
}
export const surf = (u, th, out?) => surfR(ringAt(u), th, out);
export function frame(u, th){
  u = clamp(u, 0, 1);
  const e = 0.003, R = ringAt(u), p = surfR(R, th);
  const du = surf(Math.min(1,u+e),th).sub(surf(Math.max(0,u-e),th)), dt = surfR(R,th+e).sub(surfR(R,th-e));
  const n = new V().crossVectors(dt,du).normalize();
  const out = p.clone().sub(R.c);
  if(out.lengthSq() < 1e-8) out.copy(R.T).multiplyScalar(u<0.5?-1:1);
  if(!isFinite(n.x) || n.lengthSq() < 0.5) n.copy(out).normalize();
  if(n.dot(out) < 0) n.negate();
  return {p, n, T:R.T, up:R.up};
}
export const NU = 72, NT = 48;
export let bodyMesh, shell;
export function patVal(u, th){
  switch(C.body.pat){
    case 'spots': return (Math.sin(u*38+Math.sin(th*3)*2)*Math.sin(th*6+u*9) > 0.45) ? 1 : 0;
    case 'stripes': return Math.sin(u*34) > 0.35 && Math.cos(th) > -0.2 ? 1 : 0;
    case 'belly': return Math.cos(th) < -0.25 ? 1 : 0;
    case 'rings': return Math.sin(u*PI*9) > 0.7 ? 1 : 0;
  }
  return 0;
}
export function buildBody(){
  rebuildCurve();
  const {g, sg} = makeBodyGeo();
  if(!bodyMesh){
    bodyMesh = new THREE.Mesh(g, new THREE.MeshPhysicalMaterial({vertexColors:true, roughness:0.38, clearcoat:0.7, clearcoatRoughness:0.25}));
    shell = new THREE.Mesh(sg, new THREE.MeshPhysicalMaterial({color:0xbfe6dc, transparent:true, opacity:0.07, roughness:0.1, depthWrite:false}));
    shell.raycast = () => {};
    bodyGroup.add(bodyMesh, shell);
  } else { bodyMesh.geometry.dispose(); shell.geometry.dispose(); bodyMesh.geometry = g; shell.geometry = sg; }
  buildSpineViz(); buildMidGuide(); game.edDirty = true;
}
// body surface geometry for the creature currently in C (curve must be built)
export function makeBodyGeo(){
  const pos = [], col = [], idx = [], c1 = new THREE.Color(C.body.c1), c2 = new THREE.Color(C.body.c2), c = new THREE.Color(), tmp = new V();
  for(let i=0;i<=NU;i++){
    const u = i/NU, Rg = ringAt(u);
    for(let j=0;j<NT;j++){
      const th = j/NT*2*PI; surfR(Rg,th,tmp); pos.push(tmp.x,tmp.y,tmp.z);
      c.copy(c1).lerp(c2, patVal(u,th)*0.9);
      c.multiplyScalar(0.8 + 0.2*Math.pow(Math.sin(PI*u),0.4));
      col.push(c.r,c.g,c.b);
    }
  }
  for(let i=0;i<NU;i++) for(let j=0;j<NT;j++){
    const a = i*NT+j, b = i*NT+(j+1)%NT, cc = (i+1)*NT+j, d = (i+1)*NT+(j+1)%NT;
    idx.push(a,cc,b, b,cc,d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col,3));
  g.setIndex(idx); g.computeVertexNormals();
  // membrane: same surface pushed out along its normals
  const sg = new THREE.BufferGeometry(), sp = [], nn = g.attributes.normal.array;
  for(let k=0;k<pos.length;k++) sp.push(pos[k] + nn[k]*0.07);
  sg.setAttribute('position', new THREE.Float32BufferAttribute(sp,3)); sg.setIndex(idx); sg.computeVertexNormals();
  return {g, sg};
}
export function withCreature(data, fn){ const sc = C, scv = curve; setC(data); rebuildCurve(); try { return fn(); } finally { setC(sc); curve = scv; } }
