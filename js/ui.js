'use strict';
/* Wires the controls to the settings object and starts the loop. */

const FMT = {
  exposure:v => (+v).toFixed(2)+'×', bloom:v => Math.round(v*100)+' %', width:v => (+v).toFixed(1)+' cm',
  speed:v => (v > 0 ? '+' : '') + (+v).toFixed(2) + '×', lambda:v => (+v).toFixed(1) + ' m', amp:v => (+v).toFixed(2) + ' m',
  mist:v => Math.round(v*100) + ' %', angle:v => (+v).toFixed(1) + '°', arms:v => v + ' 条', depth:v => (+v).toFixed(1) + ' m', bowlDepth:v => (+v).toFixed(1) + ' m',
  bowlShape:v => (+v).toFixed(1) + (v <= 1.3 ? '（すり鉢）' : v < 1.8 ? '（とがり気味）' : v <= 2.2 ? '（丸底）' : v < 3.5 ? '（平たい丸底）' : '（平底）'), period:v => v + ' 秒', beatLead:v => v + ' ms', autoInt:v => v + ' 秒', autoBeats:v => v + ' 拍（' + v/4 + ' 小節）', vol:v => Math.round(v*100) + ' %', rows:v => S.shape === 'box' ? v + ' 列' : arcCols() + ' 列'
};
for(const key of Object.keys(FMT)){
  const el = $('#' + key), out = $('#' + key + '-o');
  const sync = () => { S[key] = +el.value; out.textContent = FMT[key](el.value); };
  el.addEventListener('input', () => { sync(); if(key === 'depth') applyDepth(); if(key === 'bowlDepth' || key === 'bowlShape') applyBowl(key); if(key === 'rows') buildFixtures(); if(key === 'autoInt' || key === 'autoBeats') syncModes(); if(key === 'vol' && AU.out) AU.out.gain.setTargetAtTime(S.vol, AU.ctx.currentTime, 0.02); }); sync();
}
document.querySelectorAll('.seg [data-key]').forEach(group => {
  group.addEventListener('click', e => {
    const b = e.target.closest('button'); if(!b) return;
    S[group.dataset.key] = b.dataset.val;
    group.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    if(group.dataset.key === 'faces') buildFixtures();
    if(group.dataset.key === 'shape') applyShape();
    if(group.dataset.key === 'mix'){ applyMix(); applyAuto(); }
    if(group.dataset.key === 'auto') applyAuto();
    if(group.dataset.key === 'autoBy'){ syncAutoClock(); syncDesc(); }
    if(group.dataset.key === 'color'){
      AUTO.palette = null;
      AUTO.hue = 0;
      AUTO.tint.fill(1);
      $('#colorbox').classList.toggle('off', S.color !== 'single');
    }
    if(group.dataset.key === 'colorDrift' && S.colorDrift === 'on' && S.color !== 'single') selectColorMode('single');
    if(group.dataset.key === 'angleAuto') angleOut.textContent = FMT.angle(S.angle);
    if(group.dataset.key === 'reactStyle') syncReactDesc();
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
const NAMES = {rush:'光速', vault:'光の回廊', firefly:'蛍', silk:'薄絹', bloom:'花冠', tide:'潮騒', iris:'光彩', braid:'組み紐', helix:'らせん', vortex:'渦', twist:'ねじれ面', hyper:'双曲面', wings:'羽ばたき', wave:'進行波', standing:'定在波', beat:'うなり', sphere:'中空の球', worm:'ワームホール', star:'星', torii:'鳥居', moon:'月', heart:'ハート', butterfly:'蝶', rain:'雨'};
const modeBoxes = [...document.querySelectorAll('input[data-mode]')];
const ALL_MODES = modeBoxes.map(b => b.dataset.mode);
function syncModes(changed){
  if(changed && !modeBoxes.some(b => b.checked)) changed.checked = true;   /* at least one pattern stays on */
  if(S.mix === 'single'){
    /* 単体: the chips act as radio buttons */
    const keep = changed && changed.checked ? changed : modeBoxes.find(b => b.checked);
    modeBoxes.forEach(b => { b.checked = b === keep; });
  }
  S.modes = modeBoxes.filter(b => b.checked).map(b => b.dataset.mode);
  modeBoxes.forEach(b => b.parentElement.classList.toggle('on', b.checked));
  if(S.auto === 'on' && changed && changed.checked && S.mix === 'single') startAuto(changed.dataset.mode);
  else if(changed && S.auto === 'on' && !autoPool().includes(AUTO.next || AUTO.cur)) applyAuto();
  syncDesc();
}
function syncDesc(){
  modeBoxes.forEach(b => b.parentElement.classList.toggle('now', S.auto === 'on' && b.dataset.mode === (AUTO.next || AUTO.cur)));
  let t;
  if(S.auto === 'on'){
    t = AUTO.next ? NAMES[AUTO.cur] + ' → ' + NAMES[AUTO.next] + '。灯具の向きと光の色を変えています。'
      : {time:S.autoInt + '秒ごとに', beats:'曲の' + S.autoBeats + '拍ごとに', chorus:'サビの入りと終わりで'}[S.autoBy] + (autoPool() === ALL_MODES ? '全パターン' : '選んだパターン') + 'から次の演出をランダムに選びます。'
        + (S.autoBy === 'time' ? '' : '音が入っていないあいだは' + S.autoInt + '秒ごとです。') + '現在は「' + NAMES[AUTO.cur] + '」です。' + DESC[AUTO.cur];
  } else t = S.modes.length === 1 ? DESC[S.modes[0]]
    : S.modes.map(m => NAMES[m]).join('＋') + '：' + (S.mix === 'split'
      ? '灯具を市松状に割り当て、各パターンを同時に動かしています。'
      : '各パターンの振り角を足し合わせ、明るさは掛け合わせています。');
  $('#desc').textContent = t;
}
function applyMix(){
  $('.modes').setAttribute('aria-label', S.mix === 'single' ? '動作パターン（1つ選択）' : '動作パターン（複数選択可）');
  syncModes();
}
/* the patterns the automatic transitions go through: the ticked ones when there are two or more, else all */
function autoPool(){ return S.mix !== 'single' && S.modes.length > 1 ? S.modes : ALL_MODES; }
function resetAuto(mode){
  AUTO.cur = mode;
  AUTO.next = AUTO.palette = null;
  AUTO.t = AUTO.w = 0;
}
function applyAuto(){
  const on = S.auto === 'on';
  $('#autobox').classList.toggle('off', !on);
  $('#autoInt').disabled = !on;
  resetAuto(S.modes[0]);
  syncAutoClock();
  AUTO.hue = 0;
  AUTO.tint.fill(1);
  syncDesc();
}
/* line the count of beats up with the song's, and forget chorus changes from before */
function syncAutoClock(){
  AUTO.mark = Math.floor(AU.barN / S.autoBeats) * S.autoBeats;
  AUTO.barN = AU.barN; AUTO.hotN = AU.hotN; AUTO.wait = 0;
}
/* Is it time to change? Returns how long the change should take in seconds, or 0. By the music, the
   change starts on a beat and is over in a beat or two; with no music to follow, the seconds count. */
function autoDue(dt){
  const beats = S.autoBy === 'beats';
  const heard = AU.src !== 'off' && (beats ? BT.steady && BT.since < 12 : AU.hushT < 12);
  if(S.autoBy === 'time' || !heard){
    /* with sound but no clear tempo, wait about as long as the beats would have taken */
    if(AUTO.t < (beats && AU.src !== 'off' ? Math.max(S.autoInt, S.autoBeats*0.7) : S.autoInt)) return 0;
    AUTO.t %= S.autoInt;
    return Math.min(10, S.autoInt / 4);
  }
  const beat = BT.steady ? BT.period : 0.6;
  if(beats){
    if(AU.barN < AUTO.barN) AUTO.mark = 0;                     /* a new song, or taps, started the count again */
    AUTO.barN = AU.barN;
    if(AU.barN - AUTO.mark < S.autoBeats) return 0;
    AUTO.mark = Math.floor(AU.barN / S.autoBeats) * S.autoBeats;
    AUTO.t = 0;
    return 2*beat;
  }
  if(AUTO.hotN === AU.hotN){ AUTO.beatN = AU.beatN; return 0; }
  AUTO.wait += dt;                                             /* hold on for the next beat, but not for long */
  if(AU.beatN === AUTO.beatN && AUTO.wait < 0.8) return 0;
  AUTO.hotN = AU.hotN; AUTO.wait = AUTO.t = 0;
  return beat;
}
function chooseOther(pool, current){
  const choices = pool.filter(m => m !== current);
  return choices[Math.floor(Math.random()*choices.length)];
}
function startAuto(target, fade){
  if(target || AUTO.next){
    resetAuto(AUTO.w >= 0.5 ? AUTO.next : AUTO.cur);
    if(target === AUTO.cur) return;
    if(target) AUTO.mark += S.autoBeats;       /* a hand-picked pattern stays past the next change */
  }
  AUTO.next = target || chooseOther(autoPool(), AUTO.cur);
  AUTO.palette = PALETTES[S.color] ? chooseOther(Object.keys(PALETTES), S.color) : null;
  AUTO.shift = (0.18 + Math.random()*0.24) * (Math.random() < 0.5 ? -1 : 1);
  AUTO.w = 0;
  AUTO.fade = fade || Math.min(10, S.autoInt / 4);
  AUTO.startSat = 1 - Math.min(...AUTO.tint);
  syncDesc();
}
function stepAuto(dt){
  // Measure start-to-start, including the fade. Leave time for the settled pattern.
  AUTO.t += dt;
  const fade = autoDue(dt);
  if(fade) startAuto(null, fade);
  if(!AUTO.next) return;
  const u = Math.min(AUTO.t / AUTO.fade, 1);
  const w = u*u*(3 - 2*u);
  const delta = (w - AUTO.w)*AUTO.shift;
  AUTO.hue = fract(AUTO.hue + delta);
  if(S.color === 'single' && !dragging){
    S.hue = fract(S.hue + delta);
    syncColor();
  }
  // Fade the three channel gains as well as the lamp assignments.
  hsv(AUTO.hue, AUTO.startSat + (0.84 - AUTO.startSat)*w, 1, AUTO.tint);
  AUTO.w = w;
  if(u === 1){
    if(AUTO.palette){
      S.color = AUTO.palette;
      AUTO.palette = null;
      document.querySelectorAll('[data-key="color"] button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.val === S.color)));
    }
    AUTO.cur = AUTO.next;
    AUTO.next = null;
    AUTO.w = 0;
    if(S.mix === 'single'){
      modeBoxes.forEach(b => { b.checked = b.dataset.mode === AUTO.cur; });
      syncModes();
    } else syncDesc();
  }
}
modeBoxes.forEach(b => b.addEventListener('change', () => syncModes(b)));
document.querySelectorAll('[data-view]').forEach(b => b.addEventListener('click', () => setView(b.dataset.view, false)));
document.querySelectorAll('[data-src]').forEach(b => b.addEventListener('click', () => setSource(b.dataset.src)));
$('#react').addEventListener('click', e => {
  const b = e.target.closest('button'); if(!b) return;
  const k = b.dataset.react; S.react[k] = !S.react[k]; b.setAttribute('aria-pressed', String(S.react[k]));
});
const REACT_DESC = {
  whole:'すべての灯具が同じように反応します（下の「音で動かす項目」の組み合わせ）。',
  flash:'拍ごとに灯具の3分の1ほどを毎回違う組み合わせで閃かせ、残りは暗く抑えます。明るさはこのパターンが決めます。',
  travel:'音を入口から奥へ（ボウルは底から縁へ）少しずつ遅らせて伝えます。拍が光の帯と振れの波になって約1.2秒で奥まで走ります。',
  spectrum:'周波数を奥行きに並べます。入口（ボウルは底）が低音、奥が高音で、その帯域が鳴っている場所だけが光ります。明るさはこのパターンが決めます。',
  step:'首振りを拍のときだけ素早く一歩ずつ進めます。拍のない間はほとんど止まります。「拍→速度」の代わりに働きます。'
};
function syncReactDesc(){ $('#rdesc').textContent = REACT_DESC[S.reactStyle]; }
syncReactDesc();
/* tap along: the button, or T on a keyboard (not while typing a name) */
$('#tap').addEventListener('pointerdown', e => { e.preventDefault(); tapBeat(); });
$('#tap').addEventListener('keydown', e => { if(e.key === 'Enter' || e.key === ' '){ e.preventDefault(); tapBeat(); } });
document.addEventListener('keydown', e => { if((e.key === 't' || e.key === 'T') && !e.repeat && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) tapBeat(); });
const playBtn = $('#play');
function setPlaying(on){
  S.playing = on;
  if(AU.ctx){ if(on) AU.ctx.resume(); else AU.ctx.suspend(); }
  playBtn.firstElementChild.dataset.icon = on ? 'pause' : 'play';
  if(typeof drawIcons==='function') drawIcons();
  $('#live').textContent = on ? 'LIVE' : 'PAUSED';
  $('#live').classList.toggle('paused', !on);
  if(AU.src==='file'){
    if(on && songEl.paused) playTrack();
    if(!on && !songEl.paused) songEl.pause();
  }
  playBtn.title = on ? '一時停止' : '再生';
  playBtn.setAttribute('aria-label', playBtn.title);
  redraw = true;
}
playBtn.addEventListener('click', () => setPlaying(!S.playing));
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
  redraw = true;
  setLightColor();
  const a = hueToTurn(S.hue) * TAU, hexs = '#' + lightCol.map(hex2).join('');
  wdot.style.left = 50 + 50*S.sat*Math.sin(a) + '%'; wdot.style.top = 50 - 50*S.sat*Math.cos(a) + '%';
  document.documentElement.style.setProperty('--single',hexs);
  wdot.style.background = hexs; colorOut.textContent = hexs.toUpperCase();
  wheel.setAttribute('aria-valuetext', '色相 ' + Math.round(S.hue*360) + '°、彩度 ' + Math.round(S.sat*100) + '%');
}
function pickAt(e){
  if(S.color !== 'single') selectColorMode('single');
  const r = wheel.getBoundingClientRect(), dx = (e.clientX - r.left) / r.width * 2 - 1, dy = (e.clientY - r.top) / r.height * 2 - 1;
  S.sat = Math.min(Math.hypot(dx, dy), 1); S.hue = hueAt(dx, dy); syncColor();
}
let dragging = false;
wheel.addEventListener('pointerdown', e => { wheel.setPointerCapture(e.pointerId); dragging = true; pickAt(e); });
wheel.addEventListener('lostpointercapture', () => { dragging = false; });
wheel.addEventListener('pointermove', e => { if(wheel.hasPointerCapture(e.pointerId)) pickAt(e); });
wheel.addEventListener('keydown', e => {
  const step = {ArrowLeft:[-1/72,0], ArrowRight:[1/72,0], ArrowUp:[0,0.05], ArrowDown:[0,-0.05]}[e.key]; if(!step) return;
  e.preventDefault(); if(S.color !== 'single') selectColorMode('single'); S.hue = (S.hue + step[0] + 1) % 1; S.sat = Math.min(Math.max(S.sat + step[1], 0), 1); syncColor();
});
function selectColorMode(v){ document.querySelector('[data-key="color"] [data-val="' + v + '"]').click(); }
$('#color-white').addEventListener('click', () => { if(S.color !== 'single') selectColorMode('single'); S.sat = 0; syncColor(); });
syncColor();
/* 単色の動き「ゆっくり漂う」: the dot wanders round the wheel by itself, starting from wherever it was put.
   It goes round about once every eight minutes, now faster, now slower, sometimes backing up a little,
   while it drifts in and out between pale and deep colour. */
let driftT = 0;
function driftColor(dt){
  if(S.color !== 'single' || dragging) return;
  driftT += dt;
  const turn = hueToTurn(S.hue) + dt * (0.35 + Math.sin(TAU*driftT/110) + 0.4*Math.sin(TAU*driftT/37)) / 170;
  S.hue = turnToHue(((turn % 1) + 1) % 1);
  S.sat = Math.min(Math.max(S.sat + dt * (0.02*Math.sin(TAU*driftT/63 + 1) + 0.012*(0.65 - S.sat)), 0.08), 1);
  syncColor();
}

buildFixtures();
applyMix();
setPlaying(!window.matchMedia('(prefers-reduced-motion: reduce)').matches);
resize();
setView('entrance', true);
ph = 0.9;
requestAnimationFrame(frame);
