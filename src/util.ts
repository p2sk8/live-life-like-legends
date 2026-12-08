import * as THREE from 'three';
export const V = THREE.Vector3, PI = Math.PI;
export const $ = (id: string): any => document.getElementById(id);
export const clamp = (v,a,b) => Math.max(a,Math.min(b,v));
export const rand = (a,b) => a + Math.random()*(b-a);
export const pick = a => a[Math.floor(Math.random()*a.length)];
export const ri = (a,b) => Math.floor(rand(a,b+1));
export const UP = new V(0,1,0);
export const angTo = (a, b) => ((b - a + PI) % (2*PI) + 2*PI) % (2*PI) - PI;
