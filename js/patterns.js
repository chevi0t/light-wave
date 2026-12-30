'use strict';
/* The choreography: where each spotlight points and how bright it is. Add new patterns in evalMode(). */

function hsv(h, s, v, o){
  h = (h - Math.floor(h)) * 6;
  const i = Math.floor(h), f = h - i, p = v*(1-s), q = v*(1-f*s), t = v*(1-(1-f)*s);
  if(i===0){o[0]=v;o[1]=t;o[2]=p}else if(i===1){o[0]=q;o[1]=v;o[2]=p}else if(i===2){o[0]=p;o[1]=v;o[2]=t}
  else if(i===3){o[0]=p;o[1]=q;o[2]=v}else if(i===4){o[0]=t;o[1]=p;o[2]=v}else{o[0]=v;o[1]=p;o[2]=q}
}
const lightCol = [1,1,1];            /* the single colour picked on the colour wheel */
function setLightColor(){ hsv(S.hue, S.sat, 1, lightCol); }
setLightColor();
const colTmp = [0,0,0];
const PRIMARY = [[1.8,0.09,0.05], [0.09,1.8,0.14], [0.09,0.22,1.8]];   /* red, green, blue: three neighbours add up to white */
const primaryOf = f => (f.iz + f.per) % 3;
/* Linear RGB stops, interpolated across a moving wave. */
const PALETTES = {
  pearl:[[0.19,0.17,0.79],[0.48,0.44,0.94],[0.65,0.72,1.03],[0.74,0.8,1.14]],
  lime:[[0.005,1,0.35],[0.48,1.15,0.018],[1,1,0.015],[1.4,0.5,0.004]],
  polar:[[0.008,1.45,0.43],[0.003,0.72,1],[0.13,0.04,1.3],[0.95,0.03,1.1]],
  neon:[[0.002,0.95,1.8],[0.026,0.055,1.9],[0.48,0.004,1.65],[1.7,0.004,0.55]],
  tide:[[0.005,0.05,1.3],[0.002,0.58,1.4],[0.006,1.3,0.68],[0.33,1.4,0.78]],
  dusk:[[0.17,0.004,0.75],[1.2,0.012,0.36],[1.8,0.14,0.013],[1.6,0.8,0.09]],
  frost:[[0.04,0.26,1],[0.31,0.73,1.25],[0.72,1.1,1.45],[1.2,1.3,1.4]]
};
function pickColor(a, f){
  const palette = PALETTES[S.color];
  if(palette){
    const t = 1.5 + 1.5*Math.sin(a), j = Math.min(2, Math.floor(t));
    const to = PALETTES[AUTO.palette];
    for(let i=0; i<3; i++){
      const c = palette[j][i] + (palette[j+1][i] - palette[j][i])*(t-j);
      colTmp[i] = to ? c + (to[j][i] + (to[j+1][i] - to[j][i])*(t-j) - c)*AUTO.w : c;
    }
  }
  else if(S.color === 'rgb'){ const c = PRIMARY[primaryOf(f)]; for(let i = 0; i < 3; i++) colTmp[i] = c[i]*AUTO.tint[i]; }
  else if(S.color === 'phase') hsv(a / TAU + AUTO.hue, 0.82, 1, colTmp);       /* the wave's timing shown as hue */
  else { colTmp[0]=lightCol[0]; colTmp[1]=lightCol[1]; colTmp[2]=lightCol[2]; }
  /* サビ: a single colour opens up into the wave's hues */
  if(fx.excite > 0.01 && S.color === 'single'){
    hsv(a / TAU, 0.8, 1, exTmp); const w = 0.75*fx.excite;
    for(let i = 0; i < 3; i++) colTmp[i] += (exTmp[i] - colTmp[i]) * w;
  }
  /* 声→色: while someone sings, the light warms toward amber */
  if(fx.vocal > 0.01){ const w = 0.65*fx.vocal; colTmp[0] += (1.25 - colTmp[0])*w; colTmp[1] += (0.72 - colTmp[1])*w; colTmp[2] += (0.38 - colTmp[2])*w; }
}
const exTmp = [0,0,0];
const amb = [0,0,0];
function writeInst(k, px,py,pz, dx,dy,dz, r,g,b, focused){
  const l = Math.hypot(dx,dy,dz) || 1; dx/=l; dy/=l; dz/=l;
  inst[k*STRIDE+13] = focused ? l : 0;
  let L, nx, ny, nz = 0;
  if(S.shape === 'bowl'){
    /* the dish below the rim is convex, so the ray leaves it once: through the side, or over the rim into the open */
    const H = S.bowlDepth, n = S.bowlShape;
    let hi = dz > 1e-6 ? (H - pz) / dz : 2 * BOWL_R + H + 1;
    if(bowlF(px + dx*hi, py + dy*hi, Math.min(pz + dz*hi, H)) <= 0){ L = BOWL_SKY; nx = ny = 0; }
    else {
      let lo = 0;
      for(let it = 0; it < 22; it++){ const m = 0.5*(lo + hi); if(bowlF(px + dx*m, py + dy*m, pz + dz*m) > 0) hi = m; else lo = m; }
      L = hi;
      const hx = px + dx*L, hy = py + dy*L, hz = pz + dz*L, rr = Math.hypot(hx, hy) || 1e-6;
      const gr = Math.pow(rr / BOWL_R, n - 1) / BOWL_R, gz = Math.pow(Math.abs(H - hz) / H, n - 1) / H, gl = Math.hypot(gr, gz) || 1;
      nx = -gr/gl * hx/rr; ny = -gr/gl * hy/rr; nz = gz/gl;
    }
    const o = k * STRIDE;
    inst[o]=px; inst[o+1]=py; inst[o+2]=pz; inst[o+3]=dx; inst[o+4]=dy; inst[o+5]=dz; inst[o+6]=Math.max(L,0);
    inst[o+7]=r; inst[o+8]=g; inst[o+9]=b; inst[o+10]=nx; inst[o+11]=ny; inst[o+12]=nz;
    amb[0]+=r; amb[1]+=g; amb[2]+=b;
    return;
  }
  if(S.shape === 'box'){
    const tx = dx > 1e-6 ? (HX-px)/dx : dx < -1e-6 ? (-HX-px)/dx : 1e9;
    const ty = dy > 1e-6 ? (HY-py)/dy : dy < -1e-6 ? (-HY-py)/dy : 1e9;
    L = tx; nx = dx > 0 ? -1 : 1; ny = 0;
    if(ty < L){ L = ty; nx = 0; ny = dy > 0 ? -1 : 1; }
  } else {
    /* curved wall: where the ray leaves the circle (the lamp sits just inside it) */
    const R = CYL_R, qx = px, qy = py;
    const a = dx*dx + dy*dy, bh = qx*dx + qy*dy, c = qx*qx + qy*qy - R*R;
    L = a > 1e-9 ? (-bh + Math.sqrt(Math.max(bh*bh - a*c, 0))) / a : 1e9;
    const hx = qx + dx*L, hy = qy + dy*L, hl = Math.hypot(hx, hy) || 1;
    nx = -hx/hl; ny = -hy/hl;
  }
  const tz = dz > 1e-6 ? (DEPTH-pz)/dz : dz < -1e-6 ? (0-pz)/dz : 1e9;
  if(tz < L){ L = tz; nx = 0; ny = 0; nz = dz > 0 ? -1 : 0; } /* entrance side is open: no wall spot */
  const o = k * STRIDE;
  inst[o]=px; inst[o+1]=py; inst[o+2]=pz; inst[o+3]=dx; inst[o+4]=dy; inst[o+5]=dz; inst[o+6]=Math.max(L,0);
  inst[o+7]=r; inst[o+8]=g; inst[o+9]=b; inst[o+10]=nx; inst[o+11]=ny; inst[o+12]=nz;
  amb[0]+=r; amb[1]+=g; amb[2]+=b;
}
/* patterns whose lenses focus on the point they aim at */
const FOCUSED = new Set(['silk','firefly','star','moon','heart','rain']);
const ev = {dx:0, dy:0, dz:0, I:1, a:0};
/* Targets have their own trajectories. Compute them once, so even lamps
   with different audio delays agree on the exact same point in space. */
const fireflies = [];
function moveFireflies(phase, k, arms){
  const bowl = S.shape === 'bowl';
  const count = Math.max(3, Math.min(Math.round(DEPTH*(0.9+0.5*arms)), Math.floor(fixtures.length/7)));
  const swing = Math.min(2, S.amp*fx.amp);
  const span = bowl ? 3.3 : DEPTH-0.8;
  const travel = Math.min(1.65, span*0.24)*swing;
  for(let i=0; i<count; i++){
    const fly = fireflies[i] || (fireflies[i] = {});
    const a = TAU*fract((i+1)*0.618034), b = TAU*fract((i+1)*0.414214);
    const seed = fract((i+1)*0.754878);
    const t = phase*(0.46 + 0.36*seed);
    const radius = (bowl ? 1.72 : 1.04)*Math.sqrt(fract((i+1)*0.324718));
    const x = radius*Math.cos(a) + swing*(0.48*Math.sin(t+b)+0.11*Math.sin(2.8*t+a));
    const y = radius*Math.sin(a) + swing*(0.39*Math.cos(1.17*t+a)+0.11*Math.sin(3*t+b));
    const scale = Math.min(1, (bowl ? 2.7 : 1.6)/Math.hypot(x, y));
    const drift = 0.84*Math.sin(0.71*t+a)+0.16*Math.sin(1.31*t+b);
    const along = (i+0.5)/count*(span-2*travel) + travel*(1+drift);
    fly.x = x*scale; fly.y = y*scale;
    fly.z = (bowl ? S.bowlDepth+0.2 : 0.4) + along;
    const pulse = 0.5 + 0.5*Math.sin(phase*(0.76+seed*0.4) + b + k*span*(i+0.5)/count);
    fly.light = pulse**4;
    fly.color = b+0.32*Math.sin(t);
  }
  fireflies.length = count;
}
function smoothGate(x){
  x = Math.max(0, Math.min(1, x));
  return x*x*(3-2*x);
}
/* Prefer nearby, bright targets. A stable bias per lamp and target spreads
   handoffs over time and draws support from several rows and sides. The
   upward-facing bowl needs less penalty for distance along its vertical axis. */
function fireflyAim(f){
  const axial = S.shape==='bowl' ? 0.09 : 0.65;
  let best = Infinity, second = Infinity, target;
  for(let i=0; i<fireflies.length; i++){
    const fly = fireflies[i];
    const dx = fly.x-f.p[0], dy = fly.y-f.p[1], dz = fly.z-f.z;
    const bias = fract(f.rnd*(i+1)*13.17);
    const cost = axial*dz*dz + 0.14*(dx*dx+dy*dy) + 3.4*bias - 1.4*fly.light;
    if(cost < best){ second = best; best = cost; target = fly; }
    else if(cost < second) second = cost;
  }
  ev.dx = target.x-f.p[0]; ev.dy = target.y-f.p[1]; ev.dz = target.z-f.z;
  // Black out before redirecting a lamp. Other lamps keep tracking the same point.
  const fade = smoothGate((second-best-0.12)/0.85);
  ev.I = 0.095*target.light*fade*smoothGate((6-best)/3);
  ev.a = target.color;
}

/* Interpolate fixed random samples along the animation phase. Nearby lamps can share
   the same gust, and pausing or reversing the animation retraces the same path. */
function driftNoise(x){
  const i = Math.floor(x), t = x - i;
  const a = fract(Math.sin(i * 127.1 + 31.7) * 43758.5453);
  const b = fract(Math.sin((i + 1) * 127.1 + 31.7) * 43758.5453);
  const w = t*t*t * (t * (6*t - 15) + 10);
  return 2 * (a + (b - a) * w) - 1;
}
const hash = (a, b) => fract(Math.sin(a*127.1 + b*311.7 + 17.3) * 43758.5453);
/* 光で象る: solid figures that turn and travel through the room, so they hold up from every side.
   They live in their own frame: x right, y up and z along the depth, from the figure's centre.
   In the bowl, whose axis stands upright on screen, they float above the rim. */
const STAR_AXES = [[0,1,1.618],[0,1,-1.618],[1,1.618,0],[1,-1.618,0],[1.618,0,1],[-1.618,0,1]].map(v => v.map(c => c/1.902));   /* 12 spikes, evenly spread */
const fig = {x:0, y:0, z:0};
/* how far a lamp may sit from a ray it draws, in metres, so that sparse columns still find one */
const strokeTol = () => Math.max(0.19, 0.55*(S.shape === 'box' ? 3.6/Math.max(S.rows - 1, 1) : TAU*(S.shape === 'bowl' ? BOWL_R : CYL_R)/colCount));
const figZ = f => S.shape === 'bowl' ? -f.p[1] : f.z;
function seeFrom(f, cx, cy, cz){              /* the lamp as seen from the figure's centre */
  const bowl = S.shape === 'bowl';
  fig.x = f.p[0] - cx; fig.y = (bowl ? f.z - S.bowlDepth - 1 : f.p[1]) - cy; fig.z = figZ(f) - cz;
}
function aimFrom(x, y, z){                    /* from there to a point of the figure */
  x -= fig.x; y -= fig.y; z -= fig.z;
  ev.dx = x;
  if(S.shape === 'bowl'){ ev.dy = -z; ev.dz = y; } else { ev.dy = y; ev.dz = z; }
}
/* An outline swelled into a solid: slices parallel to it shrink toward the front and the back, thick deep.
   c: points with their outward normal. */
function outline(n, at){
  const c = [];
  for(let i = 0; i < n; i++){
    const a = at(TAU*(i - 0.5)/n), b = at(TAU*(i + 0.5)/n), m = at(TAU*i/n);
    let nx = b[1] - a[1], ny = a[0] - b[0];
    if(nx*m[0] + ny*m[1] < 0){ nx = -nx; ny = -ny; }
    c.push([m[0], m[1], nx, ny, nx*m[0] + ny*m[1]]);
  }
  return c;
}
const HEART = outline(72, a => [Math.sin(a)**3, (13*Math.cos(a) - 5*Math.cos(2*a) - 2*Math.cos(3*a) - Math.cos(4*a) + 2)/16]);
const GLOBE = outline(48, a => [Math.sin(a), Math.cos(a)]);
const touch = {x:0, y:0, z:0, w:0};
/* The point where a beam from (x, y, z) grazes the solid on the slice at angle s. Beams that only graze
   pile up into a bright skin and leave the inside darker. pref (0..1) shares the skin out among the lamps. */
function graze(c, thick, x, y, z, s, pref){
  const n = c.length, cs = Math.cos(s), sn = Math.sin(s), a = thick*cs, b = sn*(thick*sn - z);
  const g = q => a*(q[2]*(cs*q[0] - x) + q[3]*(cs*q[1] - y)) + b*q[4];
  let best = 9, second = 9, p = c[n-1], g0 = g(p);
  for(let i = 0; i < n; i++){
    const q = c[i], g1 = g(q);
    if((g0 > 0) !== (g1 > 0)){
      const t = g0/(g0 - g1), off = Math.abs(fract((i - 1 + t)/n - pref + 0.5) - 0.5);
      if(off < best){ second = best; best = off; touch.x = cs*(p[0] + (q[0] - p[0])*t); touch.y = cs*(p[1] + (q[1] - p[1])*t); }
      else if(off < second) second = off;
    }
    p = q; g0 = g1;
  }
  touch.z = thick*sn;
  touch.w = best < 1 ? smoothGate((second - best)/0.04) : 0;     /* dark while it moves to another part of the skin */
}
function evalMode(mode, f, ph, k, A, arms){
  const p = f.p, z = f.z;
  ev.I = 1; ev.dz = 0;
  if(mode === 'firefly'){
    fireflyAim(f);
    return;
  } else if(mode === 'silk'){
    // Stagger the aim along z within each row so the crossing points trace a continuous fold.
    const bowl = S.shape==='bowl';
    const strand = Math.floor(f.per/2)%arms;
    const offset = (strand - (arms-1)*0.5)/arms;
    const stagger = fract((f.per + 0.5)*0.618034);
    const u = bowl ? DEPTH*(f.iz+stagger)/NZ : z + 0.3*(stagger-0.5);
    const a = k*u - ph*0.6 + offset*2.25;
    const fold = a + 0.54*Math.sin(a*1.6+ph*0.78);
    const swing = Math.min(1.7,A);
    const x = swing*(0.43*Math.cos(fold)+0.12*Math.sin(3.1*a+ph)+0.46*offset);
    const y = swing*(0.52*Math.sin(fold)+0.12*Math.sin(2*a-ph*0.42)+0.38*offset);
    const envelope = Math.sin(Math.PI*u/DEPTH);
    const depth = u + envelope*Math.sin(1.55*a+ph*0.37)*Math.min(0.56, 0.87/k);
    ev.dx = x-p[0]; ev.dy = y-p[1]; ev.dz = depth-z;
    if(bowl){
      ev.dx = (depth-DEPTH/2)*0.72-p[0]; ev.dy = x-p[1]; ev.dz = S.bowlDepth+1.35+y-z;
    }
    const fromTop = Math.min(1,Math.max(0,(p[1]+0.3)*0.5));
    // A brighter bank above the audience casts long folds. Keep both walls active in two-sided rooms.
    const weight = S.shape === 'box' && S.faces !== 'lr' ? (f.face === 3 ? 1.7 : f.face === 2 ? 0.6 : 0.1) : 1;
    ev.I = weight*(bowl ? 1 : 0.15 + 0.6*fromTop**3)*(0.83+0.14*Math.cos(a*2+ph));
    ev.a = 0.95*Math.sin(a*0.77 + ph*0.65) + offset - 0.38;
    return;
  } else if(mode === 'star'){
    /* Rays through one point make a star with spikes on every side. Only lamps close to one of its turning
       axes are lit. The stars circle the room one behind the other. */
    const bowl = S.shape === 'bowl', n = bowl ? 1 : arms + 1, span = bowl ? 4.4 : DEPTH;
    const u = figZ(f)/span + (bowl ? 0.5 : 0), j = Math.min(n - 1, Math.max(0, Math.floor(u*n)));
    const th = 0.6*ph + j*2.4, r = Math.min(1, 0.5*A), sway = 0.32*Math.sin(0.5*ph + j*1.9);
    seeFrom(f, r*Math.cos(th), r*Math.sin(th), ((j + 0.5 + sway)/n - (bowl ? 0.5 : 0))*span);
    const l = Math.hypot(fig.x, fig.y, fig.z);
    const t1 = 0.7*ph + j, t2 = 0.45*ph + j*1.3, c1 = Math.cos(t1), s1 = Math.sin(t1), c2 = Math.cos(t2), s2 = Math.sin(t2);
    const x1 = (fig.x*c1 - fig.y*s1)/l, y1 = (fig.x*s1 + fig.y*c1)/l, z0 = fig.z/l;
    const x = x1*c2 - z0*s2, z = x1*s2 + z0*c2;
    let top = 0, axis = 0;
    for(let q = 0; q < STAR_AXES.length; q++){ const v = STAR_AXES[q], d = Math.abs(x*v[0] + y1*v[1] + z*v[2]); if(d > top){ top = d; axis = q; } }
    const off = Math.acos(Math.min(top, 1))*l;               /* metres from the ray, at the lamp */
    aimFrom(0, 0, 0);
    ev.I = (bowl ? 4.5 : 3.2)*smoothGate((strokeTol()*1.15 - off)/0.12)*smoothGate((5.5 - l)/2.5)*(0.65 + 0.35*Math.sin(3.1*ph + axis*2.1 + j));
    ev.a = j*1.7 + axis*0.35 + 0.4*ph;
    return;
  } else if(mode === 'moon'){
    const bowl = S.shape === 'bowl', r = Math.min(1.35, 0.25 + 0.7*A);
    seeFrom(f, 0.28*Math.sin(0.41*ph), 0.22*Math.sin(0.63*ph), (bowl ? 0 : DEPTH/2) + (bowl ? 0.6 : Math.max(0, DEPTH/2 - 2))*Math.sin(0.27*ph));
    const near = smoothGate((2.3 - Math.abs(fig.z))/0.9);
    aimFrom(0, 0, 0); ev.I = 0; ev.a = 0;
    if(near < 0.01) return;
    /* the beams touch the globe on slices that stream from front to back while the globe turns */
    const ct = Math.cos(0.3*ph), st = Math.sin(0.3*ph), v = fract(f.rnd*7.31 + 0.045*ph);
    graze(GLOBE, 1, (fig.x*ct - fig.z*st)/r, fig.y/r, (fig.x*st + fig.z*ct)/r, Math.asin(1.96*v - 0.98), f.rnd);
    const tx = touch.x*ct + touch.z*st, tz = touch.z*ct - touch.x*st;
    aimFrom(r*tx, r*touch.y, r*tz);
    /* the sun goes round it: only the side it reaches is lit, so the phase differs with where you stand */
    const sun = 0.55*ph, day = tx*Math.sin(sun)*0.94 + touch.y*0.3 - tz*Math.cos(sun)*0.94;
    ev.I = touch.w*near*smoothGate(v*14)*smoothGate((1 - v)*14)*1.3*(0.012 + smoothGate(day*1.7 + 0.1));
    ev.a = 1.6*day - 0.5;
    return;
  } else if(mode === 'heart'){
    /* Seen along the room every beam grazes the same heart; leaning them to and fro along the depth weaves
       a rounded body with a waist at each end. It travels the room, and each beat sends rings out both ways. */
    const bowl = S.shape === 'bowl', b = fract(0.2*ph);
    const beat = Math.exp(-(((b - 0.1)/0.045)**2)) + 0.6*Math.exp(-(((b - 0.28)/0.055)**2));
    const len = bowl ? S.bowlDepth : DEPTH, zc = len*(bowl ? 0.75 : 0.45 + 0.27*Math.sin(0.3*ph));
    const lean = (bowl ? 0 : 0.75)*((f.per + f.iz)%2 ? 1 : -1)*(0.75 + 0.25*Math.sin(0.5*ph)), to = z + 1.6*lean - zc;
    const body = Math.exp(-((to/(bowl ? 0.8 : 1.15))**2)), run = Math.abs(to) - 1 - 7*Math.max(0, b - 0.1);
    const ring = b > 0.1 ? 0.55*Math.exp(-((run/0.3)**2))*(1 - b)**1.5 : 0, I = body*(0.75 + 0.9*beat) + ring;
    ev.dx = -p[0]; ev.dy = -p[1]; ev.I = 0; ev.a = 0;
    if(I > 0.01){
      const r = Math.min(1.5, 0.3 + 0.8*A)*(0.72 + 0.2*body + 0.13*beat)*Math.min(1, f.rxy/1.97);
      const turn = 0.3*Math.sin(0.55*ph) + 0.12*Math.sin(1.1*to - 1.3*ph), ct = Math.cos(turn), st = Math.sin(turn);
      graze(HEART, 1, (p[0]*ct + p[1]*st)/r, (p[1]*ct - p[0]*st)/r, 0, 0, fract(f.rnd + 0.03*ph));
      ev.dx = r*(touch.x*ct - touch.y*st) - p[0]; ev.dy = r*(touch.x*st + touch.y*ct) - p[1];
      ev.dz = lean*Math.hypot(ev.dx, ev.dy);
      ev.I = touch.w*1.15*I;
      ev.a = 0.9*touch.y + 0.8*to - 0.7*ph;
    }
  } else if(mode === 'rain'){
    /* Slanting drops from the upper lamps, blown about by gusts that run along the room. Where a heavy drop
       lands, the floor lamps throw up a crown that spreads outward. The bowl rains upward. */
    const bowl = S.shape === 'bowl', zz = figZ(f);
    const gust = 0.34*A*Math.sin(0.55*k*zz - 0.9*ph), side = 0.2*A*Math.sin(0.43*ph + 0.35*k*zz);
    ev.a = k*zz*0.6 + p[0] + 0.3*ph;
    if(bowl || p[1] > 0.2){
      const tau = ph*(0.55 + 0.35*f.rnd) + f.rnd*7, n = Math.floor(tau), t = tau - n, fall = bowl ? 0.3 + 6*t : 0.15 + (p[1] + 1.95)*t*t;
      if(bowl){ ev.dx = gust*fall; ev.dy = side*fall; ev.dz = fall; } else { ev.dx = side*fall; ev.dy = -fall; ev.dz = gust*fall; if(ev.dx*p[0] > 0 && Math.abs(p[0]) > 1) ev.dx = 0; }
      ev.I = hash(f.rnd*91, n) < 0.12 + 0.1*A ? 1.7*smoothGate(t*7)*(1 - t)**1.3 : 0;
      return;
    }
    const cell = 2.4, j = Math.floor(z/cell);
    let I = 0, sum = 1e-6; ev.dx = 0; ev.dy = 1; ev.dz = 0;
    for(let q = j - 1; q <= j + 1; q++){
      const tau = 0.42*ph + hash(q, 5), n = Math.floor(tau), t = tau - n;
      const dx = p[0] - 1.9*(hash(q, n) - 0.5), dz = z - (q + 0.2 + 0.6*hash(n, q))*cell, d = Math.hypot(dx, dz);
      const w = Math.exp(-(((d - 0.15 - 2.1*t)/0.24)**2))*(1 - t)**1.6;
      I = Math.max(I, w); sum += w; ev.dx += w*0.75*dx/(d + 0.1); ev.dz += w*0.75*dz/(d + 0.1);
    }
    ev.dx /= sum; ev.dz /= sum;                /* where two crowns meet, the lamps lean between them */
    ev.I = p[1] < -0.9 ? 2.2*I : 0;
    if(ev.dx*f.n[0] < 0) ev.dx = 0;
    const l = 1.6/Math.hypot(ev.dx, ev.dy, ev.dz); ev.dx *= l; ev.dy *= l; ev.dz *= l;
    return;
  } else if(mode === 'rush'){
    // A moving band of near-axial rays travels from the back to the entrance.
    const wave = k*z + 2.8*ph;
    const streak = Math.pow(0.5+0.5*Math.cos(wave+0.36*Math.sin(arms*f.phi-ph)),6);
    const twist = 0.32+0.22*Math.cos(arms*f.phi+0.6*ph);
    ev.dx = -p[0]-twist*p[1]; ev.dy = -p[1]+twist*p[0];
    ev.dz = (S.shape === 'bowl' ? 1 : -1)*(4.2+2.7*A);
    ev.I = 0.002 + 0.28*streak;
    ev.a = arms*f.phi+0.5*ph + 0.35*wave;
  } else if(mode === 'vault'){
    // Cross side banks above eye level. Floor and ceiling form the columns.
    const wave = k*z + ph, span = 0.5+0.5*Math.cos(wave);
    const crown = Math.min(f.rxy*0.89, 0.48+Math.min(1.25, A*0.68)*(0.72+0.28*Math.sin(wave+ph)));
    const side = f.face<2;
    ev.dx = side ? -p[0] : -0.23*p[0];
    ev.dy = side ? crown-p[1] : -p[1];
    ev.dz = 0.34*Math.sin(wave + arms*f.c);
    ev.I = (0.018+1.8*span**6)*(side ? 1 : 0.7*smoothGate(Math.abs(p[0])-0.72));
    ev.a = wave*0.5 + 0.48*ph + (side ? 0 : 1.3);
  } else if(mode === 'iris'){
    /* Rotate a set of luminous sectors with depth. Every ray grazes the central aperture. */
    const spin = f.phi + 0.38*k*z - 0.55*ph;
    const ripple = arms*spin;
    const radius = Math.min(f.rxy*0.94, 0.32 + A*(0.65 + 0.18*Math.sin(ripple) + 0.13*Math.cos(k*z-ph)));
    const theta = f.phi + Math.acos(radius/f.rxy);
    ev.dx = radius*Math.cos(theta)-p[0]; ev.dy = radius*Math.sin(theta)-p[1];
    ev.dz = 0.42 + 0.35*Math.sin(ripple);
    ev.I = 0.025 + 2.9*Math.pow(0.5+0.5*Math.cos(ripple), 5);
    ev.a = spin + 0.35*Math.sin(k*z-ph);
  } else if(mode === 'braid'){
    const dir = f.per%2 ? 1 : -1;
    const u = k*z - ph, angle = dir*u + TAU*(Math.floor(f.per/2)%arms)/arms;
    const r = Math.min(A, f.rxy*0.88);
    ev.dx = r*Math.cos(angle) - p[0]; ev.dy = 0.65*r*Math.sin(angle) - p[1];
    ev.dz = 0.6*dir*Math.cos(u);
    ev.I = 0.08 + 1.9*Math.pow(0.5 + 0.5*Math.cos(arms*f.phi - angle), 4);
    ev.a = dir*1.25 + 0.55*Math.cos(u);
  } else if(mode === 'helix'){
    const a = ph + k*z + TAU * (f.per % arms) / arms, R = Math.min(A, 1.75);
    ev.dx = R*Math.cos(a) - p[0]; ev.dy = R*Math.sin(a) - p[1]; ev.a = a;
  } else if(mode === 'vortex'){
    const rc = 0.08 + 0.9 * A * (0.5 + 0.5*Math.sin(k*z - ph));
    const ta = f.phi + Math.acos(Math.min(rc / f.rxy, 1));
    ev.dx = rc*Math.cos(ta) - p[0]; ev.dy = rc*Math.sin(ta) - p[1];
    ev.a = arms*f.phi + k*z - 2*ph;
    ev.I = 0.10 + 0.95 * Math.pow(0.5 + 0.5*Math.cos(ev.a), 2);
  } else if(mode === 'bloom'){
    /* Counter-rotating targets on a smaller circle form a rosette. */
    const breath = 0.14*k*z - 0.52*ph;
    const turn = 0.32*ph + 0.48*driftNoise(0.21*ph + 47);
    const petals = arms + 3;
    const open = 0.72 + 0.22*Math.sin(breath) + 0.15*driftNoise(breath * 0.6 + 63);
    const radius = Math.min(A*open, 1.72, 0.86*f.rxy);
    const fringe = S.color === 'rgb' ? 0.18*(primaryOf(f) - 1) : 0;
    const angle = petals*turn - (petals - 1)*f.phi + 0.4*Math.sin(breath) + fringe;
    ev.dx = radius*Math.cos(angle) - p[0];
    ev.dy = radius*Math.sin(angle) - p[1];
    ev.a = angle - f.phi + 0.3*breath;
    ev.I = 0.08 + 0.88*Math.pow(0.5 + 0.5*Math.cos(angle - f.phi), 3);
  } else if(mode === 'tide'){
    /* Each crest lights a narrow ring of beams tangent to the same moving opening. */
    const flow = 0.65*k*z - ph;
    const swell = driftNoise(0.24*flow + 76);
    const crest = flow + 0.64*swell + 0.42*Math.sin(arms*f.phi + 0.35*ph);
    const radius = Math.min(0.22 + A*(0.81 + 0.08*Math.sin(crest) + 0.19*swell), 1.7, 0.86*f.rxy);
    const angle = f.phi + Math.acos(radius / f.rxy);
    ev.dx = radius*Math.cos(angle) - p[0];
    ev.dy = radius*Math.sin(angle) - p[1];
    ev.dz = 0.28*Math.cos(crest);
    ev.I = 0.015 + 1.8*Math.pow(0.5 + 0.5*Math.cos(crest), 8);
    ev.a = crest + 1.4*swell + 0.4*ph;
  } else if(mode === 'wave' || mode === 'standing'){
    const psi = f.face >= 2 ? Math.PI/2 : 0;
    let off;
    if(mode === 'wave'){ ev.a = k*z - ph + psi; off = A*Math.sin(ev.a); }
    else { ev.a = k*z + (Math.cos(ph + psi) < 0 ? Math.PI : 0); off = A*Math.sin(k*z)*Math.cos(ph + psi); }
    ev.dx = f.n[0]*4 + f.s[0]*off; ev.dy = f.n[1]*4 + f.s[1]*off;
  } else if(mode === 'sphere'){
    /* Every beam grazes one sphere at the middle of the room. No beam enters it, so the mist
       inside stays dark and the grazing points pile up into a bright shell: a hollow ball. */
    const zc = DEPTH / 2, ux = -p[0], uy = -p[1], uz = zc - z, d = Math.hypot(ux, uy, uz);
    let R = Math.min(Math.max(A, 0.3), 1.8);
    /* with the three primaries, each colour grazes a slightly different, slowly breathing radius,
       so the white shell splits into shifting rainbow fringes */
    if(S.color === 'rgb') R *= 1 + 0.08*Math.sin(ph*0.7 + primaryOf(f)*TAU/3);
    const beamR = S.width/100 + Math.tan(S.angle*0.5*Math.PI/180) * d * 0.9;       /* keep the beam's inner edge on the sphere */
    const sa = Math.min((R + beamR) / d, 0.98), ca = Math.sqrt(1 - sa*sa);
    const hx = ux/d, hy = uy/d, hz = uz/d;                                   /* toward the centre */
    const el = Math.hypot(hx, hy), e1x = -hy/el, e1y = hx/el;                /* e1 = z × h, e2 = h × e1 */
    const e2x = -hz*e1y, e2y = hz*e1x, e2z = hx*e1y - hy*e1x;
    const psi = ph + TAU*f.rnd;                                              /* where on the rim this beam grazes: spread evenly, all circling */
    const cs = Math.cos(psi)*sa, sn = Math.sin(psi)*sa;
    ev.dx = ca*hx + cs*e1x + sn*e2x; ev.dy = ca*hy + cs*e1y + sn*e2y; ev.dz = ca*hz + sn*e2z;
    const dn = ev.dx*f.n[0] + ev.dy*f.n[1];
    const far = Math.abs(uz) - (R + 1.0);                                    /* fixtures far down the room stay dark, so the ball stands alone */
    ev.I = 0.8 * Math.min(Math.max(dn/0.12, 0), 1) * (far > 0 ? Math.max(1 - far/2, 0) : 1);
    ev.a = psi;
    return;                          /* already aimed in 3D: no tilt in the bowl */
  } else if(mode === 'twist'){
    /* every beam in a cross-section runs parallel; the shared direction rotates with depth */
    const th = 0.5*(k*z + ph);
    let ux = Math.cos(th), uy = Math.sin(th);
    const dn = ux*f.n[0] + uy*f.n[1];
    if(dn < 0){ ux = -ux; uy = -uy; }
    const t = Math.min(Math.max((Math.abs(dn) - 0.2) / 0.35, 0), 1);
    ev.dx = ux; ev.dy = uy; ev.I = t*t*(3 - 2*t);      /* walls the direction skims along fade out */
    ev.a = 2*th;
  } else if(mode === 'hyper'){
    const rc = Math.min(0.45 + 0.8 * A * (0.5 + 0.5*Math.sin(ph*0.5)), 1.7);   /* the waist never closes to a point */
    const ta = f.phi + Math.acos(Math.min(rc / f.rxy, 1));
    ev.dx = rc*Math.cos(ta) - p[0]; ev.dy = rc*Math.sin(ta) - p[1]; ev.dz = 1.6*Math.cos(ph*0.5);
    ev.a = arms*f.phi + ph;
  } else if(mode === 'wings'){
    ev.a = k*z - ph;
    /* facing walls swing in opposite senses, so each centre line splits into a parallel pair;
       the two pairs together open a square window around the axis */
    const u = Math.sin(ev.a);
    const sgn = (f.face === 0 || f.face === 3) ? 1 : -1;
    const off = (sgn*1.4*A + 0.6*f.c)*u;
    ev.dx = f.n[0]*4 + f.s[0]*off; ev.dy = f.n[1]*4 + f.s[1]*off;
  } else if(mode === 'beat'){
    const psi = f.face >= 2 ? Math.PI/2 : 0;
    ev.a = k*z - ph + psi;
    const off = 0.5*A*(Math.sin(ev.a) + Math.sin(1.22*k*z - 1.1*ph + psi));
    ev.dx = f.n[0]*4 + f.s[0]*off; ev.dy = f.n[1]*4 + f.s[1]*off;

  } else if(mode === 'worm'){
    /* A funnel: beams graze a circle that shrinks toward the back wall, with ripples running into it.
       The circle's centre sits off the room axis and orbits it, further out toward the back and only
       slightly later at each depth: the tunnel bends as a whole, so the hole stays open to the entrance
       while it swings around the middle. */
    const rc = Math.min(Math.max((0.25 + 0.85*A) * (1 - 0.78*z/DEPTH) * (1 + 0.22*Math.sin(k*z - ph)), 0.1), 1.25);
    const ecc = Math.min(0.15 + 0.55*z/DEPTH, 1.75 - rc), th = ph - 0.15*k*z;
    const cx = ecc*Math.cos(th), cy = ecc*Math.sin(th);
    const vx = p[0] - cx, vy = p[1] - cy, dist = Math.hypot(vx, vy);
    const ta = Math.atan2(vy, vx) + Math.acos(Math.min(rc / dist, 1));
    ev.dx = cx + rc*Math.cos(ta) - p[0]; ev.dy = cy + rc*Math.sin(ta) - p[1]; ev.dz = 0.9;
    ev.a = arms*f.phi + k*z - ph;
  }
  if(S.shape === 'bowl') ev.dz += BOWL_LIFT * Math.hypot(ev.dx, ev.dy);   /* bowl: every beam tilts up out of it */
}
/* Sound reaction styles (S.reactStyle): how the sound is shared out among the fixtures.
   whole  全体      every lamp follows the same values (fx, set in audio.js)
   flash  拍で閃光  on each beat a different random third of the lamps flashes; the rest stay dim
   travel 奥へ伝わる the room repeats the sound with a delay that grows toward the back (bowl: toward
                    the rim), so each beat runs through it as a band of light and a swell of swing
   spectrum 帯域マップ the spectrum laid along the depth: bass at the entrance (bowl: bottom), highs at the back
   step   拍で刻む  the heads move only on the beats, in quick steps (frame.js)
   Each sets rx.gain (brightness) and rx.amp (swing) for one fixture. Only while a sound source is on. */
const TRAVEL_S = 1.2;                /* seconds a beat takes from the entrance to the back */
const rx = {gain:1, amp:1};
const fract = v => v - Math.floor(v);
function depthFrac(f){ return Math.min(Math.max(f.z / (S.shape === 'bowl' ? S.bowlDepth : DEPTH), 0), 1); }
function reactAt(f, style){
  rx.gain = fx.gain; rx.amp = fx.amp;
  if(style === 'flash'){
    const pick = fract(f.rnd*7.13 + AU.beatN*0.618) < 0.34;
    rx.gain = 0.12 + 0.35*AU.bLevel + (pick ? 2.6*AU.hit : 0);
  } else if(style === 'travel'){
    const d = depthFrac(f) * TRAVEL_S;
    if(S.react.bright) rx.gain = 0.1 + 0.4*histAgo(d, 0) + 2.4*histAgo(d, 2);
    if(S.react.amp) rx.amp = 0.4 + 1.1*histAgo(d, 1);
  } else if(style === 'spectrum'){
    const u = depthFrac(f) * (SPEC_N - 1), i = Math.min(Math.floor(u), SPEC_N - 2), w = u - i;
    const v = AU.spec[i]*(1 - w) + AU.spec[i+1]*w;
    rx.gain = 0.04 + 1.7*v;
  }
}
let autoT = 0;                       /* clock for the slow beam-angle drift, in seconds */
/* Each fixture changes its target when the eased transition weight passes f.rnd. */
const AUTO = {cur:'helix', next:null, mark:0, barN:0, hotN:0, wait:0, beatN:0, t:0, w:0, fade:0, palette:null, hue:0, shift:0, startSat:0, tint:[1,1,1]};
function computeBeams(ph){
  const k = TAU / S.lambda, arms = S.arms, modes = S.modes, nm = modes.length;
  const style = AU.src !== 'off' ? S.reactStyle : 'whole';
  const split = S.mix === 'split' && nm > 1, auto = S.auto === 'on';
  const power = (S.shape === 'box' ? Math.pow(3 / S.rows, 0.8) * Math.pow(4 / FACES[S.faces].length, 0.3)
    : S.shape === 'bowl' ? Math.pow(396 / Math.max(fixtures.length, 1), 0.6)
    : Math.pow(12 / colCount, 0.8));
  if(auto ? AUTO.cur === 'firefly' || AUTO.next === 'firefly' : modes.includes('firefly')){
    moveFireflies(ph, k, arms);
  }
  amb[0]=amb[1]=amb[2]=0;
  let n = 0;
  for(let q = 0; q < fixtures.length; q++){
    const f = fixtures[q], p = f.p, nx = f.n[0], ny = f.n[1];
    let mode, dx, dy, dz, I, a, focused = false;
    reactAt(f, style);
    const A = S.amp * rx.amp;
    if(auto || nm === 1 || split){
      mode = auto ? (AUTO.next && f.rnd < AUTO.w ? AUTO.next : AUTO.cur)
        : modes[split ? (f.iz + f.per) % nm : 0];
      evalMode(mode, f, ph, k, A, arms);
      focused = FOCUSED.has(mode);
      dx = ev.dx; dy = ev.dy; dz = ev.dz; I = ev.I; a = ev.a;
    } else {
      /* superposition: add each pattern's swing, multiply brightness */
      let lx = 0, ly = 0, lz = 0; I = 1; a = 0;
      for(let m = 0; m < nm; m++){
        evalMode(modes[m], f, ph, k, A, arms);
        const inv = 1 / Math.max(ev.dx*nx + ev.dy*ny, 0.05);
        lx += ev.dx*inv - nx; ly += ev.dy*inv - ny; lz += ev.dz*inv; I *= ev.I; a += ev.a;
      }
      const ll = Math.hypot(lx, ly, lz), c = ll > 6 ? 6/ll : 1;   /* keep the head within about 80 degrees of tilt */
      dx = nx + lx*c; dy = ny + ly*c; dz = lz*c; a /= nm;
    }
    I *= power * rx.gain;
    pickColor(a, f);
    writeInst(n++, p[0],p[1],p[2], dx,dy,dz, colTmp[0]*I, colTmp[1]*I, colTmp[2]*I, focused);
  }
  instCount = n;
  const s = 1 / Math.max(n, 1);
  amb[0]*=s; amb[1]*=s; amb[2]*=s;
}
