'use strict';
/* Favourites: named snapshots of the settings, kept in this browser (localStorage), and share links that
   carry a snapshot in the URL (#s=...), so they work on GitHub Pages without any server.
   Loaded after ui.js: it reuses the controls' own wiring to apply a snapshot. */

/* the settings a favourite holds: everything shown in the dock except sound input, volume and play/pause */
const FAV_KEYS = ['grid', 'exposure', 'bloom', 'width', 'modes', 'mix', 'auto', 'autoInt', 'autoBy', 'autoBeats', 'colorDrift', 'react', 'reactStyle', 'beatLead', 'chorus', 'angleAuto', 'period', 'speed', 'lambda', 'amp', 'mist',
  'angle', 'arms', 'faces', 'rows', 'color', 'hue', 'sat', 'depth', 'shape', 'bowlDepth', 'bowlShape'];
const FAV_STORE = 'light-wave.favs';
/* Older links omitted these settings when random transitions were off at 30 s. */
const FAV_DEFAULT = {...snapshot(), auto:'off', autoInt:30};

function snapshot(){
  const o = {};
  for(const k of FAV_KEYS) o[k] = JSON.parse(JSON.stringify(S[k]));
  /* the view: a preset by name (it adapts to the screen shape), else the exact angle, distance and target */
  if(curView) o.view = curView;
  else { const g = goal || cam, r = v => Math.round(v * 1000) / 1000; o.cam = {yaw:r(g.yaw), pitch:r(g.pitch), dist:r(g.dist), t:g.t.map(r)}; }
  return o;
}
/* puts a snapshot back on the controls. Unknown keys and values that are out of range are ignored or clamped. */
function applySnapshot(o){
  if(!o || typeof o !== 'object') return;
  for(const k of FAV_KEYS){
    if(!(k in o)) continue;
    const v = o[k];
    if(k === 'modes'){
      const ms = Array.isArray(v) ? v.filter(m => ALL_MODES.includes(m)) : [];
      if(ms.length) modeBoxes.forEach(b => { b.checked = ms.includes(b.dataset.mode); });
    } else if(k === 'react'){
      if(v && typeof v === 'object') for(const r of Object.keys(S.react)) if(typeof v[r] === 'boolean') S.react[r] = v[r];
      document.querySelectorAll('#react [data-react]').forEach(b => b.setAttribute('aria-pressed', String(S.react[b.dataset.react])));
    } else if(k === 'hue' || k === 'sat'){
      if(Number.isFinite(v)) S[k] = Math.min(Math.max(v, 0), k === 'hue' ? 0.9999 : 1);
    } else if(k in FMT){
      const el = $('#' + k);
      if(!Number.isFinite(+v)) continue;
      el.value = v; S[k] = +el.value;            /* the slider clamps and snaps it to its step */
      $('#' + k + '-o').textContent = FMT[k](el.value);
    } else {
      const group = document.querySelector('.seg [data-key="' + k + '"]'), b = group && [...group.querySelectorAll('button')].find(el => el.dataset.val === v);
      if(!b) continue;
      S[k] = v;
      group.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    }
  }
  $('#colorbox').classList.toggle('off', S.color !== 'single');
  angleOut.textContent = FMT.angle(S.angle);
  syncReactDesc();
  applyShape();                                   /* rebuilds the room and lamps, also for depth and the bowl sliders */
  applyMix();
  applyAuto();
  syncColor();
  if(!o.cam && o.view && [...document.querySelectorAll('[data-view]')].some(el => el.dataset.view === o.view)) setView(o.view, false);
  else if(o.cam && [o.cam.yaw, o.cam.pitch, o.cam.dist].every(Number.isFinite) && Array.isArray(o.cam.t) && o.cam.t.length === 3 && o.cam.t.every(Number.isFinite)){
    /* glide there, the short way round */
    const yaw = cam.yaw + ((((o.cam.yaw - cam.yaw) % TAU) + 3*Math.PI) % TAU - Math.PI);
    goal = {yaw, pitch:Math.max(-1.45, Math.min(1.45, o.cam.pitch)), dist:Math.max(1.5, Math.min(40, o.cam.dist)), t:o.cam.t.slice()};
    clearViewButtons();
  }
}

/* ---------- share links ---------- */
function encodeSnap(o){
  const d = {};
  for(const k of Object.keys(o)) if(JSON.stringify(o[k]) !== JSON.stringify(FAV_DEFAULT[k])) d[k] = o[k];
  d.modes = o.modes;                              /* always, so a link never depends on the start-up pattern */
  for(const k of ['hue', 'sat']) if(k in d) d[k] = Math.round(d[k] * 1000) / 1000;
  return btoa(JSON.stringify(d)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function decodeSnap(s){
  try { return JSON.parse(atob(s.replace(/-/g, '+').replace(/_/g, '/'))); } catch(e){ return null; }
}
function shareUrl(o, name){
  const u = new URL(location.href);
  u.hash = 's=' + encodeSnap(o) + (name ? '&n=' + encodeURIComponent(name) : '');
  return u.href;
}
async function share(o, name){
  const url = shareUrl(o, name);
  /* phones: the system share sheet (LINE, メッセージ, AirDrop...). Elsewhere: copy the link. */
  if(navigator.share && matchMedia('(pointer:coarse)').matches){
    try { await navigator.share({title:'LIGHT-wave' + (name ? '：' + name : ''), url}); return; }
    catch(e){ if(e.name === 'AbortError') return; }
  }
  try { await navigator.clipboard.writeText(url); toast('共有リンクをコピーしました'); }
  catch(e){ showPanel('saved'); favMsg('共有リンク（コピーしてお使いください）：', url); }
}

/* ---------- favourites kept in this browser ---------- */
function loadFavs(){
  try { const a = JSON.parse(localStorage.getItem(FAV_STORE) || '[]'); return Array.isArray(a) ? a.filter(f => f && f.name && f.s) : []; }
  catch(e){ return []; }
}
function storeFavs(list){
  try { localStorage.setItem(FAV_STORE, JSON.stringify(list)); return true; }
  catch(e){ favMsg('この端末では保存できませんでした（プライベートブラウズでは保存できないことがあります）。'); return false; }
}
let favs = loadFavs();
const favList = $('#fav-list'), favForm = $('#fav-form'), favName = $('#fav-name'), favStatus = $('#fav-status');
let favTimer = 0;
/* a status line under the list; an optional link to show in full, or an undo button */
function favMsg(text, link, undo){
  clearTimeout(favTimer);
  favStatus.replaceChildren(text);
  if(link){ const i = document.createElement('input'); i.type = 'text'; i.readOnly = true; i.value = link; i.className = 'favlink'; favStatus.append(i); i.select(); }
  if(undo){ const b = document.createElement('button'); b.type = 'button'; b.className = 'src'; b.textContent = '元に戻す'; b.addEventListener('click', () => { undo(); favMsg('元に戻しました。'); }); favStatus.append(' ', b); }
  favStatus.hidden = false;
  if(!link) favTimer = setTimeout(() => { favStatus.hidden = true; }, undo ? 8000 : 4000);
}
function renderFavs(){
  favList.replaceChildren(...favs.map((f, i) => {
    const li = document.createElement('li');
    const load = document.createElement('button'); load.type = 'button'; load.className = 'favload'; load.textContent = f.name;
    load.title = '「' + f.name + '」を呼び出す';
    load.addEventListener('click', () => { applySnapshot({...FAV_DEFAULT, ...f.s}); favMsg('「' + f.name + '」を呼び出しました。'); });
    const sh = document.createElement('button'); sh.type = 'button'; sh.className = 'favicon'; sh.textContent = '共有';
    sh.setAttribute('aria-label', '「' + f.name + '」の共有リンク');
    sh.addEventListener('click', () => share(f.s, f.name));
    const del = document.createElement('button'); del.type = 'button'; del.className = 'favicon'; del.textContent = '×';
    del.setAttribute('aria-label', '「' + f.name + '」を削除');
    del.addEventListener('click', () => {
      const removed = favs.splice(i, 1)[0]; storeFavs(favs); renderFavs();
      favMsg('「' + removed.name + '」を削除しました。', null, () => { favs.splice(i, 0, removed); storeFavs(favs); renderFavs(); });
    });
    li.append(load, sh, del);
    return li;
  }));
  $('#fav-empty').hidden = favs.length > 0;
}
/* a name to start from: the pattern(s) and the room */
function suggestName(){
  const room = {box:'四角', cyl:'円筒', bowl:'ボウル'}[S.shape];
  const base = S.modes.map(m => NAMES[m]).join('＋') + '・' + room;
  let n = base, i = 2;
  while(favs.some(f => f.name === n)) n = base + ' ' + i++;
  return n;
}
function openForm(open){
  favForm.hidden = !open;
  $('#fav-save').setAttribute('aria-expanded', String(open));
  if(open){ favName.value = suggestName(); favName.focus(); favName.select(); }
}
function saveFav(name){
  name = name.trim().slice(0, 40); if(!name) return;
  const f = {name, s:snapshot(), t:Date.now()}, at = favs.findIndex(x => x.name === name);
  if(at >= 0) favs[at] = f; else favs.unshift(f);
  if(!storeFavs(favs)) return;
  renderFavs(); openForm(false);
  favMsg(at >= 0 ? '「' + name + '」を今の設定で上書きしました。' : '「' + name + '」を保存しました。');
}

favForm.addEventListener('submit', e => { e.preventDefault(); saveFav(favName.value); });
$('#fav-cancel').addEventListener('click', () => openForm(false));
$('#fav-share').addEventListener('click', () => share(snapshot(), ''));
renderFavs();

/* ---------- opening a share link ---------- */
function readHash(){
  const p = new URLSearchParams(location.hash.slice(1)), s = p.get('s');
  if(!s) return;
  const o = decodeSnap(s);
  history.replaceState(null, '', location.href.split('#')[0]);   /* the settings can be changed from here on */
  if(!o){ favMsg('共有リンクの設定を読み取れませんでした。'); return; }
  const name = (p.get('n') || '').slice(0, 40);
  applySnapshot({...FAV_DEFAULT, ...o});
  const msg = '共有された設定' + (name ? '「' + name + '」' : '') + 'で表示しています。';
  clearTimeout(favTimer);
  favStatus.replaceChildren(msg + ' ');
  const b = document.createElement('button'); b.type = 'button'; b.className = 'src'; b.textContent = 'お気に入りに保存';
  b.addEventListener('click', () => { openForm(true); if(name) favName.value = name; favName.select(); favStatus.hidden = true; });
  favStatus.append(b); favStatus.hidden = false;
}
