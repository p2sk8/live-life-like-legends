// Small math/DOM helpers and GPU resource disposal.
import * as THREE from 'three';
export const V = THREE.Vector3, PI = Math.PI;
export const $ = (id: string): any => document.getElementById(id);
export const clamp = (v,a,b) => Math.max(a,Math.min(b,v));
export const rand = (a,b) => a + Math.random()*(b-a);
export const pick = a => a[Math.floor(Math.random()*a.length)];
export const ri = (a,b) => Math.floor(rand(a,b+1));
export const UP = new V(0,1,0);
// GPU resources shared between many meshes are marked with keep() so disposeObject() leaves them alone
const KEEP = new WeakSet<object>();
export function keep<T extends object>(x: T): T { KEEP.add(x); return x; }
// free the geometries and materials of a removed object tree (three.js never frees them on its own)
export function disposeObject(root){
  root.traverse((o: any) => {
    if(o.geometry && !KEEP.has(o.geometry)) o.geometry.dispose();
    const ms = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    for(const m of ms) if(!KEEP.has(m)) m.dispose();
  });
}
// remove from the parent and free GPU memory
export function discard(o){ if(o && o.parent) o.parent.remove(o); if(o) disposeObject(o); }
export const angTo = (a, b) => ((b - a + PI) % (2*PI) + 2*PI) % (2*PI) - PI;
