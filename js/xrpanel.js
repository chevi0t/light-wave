'use strict';
/* The console inside VR: a panel that floats in front of the viewer, worked with the controllers' rays.
   It is drawn on a 2D canvas and shown as a textured quad in each eye. Every control presses the
   page's own button or moves its own slider, so the room, undo, favourites and the screen's dock
   all follow exactly as if the change had been made on the page.

   Grip (squeeze): show or hide.  Trigger on the panel: press, or drag a slider.
   Trigger away from the panel: bring it back in front.  With the panel hidden, the trigger opens it
   and the thumbstick flicked left or right goes to the previous or next preset.
   Everything here lives in the headset's own space (XR.ref), so moving between standing spots
   does not move the panel. */

const XP = {
  open:false, tab:0, W:1.0, H:0.625,          /* panel size in metres */
  c:[0,1.4,-0.85], r:[1,0,0], u:[0,1,0], n:[0,0,1],
  cv:document.createElement('canvas'), tex:null, dirty:true, drawn:0,
  widgets:[], hover:new Map(), drag:new Map(), rays:[], stick:new Map(), head:null
};
XP.cv.width = 1280; XP.cv.height = 800;
const XPX = XP.cv.getContext('2d');
const XP_FONT = '"Noto Sans JP","Hiragino Sans","Yu Gothic UI",system-ui,sans-serif';

/* ---------- GL: one textured quad, plus lines and points for the rays ---------- */
const XPP = prog(`#version 300 es
layout(location=0) in vec2 a_q; uniform mat4 u_m; out vec2 v_uv;
void main(){ v_uv = vec2(a_q.x + 0.5, 0.5 - a_q.y); gl_Position = u_m * vec4(a_q, 0., 1.); }`,
`#version 300 es
precision mediump float; in vec2 v_uv; uniform sampler2D u_tex; out vec4 o;
void main(){ o = texture(u_tex, v_uv); }`);
const XPL = prog(`#version 300 es
layout(location=0) in vec3 a_p; uniform mat4 u_vp; uniform float u_ps;
void main(){ gl_Position = u_vp * vec4(a_p, 1.); gl_PointSize = u_ps; }`,
`#version 300 es
precision mediump float; uniform vec4 u_col; out vec4 o;
void main(){ o = u_col; }`);
const xpQuadVAO = gl.createVertexArray();
gl.bindVertexArray(xpQuadVAO);
gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-0.5,-0.5, 0.5,-0.5, -0.5,0.5, 0.5,0.5]), gl.STATIC_DRAW);
gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
const xpLineVAO = gl.createVertexArray(), xpLineBuf = gl.createBuffer();
gl.bindVertexArray(xpLineVAO);
gl.bindBuffer(gl.ARRAY_BUFFER, xpLineBuf);
gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
gl.bindVertexArray(null);

/* ---------- small vector helpers ---------- */
const v3 = {
  add:(a, b) => [a[0]+b[0], a[1]+b[1], a[2]+b[2]], sub:(a, b) => [a[0]-b[0], a[1]-b[1], a[2]-b[2]],
  mul:(a, k) => [a[0]*k, a[1]*k, a[2]*k], dot:(a, b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2],
  cross:(a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]],
  norm:a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0]/l, a[1]/l, a[2]/l]; }
};

/* put the panel 0.85 m ahead of the head, a little below the eyes, upright and facing the viewer */
function xpPlace(){
  const m = XP.head; if(!m) return;
  const eye = [m[12], m[13], m[14]];
  let f = [-m[8], 0, -m[10]];
  if(Math.hypot(f[0], f[2]) < 1e-3) f = [0, 0, -1];
  f = v3.norm(f);
  XP.c = v3.add(v3.add(eye, v3.mul(f, 0.85)), [0, -0.22, 0]);
  XP.n = v3.norm(v3.sub(eye, XP.c));
  XP.r = v3.norm(v3.cross([0,1,0], XP.n));
  XP.u = v3.cross(XP.n, XP.r);
}
function xpShow(on){
  if(on) xpPlace();
  XP.open = on; XP.dirty = true;
  XP.hover.clear(); xpEndDrags();
}

/* ---------- the controls ---------- */
const xpPress = el => { if(el && !el.disabled) el.click(); XP.dirty = true; };
const xpSeg = key => [...document.querySelectorAll('.seg [data-key="' + key + '"] button')];
const xpPressed = el => !!el && el.getAttribute('aria-pressed') === 'true';
const XP_SWATCH = {
  neon:['#14eaff','#4940ff','#fa3bcf'], tide:['#1656ef','#00dab9','#adffb9'], dusk:['#a91ecf','#fa4a59','#ffc43a'],
  frost:['#397df9','#a7ddff','#ffffff'], lime:['#00cb92','#bcff39','#ffbb25'], polar:['#41ffab','#14ddff','#7166ff','#ee73ff'],
  pearl:['#6364e5','#ceccff','#ffffff'], phase:['#ef3051','#ffed45','#3bd98c','#00adff','#9943ff'], rgb:['#ff4747','#39da74','#4e6cff']
};
const XP_TABS = ['シーン', 'パターン', '動き', '光・色', '音', '空間・視点', '保存済み'];

/* lay buttons out in a grid inside (x, y, w); returns the y below them */
function xpGrid(list, x, y, w, cols, h, gap = 12){
  const bw = (w - gap*(cols - 1)) / cols;
  list.forEach((b, i) => { b.x = x + (i % cols)*(bw + gap); b.y = y + Math.floor(i / cols)*(h + gap); b.w = bw; b.h = h; });
  return y + Math.ceil(list.length / cols)*(h + gap);
}
const xpBtn = (label, act, on, extra) => Object.assign({kind:'btn', label, act, on:on || (() => false)}, extra);
const xpEl = (el, label) => xpBtn(label || el.textContent.trim(), () => xpPress(el), () => xpPressed(el) || (el.type === 'checkbox' && el.checked));
const xpRange = id => ({kind:'range', el:$('#' + id), label:() => ($('label[for="' + id + '"]')?.firstChild?.textContent || '').trim(), value:() => $('#' + id + '-o').textContent});
function xpHead(text, y){ return {kind:'head', label:text, x:40, y, w:1200, h:34}; }

function xpLayout(){
  const L = [], X = 40, W = 1200, top = 168;
  /* header: transport, then tabs */
  const tr = [
    xpBtn('', () => xpPress($('#prev')), null, {icon:'prev'}),
    xpBtn('', () => xpPress($('#play')), null, {icon:() => S.playing ? 'pause' : 'play'}),
    xpBtn('', () => xpPress($('#next')), null, {icon:'next'}),
    xpBtn('閉じる', () => xpShow(false))
  ];
  xpGrid(tr, 790, 18, 450, 4, 62, 10); L.push(...tr);
  const tabs = XP_TABS.map((t, i) => xpBtn(t, () => { XP.tab = i; XP.dirty = true; }, () => XP.tab === i, {tab:true}));
  xpGrid(tabs, X, 94, W, tabs.length, 56, 8); L.push(...tabs);

  let y = top;
  const tab = XP_TABS[XP.tab];
  if(tab === 'シーン'){
    const ps = [...document.querySelectorAll('#presets button, #inside-presets button, #figure-presets button')].map(b => Object.assign(xpEl(b, b.textContent.trim()), {dom:b}));
    y = xpGrid(ps, X, y, W, 4, 76, 10); L.push(...ps);
    const more = [xpEl($('#shuffle'), 'ランダムに選ぶ'), xpEl($('#undo'), '元に戻す'), xpEl($('#redo'), 'やり直す')];
    xpGrid(more, X, y + 4, W, 3, 56); L.push(...more);
  } else if(tab === 'パターン'){
    const ch = modeBoxes.map(b => xpEl(b, b.parentElement.textContent.trim()));
    y = xpGrid(ch, X, y, W, 8, 62, 10); L.push(...ch);
    L.push(xpHead('合成方法', y + 2)); y += 42;
    const mix = xpSeg('mix').map(b => xpEl(b)); y = xpGrid(mix, X, y, W, 3, 56); L.push(...mix);
    L.push(xpHead('ランダム遷移', y + 2)); y += 42;
    const au = xpSeg('auto').map(b => xpEl(b)); y = xpGrid(au, X, y, 760, 2, 56); L.push(...au);
    if(S.auto === 'on'){
      const by = xpSeg('autoBy').map(b => xpEl(b)); xpGrid(by, X, y, 760, 3, 56); L.push(...by);
      if(S.autoBy !== 'chorus'){ const r = xpRange(S.autoBy === 'beats' ? 'autoBeats' : 'autoInt'); Object.assign(r, {x:820, y:y - 30, w:420, h:86}); L.push(r); }
    }
  } else if(tab === '動き'){
    const rs = ['speed', 'amp', 'lambda', 'arms', 'angle', 'width'].map(xpRange);
    xpGrid(rs, X, y, W, 2, 92, 26); L.push(...rs);
    y += 3*118 + 4;
    L.push(xpHead('ビーム角の変移', y)); y += 40;
    const aa = xpSeg('angleAuto').map(b => xpEl(b)); xpGrid(aa, X, y, 580, 2, 56); L.push(...aa);
    if(S.angleAuto === 'on'){ const r = xpRange('period'); Object.assign(r, {x:660, y:y - 30, w:580, h:86}); L.push(r); }
  } else if(tab === '光・色'){
    const pal = xpSeg('color').map(b => xpEl(b, b.title));
    pal.forEach(p => { p.swatch = XP_SWATCH[[...xpSeg('color')][pal.indexOf(p)].dataset.val] || 'single'; });
    y = xpGrid(pal, X, y, W, 5, 62, 10); L.push(...pal);
    if(S.color === 'single'){
      const hues = [0, 0.08, 0.15, 0.33, 0.5, 0.6, 0.72, 0.83].map(h => xpBtn('', () => { S.hue = h; S.sat = 1; syncColor(); XP.dirty = true; },
        () => S.sat > 0.5 && Math.abs(S.hue - h) < 0.02, {hue:h}));
      hues.push(xpBtn('白', () => xpPress($('#color-white')), () => S.sat < 0.05));
      hues.push(...xpSeg('colorDrift').map(b => xpEl(b)));
      y = xpGrid(hues, X, y, W, 11, 52, 8); L.push(...hues);
    }
    const rs = ['exposure', 'mist', 'bloom'].map(xpRange);
    xpGrid(rs, X, y + 22, W, 3, 92, 26); L.push(...rs);
  } else if(tab === '音'){
    const src = [...document.querySelectorAll('[data-src]')].filter(b => b.dataset.src !== 'capture').map(b => xpEl(b));
    src.push(xpBtn('拍をタップ', () => { tapBeat(); XP.dirty = true; }, null, {flash:true}));
    y = xpGrid(src, X, y, W, 7, 62, 10); L.push(...src);
    L.push(xpHead('音への反応パターン', y + 2)); y += 42;
    const rs = xpSeg('reactStyle').map(b => xpEl(b)); y = xpGrid(rs, X, y, W, 5, 56); L.push(...rs);
    L.push(xpHead('音で動かす項目', y + 2)); y += 42;
    const re = [...document.querySelectorAll('#react [data-react]')].map(b => xpEl(b)); y = xpGrid(re, X, y, W, 5, 56); L.push(...re);
    const sl = [xpRange('vol'), xpRange('beatLead')]; xpGrid(sl, X, y + 22, W, 2, 86, 26); L.push(...sl);
  } else if(tab === '空間・視点'){
    L.push(xpHead('立ち位置', y)); y += 40;
    const sp = vrSpots().map((s, i) => xpBtn(s.name, () => { XR.spot = i; XP.dirty = true; }, () => XR.spot === i));
    y = xpGrid(sp, X, y, 760, Math.max(sp.length, 2), 60); L.push(...sp);
    L.push(xpHead('部屋の形', y + 2)); y += 42;
    const sh = xpSeg('shape').map(b => xpEl(b)); y = xpGrid(sh, X, y, 760, 3, 56); L.push(...sh);
    L.push(xpHead('壁とグリッド', y + 2)); y += 42;
    const gr = xpSeg('grid').map(b => xpEl(b)); y = xpGrid(gr, X, y, 500, 2, 56); L.push(...gr);
    const r = xpRange(S.shape === 'bowl' ? 'bowlDepth' : 'depth'); Object.assign(r, {x:X, y:y + 22, w:760, h:86}); L.push(r);
    const ex = xpBtn('VRを終了', () => { if(XR.session) XR.session.end(); }, null, {warn:true});
    Object.assign(ex, {x:880, y:top + 40, w:360, h:72}); L.push(ex);
  } else {
    const favs = [...document.querySelectorAll('#fav-list .favload')].slice(0, 15).map(b => xpBtn(b.textContent, () => xpPress(b)));
    if(favs.length){ xpGrid(favs, X, y, W, 3, 62); L.push(...favs); }
    else L.push({kind:'note', label:'保存したお気に入りはまだありません。画面の「保存」で今の設定に名前をつけておくと、ここから呼び出せます。', x:X, y:y + 20, w:W, h:120});
  }
  XP.widgets = L;
}

/* ---------- drawing the canvas ---------- */
const XP_COL = {bg:'rgba(14,16,22,0.94)', btn:'#23252e', btnHi:'#30333e', on:'#71f5c2', onTx:'#06120d', tx:'#e9ebf1', dim:'#8b8f9c', line:'#3a3d48', warn:'#ff6b7a'};
function xpRound(x, y, w, h, r){ const c = XPX; c.beginPath(); c.roundRect ? c.roundRect(x, y, w, h, r) : c.rect(x, y, w, h); }
function xpText(t, x, y, size, col, align = 'left', weight = 500){
  const c = XPX; c.font = weight + ' ' + size + 'px ' + XP_FONT; c.fillStyle = col; c.textAlign = align; c.textBaseline = 'middle'; c.fillText(t, x, y);
}
/* fit a label into a width by shrinking the font, down to 60 % */
function xpFit(t, x, y, w, size, col, align = 'center', weight = 600){
  const c = XPX; let s = size;
  for(; s > size*0.6; s -= 1){ c.font = weight + ' ' + s + 'px ' + XP_FONT; if(c.measureText(t).width <= w) break; }
  xpText(t, x, y, s, col, align, weight);
}
/* wrap Japanese text (no spaces) character by character */
function xpWrap(t, x, y, w, size, col, lines){
  const c = XPX; c.font = '400 ' + size + 'px ' + XP_FONT;
  let line = '', n = 0;
  for(const ch of t){
    if(c.measureText(line + ch).width > w){ xpText(n === lines - 1 ? line.slice(0, -1) + '…' : line, x, y + n*size*1.45, size, col, 'left', 400); line = ''; if(++n >= lines) return; }
    line += ch;
  }
  if(line) xpText(line, x, y + n*size*1.45, size, col, 'left', 400);
}
function xpIcon(kind, cx, cy, col){
  const c = XPX; c.fillStyle = col; c.beginPath();
  if(kind === 'play'){ c.moveTo(cx - 9, cy - 13); c.lineTo(cx + 13, cy); c.lineTo(cx - 9, cy + 13); }
  else if(kind === 'pause'){ c.rect(cx - 11, cy - 13, 7, 26); c.rect(cx + 4, cy - 13, 7, 26); }
  else { const s = kind === 'next' ? 1 : -1; c.moveTo(cx - 10*s, cy - 12); c.lineTo(cx + 6*s, cy); c.lineTo(cx - 10*s, cy + 12); c.rect(kind === 'next' ? cx + 7 : cx - 11, cy - 12, 4, 24); }
  c.fill();
}
function xpDraw(){
  xpLayout();
  const c = XPX, CW = XP.cv.width, CH = XP.cv.height, hov = new Set(XP.hover.values());
  for(const w of XP.drag.values()) hov.add(w);
  c.clearRect(0, 0, CW, CH);
  xpRound(2, 2, CW - 4, CH - 4, 28); c.fillStyle = XP_COL.bg; c.fill(); c.strokeStyle = XP_COL.line; c.lineWidth = 3; c.stroke();

  /* title and what is playing */
  xpText('LIGHT', 40, 50, 30, XP_COL.tx, 'left', 800);
  c.font = '800 30px ' + XP_FONT; const tw = c.measureText('LIGHT').width;
  xpText('WAVE', 40 + tw + 6, 50, 30, XP_COL.on, 'left', 800);
  xpFit($('#current').textContent, 470, 36, 600, 30, XP_COL.tx, 'center', 700);
  xpFit($('#detail').textContent.trim(), 470, 68, 600, 21, XP_COL.dim, 'center', 400);

  for(const w of XP.widgets){
    if(w.kind === 'head'){ xpText(w.label, w.x, w.y + w.h/2, 22, XP_COL.dim, 'left', 600); continue; }
    if(w.kind === 'note'){ xpWrap(w.label, w.x, w.y + 20, w.w, 28, XP_COL.dim, 3); continue; }
    const hi = hov.has(w);
    if(w.kind === 'range'){
      const el = w.el, u = (el.value - el.min) / (el.max - el.min), ty = w.y + w.h - 22;
      const val = w.value(); c.font = '700 24px ' + XP_FONT;
      xpText(val, w.x + w.w, w.y + 18, 24, XP_COL.on, 'right', 700);
      xpFit(w.label().split('（')[0], w.x, w.y + 18, w.w - c.measureText(val).width - 20, 24, XP_COL.tx, 'left', 600);
      xpRound(w.x, ty - 7, w.w, 14, 7); c.fillStyle = hi ? '#3c404c' : '#2c2f38'; c.fill();
      xpRound(w.x, ty - 7, Math.max(14, w.w*u), 14, 7); c.fillStyle = XP_COL.on; c.fill();
      c.beginPath(); c.arc(w.x + w.w*u, ty, hi ? 19 : 15, 0, TAU); c.fillStyle = '#fff'; c.fill();
      continue;
    }
    const on = w.on();
    xpRound(w.x, w.y, w.w, w.h, w.tab ? 12 : 14);
    c.fillStyle = on ? (w.tab ? '#2d3a36' : XP_COL.on) : hi ? XP_COL.btnHi : XP_COL.btn; c.fill();
    if(hi || w.tab && on){ c.strokeStyle = w.warn ? XP_COL.warn : XP_COL.on; c.lineWidth = hi ? 4 : 2; c.stroke(); }
    const tx = on && !w.tab ? XP_COL.onTx : w.warn ? XP_COL.warn : XP_COL.tx;
    if(w.icon){ xpIcon(typeof w.icon === 'function' ? w.icon() : w.icon, w.x + w.w/2, w.y + w.h/2, XP_COL.tx); continue; }
    if(w.dom){
      /* preset: thumbnail on the left, name on the right */
      const img = w.dom.querySelector('img'), ih = w.h - 16, iw = ih*1.5;
      if(img && img.complete && img.naturalWidth){ c.save(); xpRound(w.x + 8, w.y + 8, iw, ih, 8); c.clip(); c.drawImage(img, w.x + 8, w.y + 8, iw, ih); c.restore(); }
      xpFit(w.label, w.x + iw + 22, w.y + w.h/2, w.w - iw - 32, 26, tx, 'left', 700);
      continue;
    }
    if(w.swatch){
      const g = c.createLinearGradient(w.x + 12, 0, w.x + 58, 0);
      const cols = w.swatch === 'single' ? [getComputedStyle(document.documentElement).getPropertyValue('--single') || '#fff'] : w.swatch;
      cols.forEach((col, i) => g.addColorStop(cols.length > 1 ? i/(cols.length - 1) : 0, col.trim()));
      if(cols.length === 1) g.addColorStop(1, cols[0].trim());
      xpRound(w.x + 10, w.y + 10, 44, w.h - 20, 9); c.fillStyle = g; c.fill();
      xpFit(w.label, w.x + 66, w.y + w.h/2, w.w - 74, 24, tx, 'left', 600);
      continue;
    }
    if(w.hue !== undefined){
      const col = [0,0,0]; hsv(w.hue, 1, 1, col);
      c.beginPath(); c.arc(w.x + w.w/2, w.y + w.h/2, w.h/2 - 8, 0, TAU); c.fillStyle = 'rgb(' + col.map(v => Math.round(v*255)).join(',') + ')'; c.fill();
      continue;
    }
    xpFit(w.label, w.x + w.w/2, w.y + w.h/2, w.w - 16, w.tab ? 24 : 23, tx, 'center', w.tab ? 700 : 600);
  }

  /* footer: the pattern's description, and the sound readout when sound is on */
  c.fillStyle = XP_COL.line; c.fillRect(40, 694, 1200, 2);
  const bpm = AU.src !== 'off' ? $('#mbpm').textContent : '';
  xpWrap($('#desc').textContent, 40, 722, bpm ? 860 : 1200, 21, XP_COL.dim, 2);
  if(bpm) xpFit(bpm, 1240, 722, 320, 21, XP_COL.on, 'right', 600);
  xpText('グリップで表示／非表示　·　トリガーで操作　·　パネルの外でトリガーを引くと目の前に戻ります', 640, 776, 17, '#5d616d', 'center', 400);

  if(!XP.tex){
    XP.tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, XP.tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, XP.tex);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, XP.cv);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  XP.dirty = false; XP.drawn = performance.now();
}

/* ---------- rays ---------- */
/* where a ray meets the panel's plane: canvas pixels (px, py), and whether that is on the panel */
function xpHit(o, d){
  const den = v3.dot(d, XP.n); if(den > -1e-4) return null;   /* pointing away or along it */
  const t = v3.dot(v3.sub(XP.c, o), XP.n) / den; if(t < 0) return null;
  const p = v3.add(o, v3.mul(d, t)), q = v3.sub(p, XP.c);
  const lx = v3.dot(q, XP.r) / XP.W, ly = v3.dot(q, XP.u) / XP.H;
  return {p, t, px:(lx + 0.5)*XP.cv.width, py:(0.5 - ly)*XP.cv.height, inside:Math.abs(lx) <= 0.5 && Math.abs(ly) <= 0.5};
}
const xpWidgetAt = h => h && h.inside ? XP.widgets.find(w => w.kind !== 'head' && w.kind !== 'note' &&
  h.px >= w.x && h.px <= w.x + w.w && h.py >= w.y - (w.kind === 'range' ? 10 : 0) && h.py <= w.y + w.h) : null;
function xpSetRange(w, h){
  const el = w.el, u = Math.min(Math.max((h.px - w.x) / w.w, 0), 1);
  const old = el.value; el.value = +el.min + u*(el.max - el.min);
  if(el.value !== old){ el.dispatchEvent(new Event('input', {bubbles:true})); XP.dirty = true; }
}
/* a slider drag is one undo step (dragStart and remember are studio.js's) */
function xpEndDrags(){
  if(XP.drag.size && dragStart){ remember(dragStart); dragStart = null; }
  XP.drag.clear();
}

/* once per XR frame: head pose, each controller's ray, hover, slider drags and the thumbstick */
function xpFrame(f, pose){
  XP.head = pose.transform.matrix;
  XP.rays = [];
  for(const src of f.session.inputSources){
    const rp = src.targetRaySpace && f.getPose(src.targetRaySpace, XR.ref);
    if(rp){
      const m = rp.transform.matrix, o = [m[12], m[13], m[14]], d = v3.norm([-m[8], -m[9], -m[10]]);
      const h = XP.open ? xpHit(o, d) : null, drag = XP.drag.get(src);
      if(drag){ if(h) xpSetRange(drag, h); }
      else {
        const w = xpWidgetAt(h);
        if(w !== XP.hover.get(src)){ if(w) XP.hover.set(src, w); else XP.hover.delete(src); XP.dirty = true; }
      }
      if(src.targetRayMode !== 'screen') XP.rays.push({o, end:h && h.inside ? h.p : v3.add(o, v3.mul(d, 1.5)), hit:!!(h && h.inside)});
    }
    /* thumbstick flick with the panel hidden: previous / next preset */
    const ax = src.gamepad && src.gamepad.axes;
    if(ax && ax.length >= 4){
      const x = ax[2], was = XP.stick.get(src) || 0, now = x > 0.7 ? 1 : x < -0.7 ? -1 : 0;
      if(now && now !== was && !XP.open) xpPress($(now > 0 ? '#next' : '#prev'));
      XP.stick.set(src, now);
    }
  }
  if(XP.open && (XP.dirty || performance.now() - XP.drawn > 250)) xpDraw();
}

/* trigger and grip, wired up when a session starts (xr.js) */
function xpBind(s){
  XP.tab = 0; xpShow(false);
  s.addEventListener('selectstart', e => {
    if(!XP.open){ xpShow(true); return; }
    const w = XP.hover.get(e.inputSource);
    if(!w){ xpPlace(); XP.dirty = true; return; }     /* away from the panel: bring it back in front */
    if(w.kind === 'range'){
      if(!dragStart) dragStart = snapshot();
      XP.drag.set(e.inputSource, w);
      const rp = e.frame.getPose(e.inputSource.targetRaySpace, XR.ref);
      if(rp){ const m = rp.transform.matrix, h = xpHit([m[12], m[13], m[14]], v3.norm([-m[8], -m[9], -m[10]])); if(h) xpSetRange(w, h); }
    } else {
      w.act();
      syncStudio();
    }
    XP.dirty = true;
  });
  s.addEventListener('selectend', e => {
    if(!XP.drag.delete(e.inputSource)) return;
    if(!XP.drag.size && dragStart){ remember(dragStart); dragStart = null; }
    XP.dirty = true;
  });
  s.addEventListener('squeezestart', () => xpShow(!XP.open));
  s.addEventListener('inputsourceschange', () => { XP.hover.clear(); xpEndDrags(); });
}

/* draw the panel and the rays into one eye; the room is already there (xr.js) */
function xpDrawEye(view, layer, vpx){
  if(!XP.open && !XP.rays.length) return;
  const vp = mul(view.projectionMatrix, view.transform.inverse.matrix);
  gl.bindFramebuffer(gl.FRAMEBUFFER, layer.framebuffer);
  gl.viewport(vpx.x, vpx.y, vpx.width, vpx.height);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  if(XP.open && XP.tex){
    const {c, r, u, n, W, H} = XP;
    const model = new Float32Array([r[0]*W, r[1]*W, r[2]*W, 0, u[0]*H, u[1]*H, u[2]*H, 0, n[0], n[1], n[2], 0, c[0], c[1], c[2], 1]);
    gl.useProgram(XPP.p); gl.bindVertexArray(xpQuadVAO);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, XP.tex); gl.uniform1i(XPP.u.u_tex, 0);
    gl.uniformMatrix4fv(XPP.u.u_m, false, mul(vp, model));
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  if(XP.rays.length){
    const pts = [];
    for(const ray of XP.rays) pts.push(...ray.o, ...ray.end);
    gl.useProgram(XPL.p); gl.bindVertexArray(xpLineVAO);
    gl.bindBuffer(gl.ARRAY_BUFFER, xpLineBuf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pts), gl.STREAM_DRAW);
    gl.uniformMatrix4fv(XPL.u.u_vp, false, vp);
    gl.uniform4f(XPL.u.u_col, 0.44*0.6, 0.96*0.6, 0.76*0.6, 0.6); gl.uniform1f(XPL.u.u_ps, 1);
    gl.drawArrays(gl.LINES, 0, pts.length / 3);
    XP.rays.forEach((ray, i) => { if(!ray.hit) return;
      gl.uniform4f(XPL.u.u_col, 1, 1, 1, 1); gl.uniform1f(XPL.u.u_ps, Math.max(6, vpx.height / 160));
      gl.drawArrays(gl.POINTS, i*2 + 1, 1); });
  }
  gl.disable(gl.BLEND);
  gl.bindVertexArray(null);
}
