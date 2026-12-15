'use strict';
/* Orbit camera, view presets and pointer input. */

function persp(fovy, asp, n, f){ const t = 1/Math.tan(fovy/2);
  return new Float32Array([t/asp,0,0,0, 0,t,0,0, 0,0,(f+n)/(n-f),-1, 0,0,2*f*n/(n-f),0]); }
function lookAt(e, c){
  let zx=e[0]-c[0], zy=e[1]-c[1], zz=e[2]-c[2], l=Math.hypot(zx,zy,zz); zx/=l; zy/=l; zz/=l;
  let xx=zz, xy=0, xz=-zx; l=Math.hypot(xx,xz); xx/=l; xz/=l;       /* up = +y */
  const yx=zy*xz-zz*xy, yy=zz*xx-zx*xz, yz=zx*xy-zy*xx;
  return {m:new Float32Array([xx,yx,zx,0, xy,yy,zy,0, xz,yz,zz,0,
    -(xx*e[0]+xy*e[1]+xz*e[2]), -(yx*e[0]+yy*e[1]+yz*e[2]), -(zx*e[0]+zy*e[1]+zz*e[2]), 1]), right:[xx,xy,xz], up:[yx,yy,yz]};
}
function mul(a, b){ const o = new Float32Array(16);
  for(let c = 0; c < 4; c++) for(let r = 0; r < 4; r++) o[c*4+r] = a[r]*b[c*4] + a[4+r]*b[c*4+1] + a[8+r]*b[c*4+2] + a[12+r]*b[c*4+3];
  return o; }
function viewOf(name){
  if(S.shape === 'bowl'){             /* targets in screen space (y up), measured from the rim (3 m above the bottom by default) */
    const H = S.bowlDepth, e = 3 - H;  /* a shallower dish: the aim comes down with the rim, the eye a little less */
    if(name === 'entrance') return {yaw:0, pitch:0.32, dist:12.5, t:[0,H+0.2,0], wide:1.2};
    if(name === 'inside') return {yaw:0, pitch:1.35, dist:10 - 0.5*e, t:[0,H-0.5,0], wide:1.1};
    if(name === 'side') return {yaw:-Math.PI/2, pitch:0.02 + 0.06*e, dist:13, t:[0,H+0.8,0], wide:1.2};
    return {yaw:-0.72, pitch:0.62, dist:13, t:[0,H,0], wide:1.25};
  }
  const d = DEPTH;
  if(name === 'entrance') return {yaw:0, pitch:0, dist:d*0.54 + 3.2, t:[0,0,d*0.54], wide:1.12};
  if(name === 'inside') return {yaw:0, pitch:-0.02, dist:d*0.56 - 0.6, t:[0,-0.3,d*0.56], wide:1};
  if(name === 'side') return {yaw:-Math.PI/2, pitch:0.05, dist:6.5 + d*0.5, t:[0,0,d/2], wide:1.15};
  return {yaw:-0.72, pitch:0.36, dist:5.4 + d*0.76, t:[0,-0.2,d/2], wide:1.25};
}
/* bowl: simulation (x, y, z) is drawn at (x, z, -y), so the bowl's axis z stands up on screen */
const BOWL_M = new Float32Array([1,0,0,0, 0,0,-1,0, 0,1,0,0, 0,0,0,1]);
const toSim = w => [w[0], -w[2], w[1]];
let curView = null, orbiting = false;
function setOrbit(on){
  orbiting = on;
  if(on){ goal = null; clearViewButtons(); }
  $('#orbit').setAttribute('aria-pressed', String(on));
}
$('#orbit').addEventListener('click', () => setOrbit(!orbiting));
const cam = {yaw:0, pitch:0, dist:10, t:[0,0,5]};
let goal = null;
function setView(name, instant){
  setOrbit(false);
  const v = viewOf(name), portrait = canvas.clientWidth < canvas.clientHeight * 0.85;
  const g = {yaw:v.yaw, pitch:v.pitch, dist:v.dist * (portrait ? v.wide : 1), t:v.t.slice()};
  if(!instant) g.yaw = cam.yaw + Math.atan2(Math.sin(g.yaw-cam.yaw), Math.cos(g.yaw-cam.yaw));
  if(instant){ Object.assign(cam, g); goal = null; } else goal = g;
  curView = name;
  document.querySelectorAll('[data-view]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.view === name)));
}
function clearViewButtons(){ redraw = true; curView = null; document.querySelectorAll('[data-view]').forEach(b => b.setAttribute('aria-pressed', 'false')); }

const ptrs = new Map(); let pinch = 0;
canvas.addEventListener('pointerdown', e => { canvas.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, [e.clientX, e.clientY]); pinch = 0; });
canvas.addEventListener('pointermove', e => {
  const p = ptrs.get(e.pointerId); if(!p) return;
  const dx = e.clientX - p[0], dy = e.clientY - p[1]; p[0] = e.clientX; p[1] = e.clientY;
  if(ptrs.size === 1){
    cam.yaw -= dx*0.006; cam.pitch = Math.max(-1.45, Math.min(1.45, cam.pitch + dy*0.006));
    setOrbit(false); goal = null; clearViewButtons();
  } else if(ptrs.size === 2){
    const a = [...ptrs.values()], d = Math.hypot(a[0][0]-a[1][0], a[0][1]-a[1][1]);
    if(pinch > 0) cam.dist = Math.max(1.5, Math.min(40, cam.dist * pinch / d));
    pinch = d; setOrbit(false); goal = null; clearViewButtons();
  }
});
const up = e => { ptrs.delete(e.pointerId); pinch = 0; };
canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
canvas.addEventListener('wheel', e => { e.preventDefault(); cam.dist = Math.max(1.5, Math.min(40, cam.dist * Math.exp(e.deltaY*0.0012))); setOrbit(false); goal = null; clearViewButtons(); }, {passive:false});
