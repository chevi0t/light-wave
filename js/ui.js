'use strict';
/* Wires the controls to the settings object and starts the loop. Loaded last. */

const FMT = {
  speed:v => (v > 0 ? '+' : '') + (+v).toFixed(2) + '×', lambda:v => (+v).toFixed(1) + ' m', amp:v => (+v).toFixed(2) + ' m',
  mist:v => Math.round(v*100) + ' %', angle:v => (+v).toFixed(1) + '°', arms:v => v + ' 条', depth:v => (+v).toFixed(1) + ' m', period:v => v + ' 秒', sens:v => (+v).toFixed(2) + '×', vol:v => Math.round(v*100) + ' %'
};
for(const key of Object.keys(FMT)){
  const el = $('#' + key), out = $('#' + key + '-o');
  const sync = () => { S[key] = +el.value; out.textContent = FMT[key](el.value); };
  el.addEventListener('input', () => { sync(); if(key === 'depth') applyDepth(); if(key === 'vol' && AU.out) AU.out.gain.setTargetAtTime(S.vol, AU.ctx.currentTime, 0.02); }); sync();
}
document.querySelectorAll('.seg [data-key]').forEach(group => {
  group.addEventListener('click', e => {
    const b = e.target.closest('button'); if(!b) return;
    S[group.dataset.key] = b.dataset.val;
    group.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    if(group.dataset.key === 'faces' || group.dataset.key === 'rows') buildFixtures();
    if(group.dataset.key === 'mix') syncModes();
    if(group.dataset.key === 'angleAuto') angleOut.textContent = FMT.angle(S.angle);
  });
});
function applyDepth(){
  const old = DEPTH; DEPTH = S.depth;
  buildRoom(); buildFixtures();
  if(curView) setView(curView, false); else { goal = null; cam.t[2] *= DEPTH/old; }
}
const angleOut = $('#angle-o');
const NAMES = {helix:'らせん', vortex:'渦', twist:'ねじれ面', hyper:'双曲面', wings:'羽ばたき', wave:'進行波', standing:'定在波', beat:'うなり', sphere:'中空の球', string:'糸掛け', kaleido:'万華鏡', worm:'ワームホール', petal:'花びら', lid:'まぶた'};
const modeBoxes = [...document.querySelectorAll('input[data-mode]')];
function syncModes(changed){
  if(changed && !modeBoxes.some(b => b.checked)) changed.checked = true;   /* at least one pattern stays on */
  S.modes = modeBoxes.filter(b => b.checked).map(b => b.dataset.mode);
  modeBoxes.forEach(b => b.parentElement.classList.toggle('on', b.checked));
  $('#desc').textContent = S.modes.length === 1 ? DESC[S.modes[0]]
    : S.mix === 'seq' ? S.modes.map(m => NAMES[m]).join(' → ') + '：首振りと明るさを補間しながら、順になだらかに移り変わります。'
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

buildFixtures();
syncModes();
setPlaying(!window.matchMedia('(prefers-reduced-motion: reduce)').matches);
resize();
setView('oblique', true);
ph = 0.9;
requestAnimationFrame(frame);
