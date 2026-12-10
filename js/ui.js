'use strict';
/* Wires the controls to the settings object and starts the loop. Loaded last. */

const FMT = {
  speed:v => (v > 0 ? '+' : '') + (+v).toFixed(2) + '×', lambda:v => (+v).toFixed(1) + ' m', amp:v => (+v).toFixed(2) + ' m',
  mist:v => Math.round(v*100) + ' %', angle:v => (+v).toFixed(1) + '°', arms:v => v + ' 条', depth:v => (+v).toFixed(1) + ' m', bowlDepth:v => (+v).toFixed(1) + ' m',
  bowlShape:v => (+v).toFixed(1) + (v <= 1.3 ? '（すり鉢）' : v < 1.8 ? '（とがり気味）' : v <= 2.2 ? '（丸底）' : v < 3.5 ? '（平たい丸底）' : '（平底）'), period:v => v + ' 秒', vol:v => Math.round(v*100) + ' %', rows:v => S.shape === 'box' ? v + ' 列' : arcCols() + ' 列'
};
for(const key of Object.keys(FMT)){
  const el = $('#' + key), out = $('#' + key + '-o');
  const sync = () => { S[key] = +el.value; out.textContent = FMT[key](el.value); };
  el.addEventListener('input', () => { sync(); if(key === 'depth') applyDepth(); if(key === 'bowlDepth' || key === 'bowlShape') applyBowl(key); if(key === 'rows') buildFixtures(); if(key === 'vol' && AU.out) AU.out.gain.setTargetAtTime(S.vol, AU.ctx.currentTime, 0.02); }); sync();
}
document.querySelectorAll('.seg [data-key]').forEach(group => {
  group.addEventListener('click', e => {
    const b = e.target.closest('button'); if(!b) return;
    S[group.dataset.key] = b.dataset.val;
    group.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    if(group.dataset.key === 'faces') buildFixtures();
    if(group.dataset.key === 'shape') applyShape();
    if(group.dataset.key === 'mix') syncModes();
    if(group.dataset.key === 'color') $('#colorbox').classList.toggle('off', S.color !== 'single');
    if(group.dataset.key === 'angleAuto') angleOut.textContent = FMT.angle(S.angle);
  });
});
/* box / cylinder / bowl: the walls, the lamps and the wording of the column slider change together */
function applyShape(){
  const box = S.shape === 'box';
  $('#facesbox').classList.toggle('off', !box);
  $('#facesbox [data-key]').setAttribute('aria-disabled', String(!box));
  $('#rows-l').textContent = box ? '1面あたりの列数（13列で全面30cmピッチ）'
    : S.shape === 'bowl' ? '縁の列数（13で約30cmピッチ、下の段ほど少なく）'
    : '円周の列数（11以上で30cmピッチ）';
  $('#rows-o').textContent = FMT.rows(S.rows);
  $('#depthbox').classList.toggle('off', S.shape === 'bowl');   /* the bowl has a fixed size */
  $('#depth').disabled = S.shape === 'bowl';
  $('#bowlbox').hidden = S.shape !== 'bowl';
  DEPTH = S.shape === 'bowl' ? BOWL_DEPTH : S.depth;
  buildRoom(); buildFixtures();
  setView(curView || 'entrance', false);
}
function applyBowl(key){
  if(S.shape !== 'bowl') return;
  buildRoom(); buildFixtures();
  if(key === 'bowlDepth' && curView) setView(curView, false);
}
function applyDepth(){
  const old = DEPTH; DEPTH = S.depth;
  buildRoom(); buildFixtures();
  if(curView) setView(curView, false); else { goal = null; cam.t[2] *= DEPTH/old; }
}
const angleOut = $('#angle-o');
const NAMES = {helix:'らせん', vortex:'渦', twist:'ねじれ面', hyper:'双曲面', wings:'羽ばたき', wave:'進行波', standing:'定在波', beat:'うなり', sphere:'中空の球', worm:'ワームホール'};
const modeBoxes = [...document.querySelectorAll('input[data-mode]')];
function syncModes(changed){
  if(changed && !modeBoxes.some(b => b.checked)) changed.checked = true;   /* at least one pattern stays on */
  S.modes = modeBoxes.filter(b => b.checked).map(b => b.dataset.mode);
  modeBoxes.forEach(b => b.parentElement.classList.toggle('on', b.checked));
  $('#desc').textContent = S.modes.length === 1 ? DESC[S.modes[0]]
    : S.modes.map(m => NAMES[m]).join('＋') + '：' + (S.mix === 'split'
      ? '灯具を市松状に割り当て、各パターンを同時に動かしています。'
      : '各パターンの振り角を足し合わせ、明るさは掛け合わせています。');
}
modeBoxes.forEach(b => b.addEventListener('change', () => syncModes(b)));
document.querySelectorAll('[data-view]').forEach(b => b.addEventListener('click', () => setView(b.dataset.view, false)));
document.querySelectorAll('[data-src]').forEach(b => b.addEventListener('click', () => setSource(b.dataset.src)));
$('#react').addEventListener('click', e => {
  const b = e.target.closest('button'); if(!b) return;
  const k = b.dataset.react; S.react[k] = !S.react[k]; b.setAttribute('aria-pressed', String(S.react[k]));
});
const playBtn = $('#play');
function setPlaying(on){ S.playing = on; if(AU.ctx){ if(on) AU.ctx.resume(); else AU.ctx.suspend(); } playBtn.textContent = on ? '停止' : '再生'; playBtn.setAttribute('aria-label', on ? '一時停止' : '再生'); }
playBtn.addEventListener('click', () => setPlaying(!S.playing));
const settings = $('#settings'), toggle = $('#toggle');
function setOpen(open){ settings.hidden = !open; toggle.setAttribute('aria-expanded', String(open)); toggle.textContent = open ? '閉じる' : '調整'; }
toggle.addEventListener('click', () => setOpen(settings.hidden));
setOpen(window.innerWidth >= 900);

/* colour wheel laid out like a painter's wheel: yellow at the top, green right, blue lower right,
   purple at the bottom, red left; hue around the rim, white at the centre */
const wheel = $('#wheel'), wdot = $('#wheel-dot'), colorOut = $('#color-o');
const WH = [60, 120, 180, 240, 275, 330, 360, 390, 420];   /* hue in degrees at each eighth of a turn, clockwise from the top */
function turnToHue(t){ const u = t*8, i = Math.min(Math.floor(u), 7); return ((WH[i] + (WH[i+1] - WH[i])*(u - i)) / 360) % 1; }
function hueToTurn(h){ let d = h*360; if(d < 60) d += 360;
  for(let i = 0; i < 8; i++) if(d <= WH[i+1]) return (i + (d - WH[i]) / (WH[i+1] - WH[i])) / 8; return 0; }
function hueAt(x, y){ return turnToHue(((Math.atan2(x, -y) / TAU) % 1 + 1) % 1); }   /* x right, y down from the centre */
(function drawWheel(){
  const W = wheel.width, R = W/2, ctx = wheel.getContext('2d'), img = ctx.createImageData(W, W), d = img.data, c = [0,0,0];
  for(let y = 0; y < W; y++) for(let x = 0; x < W; x++){
    const dx = x + 0.5 - R, dy = y + 0.5 - R, r = Math.hypot(dx, dy) / R, o = (y*W + x)*4;
    if(r > 1) continue;
    hsv(hueAt(dx, dy), r, 1, c);
    d[o] = c[0]*255; d[o+1] = c[1]*255; d[o+2] = c[2]*255; d[o+3] = Math.min((1 - r) * R * 1.5, 1) * 255;   /* soft rim */
  }
  ctx.putImageData(img, 0, 0);
})();
const hex2 = v => Math.round(v*255).toString(16).padStart(2, '0');
function syncColor(){
  setLightColor();
  const a = hueToTurn(S.hue) * TAU, hexs = '#' + lightCol.map(hex2).join('');
  wdot.style.left = 50 + 50*S.sat*Math.sin(a) + '%'; wdot.style.top = 50 - 50*S.sat*Math.cos(a) + '%';
  wdot.style.background = hexs; colorOut.textContent = hexs.toUpperCase();
  wheel.setAttribute('aria-valuetext', '色相 ' + Math.round(S.hue*360) + '°、彩度 ' + Math.round(S.sat*100) + '%');
}
function pickAt(e){
  if(S.color !== 'single') selectColorMode('single');
  const r = wheel.getBoundingClientRect(), dx = (e.clientX - r.left) / r.width * 2 - 1, dy = (e.clientY - r.top) / r.height * 2 - 1;
  S.sat = Math.min(Math.hypot(dx, dy), 1); S.hue = hueAt(dx, dy); syncColor();
}
wheel.addEventListener('pointerdown', e => { wheel.setPointerCapture(e.pointerId); pickAt(e); });
wheel.addEventListener('pointermove', e => { if(wheel.hasPointerCapture(e.pointerId)) pickAt(e); });
wheel.addEventListener('keydown', e => {
  const step = {ArrowLeft:[-1/72,0], ArrowRight:[1/72,0], ArrowUp:[0,0.05], ArrowDown:[0,-0.05]}[e.key]; if(!step) return;
  e.preventDefault(); if(S.color !== 'single') selectColorMode('single'); S.hue = (S.hue + step[0] + 1) % 1; S.sat = Math.min(Math.max(S.sat + step[1], 0), 1); syncColor();
});
function selectColorMode(v){ document.querySelector('[data-key="color"] [data-val="' + v + '"]').click(); }
$('#color-white').addEventListener('click', () => { if(S.color !== 'single') selectColorMode('single'); S.sat = 0; syncColor(); });
syncColor();

buildFixtures();
syncModes();
setPlaying(!window.matchMedia('(prefers-reduced-motion: reduce)').matches);
resize();
setView('entrance', true);
ph = 0.9;
requestAnimationFrame(frame);
