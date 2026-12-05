'use strict';
/* The choreography: where each spotlight points and how bright it is. Add new patterns in evalMode(). */

function hsv(h, s, v, o){
  h = (h - Math.floor(h)) * 6;
  const i = Math.floor(h), f = h - i, p = v*(1-s), q = v*(1-f*s), t = v*(1-(1-f)*s);
  if(i===0){o[0]=v;o[1]=t;o[2]=p}else if(i===1){o[0]=q;o[1]=v;o[2]=p}else if(i===2){o[0]=p;o[1]=v;o[2]=t}
  else if(i===3){o[0]=p;o[1]=q;o[2]=v}else if(i===4){o[0]=t;o[1]=p;o[2]=v}else{o[0]=v;o[1]=p;o[2]=q}
}
const colTmp = [0,0,0];
const PRIMARY = [[1.8,0.09,0.05], [0.09,1.8,0.14], [0.09,0.22,1.8]];   /* red, green, blue: three neighbours add up to white */
const primaryOf = f => (f.iz + f.per) % 3;
function pickColor(a, f){
  if(S.color === 'rgb'){ const c = PRIMARY[primaryOf(f)]; colTmp[0]=c[0]; colTmp[1]=c[1]; colTmp[2]=c[2]; return; }
  if(S.color === 'white'){ colTmp[0]=0.80; colTmp[1]=0.90; colTmp[2]=1.0; }
  else if(S.color === 'blue'){ colTmp[0]=0.22; colTmp[1]=0.52; colTmp[2]=1.0; }
  else if(S.color === 'amber'){ colTmp[0]=1.0; colTmp[1]=0.60; colTmp[2]=0.24; }
  else hsv(a / TAU, 0.82, 1, colTmp);
}
const amb = [0,0,0];
function writeInst(k, px,py,pz, dx,dy,dz, r,g,b){
  const l = Math.hypot(dx,dy,dz) || 1; dx/=l; dy/=l; dz/=l;
  const tx = dx > 1e-6 ? (HX-px)/dx : dx < -1e-6 ? (-HX-px)/dx : 1e9;
  const ty = dy > 1e-6 ? (HY-py)/dy : dy < -1e-6 ? (-HY-py)/dy : 1e9;
  const tz = dz > 1e-6 ? (DEPTH-pz)/dz : dz < -1e-6 ? (0-pz)/dz : 1e9;
  let L = tx, nx = dx > 0 ? -1 : 1, ny = 0, nz = 0;
  if(ty < L){ L = ty; nx = 0; ny = dy > 0 ? -1 : 1; nz = 0; }
  if(tz < L){ L = tz; nx = 0; ny = 0; nz = dz > 0 ? -1 : 0; } /* entrance side is open: no wall spot */
  const o = k * STRIDE;
  inst[o]=px; inst[o+1]=py; inst[o+2]=pz; inst[o+3]=dx; inst[o+4]=dy; inst[o+5]=dz; inst[o+6]=Math.max(L,0);
  inst[o+7]=r; inst[o+8]=g; inst[o+9]=b; inst[o+10]=nx; inst[o+11]=ny; inst[o+12]=nz;
  amb[0]+=r; amb[1]+=g; amb[2]+=b;
}
const ev = {dx:0, dy:0, dz:0, I:1, a:0};
function evalMode(mode, f, ph, k, A, arms){
  const p = f.p, z = f.z;
  ev.I = 1; ev.dz = 0;
  if(mode === 'helix'){
    const a = ph + k*z + TAU * (f.per % arms) / arms, R = Math.min(A, 1.75);
    ev.dx = R*Math.cos(a) - p[0]; ev.dy = R*Math.sin(a) - p[1]; ev.a = a;
  } else if(mode === 'vortex'){
    const rc = 0.08 + 0.9 * A * (0.5 + 0.5*Math.sin(k*z - ph));
    const ta = f.phi + Math.acos(Math.min(rc / f.rxy, 1));
    ev.dx = rc*Math.cos(ta) - p[0]; ev.dy = rc*Math.sin(ta) - p[1];
    ev.a = arms*f.phi + k*z - 2*ph;
    ev.I = 0.10 + 0.95 * Math.pow(0.5 + 0.5*Math.cos(ev.a), 2);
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
    const beamR = 0.04 + Math.tan(S.angle*0.5*Math.PI/180) * d * 0.9;       /* keep the beam's inner edge on the sphere */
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
    const u = Math.sin(ev.a + (f.face >= 2 && S.wings === 'alt' ? Math.PI/2 : 0));
    const sgn = (f.face === 0 || f.face === 3) ? 1 : -1;
    const off = (sgn*1.4*A + 0.6*f.c)*u;
    ev.dx = f.n[0]*4 + f.s[0]*off; ev.dy = f.n[1]*4 + f.s[1]*off;
  } else if(mode === 'beat'){
    const psi = f.face >= 2 ? Math.PI/2 : 0;
    ev.a = k*z - ph + psi;
    const off = 0.5*A*(Math.sin(ev.a) + Math.sin(1.22*k*z - 1.1*ph + psi));
    ev.dx = f.n[0]*4 + f.s[0]*off; ev.dy = f.n[1]*4 + f.s[1]*off;

  /* ----- patterns composed for the view from the entrance ----- */
  } else if(mode === 'string'){
    /* String art: the fixture at angle phi aims at the wall point at angle m*phi. The straight beams wrap a
       curve (cardioid at m = 2, nephroid at m = 3 ...). m rests on whole numbers and eases between them. */
    const u = ph*0.08, st = Math.floor(u), t = Math.min(Math.max((u - st - 0.55) / 0.45, 0), 1);
    const sp = st + t*t*t*(t*(t*6 - 15) + 10), span = 2*arms, w = ((sp % span) + span) % span;
    const m = 2 + arms - Math.abs(w - arms);
    const q = m*f.phi + 0.25*ph + 0.03*k*z;
    const cq = Math.cos(q), sq = Math.sin(q), sc = 1.97 / Math.max(Math.abs(cq), Math.abs(sq));
    ev.dx = cq*sc - p[0]; ev.dy = sq*sc - p[1];
    const dn = (ev.dx*f.n[0] + ev.dy*f.n[1]) / (Math.hypot(ev.dx, ev.dy) || 1);
    ev.I = Math.min(Math.max(dn/0.15, 0), 1);          /* a target on the fixture's own wall would skim it: fade out */
    ev.a = q;
  } else if(mode === 'kaleido'){
    /* Rows take turns among N beam directions, so each cross-section is a lattice of N sets of parallel lines
       (three sets give triangles and six-pointed stars). The lattice turns with depth. */
    const N = arms + 1, th = 0.35*ph + 0.03*k*z + Math.PI*(f.per % N)/N;
    let ux = Math.cos(th), uy = Math.sin(th);
    const dn = ux*f.n[0] + uy*f.n[1];
    if(dn < 0){ ux = -ux; uy = -uy; }
    const t = Math.min(Math.max((Math.abs(dn) - 0.2) / 0.35, 0), 1);
    ev.dx = ux; ev.dy = uy; ev.I = t*t*(3 - 2*t);
    ev.a = 2*th;
  } else if(mode === 'worm'){
    /* A funnel: beams graze a circle that shrinks toward the back wall, with ripples running into it. */
    const rc = Math.min(Math.max((0.25 + 0.85*A) * (1 - 0.78*z/DEPTH) * (1 + 0.22*Math.sin(k*z - ph)), 0.1), f.rxy*0.98);
    const ta = f.phi + Math.acos(rc / f.rxy);
    ev.dx = rc*Math.cos(ta) - p[0]; ev.dy = rc*Math.sin(ta) - p[1]; ev.dz = 0.9;
    ev.a = arms*f.phi + k*z - ph;
  } else if(mode === 'petal'){
    /* Beams graze a lobed outline instead of a circle: the grazing radius swells and shrinks with the angle,
       which leaves a flower-shaped dark opening. The petals deepen and flatten, and the flower turns slowly. */
    const N = arms + 2, r0 = Math.min(0.4 + 0.6*A, 1.1), e = 0.48 + 0.26*Math.sin(ph*0.6), rot = 0.3*ph + 0.03*k*z;
    let ta = f.phi + Math.acos(r0 / f.rxy), rc = r0;
    for(let it = 0; it < 2; it++){ rc = Math.min(r0*(1 + e*Math.cos(N*ta + rot)), 1.75); ta = f.phi + Math.acos(Math.min(rc / f.rxy, 1)); }
    ev.dx = rc*Math.cos(ta) - p[0]; ev.dy = rc*Math.sin(ta) - p[1];
    ev.a = N*ta + rot;
  } else if(mode === 'lid'){
    /* Beams graze an ellipse that opens and closes vertically, leaving an eye-shaped dark opening. */
    ev.a = 0.5*k*z - ph;
    const ae = 1.8, b = 0.12 + Math.min(1.3*A, 1.68)*(0.5 + 0.5*Math.sin(ev.a)), sy = ae/b;
    const qy = p[1]*sy, rq = Math.hypot(p[0], qy);                 /* stretch space so the ellipse becomes a circle */
    const ta = Math.atan2(qy, p[0]) + (p[0]*p[1] >= 0 ? 1 : -1) * Math.acos(Math.min(ae/rq, 1));
    ev.dx = ae*Math.cos(ta) - p[0]; ev.dy = ae*Math.sin(ta)/sy - p[1];
  }
}
let autoT = 0;                       /* clock for the slow transitions, in seconds */
const lat = {x:0, y:0, z:0, r:0, g:0, b:0};
function evalLateral(mode, f, ph, k, A, arms){
  /* a pattern's swing away from "straight across", plus its colour times brightness */
  evalMode(mode, f, ph, k, A, arms);
  const nx = f.n[0], ny = f.n[1], inv = 1 / Math.max(ev.dx*nx + ev.dy*ny, 0.05);
  let x = ev.dx*inv - nx, y = ev.dy*inv - ny, z = ev.dz*inv;
  const l = Math.hypot(x, y, z), c = l > 6 ? 6/l : 1;
  lat.x = x*c; lat.y = y*c; lat.z = z*c;
  pickColor(ev.a, f);
  lat.r = colTmp[0]*ev.I; lat.g = colTmp[1]*ev.I; lat.b = colTmp[2]*ev.I;
}
function computeBeams(ph){
  const k = TAU / S.lambda, A = S.amp * fx.amp, arms = S.arms, modes = S.modes, nm = modes.length;
  const split = S.mix === 'split' && nm > 1, seq = S.mix === 'seq' && nm > 1;
  const power = Math.pow(3 / (+S.rows), 0.8) * Math.pow(4 / FACES[S.faces].length, 0.3) * fx.gain;
  let mA = modes[0], mB = null, w = 0;
  if(seq){
    /* hold a pattern for the first third of its slot, then ease into the next one */
    const u = autoT / S.period, i0 = Math.floor(u), fr = u - i0;
    const t = Math.min(Math.max((fr - 0.33) / 0.67, 0), 1);
    w = t*t*t*(t*(t*6 - 15) + 10);
    mA = modes[i0 % nm]; if(w > 0) mB = modes[(i0 + 1) % nm];
  }
  amb[0]=amb[1]=amb[2]=0;
  let n = 0;
  for(let q = 0; q < fixtures.length; q++){
    const f = fixtures[q], p = f.p, nx = f.n[0], ny = f.n[1];
    let dx, dy, dz, r, g, b;
    if(seq){
      evalLateral(mA, f, ph, k, A, arms);
      let lx = lat.x, ly = lat.y, lz = lat.z; r = lat.r; g = lat.g; b = lat.b;
      if(mB){
        evalLateral(mB, f, ph, k, A, arms);
        lx += (lat.x - lx)*w; ly += (lat.y - ly)*w; lz += (lat.z - lz)*w;
        r += (lat.r - r)*w; g += (lat.g - g)*w; b += (lat.b - b)*w;
      }
      dx = nx + lx; dy = ny + ly; dz = lz;
    } else if(nm === 1 || split){
      /* one pattern per fixture; when sharing, fixtures are dealt out in a checkerboard */
      evalMode(split ? modes[(f.iz + f.per) % nm] : modes[0], f, ph, k, A, arms);
      dx = ev.dx; dy = ev.dy; dz = ev.dz;
      pickColor(ev.a, f); r = colTmp[0]*ev.I; g = colTmp[1]*ev.I; b = colTmp[2]*ev.I;
    } else {
      /* superposition: add each pattern's swing, multiply brightness */
      let lx = 0, ly = 0, lz = 0, I = 1, a = 0;
      for(let m = 0; m < nm; m++){
        evalMode(modes[m], f, ph, k, A, arms);
        const inv = 1 / Math.max(ev.dx*nx + ev.dy*ny, 0.05);
        lx += ev.dx*inv - nx; ly += ev.dy*inv - ny; lz += ev.dz*inv; I *= ev.I; a += ev.a;
      }
      const ll = Math.hypot(lx, ly, lz), c = ll > 6 ? 6/ll : 1;   /* keep the head within about 80 degrees of tilt */
      dx = nx + lx*c; dy = ny + ly*c; dz = lz*c;
      pickColor(a / nm, f); r = colTmp[0]*I; g = colTmp[1]*I; b = colTmp[2]*I;
    }
    writeInst(n++, p[0],p[1],p[2], dx,dy,dz, r*power, g*power, b*power);
  }
  instCount = n;
  const s = 1 / Math.max(n, 1);
  amb[0]*=s; amb[1]*=s; amb[2]*=s;
}
