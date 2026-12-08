// DOM UI: palette, stats, tooltips, toasts, code dialog and main menu.
import * as THREE from 'three';
import { colors } from './assembly';
import { SFX } from './audio';
import { C, MAX_PARTS, budget, calcStats, migrate, newId, setC, setNextId, spent, validCreature } from './creature';
import { pushUndo, rebuildAll, renderSel, resetBlank, setPlacing } from './editor';
import { startLand } from './land';
import { CATS, DESC, PARTS, mesh } from './parts';
import { camera, controls } from './scene';
import { game } from './state';
import { startSwim, stopSwim } from './swim';
import { $, PI, V, clamp } from './util';

export function renderStats(){
  const sp = spent(), {s, diet} = calcStats();
  $('dnaBox').textContent = `${budget() - sp} of ${budget()} left`;
  $('dnaBar').firstElementChild.style.width = clamp(sp/budget()*100,0,100) + '%';
  $('diet').textContent = diet;
  $('diet').style.color = diet.startsWith('No') ? 'var(--coral)' : 'var(--ink)';
  const LBL = {Speed:'Swim speed', Walk:'Walk speed', Agility:'Agility', Attack:'Attack', Sight:'Sight'};
  $('stats').innerHTML = Object.entries(s).map(([k,v]) => `<div class="stat"><span>${LBL[k]||k}</span><div class="meter"><i style="width:${Math.min(100,v/10*100)}%"></i></div><b>${v}</b></div>`).join('');
  for(const b of document.querySelectorAll<HTMLElement>('.pbtn')){ const d = PARTS[b.dataset.type]; const no = d.cost > budget() - sp; b.classList.toggle('dis', no); b.setAttribute('aria-disabled', String(no)); }
}
export function buildPalette(){
$('left').innerHTML = CATS.map(cat => `<h3>${cat}</h3><div class="grid">` +
  Object.entries(PARTS).filter(([,d]) => d.cat===cat).map(([k,d]) =>
    `<button class="pbtn" data-type="${k}" aria-label="${d.name}, ${d.cost} DNA"><img data-thumb="${k}" alt="" draggable="false">${d.name}<small>${d.cost} DNA</small></button>`).join('') + '</div>').join('');
}
export function syncInputs(){
  $('name').value = C.name; $('flat').value = C.body.flat;
  $('c1').value = C.body.c1; $('c2').value = C.body.c2; $('pat').value = C.body.pat;
}

export let toastT;
export function toast(msg){ const t = $('toast'); t.textContent = msg; t.style.opacity = 1; clearTimeout(toastT); toastT = setTimeout(() => t.style.opacity = 0, 2200); }

// ---------- palette thumbnails: each button shows the real 3D part in the creature's colors ----------
export const thumbR = new THREE.WebGLRenderer({antialias:true, alpha:true, preserveDrawingBuffer:true});
thumbR.setPixelRatio(Math.min(devicePixelRatio,2)); thumbR.setSize(168,136);
thumbR.toneMapping = THREE.ACESFilmicToneMapping; thumbR.toneMappingExposure = 1.2;
export const tScene = new THREE.Scene(), tCam = new THREE.PerspectiveCamera(30, 84/68, 0.01, 50);
tScene.add(new THREE.HemisphereLight(0xe8f0ff, 0x1a1c22, 0.8));
{ const l = new THREE.DirectionalLight(0xffffff, 0.9); l.position.set(2,4,3); tScene.add(l); }
export let thumbTimer = null, lastThumbKey = '';
export function queueThumbs(){ clearTimeout(thumbTimer); thumbTimer = setTimeout(renderThumbs, 120); }
export function renderThumbs(){
  const key = C.body.c1 + C.body.c2; if(key === lastThumbKey) return; lastThumbKey = key;
  const col = colors(), box = new THREE.Box3(), size = new V(), ctr = new V();
  const capMat = new THREE.MeshStandardMaterial({color:C.body.c1, roughness:0.4});
  for(const type of Object.keys(PARTS)){
    const g = PARTS[type].build(col);
    g.updateMatrixWorld(true); box.setFromObject(g); box.getSize(size); box.getCenter(ctr);
    const cap = mesh(new THREE.SphereGeometry(0.5,32,16,0,2*PI,0,0.55), capMat); cap.position.y = -0.43;
    const grp = new THREE.Group(); grp.add(cap, g); tScene.add(grp);
    const r = Math.max(size.x, size.y, size.z, 0.35);
    const dist = r*2.3 + 0.25;
    tCam.position.set(ctr.x + dist*0.55, ctr.y + dist*0.35, ctr.z + dist*0.75); tCam.lookAt(ctr.x, ctr.y*0.9, ctr.z);
    grp.updateMatrixWorld(true);
    if(g.userData.anim) g.userData.anim({t:0.7, ph:0.7, turn:0, dt:0, swim:0.3, land:false, air:false, look:tCam.position.clone()});
    thumbR.render(tScene, tCam);
    const img = document.querySelector<HTMLImageElement>(`img[data-thumb="${type}"]`); if(img) img.src = thumbR.domElement.toDataURL('image/png');
    tScene.remove(grp);
    grp.traverse((o: any) => { if(o.geometry) o.geometry.dispose(); if(o.material && o.material!==capMat) o.material.dispose(); });
  }
  capMat.dispose();
}
export function setHint(t?){ $('hint').textContent = t || 'Drag the white bones to reshape · Scroll on a bone to fatten it · Drag the yellow end arrows out to add bones, in to remove them · Drag a part from the left onto the cell (or click it, then click the cell) · Scroll on a part to resize it · Parts snap to the center line (hold Alt to place freely) · Drag a part off the cell to remove it · Drag empty space to orbit'; }
// ---------- part info card on hover ----------
export const tip = $('tip');
export function showTip(btn){
  const k = btn.dataset.type, d = PARTS[k], left = budget() - spent();
  const chips = [];
  if(d.diet) chips.push(`<span class="chip diet">Eats ${d.diet==='herb'?'plants':'meat'}</span>`);
  for(const [key,label] of [['spd','Swim speed'],['walk','Walk speed'],['glide','Glide'],['agi','Agility'],['atk','Attack'],['sight','Sight']]) if(d[key]) chips.push(`<span class="chip">${label} +${d[key]}</span>`);
  if(d.drain) chips.push('<span class="chip">Drains health</span>');
  const img = btn.querySelector('img');
  tip.innerHTML = `<div class="hd"><img alt="" src="${img && img.src ? img.src : ''}"><div><b>${d.name}</b><span class="cat">${d.cat}</span><div class="cost">${d.cost} DNA · ${d.cost*2} as a mirrored pair</div></div></div>
    <p>${DESC[k]||''}</p><div class="chips">${chips.join('')}</div>
    ${d.cost > left ? `<div class="warn">Not enough DNA — you have ${left} left</div>` : '<div class="how">Drag onto the cell, or click then click the cell</div>'}`;
  tip.classList.add('show'); tip.setAttribute('aria-hidden','false');
  const r = btn.getBoundingClientRect(), lp = $('left').getBoundingClientRect(), th = tip.offsetHeight, tw = tip.offsetWidth;
  if(innerWidth > 760){ tip.style.left = (lp.right + 10) + 'px'; tip.style.top = clamp(r.top + r.height/2 - th/2, 70, innerHeight - th - 10) + 'px'; }
  else { tip.style.left = clamp(r.left + r.width/2 - tw/2, 8, innerWidth - tw - 8) + 'px'; tip.style.top = Math.max(8, lp.top - th - 8) + 'px'; }
}
export function hideTip(){ tip.classList.remove('show'); tip.setAttribute('aria-hidden','true'); }
export function syncMute(){ for(const id of ['muteBtn','muteBtn2']){ $(id).textContent = SFX.muted ? 'Sound off' : 'Sound on'; $(id).classList.toggle('on', !SFX.muted); } }
export const dlg = $('dlg');
// ---------- main menu: the creature slowly turns behind it ----------
export function openMenu(){
  if(game.swimming) stopSwim();
  game.inMenu = true; setPlacing(null); game.selected = null; game.selBone = null; renderSel(); hideTip();
  for(const id of ['top','left','right','hint']) $(id).classList.add('hidden');
  $('menu').classList.remove('hidden');
  const parts = C.parts.reduce((a,p) => a + (p.sym?2:1), 0);
  $('menuInfo').textContent = `${C.name} · ${parts} part${parts===1?'':'s'} · ${C.earned||0} DNA earned`;
  $('mSound').textContent = SFX.muted ? 'Sound off' : 'Sound on';
  controls.autoRotate = true; controls.autoRotateSpeed = 0.8; controls.enabled = false;
  camera.position.set(-3.2, 2.2, 6.2); controls.target.set(0,0,0);
  menuView();
}
// push the creature to the right of the menu column on wide screens
export function menuView(){
  if(game.inMenu && innerWidth > 600) camera.setViewOffset(innerWidth, innerHeight, -innerWidth*0.2, 0, innerWidth, innerHeight);
  else camera.clearViewOffset();
}
export function closeMenu(){
  game.inMenu = false; $('menu').classList.add('hidden'); $('howPanel').classList.add('hidden');
  for(const id of ['top','left','right','hint']) $(id).classList.remove('hidden');
  controls.autoRotate = false; controls.enabled = true;
  menuView();
}
export function initUI(){
for(const id of ['muteBtn','muteBtn2']) $(id).onclick = () => { SFX.toggle(); syncMute(); };
syncMute();
$('drawerBtn').onclick = () => $('right').classList.toggle('open');
$('saveBtn').onclick = () => { $('dlgTitle').textContent = 'Creature code — copy to keep or share'; $('dlgText').value = JSON.stringify(C); $('dlgApply').classList.add('hidden'); dlg.showModal(); };
$('loadBtn').onclick = () => { $('dlgTitle').textContent = 'Paste creature code'; $('dlgText').value = ''; $('dlgApply').classList.remove('hidden'); dlg.showModal(); };
$('dlgClose').onclick = () => dlg.close();
$('dlgCopy').onclick = async () => { try { await navigator.clipboard.writeText($('dlgText').value); toast('Copied'); } catch(e){ $('dlgText').select(); toast('Press Ctrl+C to copy'); } };
$('dlgApply').onclick = () => {
  try {
    const d = migrate(JSON.parse($('dlgText').value));
    if(!validCreature(d)) throw 0;
    d.parts = d.parts.filter(p => PARTS[p.type] && isFinite(p.u) && isFinite(p.th)).slice(0, MAX_PARTS);
    d.name = String(d.name||'Unnamed').slice(0,18);
    pushUndo(); setC(d); setNextId(Math.max(0,...C.parts.map(p=>+p.id||0)) + 1); C.parts.forEach((p,i) => { if(!(+p.id)) p.id = newId(); });
    game.selected = null; game.selBone = null; rebuildAll(true); dlg.close();
  } catch(e){ toast('That code is not a valid creature'); }
};
addEventListener('resize', menuView);
$('mPlay').onclick = () => { closeMenu(); startSwim(); };
$('mLand').onclick = () => { closeMenu(); startLand(); };
$('mEdit').onclick = () => { closeMenu(); camera.position.set(4.2,3.2,5.2); };
$('mNew').onclick = () => { resetBlank(); closeMenu(); camera.position.set(4.2,3.2,5.2); toast('New blank cell — add parts from the left'); SFX.pop(); };
$('mHow').onclick = () => $('howPanel').classList.toggle('hidden');
$('mSound').onclick = () => { SFX.toggle(); syncMute(); $('mSound').textContent = SFX.muted ? 'Sound off' : 'Sound on'; };
$('menuBtn').onclick = openMenu;
$('exitSwim').onclick = stopSwim;
}
