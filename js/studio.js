'use strict';
/* Only the look and camera change with a preset. Audio routing and reactions stay put. */
const looks = [
  {name:'Neon Iris', mode:'iris', color:'neon', shape:'cyl', rows:10, speed:0.55, lambda:6, amp:1.45, mist:0.48, exposure:2.6, bloom:1.7, width:2, angle:1, arms:3},
  {name:'Solar Flare', mode:'braid', color:'dusk', shape:'box', rows:5, speed:0.7, lambda:7, amp:1.6, mist:0.45, exposure:1.7, bloom:1.3, width:2, angle:1.5, arms:1, view:'oblique'},
  {name:'Lagoon', mode:'worm', color:'tide', shape:'cyl', rows:8, speed:0.45, lambda:5, amp:1.45, mist:0.35, exposure:1.9, bloom:1.3, width:1.5, angle:1, arms:1},
  {name:'Halo', mode:'sphere', color:'frost', shape:'box', rows:7, speed:0.35, lambda:4, amp:1.2, mist:0.4, exposure:1.4, bloom:1.5, width:1.5, angle:1, arms:2},
  {name:'Aurora', mode:'hyper', color:'phase', shape:'bowl', rows:9, speed:0.55, lambda:5, amp:1.25, mist:0.5, exposure:1.8, bloom:1.5, width:2, angle:2, arms:1},
  {name:'Ember', mode:'wings', color:'dusk', shape:'box', rows:6, speed:0.65, lambda:7, amp:1.25, mist:0.48, exposure:1.45, bloom:1.3, width:1.5, angle:1, arms:2},
  {name:'Fireflies', view:'side', grid:'off', mode:'firefly', color:'lime', shape:'cyl', rows:12, speed:0.75, lambda:5, amp:1.3, mist:0.38, exposure:1.55, bloom:2.25, width:6, angle:0.5, arms:1},
  {name:'Silk Veil', view:'side', depth:9, grid:'off', mode:'silk', color:'polar', shape:'box', rows:13, speed:0.55, lambda:6, amp:1.45, mist:0.52, exposure:1.4, bloom:1.5, width:6, angle:3.5, arms:1},
  {name:'Nocturne', depth:15, view:'side', grid:'off', modes:['firefly','silk'], mix:'split', color:'tide', shape:'cyl', rows:12, speed:0.5, lambda:6, amp:1.35, mist:0.48, exposure:1.65, bloom:1.8, width:5, angle:0.5, arms:1},
  {name:'Rush', mode:'rush', view:'inside', grid:'off', color:'tide', shape:'cyl', depth:15, rows:10, speed:1.25, lambda:6, amp:1.35, mist:0.43, exposure:1.4, bloom:1.5, width:2, angle:1, arms:3},
  {name:'Vault', mode:'vault', view:'inside', grid:'off', color:'dusk', shape:'box', depth:14, rows:10, speed:0.55, lambda:5, amp:1.25, mist:0.4, exposure:1.4, bloom:1.5, width:2, angle:1.5, arms:2},
  {name:'Star', mode:'star', group:'figure', grid:'off', color:'neon', shape:'cyl', rows:12, speed:0.6, lambda:6, amp:1.3, mist:0.42, exposure:1.5, bloom:1.5, width:2.5, angle:1, arms:1},
  {name:'Torii', mode:'torii', group:'figure', grid:'off', color:'dusk', shape:'box', depth:14, rows:13, speed:0.6, lambda:5, amp:1.4, mist:0.42, exposure:1.6, bloom:1.5, width:3, angle:0.5, arms:1},
  {name:'Moon', mode:'moon', group:'figure', grid:'off', color:'frost', shape:'cyl', depth:6, rows:12, speed:0.6, lambda:6, amp:1.5, mist:0.42, exposure:1.3, bloom:1.3, width:2.5, angle:0.5, arms:1},
  {name:'Heart', mode:'heart', group:'figure', grid:'off', color:'dusk', shape:'cyl', depth:6, rows:12, speed:0.8, lambda:6, amp:1.5, mist:0.42, exposure:1.3, bloom:1.3, width:2.5, angle:0.5, arms:1},
  {name:'Butterfly', mode:'butterfly', group:'figure', grid:'off', color:'polar', shape:'box', rows:13, speed:0.7, lambda:8, amp:1.3, mist:0.42, exposure:1.6, bloom:1.6, width:2.5, angle:0.5, arms:1},
  {name:'Rain', mode:'rain', group:'figure', grid:'off', color:'frost', shape:'cyl', rows:12, speed:0.8, lambda:6, amp:1.3, mist:0.45, exposure:1.8, bloom:1.5, width:4, angle:0.5, arms:1}
];
function lookSettings(i){
  const {name, mode, group, ...settings} = looks[i];
  return {modes:[mode], mix:'single', auto:'off', angleAuto:'off', colorDrift:'off',
    grid:'on', faces:'all', depth:10, bowlDepth:3, bowlShape:2, view:'entrance', ...settings};
}
function selectLook(i, instant=false){
  const o = lookSettings(i);
  if(instant) o.auto = S.auto;  // Start in random mode, but let a hand-picked scene play in full.
  applySnapshot(o);
  if(instant) setView(o.view, true);
}
if(!new URLSearchParams(location.hash.slice(1)).has('s')) selectLook(0,true);
else readHash();

const icons = {
  undo:'M8 4 3 9l5 5M3 9h11a6 6 0 0 1 0 12h-4',
  redo:'M16 4l5 5-5 5m5-5H10a6 6 0 0 0 0 12h4',
  share:'M9 8 5 8a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-9a2 2 0 0 0-2-2h-4M12 14V2m-4 4 4-4 4 4',
  bookmark:'M5 4q0-1 1-1h12q1 0 1 1v17l-7-5-7 5Z',
  camera:'M3 7h4l2-3h6l2 3h4q1 0 1 1v11q0 1-1 1H3q-1 0-1-1V8q0-1 1-1ZM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  expand:'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
  shrink:'M9 3v6H3m18 0h-6V3m0 18v-6h6M3 15h6v6',
  mouse:'M5 9a7 7 0 0 1 14 0v6a7 7 0 0 1-14 0ZM12 6v4',
  prev:'M6 5v14M18 5 8 12l10 7Z', next:'M18 5v14M6 5l10 7-10 7Z',
  pause:'M7 5h3v14H7zm7 0h3v14h-3z', play:'M7 4v16l12-8Z',
  orbit:'M9 6c-4 .6-7 2.5-7 5s4.5 5 10 5 10-2 10-5c0-2.5-3-4.4-7-5m-6 6 4 4-4 4',
  music:'M9 17V5l12-2v12M9 17a3.5 3 0 1 1-7 0 3.5 3 0 1 1 7 0M21 15a3.5 3 0 1 1-7 0 3.5 3 0 1 1 7 0',
  sliders:'M3 7h4m4 0h10M3 17h10m4 0h4M11 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0m6 10a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  layers:'M2 7 12 2l10 5-10 5ZM2 12l10 5 10-5M2 17l10 5 10-5',
  shuffle:'M3 6h2c6 0 8 12 14 12h2m-3-3 3 3-3 3M3 18h2c3 0 4-2 5-3.5m4-5C16 7 17 6 19 6h2m-3-3 3 3-3 3',
  check:'M5 12l4 4L19 6'
};
function icon(name){
  return '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+icons[name]+'"/></svg>';
}
function drawIcons(){
  document.querySelectorAll('[data-icon]').forEach(el => {
    if(el.dataset.drawn === el.dataset.icon) return;
    el.innerHTML = icon(el.dataset.icon);
    el.dataset.drawn = el.dataset.icon;
  });
}
const tabs = [...document.querySelectorAll('.dock nav button')];
function showPanel(id){
  tabs.forEach(b => {
    const panel = document.getElementById(b.getAttribute('aria-controls'));
    panel.hidden = panel.id !== id;
    b.setAttribute('aria-pressed', String(!panel.hidden));
  });
}
tabs.forEach(b => b.addEventListener('click', () => showPanel(b.getAttribute('aria-controls'))));
function saveHere(){
  showPanel('saved');
  openForm(true);
}
$('#fav-save').addEventListener('click', saveHere);
$('#saveHere').addEventListener('click', saveHere);
let toastTimer;
function toast(message){
  const note = $('#toast');
  note.textContent = message;
  note.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(()=> note.hidden=true, 2700);
}

const presets = looks.map(({name, view, group}, i) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.innerHTML = '<img alt="" src="images/'+i+'.webp"><span>'+name+'</span>'+icon('check');
  b.addEventListener('click', () => selectLook(i));
  $(group==='figure' ? '#figure-presets' : view==='inside' ? '#inside-presets' : '#presets').append(b);
  return b;
});
let lastLook = 0;
function syncStudio(){
  redraw = true;
  drawIcons();
  const active = looks.findIndex((_,i) => Object.entries(lookSettings(i)).every(([k,v]) =>
    k==='view' || JSON.stringify(S[k])===JSON.stringify(v)));
  if(active>=0) lastLook = active;
  presets.forEach((b,i) => b.setAttribute('aria-pressed',String(i===active)));
  $('#current').textContent = active>=0 ? looks[active].name : S.auto==='on' ? 'ランダム遷移' : 'Custom';
  $('#detail').textContent = (S.auto==='on' ? NAMES[AUTO.next || AUTO.cur] : S.modes.map(m=>NAMES[m]).join(' + ')) +
    '  /  ' + {box:'四角', cyl:'円筒', bowl:'ボウル'}[S.shape];
  $('#palette-name').textContent = $('[data-key="color"] [aria-pressed="true"]').title;
  $('#driftbox').hidden = $('#colorbox').hidden = S.color!=='single';
  $('#facesbox').hidden = S.shape!=='box';
  $('#depthbox').hidden = S.shape==='bowl';
  $('#autobybox').hidden = S.auto==='off';
  $('#autobox').hidden = S.auto==='off' || S.autoBy!=='time';
  $('#beatsbox').hidden = S.auto==='off' || S.autoBy!=='beats';
  $('#period').parentElement.hidden = S.angleAuto==='off';
  for(const r of document.querySelectorAll('input[type=range]')){
    r.style.setProperty('--filled',100*(r.value-r.min)/(r.max-r.min)+'%');
  }
}
$('#prev').onclick = ()=> selectLook((lastLook+looks.length-1)%looks.length);
$('#next').onclick = ()=> selectLook((lastLook+1)%looks.length);
$('#shuffle').onclick = ()=> selectLook((lastLook+1+Math.floor(Math.random()*(looks.length-1)))%looks.length);

/* Keep continuous edits (dragging a slider or colour wheel) as one undo step. */
const past = [], future = [];
function syncHistory(){
  $('#undo').disabled = !past.length;
  $('#redo').disabled = !future.length;
}
function remember(before){
  if(JSON.stringify(before)===JSON.stringify(snapshot())) return;
  past.push(before);
  if(past.length>50) past.shift();
  future.length=0;
  syncHistory();
}
function restore(from,to){
  if(!from.length) return;
  to.push(snapshot());
  applySnapshot(from.pop());
  syncHistory();
  syncStudio();
}
$('#undo').onclick = ()=>restore(past,future);
$('#redo').onclick = ()=>restore(future,past);
let dragStart = null;
document.addEventListener('pointerdown', e=>{
  if(e.target.matches('input[type=range], #wheel, #gl') && !dragStart) dragStart=snapshot();
},true);
function finishDrag(){
  if(dragStart && !ptrs.size){ remember(dragStart); dragStart=null; }
}
document.addEventListener('pointerup',finishDrag);
document.addEventListener('pointercancel',finishDrag);
/* Capture the previous state before the control writes to S. A checkbox commits on
   change, a range on input and buttons on click. Group pointer moves separately. */
for(const [event,selector] of [
  ['click','.presets button, #prev, #next, #shuffle, [data-view], .seg button, .favload, #color-white'],
  ['change','[data-mode]'], ['input','input[type=range]'], ['keydown','#wheel']
]){
  document.addEventListener(event,e=>{
    if(dragStart || !e.target.closest(selector)) return;
    const before=snapshot();
    document.addEventListener(event,()=>remember(before),{once:true});
  },true);
}
document.addEventListener('keydown', e=>{
  if(e.target.matches('input,textarea,audio') || e.isComposing) return;
  if(e.ctrlKey || e.metaKey){
    if(e.key.toLowerCase()==='z'){ e.preventDefault(); $(e.shiftKey?'#redo':'#undo').click(); }
    return;
  }
  if(e.altKey || e.repeat) return;
  if(e.key==='Escape' && $('.stage').classList.contains('expanded')) expandStage(false);
  if(e.key==='f' || e.key==='F') $('#expand').click();
  if(e.key===' ' && !e.target.closest('button')){ e.preventDefault(); $('#play').click(); }
  if(/^[0-9]$/.test(e.key)) presets[(+e.key || 10)-1].click();
});
for(const event of ['click','input','change']) document.addEventListener(event,syncStudio);
window.addEventListener('hashchange',()=>{
  const before=snapshot();
  readHash();
  if(!$('#fav-status').hidden) showPanel('saved');
  remember(before);
  syncStudio();
});
new MutationObserver(syncStudio).observe($('#desc'), {childList:true});
if(!$('#fav-status').hidden) showPanel('saved');
syncStudio();

function expandStage(on){
  $('.stage').classList.toggle('expanded',on);
  $('.dock').inert = $('.topbar').inert = on;
  const b=$('#expand');
  b.title=on?'全画面を終了':'全画面';
  b.setAttribute('aria-label',b.title);
  b.firstElementChild.dataset.icon=on?'shrink':'expand';
  drawIcons();
  if(on && $('.stage').requestFullscreen) $('.stage').requestFullscreen().catch(()=>{});
  if(!on && document.fullscreenElement) document.exitFullscreen().catch(()=>{});
}
$('#expand').onclick=()=>expandStage(!$('.stage').classList.contains('expanded'));
document.addEventListener('fullscreenchange',()=>{ if(!document.fullscreenElement) expandStage(false); });
$('#capture').onclick=()=>{
  resize();
  computeBeams(ph);
  renderStage();
  canvas.toBlob(blob=>{
    if(!blob){ toast('画像を作成できませんでした'); return; }
    const link=document.createElement('a');
    link.download='LIGHTWAVE-'+new Date().toISOString().replace(/[:.]/g,'-')+'.png';
    link.href=URL.createObjectURL(blob);
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),30000);
    toast('画像を書き出しました');
  });
};
