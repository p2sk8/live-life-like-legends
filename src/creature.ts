// Creature data model, persistence, DNA budget, stats and random creatures.
import * as THREE from 'three';
import { PARTS } from './parts';
import { PI, pick, rand, ri } from './util';

export const BASE_BUDGET = 250, MAX_PARTS = 40, MIN_BONES = 3, MAX_BONES = 12, MAX_SEG = 0.9;

// ---------- data ----------
export const DEFAULT = {
  name:'Blobbit',
  body:{ spine:[{y:0,z:-1.04,r:0.55},{y:0.05,z:-0.52,r:0.8},{y:0.08,z:0,r:0.88},{y:0.05,z:0.52,r:0.78},{y:0,z:1.04,r:0.5}], flat:0.8, c1:'#3fbf9f', c2:'#1d6f63', pat:'spots' },
  parts:[
    {id:1,type:'filter',u:1,th:0,s:1,sym:false},
    {id:2,type:'eye',u:0.78,th:0.55,s:1,sym:true},
    {id:3,type:'flagellum',u:0.03,th:0,s:1,sym:false},
  ]
};
export function migrate(d){
  if(d && d.body && !d.body.spine && Array.isArray(d.body.rings)){
    const L = d.body.length || 2.6;
    d.body.spine = d.body.rings.map((r,i) => ({y:0, z:+(((0.1+0.2*i)-0.5)*L*0.85).toFixed(3), r}));
    delete d.body.rings; delete d.body.length;
  }
  return d;
}
export function validCreature(d){
  return d && d.body && Array.isArray(d.body.spine) && d.body.spine.length>=MIN_BONES && d.body.spine.length<=MAX_BONES &&
    d.body.spine.every(b => isFinite(b.y) && isFinite(b.z) && isFinite(b.r)) && Array.isArray(d.parts);
}
export let C = (() => { const d = migrate(load()); return validCreature(d) ? d : JSON.parse(JSON.stringify(DEFAULT)); })();
export let nextId = Math.max(0,...C.parts.map(p=>p.id)) + 1;
export function load(){ try { const s = localStorage.getItem('cellCreator.v1'); return s ? JSON.parse(s) : null; } catch(e){ return null; } }
export function persist(){ try { localStorage.setItem('cellCreator.v1', JSON.stringify(C)); } catch(e){} }
export function setC(d){ C = d; }
export function newId(){ return nextId++; }
export function setNextId(n){ nextId = n; }

// ---------- stats ----------
export function budget(){ return BASE_BUDGET + (C.earned||0); }
export function partCount(p){ return p.sym ? 2 : 1; }
export function spent(){ return C.parts.reduce((a,p) => a + PARTS[p.type].cost*partCount(p), 0); }
export function calcStats(){
  const s = {Speed:0, Walk:0, Agility:0, Attack:0, Sight:0}; let herb = false, carn = false;
  for(const p of C.parts){ const d = PARTS[p.type], n = partCount(p);
    s.Speed += (d.spd||0)*n; s.Walk += (p.deco ? 0 : (d.walk||0))*n; s.Agility += (d.agi||0)*n; s.Attack += (d.atk||0)*n; s.Sight += (d.sight||0)*n;
    if(d.diet==='herb') herb = true; if(d.diet==='carn') carn = true; }
  const diet = herb && carn ? 'Omnivore — eats plants and meat' : herb ? 'Herbivore — eats plants' : carn ? 'Carnivore — eats meat' : 'No mouth yet — add one to eat';
  return {s, diet};
}
export function statsOf(parts){
  let spd = 0, walk = 0, glide = 0, atk = 0, drain = 0, herb = false, carn = false;
  for(const p of parts){ const d = PARTS[p.type], n = p.sym ? 2 : 1; spd += (d.spd||0)*n; walk += (p.deco ? 0 : (d.walk||0))*n; glide += (d.glide||0)*n; atk += (d.atk||0)*n; drain += (d.drain||0)*n; if(d.diet==='herb') herb = true; if(d.diet==='carn') carn = true; }
  return {spd, walk, glide, atk, drain, herb, carn};
}
export function randomCreature(o: any = {}){
  const h = o.hue ?? Math.random(), cap = o.budget ?? BASE_BUDGET;
  const nb = ri(4,7), gap = rand(0.45,0.7), bend = rand(-0.35,0.35), wob = rand(0,0.18);
  const spine = Array.from({length:nb}, (_,i) => { const z = (i-(nb-1)/2)*gap; return {y:+(bend*z*z*0.3 + Math.sin(i*1.7)*wob).toFixed(3), z:+z.toFixed(3), r:+rand(0.35,1.05).toFixed(2)}; });
  const d = { name: pick(['Zor','Bli','Qua','Mip','Tro','Vex','Nu','Glo','Ree'])+pick(['bix','pple','lum','dox','ka','tzel','mo','fin']),
    body:{ spine, flat:+rand(0.55,1).toFixed(2),
      c1:'#'+new THREE.Color().setHSL(h,rand(0.4,0.75),rand(0.4,0.6)).getHexString(), c2:'#'+new THREE.Color().setHSL((h+rand(-0.15,0.15)+1)%1,0.6,rand(0.2,0.35)).getHexString(), pat:pick(['none','spots','stripes','belly','rings']) },
    parts:[] };
  let used = 0;
  const add = (type,u,th,sym) => { const cost = PARTS[type].cost*(sym?2:1); if(used + cost <= cap){ used += cost; d.parts.push({id:nextId++,type,u,th,s:+rand(0.8,1.3).toFixed(2),sym}); } };
  const mouths = o.diet==='herb' ? ['filter'] : o.diet==='carn' ? ['jaw','proboscis','sucker'] : ['filter','jaw','proboscis','sucker'];
  add(pick(mouths), 1, 0, false);
  if(!o.diet && Math.random()<0.3) add(pick(['filter','jaw']), rand(0.75,0.9), rand(1.6,2.2), true);
  add(pick(['eye','eye','stalk']), rand(0.68,0.85), rand(0.35,0.9), true);
  if(Math.random()<0.4) add('eye', rand(0.7,0.9), 0, false);
  if(o.legs){
    const pairs = Math.random() < 0.6 ? [0.3, 0.7] : Math.random() < 0.5 ? [0.5] : [0.25, 0.5, 0.75];
    for(const u of pairs) add('leg', u + rand(-0.04,0.04), 2.25 + rand(-0.15,0.15), true);
    if(Math.random()<0.65) add('tail', 0, 0, false);
    if(Math.random()<0.4) add('arm', rand(0.8,0.88), 2.0, true);
    if(Math.random()<0.4) add('horn', rand(0.9,0.96), 0.35, true);
    if(Math.random()<0.5) add('ear', rand(0.86,0.93), 0.75, true);
    if(Math.random()<0.15) add('wing', rand(0.55,0.65), 1.2, true);
  } else {
    const mv = pick(['flagellum','cilia','jet']);
    if(mv==='flagellum' && Math.random()<0.5) add('flagellum',0.03,0,false); else add(mv, rand(0.15,0.4), rand(1.2,2), true);
    if(Math.random()<0.45) add('fin', rand(0.35,0.6), PI/2 + rand(-0.3,0.3), true);
    if(Math.random()<0.5) add('cilia', rand(0.3,0.6), rand(1.6,2.4), true);
  }
  const wpn = o.weapons ?? 4;
  for(let i=0;i<wpn;i++) if(Math.random()<0.6) add(pick(['spike','spike','poison','electric']), rand(0.25,0.85), rand(0.2,1.6), Math.random()<0.8);
  return d;
}
