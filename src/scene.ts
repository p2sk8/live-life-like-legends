// Renderer, scene, camera, lights and the editor/pool backdrops.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { PI, rand } from './util';

// ---------- renderer / scene ----------
export const R = new THREE.WebGLRenderer({antialias:true});
R.setPixelRatio(Math.min(devicePixelRatio,2)); R.setSize(innerWidth,innerHeight);
R.toneMapping = THREE.ACESFilmicToneMapping;
R.toneMappingExposure = (() => { try { return +localStorage.getItem('cellCreator.light2') || 1.15; } catch(e){ return 1.15; } })();
document.body.prepend(R.domElement);
export const cv = R.domElement;
export const scene = new THREE.Scene();
scene.background = new THREE.Color(0x121418);
export const camera = new THREE.PerspectiveCamera(42, innerWidth/innerHeight, 0.05, 300);
camera.position.set(4.2,3.2,5.2);
export const controls = new OrbitControls(camera, R.domElement);
controls.enableDamping = true; controls.minDistance = 2.5; controls.maxDistance = 14; controls.enablePan = false;
addEventListener('resize', () => { R.setSize(innerWidth,innerHeight); camera.aspect = innerWidth/innerHeight; camera.updateProjectionMatrix(); });
scene.add(new THREE.HemisphereLight(0xd4f2ea, 0x0a2230, 0.7));
export const key = new THREE.DirectionalLight(0xfff6e8, 0.85); key.position.set(4,8,5); scene.add(key);
export const rim = new THREE.DirectionalLight(0x9ab8ff, 0.32); rim.position.set(-5,2,-6); scene.add(rim);

// petri dish (editor)
export const dish = new THREE.Group(); scene.add(dish);
{
  const d = new THREE.Mesh(new THREE.CylinderGeometry(4.2,4.4,0.12,64), new THREE.MeshStandardMaterial({color:0x24272e,roughness:0.7}));
  d.position.y = -1.6; dish.add(d);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(4.3,0.06,8,80), new THREE.MeshStandardMaterial({color:0x5a6070,emissive:0x15171c}));
  ring.rotation.x = PI/2; ring.position.y = -1.52; dish.add(ring);
}
// pool (swim test)
export const pool = new THREE.Group(); pool.visible = false; scene.add(pool);
{
  const f = new THREE.Mesh(new THREE.CircleGeometry(120,64), new THREE.MeshStandardMaterial({color:0x0b5570,roughness:1}));
  f.rotation.x = -PI/2; f.position.y = -5; pool.add(f);
  for(let i=0;i<60;i++){
    const r = rand(1,4), m = new THREE.Mesh(new THREE.SphereGeometry(r,16,12), new THREE.MeshStandardMaterial({color:new THREE.Color().setHSL(rand(0.38,0.55),0.5,0.35),transparent:true,opacity:0.35}));
    const a = rand(0,2*PI), d = rand(6,100); m.position.set(Math.cos(a)*d,-5-r*0.3,Math.sin(a)*d); pool.add(m);
  }
  const g = new THREE.BufferGeometry(), arr = [];
  for(let i=0;i<2500;i++) arr.push(rand(-90,90), rand(-4,8), rand(-90,90));
  g.setAttribute('position', new THREE.Float32BufferAttribute(arr,3));
  pool.add(new THREE.Points(g, new THREE.PointsMaterial({color:0x9fe8ff,size:0.12,transparent:true,opacity:0.55})));
}

// ---------- body surface ----------
export const cre = new THREE.Group(); scene.add(cre);
export const bodyGroup = new THREE.Group(); cre.add(bodyGroup);
export const partsGroup = new THREE.Group(); cre.add(partsGroup);
