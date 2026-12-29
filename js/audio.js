'use strict';
/* Sound input: capture of playing audio, the microphone, or synthesized samples, reduced to band levels and beats. */

const AU = {ctx:null, ana:null, data:null, out:null, noise:null, src:'off', bus:null, timer:0, stream:null, node:null,
            bass:0, mid:0, high:0, level:0, beat:0, kick:0, avg:0, prev:0, since:1,
            sBass:0, sMid:0, sLevel:0, bLevel:0, mom:0, inp:null, agc:null,
            barN:0, hot:false, hotN:0, hotT:0, hotRef:0, hotHold:0, heardT:0, exQ:0, exA:0, beatN:0, moveN:0, swing:0, swingT:0, hit:0, vocal:0, sVocal:0, center:1, stereo:false, lvF:0, lvRef:0, fade:1, pres:0, hushT:0, hushed:false, sana:null, sdata:null, exS:0, exL:0, excite:0, spec:null, specRaw:null, hist:null, histAt:0, histAcc:0};
/* How closely the lights track the sound. Head movement (swing, beam angle, speed) uses the slow
   envelopes; brightness rises almost at once (a 25 ms time constant at "normal"), since dimming is not
   limited by motors, and falls back more slowly.
   up/down: envelope rates per second, push: phase added per beat (rad), pd: how quickly that push is spent */
const FOLLOW = {
  calm:  {up:0.9, down:0.45, bUp:6,  bDown:1.2, flash:0.20, push:0.07, pd:2,  sp0:0.65, sp1:0.45},
  normal:{up:4,   down:1.5,  bUp:40, bDown:4,   flash:0.55, push:0.20, pd:7,  sp0:0.50, sp1:0.90},
  quick: {up:30,  down:5,    bUp:60, bDown:5,   flash:0.70, push:0.45, pd:14, sp0:0.45, sp1:1.30}
};
const fx = {amp:1, gain:1, angle:1, vocal:0, excite:0};      /* what the sound currently does to the lights */
function ensureCtx(){
  if(!AU.ctx){
    const C = window.AudioContext || window.webkitAudioContext;
    if(!C) throw new Error('noctx');
    const c = AU.ctx = new C();
    /* every source goes into inp, which feeds the spectrum analyser (levels, bands, beats, voice) */
    AU.inp = c.createGain();
    AU.ana = c.createAnalyser(); AU.ana.fftSize = 2048; AU.ana.smoothingTimeConstant = 0.2; AU.ana.minDecibels = -100; AU.ana.maxDecibels = -10;   /* wide, so a loud microphone does not clip */
    AU.data = new Uint8Array(AU.ana.frequencyBinCount);
    AU.inp.connect(AU.ana);
    /* left minus right: what is not in the centre. A singer is usually mixed in the centre, so with
       stereo capture the voice band is compared with this. A mono microphone gives left = right. */
    AU.inp.channelCount = 2; AU.inp.channelCountMode = 'explicit'; AU.inp.channelInterpretation = 'speakers';
    const sp = c.createChannelSplitter(2), neg = c.createGain(), side = c.createGain();
    neg.gain.value = -1; side.channelCount = 1; side.channelCountMode = 'explicit';
    AU.inp.connect(sp); sp.connect(side, 0); sp.connect(neg, 1); neg.connect(side);
    AU.sana = c.createAnalyser(); AU.sana.fftSize = 2048; AU.sana.smoothingTimeConstant = 0.2; AU.sana.minDecibels = -100; AU.sana.maxDecibels = -10;
    AU.sdata = new Uint8Array(AU.sana.frequencyBinCount); side.connect(AU.sana);
    AU.out = c.createGain(); AU.out.gain.value = S.vol;
    const comp = c.createDynamicsCompressor(); AU.out.connect(comp); comp.connect(c.destination);
    const nb = c.createBuffer(1, c.sampleRate, c.sampleRate), d = nb.getChannelData(0);
    for(let i = 0; i < d.length; i++) d[i] = Math.random()*2 - 1;
    AU.noise = nb;
  }
  if(AU.ctx.state === 'suspended' && S.playing) AU.ctx.resume();
}
/* Keep the media element (and its single Web Audio source) across track changes. */
const songEl = $('#song');
let songNode, songURL;
$('#choose').onclick = () => $('#track').click();
$('#track').onchange = e => {
  const file = e.target.files[0];
  if(file) setSource('file',file);
  e.target.value = '';
};
songEl.onplay = () => { if(AU.src==='file' && !S.playing) setPlaying(true); };
songEl.onpause = () => { if(AU.src==='file' && songEl.paused && S.playing) setPlaying(false); };
songEl.onseeked = () => resetBeat();
songEl.onerror = () => {
  if(AU.src!=='file' || !songURL) return;
  setSource('off');
  say('このファイルを再生できませんでした。別の音楽ファイルを選んでください。');
};
function playTrack(){
  const url = songURL;
  songEl.play().catch(err => {
    if(url!==songURL || err.name==='AbortError') return;
    setPlaying(false);
    say('再生できません。音楽プレーヤーの再生ボタンを押すか、別のファイルを選んでください。');
  });
}
function stopSound(){
  if(songURL){
    songEl.pause();
    songEl.removeAttribute('src');
    songEl.load();
    URL.revokeObjectURL(songURL);
    songURL = null;
    $('#player').hidden = true;
  }
  clearInterval(AU.timer); AU.timer = 0;
  if(AU.bus){ const b = AU.bus; b.gain.setTargetAtTime(0, AU.ctx.currentTime, 0.04); setTimeout(() => b.disconnect(), 500); AU.bus = null; }
  if(AU.node){ AU.node.disconnect(); AU.node = null; }
  if(AU.stream){ AU.stream.getTracks().forEach(t => t.stop()); AU.stream = null; }
}
function envl(g, t, a, peak, d){ g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
function tone(o, type, f0, f1, t, a, peak, d, cutoff){
  const c = AU.ctx, os = c.createOscillator(), g = c.createGain();
  os.type = type; os.frequency.setValueAtTime(f0, t);
  if(f1 !== f0) os.frequency.exponentialRampToValueAtTime(f1, t + d*0.45);
  envl(g, t, a, peak, d);
  let n = os;
  if(cutoff){ const fl = c.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = cutoff; os.connect(fl); n = fl; }
  n.connect(g); g.connect(o); os.start(t); os.stop(t + a + d + 0.05);
}
function hiss(o, t, peak, d, type, freq){
  const c = AU.ctx, sr = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain();
  sr.buffer = AU.noise; sr.loop = true; fl.type = type; fl.frequency.value = freq;
  envl(g, t, 0.002, peak, d); sr.connect(fl); fl.connect(g); g.connect(o); sr.start(t, Math.random()*0.5); sr.stop(t + d + 0.05);
}
const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
const kickDrum = (o, t, g) => tone(o, 'sine', 150, 42, t, 0.002, g, 0.28);
const snare = (o, t, g) => { hiss(o, t, g, 0.15, 'bandpass', 1700); tone(o, 'sine', 210, 140, t, 0.002, g*0.6, 0.1); };
/* Samples are generated on the spot, one sixteenth note at a time. */
const SONGS = {
  four:{name:'4つ打ち', bpm:126, step(o, i, t, d){
    const st = i % 16, root = [33,33,36,31][(i >> 4) % 4];
    if(st % 4 === 0) kickDrum(o, t, 0.9);
    if(st % 4 === 2) hiss(o, t, 0.28, 0.05, 'highpass', 7000);
    if(st === 4 || st === 12) hiss(o, t, 0.3, 0.13, 'bandpass', 1700);
    if(st % 4 !== 0){ const f = mtof(root + (st % 8 === 6 ? 12 : 0)); tone(o, 'sawtooth', f, f, t, 0.004, 0.2, d*0.9, 520); }
    if(st === 0) [0,3,7,10].forEach(k => { const f = mtof(root + 36 + k); tone(o, 'sawtooth', f, f, t, 0.02, 0.07, d*7, 1800); });
  }},
  breaks:{name:'ブレイクビーツ', bpm:88, step(o, i, t, d){
    const st = i % 16, root = 31 + [0,0,3,5][(i >> 4) % 4];
    if(st === 0 || st === 7 || st === 10) kickDrum(o, t, 0.85);
    if(st === 4 || st === 12) snare(o, t, 0.4);
    if(st % 2 === 0) hiss(o, t, 0.2, 0.035, 'highpass', 8000);
    if(st === 15) hiss(o, t, 0.12, 0.14, 'highpass', 6000);
    if(st === 0 || st === 10){ const f = mtof(root); tone(o, 'sine', f, f, t, 0.01, 0.5, d*(st ? 4 : 6)); }
  }},
  ambient:{name:'アンビエント', bpm:60, step(o, i, t, d){
    const st = i % 32, ch = [[45,52,57,60,64],[41,48,57,60,65],[43,50,55,59,62],[40,47,55,59,64]][(i >> 5) % 4];
    if(st === 0){
      ch.forEach(m => { const f = mtof(m); tone(o, 'sawtooth', f*1.003, f*1.003, t, 2.5, 0.05, 6, 1100); tone(o, 'sawtooth', f*0.997, f*0.997, t, 2.5, 0.05, 6, 1100); });
      const f = mtof(ch[0] - 12); tone(o, 'sine', f, f, t, 1.5, 0.3, 6);
    }
    if(st === 6 || st === 13 || st === 19 || st === 27){
      const f = mtof(ch[1 + Math.floor(Math.random()*4)] + 24);
      tone(o, 'sine', f, f, t, 0.005, 0.16, 1.8); tone(o, 'sine', f*2.01, f*2.01, t, 0.005, 0.05, 0.9);
    }
  }},
  minimal:{name:'ミニマル', bpm:100, step(o, i, t, d){
    const st = i % 16;
    if(st % 8 === 0) kickDrum(o, t, 0.95);
    if(st === 0) tone(o, 'sine', 41, 41, t, 0.3, 0.3, d*15);
    if(st % 4 === 2) hiss(o, t, 0.15, 0.02, 'highpass', 9000);
  }}
};
function startSong(key){
  const song = SONGS[key], c = AU.ctx, bus = c.createGain(), d = 60 / song.bpm / 4;
  bus.connect(AU.inp); bus.connect(AU.out); AU.bus = bus;
  let step = 0, next = c.currentTime + 0.08;
  AU.timer = setInterval(() => {
    if(next < c.currentTime - 0.05) next = c.currentTime + 0.02;        /* tab was in the background: skip ahead */
    while(next < c.currentTime + 0.12){ song.step(bus, step++, next, d); next += d; }
  }, 25);
}
/* Phones and tablets: their browsers share no audio with the screen (iOS Safari) or cannot share the screen at all
   (Android), so the microphone stands in for capture there. iPadOS reports itself as a Mac with touch. */
const MOBILE = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent)
  || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const statusEl = $('#astatus');
function say(msg){ statusEl.textContent = msg; statusEl.hidden = !msg; }
function captureError(e){
  const n = e && (e.name !== 'Error' ? e.name : e.message);
  switch(n){
    case 'insecure': return '安全な接続（https または localhost）で開いたページでしか音を取り込めません。'
      + 'ファイルをサーバーで配信する場合は http://localhost か https のアドレスで開いてください。';
    case 'unsupported': return MOBILE
      ? 'スマホ・タブレットのブラウザーは再生中の音を取り込めません。「マイクで拾う」を使ってください。'
      : 'このブラウザーは再生中の音の取り込みに対応していません。PC版の Chrome か Edge でお試しいただくか、「マイクで拾う」を使ってください。';
    case 'noaudio': return MOBILE
      ? 'スマホ・タブレットの画面共有には音声が含まれません（iPhone・iPad の Safari の仕様です）。「マイクで拾う」を使ってください。'
      : '音声が共有されませんでした。共有ダイアログで「Chrome タブ」から音の出ているタブを選び、'
      + '「タブの音声も共有する」をオンにしてください（Mac ではウィンドウや画面全体を選ぶと音声は共有できません）。'
      + 'Safari と Firefox は画面共有で音声を渡せないため、「マイクで拾う」を使ってください。';
    case 'nomic': return 'このブラウザーではマイクを使えません。';
    case 'noctx': return 'このブラウザーでは音声機能が使えません。';
    case 'NotAllowedError': if(e.mic) return 'マイクの使用が許可されませんでした。アドレスバーの「ぁあ」やサイト設定でマイクを許可して、もう一度お試しください。'
      + 'iPhone では「設定」→「アプリ」→「Safari」→「マイク」も確かめてください。';
      return '共有が許可されませんでした。ダイアログでキャンセルした場合はもう一度お試しください。'
      + 'Claude 上のプレビューなど、埋め込まれたページでは共有自体が禁止されていることがあります。'
      + 'Mac で画面収録の許可がない場合は、システム設定の「プライバシーとセキュリティ」→「画面とシステムオーディオ収録」でブラウザーを許可してください。';
    case 'NotFoundError': case 'NotReadableError': case 'AbortError':
      if(e.mic) return 'マイクを開始できませんでした（' + n + '）。通話中のアプリなど、他にマイクを使っているものがないか確かめてください。';
      return '共有を開始できませんでした（' + n + '）。他のアプリが画面を収録していないか確かめて、もう一度お試しください。';
    default: return '音の取り込みに失敗しました（' + (e && (e.name + ': ' + e.message)) + '）。';
  }
}
let srcSeq = 0;
async function setSource(key,file){
  const seq = ++srcSeq;
  resetBeat(); AU.lvRef = 0;
  stopSound(); AU.src = 'off'; say('');
  if(key !== 'off'){
    try{
      ensureCtx();
      if(key === 'file'){
        if(!songNode){
          songNode = AU.ctx.createMediaElementSource(songEl);
          songNode.connect(AU.inp);
          songNode.connect(AU.out);
        }
        songURL = URL.createObjectURL(file);
        songEl.src = songURL;
        $('#player').hidden = false;
        $('#filename').textContent = file.name;
        say('この端末の中で再生・解析します。');
      } else if(key === 'capture'){
        if(!window.isSecureContext) throw new Error('insecure');
        if(!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) throw new Error('unsupported');
        /* Chrome/Edge: open the dialog on the tab list with "share tab audio" on, and keep this page out of it */
        const st = await navigator.mediaDevices.getDisplayMedia({
          video:{displaySurface:'browser'},
          audio:{echoCancellation:false, noiseSuppression:false, autoGainControl:false, suppressLocalAudioPlayback:false},
          selfBrowserSurface:'exclude', preferCurrentTab:false, surfaceSwitching:'include', systemAudio:'include'});
        if(seq !== srcSeq){ st.getTracks().forEach(t => t.stop()); return; }      /* another source was picked meanwhile */
        if(!st.getAudioTracks().length){ st.getTracks().forEach(t => t.stop()); throw new Error('noaudio'); }
        if(AU.ctx.state !== 'running' && S.playing) await AU.ctx.resume();     /* the await above can leave the context suspended */
        AU.stream = st; AU.node = AU.ctx.createMediaStreamSource(st); AU.node.connect(AU.inp);    /* analysed only, never played back */
        st.getTracks().forEach(t => t.addEventListener('ended', () => { if(AU.stream === st) setSource('off'); }));
        say('取り込み中：共有したタブ・画面の音に反応しています。音が出ていないとメーターは動きません。');
      } else if(key === 'mic'){
        if(!window.isSecureContext) throw new Error('insecure');
        if(!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('nomic');
        let st;
        /* processing meant for voice calls would cancel or flatten the music, so it is turned off */
        try{ st = await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false, noiseSuppression:false, autoGainControl:false, latency:0}}); }
        catch(err){ err.mic = true; throw err; }
        if(seq !== srcSeq){ st.getTracks().forEach(t => t.stop()); return; }
        if(AU.ctx.state !== 'running' && S.playing) await AU.ctx.resume();
        AU.stream = st; AU.node = AU.ctx.createMediaStreamSource(st); AU.node.connect(AU.inp);    /* analysed only: playing it back would howl */
        st.getTracks().forEach(t => t.addEventListener('ended', () => { if(AU.stream === st) setSource('off'); }));
        say('マイクで拾っています：周りで鳴っている音に反応します。スピーカーの近くに置くと反応しやすくなります。'
          + (MOBILE ? 'マイクを使っている間は、同じ端末で再生している音楽が止まったり小さくなったりすることがあります。' : ''));
      } else {
        startSong(key);
        say('合成サンプル「' + SONGS[key].name + '」を再生中（' + SONGS[key].bpm + ' BPM）。この場で生成している音です。');
      }
    } catch(e){
      key = 'off';
      console.warn('sound source failed:', e);
      say(captureError(e));
    }
  }
  if(seq !== srcSeq) return;
  AU.src = key;
  if(key==='file' || SONGS[key]) setPlaying(true);
  $('#choose').setAttribute('aria-pressed',String(key==='file'));
  $('#meter').hidden = key === 'off';
  document.querySelectorAll('[data-src]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.src === key)));
}
/* on phones and tablets the microphone is the main way in, and capture would only end in an explanation */
if(MOBILE){
  const cap = document.querySelector('[data-src="capture"]'), mic = document.querySelector('[data-src="mic"]');
  if(cap && mic){ cap.hidden = true; mic.classList.add('main'); }
}
const mEl = {bpm:$('#mbpm'), b:$('#mb'), m:$('#mm'), h:$('#mh'), k:$('#mk'), v:$('#mv'), x:$('#mx')};
/* 帯域マップ: SPEC_N bands spaced evenly in pitch from 40 Hz to 12 kHz */
const SPEC_N = 16, SPEC_LO = 40, SPEC_HI = 12000;
AU.spec = new Float32Array(SPEC_N); AU.specRaw = new Float32Array(SPEC_N);
/* Automatic sensitivity. Each band (low, mid, high and the 16 of 帯域マップ) keeps a floor that
   drops at once to quiet moments and creeps up slowly, and a ceiling that jumps to loud moments
   and sinks slowly. The band is then read as where it sits between the two, so loud and quiet
   inputs both move the lights over their whole range, and a steady drone settles to the floor.
   The analyser's values are in decibels, so the range is in decibels too (at least AGC_SPAN). */
const AGC_SPAN = 0.09, AGC_GATE = 0.12;   /* about 8 dB; below about -89 dB counts as silence */
function agcBand(){ return {lo:0, hi:0}; }
AU.agc = Array.from({length:3 + SPEC_N}, agcBand);   /* low, mid, high, the 16 bands */
function agc(t, raw, dt){
  t.lo += (raw - t.lo) * (1 - Math.exp(-dt * (raw < t.lo ? 4 : 0.35)));
  t.hi = raw > t.hi ? raw : t.hi + (raw - t.hi) * (1 - Math.exp(-dt * 0.2));
  const span = Math.max(t.hi - t.lo, AGC_SPAN), gate = Math.min(Math.max((t.hi - AGC_GATE) / 0.05, 0), 1);
  return Math.min(Math.max((raw - t.lo) / span, 0), 1) * gate;
}
/* 奥へ伝わる: the last HIST_LEN / HIST_HZ seconds of [level, bass, beat flash], newest at AU.histAt */
const HIST_HZ = 60, HIST_LEN = 240;
AU.hist = new Float32Array(HIST_LEN * 3);
function histAgo(sec, j){
  const u = Math.min(Math.max(sec * HIST_HZ, 0), HIST_LEN - 2), i = Math.floor(u), w = u - i;
  const a = ((AU.histAt - i) % HIST_LEN + HIST_LEN) % HIST_LEN, b = (a - 1 + HIST_LEN) % HIST_LEN;
  return AU.hist[a*3 + j] * (1 - w) + AU.hist[b*3 + j] * w;
}
/* Beat tracking, after the usual real-time method (onset function, tempo from its periodicity,
   and a cumulative score that predicts the next beat):
   1. Onset strength: how much the spectrum (30 Hz - 8 kHz, in decibels) rose since the last frame,
      the low end counted double, minus its own local average. Every drum shows up here whatever
      its sound, and small PC speakers that play no deep bass still show the kick's knock.
   2. Tempo: every half second, the autocorrelation of the last 6 s of onset strength, read through
      a comb (a beat also repeats at 2, 3 and 4 times its period) and leaning toward 120 BPM.
   3. Cumulative score: at each moment, the onset strength plus most of the best score about one
      beat earlier. Points that sit on a steady chain of onsets one beat apart score high.
   4. Halfway between beats, the score is carried a beat and a half into the future and the best
      point near one beat after the last is taken as the next beat. The light is fired S.beatLead
      before it, the movement earlier still (moveNow).
   While no clear pulse is found (ambient, talking, a break) only strong, isolated onsets fire. */
const ENV_HZ = 60, ENV_LEN = 480, ODF_DELAY = 0.035;   /* the spectrum's window shows a hit about this late */
const FAST_BPM = 110;
const BT = {fast:false, peak:0, lightPeriod:0, audioTime:null, actS:0, actL:0, env:new Float32Array(ENV_LEN), low:new Float32Array(ENV_LEN), lowNow:0, flip:0, cs:new Float32Array(ENV_LEN), at:0, acc:0, prev:null, odfAvg:0,
            acT:0, period:0.5, conf:0, lock:0, near:0, n:0, t:0,
            lastBeat:-9, next:Infinity, predicted:false, fired:false, moved:false, mean:0, sd:0.01, since:1, hits:0, steady:false, taps:[], tapped:false, tapPeriod:0.5};
/* A beat has two sides. The light (beatNow) changes at once. The movement (moveNow) cannot: the
   heads ease in over about MOVE_LEAD seconds, so when the next beat can be predicted the movement
   is started that much earlier still, and its swing peaks on the beat instead of after it. */
const MOVE_LEAD = 0.12;
function moveNow(){ AU.mom += FOLLOW[S.follow].push; AU.moveN++; AU.swingT = 1; }
/* Musical beats since the sound started, for changing patterns every so many beats. The light may fire
   only every second beat (fast songs) or rest in a break, so the gap since the last one is counted in beats. */
function countBeats(){
  const n = BT.steady ? Math.round(BT.since / BT.period) : 1;
  AU.barN += n >= 1 && n <= 16 ? n : 1;
}
function beatNow(){ countBeats(); BT.since = 0; AU.beat = AU.hit = 0.25 + 0.75*AU.pres; AU.beatN++;   /* weaker as a song fades out */ if(!BT.moved) moveNow(); BT.moved = false; }
const envAgo = i => BT.env[(BT.at - i + ENV_LEN) % ENV_LEN];
const csAgo = i => BT.cs[(BT.at - i + ENV_LEN) % ENV_LEN];
function tempoEstimate(){
  const N = 360, x = new Float32Array(N); let m = 0;
  for(let i = 0; i < N; i++){ x[i] = envAgo(N - 1 - i); m += x[i]; }
  m /= N; let r0 = 0;
  for(let i = 0; i < N; i++){ x[i] -= m; r0 += x[i]*x[i]; }
  if(r0 < 1e-9){ BT.conf *= 0.5; return; }
  const ac = L => { let r = 0; for(let i = L; i < N; i++) r += x[i]*x[i-L]; return r / r0; };
  const lo = Math.floor(ENV_HZ*60/180), hi = Math.ceil(ENV_HZ*60/60), r = new Float32Array(4*hi + 3);
  for(let L = lo - 1; L < r.length; L++) r[L] = ac(L);
  const rr = t => { const i = Math.round(t); return Math.max(r[i - 1], r[i], r[i + 1]); };
  let best = 0, bestS = -1;
  for(let L = lo; L <= hi; L++){
    const bpm = ENV_HZ*60/L, prior = Math.exp(-0.5*Math.pow(Math.log2(bpm/120)/0.8, 2));
    const sc = (r[L] + rr(2*L)/2 + rr(3*L)/3 + rr(4*L)/4) * (0.6 + 0.4*prior);
    if(sc > bestS){ bestS = sc; best = L; }
  }
  const a = r[best-1], b = r[best], c = r[best+1], d = a - 2*b + c, off = d < 0 ? Math.max(-0.5, Math.min(0.5, 0.5*(a - c)/d)) : 0;
  const per = (best + off) / ENV_HZ;
  BT.conf += (Math.max(b, 0) - BT.conf) * 0.4;
  /* follow a tempo change, but do not jump to a double or half tempo on one reading */
  const q = per / BT.period;
  if(BT.tapped){   /* a tapped tempo only gets fine-tuned, within 2 % of the taps */
    if(Math.abs(q - 1) < 0.04) BT.period = Math.min(Math.max(BT.period + (per - BT.period) * 0.1, BT.tapPeriod*0.98), BT.tapPeriod*1.02);
    BT.n++; return;
  }
  if(BT.n < 2 || Math.abs(q - 1) < 0.08){ BT.period += (per - BT.period) * (BT.n < 2 ? 1 : 0.3); BT.near = 0; }
  else if(++BT.near > 3){ BT.period = per; BT.near = 0; }
  BT.n++;
}
/* the score transition: how well a predecessor v samples back fits a beat period of tau samples */
const csWeight = (v, tau) => Math.exp(-0.5 * Math.pow(5 * Math.log(v / tau), 2));
function pushOdf(o){
  BT.at = (BT.at + 1) % ENV_LEN; BT.env[BT.at] = o; BT.low[BT.at] = BT.lowNow;
  const tau = BT.period * ENV_HZ;
  let mx = 0;
  for(let v = Math.round(tau/2); v <= Math.round(2*tau); v++){ const w = csWeight(v, tau) * csAgo(v); if(w > mx) mx = w; }
  BT.cs[BT.at] = 0.1*o + 0.9*mx;
}
/* predict the next beat: returns its time on BT.t's clock (ODF time) */
function predictBeat(){
  const tau = BT.period * ENV_HZ, F = Math.round(1.5*tau);
  const fut = new Float32Array(F + 1), get = i => i > 0 ? fut[i] : csAgo(-i);   /* i > 0: the future */
  for(let i = 1; i <= F; i++){
    let mx = 0;
    for(let v = Math.round(tau/2); v <= Math.round(2*tau); v++){ const w = csWeight(v, tau) * get(i - v); if(w > mx) mx = w; }
    fut[i] = 0.9*mx;
  }
  /* the expected position: one period after the last beat */
  const exp = (BT.lastBeat + BT.period - BT.t) * ENV_HZ;
  let bi = 1, bv = -1;
  /* after taps, each beat may move only a little from where the taps put it, so the clock cannot slide onto the off-beat */
  const lo = BT.tapped ? Math.max(1, Math.round(exp - tau/12)) : 1, hi = BT.tapped ? Math.min(F, Math.round(exp + tau/12)) : F;
  for(let i = lo; i <= hi; i++){
    const g = Math.exp(-0.5 * Math.pow((i - exp) / (tau / (BT.tapped ? 6 : 4)), 2));
    if(fut[i]*g > bv){ bv = fut[i]*g; bi = i; }
  }
  return BT.t + bi / ENV_HZ;
}
/* In fast music, wait for a real accent near or beyond the second beat.
   Allow some frame jitter at 90 light pulses per minute. */
function trackAccent(odf){
  const gap = BT.since;
  if(gap < Math.max(60/90 - 0.035, 1.8*BT.period)) return;
  if(odf < Math.max(0.03, BT.mean + 2*BT.sd, BT.peak*(gap < 1 ? 0.5 : 0.35))) return;
  if(gap > 1.3) BT.lightPeriod = 0;
  else BT.lightPeriod = BT.lightPeriod ? 0.7*BT.lightPeriod + 0.3*gap : gap;
  beatNow();
}
function trackBeat(dt, odfRaw){
  /* keep only what stands above the local average */
  BT.odfAvg += (odfRaw - BT.odfAvg) * (1 - Math.exp(-dt*4));
  const odf = Math.max(odfRaw - BT.odfAvg, 0);
  BT.acc += dt; BT.t += dt; BT.since += dt;
  while(BT.acc >= 1/ENV_HZ){ BT.acc -= 1/ENV_HZ; pushOdf(odf); }
  BT.acT += dt; if(BT.acT >= 0.5){ BT.acT = 0; tempoEstimate(); }
  const P = BT.period;
  /* a running mean and spread of onset strength, for strong hits when there is no pulse */
  BT.mean += (odf - BT.mean) * (1 - Math.exp(-dt*1.5));
  BT.sd += (Math.abs(odf - BT.mean) - BT.sd) * (1 - Math.exp(-dt*1.5));
  /* a pulse is taken as found above 0.15 and as lost below 0.08, so it does not flicker in between */
  BT.steady = BT.tapped || (BT.n > 4 && (BT.steady ? BT.conf > 0.08 : BT.conf > 0.15));
  /* Onsets lately against onsets over the last several seconds: when the drums stop (a held last
     chord, a break with no beat) the beats stop too, instead of the clock ticking on by itself. */
  BT.actS += (odf - BT.actS) * (1 - Math.exp(-dt / 0.8));
  BT.actL += (odf - BT.actL) * (1 - Math.exp(-dt / 8));
  const hush = AU.fade > 0.6 || BT.actS < 0.2*BT.actL;   /* the song is ending (see 曲の終わり): no beats */
  BT.peak = Math.max(odf, BT.peak*Math.exp(-dt*0.35));
  const fast = BT.steady && !BT.tapped && Math.round(60/P) > FAST_BPM;
  if(fast !== BT.fast){
    BT.fast = fast;
    BT.lightPeriod = 0;
    if(!BT.tapped){
      BT.lock = BT.flip = 0;
      BT.lastBeat = BT.t;
      BT.next = Infinity;
      BT.predicted = BT.moved = BT.fired = false;
    }
  }
  if(fast){
    if(!hush) trackAccent(odf);
    return;
  }
  if(!BT.steady){
    BT.lock *= Math.exp(-dt);
    if(!hush && odf > BT.mean + 5*BT.sd && odf > 0.03 && BT.since > 0.35) beatNow();
    BT.lastBeat = BT.t; BT.next = Infinity; BT.predicted = false;
    return;
  }
  /* (ODF time) the beat that just passed becomes the last one; halfway on, predict the next */
  if(BT.t >= BT.next){ BT.lastBeat = BT.next; BT.next = Infinity; BT.predicted = false; BT.fired = BT.moved = false; }
  if(BT.t - BT.lastBeat > 2.5*P){ BT.lastBeat = BT.t - 0.5*P; BT.predicted = false; }   /* lost: start again */
  if(!BT.predicted && BT.t >= BT.lastBeat + 0.5*P){
    BT.next = predictBeat(); BT.predicted = true;
    /* The score cannot tell the beat from the off-beat (both repeat at the same period). Kick and
       snare land on the beat, hats and off-beat chords between: so compare the lows and mids at
       the last eight predicted beats with those half a beat away, and move over if the other side
       is clearly stronger twice in a row. */
    if(!BT.tapped){
      let on = 0, off = 0;
      const lowAt = i => { i = Math.round(i); return i < 1 || i >= ENV_LEN - 2 ? 0 : Math.max(BT.low[(BT.at - i + ENV_LEN) % ENV_LEN], BT.low[(BT.at - i - 1 + ENV_LEN) % ENV_LEN], BT.low[(BT.at - i + 1 + ENV_LEN) % ENV_LEN]); };
      const tau = P * ENV_HZ, last = (BT.t - BT.lastBeat) * ENV_HZ;
      for(let k = 0; k < 8; k++){ on += lowAt(last + k*tau); off += lowAt(last + (k + 0.5)*tau); }
      if(off > 1.3*on + 1e-4){ if(++BT.flip >= 2){ BT.next += P/2; BT.flip = 0; } } else BT.flip = 0;
    }
    /* lock: how evenly the predicted beats keep to the tempo */
    const q = (BT.next - BT.lastBeat) / P;
    BT.lock += ((Math.abs(q - 1) < 0.1 ? 1 : 0) - BT.lock) * 0.25;
  }
  const locked = BT.tapped || BT.lock > 0.5;
  /* the sound reaches the analysis ODF_DELAY after it plays, so the beat in the room is that much earlier */
  const due = BT.next - ODF_DELAY, lead = S.beatLead / 1000, moveLead = Math.min(lead + 0.75*MOVE_LEAD, 0.45*P);
  if(locked && !BT.moved && BT.t >= due - moveLead){ BT.moved = true; if(!hush) moveNow(); }
  if(!BT.fired && BT.t >= due - (locked ? lead : 0)){ BT.fired = true; if(!hush) beatNow(); }
}
/* Tap along: three or more taps a steady distance apart set the tempo and where the beats fall.
   The tracker then keeps that tempo (only fine-tuning it) and follows the music's beats near the
   tapped ones. A new sound source, or a pause of 2 s and a new run of taps, starts over. */
function tapBeat(){
  if(AU.src === 'off') return;
  const t = BT.t, T = BT.taps;
  if(T.length && t - T[T.length - 1] > 2) T.length = 0;
  if(!T.length) BT.tap0 = t;                       /* the first tap is beat 1 */
  T.push(t); if(T.length > 8) T.shift();
  if(T.length >= 3){
    const iv = T.slice(1).map((x, i) => x - T[i]).sort((a, b) => a - b), per = iv[iv.length >> 1];
    if(per > 60/200 && per < 60/60){
      BT.period = BT.tapPeriod = per; BT.tapped = true; BT.lock = 1;
      BT.lastBeat = t + ODF_DELAY; BT.next = Infinity; BT.predicted = false; BT.fired = BT.moved = true;   /* this tap is the beat just shown */
    }
  }
  beatNow();
  AU.barN = BT.tapped ? Math.round((t - BT.tap0) / BT.period) : T.length - 1;
}
function resetBeat(){
  AU.barN = AU.hotT = AU.hotHold = AU.heardT = 0; AU.hot = false;
  BT.tapped = BT.steady = BT.fast = BT.predicted = BT.moved = BT.fired = false;
  BT.taps.length = BT.n = BT.conf = BT.lock = BT.flip = BT.near = 0;
  BT.peak = BT.lightPeriod = BT.actS = BT.actL = BT.odfAvg = BT.mean = 0;
  BT.since = 1; BT.sd = 0.01; BT.next = Infinity; BT.audioTime = BT.prev = null;
  BT.env.fill(0); BT.cs.fill(0); BT.low.fill(0);
}
/* onset strength of this frame (see above) */
function onsetStrength(d, hz){
  if(!BT.prev) BT.prev = new Uint8Array(d.length);
  /* three bands: lows (kick), mids (snare body, and what small speakers keep of the kick), highs
     (hats, cymbals). Off-beat hats and chords live mostly up high, so the highs count least: that
     keeps the beats on the kick and snare rather than between them. */
  const a = Math.max(1, Math.round(30/hz)), m = Math.round(200/hz), h = Math.round(2000/hz), b = Math.min(d.length - 1, Math.round(8000/hz));
  let lo = 0, mid = 0, hi = 0;
  for(let i = a; i <= b; i++){ const r = d[i] - BT.prev[i]; if(r > 0){ if(i < m) lo += r; else if(i < h) mid += r; else hi += r; } }
  BT.prev.set(d);
  BT.lowNow = (lo / (m - a) + 0.5*mid / (h - m)) / 255;
  return (3*lo / (m - a) + mid / (h - m) + 0.3*hi / (b - h + 1)) / 255;
}
/* Voice. Real separation is too heavy for a page, so this is a small learned guess. Each frame,
   200 Hz - 5 kHz is read as what is in the centre of the mix (the full spectrum minus the left-right
   difference; a microphone has no difference, so all of it counts), and described by 24 numbers:
   the shape of its spectrum in 20 bands, how much of it stands in sharp harmonic peaks (low, middle
   and upper third) and how much of the band is in the centre. Their average over the last ~0.25 s
   and how much they wobble over ~0.5 s go into a weighted sum (VOX_W, VOX_B), fitted on mixes of
   real sung and spoken voices over real recordings, and checked on songs it had not seen. It only
   says how voice-like the sound is: no level adjustment, so a long sung passage stays up. */
const VOX_LO = 200, VOX_HI = 5000, VOX_NB = 20;
const VOX_W = [-0.00256,0.01662,-0.00444,-0.01611,-0.01006,-0.01126,-0.0034,0.01389,0.0161,-0.01108,-0.01039,-0.00245,0.022,-0.05033,-0.0064,-0.03409,0.00431,0.01544,0.07564,-0.00955,-0.10185,-0.16225,0.79452,7.03593,0.06952,0.10605,0.11846,-0.00779,0.02478,0.06312,-0.06969,-0.05314,0.02381,-0.02101,0.00436,-0.00425,0.02837,0.09003,0.16237,0.21031,0.09641,-0.01747,0.08705,-0.02987,0.96015,-0.21773,-1.00313,9.02794], VOX_B = -10.823;
const VX = {hz:0, edges:null, P:null, C:null, L:null, f:new Float32Array(24), m:null, v:new Float32Array(24), z:0, init:false};
function voice(d, hz, dt){
  if(VX.hz !== hz){
    VX.hz = hz; VX.edges = []; for(let k = 0; k <= VOX_NB; k++) VX.edges.push(Math.round(VOX_LO * Math.pow(VOX_HI/VOX_LO, k/VOX_NB) / hz));
    const n = VX.edges[VOX_NB] - VX.edges[0]; VX.P = new Float32Array(n); VX.C = new Float32Array(n); VX.L = new Float32Array(n); VX.init = false;
  }
  AU.sana.getByteFrequencyData(AU.sdata);
  const E = VX.edges, a = E[0], n = E[VOX_NB] - a, C = VX.C, L = VX.L, f = VX.f, s = AU.sdata;
  let sumP = 0, sumC = 0, sideAvg = 0;
  for(let i = 0; i < n; i++){
    const p = Math.pow(10, (d[a + i]/255*90 - 100)/10), q = Math.pow(10, (s[a + i]/255*90 - 100)/10) / 4;   /* the side analyser gets L-R, twice the side signal */
    const c = Math.max(p - q, 0.02*p); C[i] = c; L[i] = 10*Math.log10(c + 1e-11); sumP += p; sumC += c; sideAvg += s[a + i];
  }
  AU.stereo = sideAvg / (n * 255) > 0.02;
  /* spectrum shape: band levels in dB, less their average */
  let mean = 0;
  for(let k = 0; k < VOX_NB; k++){
    let e = 0; for(let i = E[k] - a; i < E[k + 1] - a; i++) e += C[i];
    f[k] = 10*Math.log10(e / Math.max(E[k + 1] - E[k], 1) + 1e-11); mean += f[k];
  }
  mean /= VOX_NB; for(let k = 0; k < VOX_NB; k++) f[k] -= mean;
  /* harmonic peaks: how far each bin stands above the 9 around it, in three parts of the band */
  const t3 = Math.floor(n / 3); let p0 = 0, p1 = 0, p2 = 0;
  for(let i = 0; i < n; i++){
    let loc = 0; for(let j = -4; j <= 4; j++) loc += L[Math.min(Math.max(i + j, 0), n - 1)];
    const pk = Math.max(L[i] - loc/9, 0);
    if(i < t3) p0 += pk; else if(i < 2*t3) p1 += pk; else p2 += pk;
  }
  f[20] = p0 / t3; f[21] = p1 / t3; f[22] = p2 / (n - 2*t3);
  f[23] = sumC / (sumP + 1e-12);
  AU.center = f[23];
  if(!VX.init){ VX.m = Float32Array.from(f); VX.v.fill(0); VX.init = true; }
  const am = 1 - Math.exp(-dt/0.25), av = 1 - Math.exp(-dt/0.5);
  let z = VOX_B;
  for(let k = 0; k < 24; k++){
    VX.m[k] += (f[k] - VX.m[k]) * am; VX.v[k] += (Math.abs(f[k] - VX.m[k]) - VX.v[k]) * av;
    z += VOX_W[k]*VX.m[k] + VOX_W[24 + k]*VX.v[k];
  }
  VX.z += (z - VX.z) * (1 - Math.exp(-dt*6));
  return Math.min(Math.max((VX.z + 0.9) / 1.8, 0), 1);
}
/* Where a chorus starts and ends, for changing patterns with the song. AU.excite is eased for brightness
   and comes a few seconds late, so this compares the last second or so (exQ) with an average of what the
   song has been so far, about the last 40 s (exA). A chorus starts about 4 dB above that average, or 3 dB
   if it lasts (exS, 3 s), and ends about 3 dB below its own level. AU.hotN counts both; one that has simply become the normal level (60 s)
   ends without counting. */
const HOT_STEP = 0.033;
function trackSection(on, loud, dt){
  if(!on) return;
  AU.exQ += (loud - AU.exQ) * (1 - Math.exp(-dt / 0.8));
  AU.heardT += dt; AU.hotT += dt;
  if(AU.heardT < 2){ AU.exA = AU.exQ; return; }          /* let the short average fill first */
  AU.exA += (AU.exQ - AU.exA) * (1 - Math.exp(-dt / Math.min(AU.heardT, 40)));
  if(AU.hot){
    if(AU.hotT < 6) AU.hotRef = Math.max(AU.hotRef, AU.exS);
    if(AU.hotT > 60){ AU.hot = false; AU.hotT = AU.hotHold = 0; return; }
  }
  const change = AU.hot ? AU.exQ < AU.hotRef - HOT_STEP : AU.exQ > AU.exA + 0.045 || AU.exS > AU.exA + HOT_STEP;
  AU.hotHold = change ? AU.hotHold + dt : 0;
  if(AU.hotT < 8 || AU.hotHold < (AU.hot ? 0.6 : 0.4)) return;      /* also skips the start of a song */
  AU.hot = !AU.hot; AU.hotN++; AU.hotT = AU.hotHold = 0; AU.hotRef = AU.exS;
}
let voiceRaw = 0;
function analyse(dt){
  const on = AU.src !== 'off' && AU.ana && S.playing;
  let rb = 0, rm = 0, rh = 0;
  if(!on) voiceRaw = 0;
  if(on){
    AU.ana.getByteFrequencyData(AU.data);
    const hz = AU.ctx.sampleRate / AU.ana.fftSize, d = AU.data;
    const band = (lo, hi) => { let a = Math.max(1, Math.round(lo/hz)), b = Math.min(d.length - 1, Math.max(Math.round(hi/hz), a)), sum = 0;
      for(let i = a; i <= b; i++) sum += d[i]; return sum / ((b - a + 1) * 255); };
    rb = band(35, 160); rm = band(160, 2000); rh = band(2000, 10000);
    for(let i = 0; i < SPEC_N; i++){
      const lo = SPEC_LO * Math.pow(SPEC_HI / SPEC_LO, i / SPEC_N), hi = SPEC_LO * Math.pow(SPEC_HI / SPEC_LO, (i + 1) / SPEC_N);
      AU.specRaw[i] = band(lo, hi);
    }
    // The visual timestep is capped for smooth motion even when rendering falls behind.
    const now = AU.ctx.currentTime;
    const audioDt = BT.audioTime === null ? dt : Math.min(now - BT.audioTime, 0.5);
    BT.audioTime = now;
    trackBeat(audioDt, onsetStrength(d, hz));
    AU.prev = rb; AU.raw = [rb, rm, rh];
    voiceRaw = voice(d, hz, dt);
  }
  const follow = (cur, v) => cur + (v - cur) * (1 - Math.exp(-dt * (v > cur ? 30 : 5)));
  /* 曲の終わり: the music's level (raw, in the analyser's decibel scale) against what it has been
     lately (follows rises within a second, falls over half a minute). From 3 dB below, what the
     sound does to the lights is scaled down step by step (none left at 18 dB below, or in silence),
     so a fade-out dims the reaction with it instead of the automatic sensitivity turning the dying
     tail up into fresh activity; it eases back over a couple of seconds. From about 12 dB below no
     beats fire, and after 2.5 s of near silence the beat tracker starts over, ready for the next
     song's tempo. A quieter verse dims the reaction a little, as it should. */
  const lv = on ? 0.45*rb + 0.3*rm + 0.25*rh : 0;
  AU.lvF += (lv - AU.lvF) * (1 - Math.exp(-dt / 0.3));
  AU.lvRef += (AU.lvF - AU.lvRef) * (1 - Math.exp(-dt / (AU.lvF > AU.lvRef ? 1 : 30)));
  AU.fade = !on || AU.lvF < AGC_GATE ? 1 : Math.min(Math.max(((AU.lvRef - AU.lvF) * 90 - 3) / 15, 0), 1);
  AU.pres += ((1 - AU.fade) - AU.pres) * (1 - Math.exp(-dt * (1 - AU.fade > AU.pres ? 4 : 0.6)));
  AU.hushT = AU.fade > 0.9 ? AU.hushT + dt : 0;
  if(AU.hushT > 2.5 && !AU.hushed){ AU.hushed = true; if(on) resetBeat(); }
  if(AU.fade < 0.6) AU.hushed = false;
  const G = AU.agc, pr = AU.pres;
  AU.bass = follow(AU.bass, agc(G[0], rb, dt)*pr); AU.mid = follow(AU.mid, agc(G[1], rm, dt)*pr); AU.high = follow(AU.high, agc(G[2], rh, dt)*pr);
  AU.level = 0.5*AU.bass + 0.3*AU.mid + 0.2*AU.high;
  /* each band against its own range, so quiet highs light up as readily as loud bass */
  for(let i = 0; i < SPEC_N; i++){
    const v = Math.pow(agc(G[3 + i], on ? AU.specRaw[i] : 0, dt), 1.5) * pr;
    AU.spec[i] += (v - AU.spec[i]) * (1 - Math.exp(-dt * (v > AU.spec[i] ? 40 : 7)));
  }
  const vRaw = voiceRaw * AU.pres;
  AU.vocal = AU.vocal + (vRaw - AU.vocal) * (1 - Math.exp(-dt * (vRaw > AU.vocal ? 12 : 3)));
  AU.sVocal += (AU.vocal - AU.sVocal) * (1 - Math.exp(-dt * 2));
  /* Excitement (サビ): loudness, highs and voice over the last few seconds against the last ~40 s.
     It is a guess from the sound, not a real look at the song's structure: a loud, bright, sung
     passage after quieter ones reads as a chorus. Raw levels (before the automatic sensitivity),
     in the analyser's decibel scale. */
  const loud = on ? 0.45*rb + 0.3*rm + 0.25*rh + 0.08*AU.vocal : 0;
  AU.exT = on ? (AU.exT || 0) + dt : 0;                   /* the long average starts from what was heard so far */
  AU.exS += (loud - AU.exS) * (1 - Math.exp(-dt / 3));
  AU.exL += (loud - AU.exL) * (1 - Math.exp(-dt / Math.min(AU.exL > loud ? 40 : 25, 1 + AU.exT)));
  const ex = on ? Math.min(Math.max((AU.exS - AU.exL - 0.025) / 0.05, 0), 1) : 0;
  AU.excite += (ex - AU.excite) * (1 - Math.exp(-dt * (ex > AU.excite ? 0.8 : 0.35)));
  trackSection(on, loud, dt);
  /* the swing of a beat: rises over MOVE_LEAD after moveNow, then settles */
  AU.swing += (AU.swingT - AU.swing) * (1 - Math.exp(-dt / (MOVE_LEAD * 0.45)));
  AU.swingT *= Math.exp(-dt / MOVE_LEAD * 0.9);
  AU.beat *= Math.exp(-dt*5);
  AU.hit *= Math.exp(-dt*9);
  const live = AU.src !== 'off', R = S.react;
  const F = FOLLOW[S.follow], ease = (cur, v, up, down) => cur + (v - cur) * (1 - Math.exp(-dt * (v > cur ? up : down)));
  AU.sBass = ease(AU.sBass, AU.bass, F.up, F.down); AU.sMid = ease(AU.sMid, AU.mid, F.up, F.down);
  AU.sLevel = ease(AU.sLevel, AU.level, F.up, F.down); AU.bLevel = ease(AU.bLevel, AU.level, F.bUp, F.bDown);
  AU.histAcc += dt;
  while(AU.histAcc >= 1 / HIST_HZ){
    AU.histAcc -= 1 / HIST_HZ; AU.histAt = (AU.histAt + 1) % HIST_LEN;
    const o = AU.histAt * 3; AU.hist[o] = AU.bLevel; AU.hist[o+1] = AU.sBass; AU.hist[o+2] = AU.hit;
  }
  fx.amp = live && R.amp ? 0.4 + 1.1*AU.sBass + 0.3*AU.swing : 1;
  fx.gain = live && R.bright ? 0.3 + 1.0*AU.bLevel + F.flash*AU.beat : 1;
  fx.angle = live && R.angle ? 0.6 + 1.0*AU.sMid : 1;
  fx.vocal = live && R.vocal ? AU.sVocal : 0;
  fx.excite = live && S.chorus === 'on' ? AU.excite : 0;
  fx.gain *= 1 + 0.6*fx.excite; fx.amp *= 1 + 0.25*fx.excite;
  if(live){
    /* the beat tracker's state: its tempo, and whether the beats follow it (追従) or only strong hits count */
    if((BT.ui = (BT.ui || 0) + dt) > 0.25){
      BT.ui = 0;
      const steady = BT.steady, locked = steady && (BT.tapped || BT.lock > 0.5);
      const accent = BT.lightPeriod && BT.since < 1.3 ? '強拍 ' + Math.round(60 / BT.lightPeriod) + ' BPM' : '強拍待ち';
      const status = BT.tapped ? 'タップ' : BT.fast ? accent : locked ? '追従中' : steady ? '合わせ中' : 'テンポ不明';
      mEl.bpm.textContent = (steady ? Math.round(60 / BT.period) + ' BPM ' : '— BPM ') + status;
      mEl.bpm.classList.toggle('lock', locked);
    }
    mEl.v.style.height = (2 + 46*AU.vocal) + 'px'; mEl.x.style.opacity = 0.15 + 0.85*AU.excite;
    mEl.b.style.height = (2 + 46*AU.bass) + 'px'; mEl.m.style.height = (2 + 46*AU.mid) + 'px'; mEl.h.style.height = (2 + 46*AU.high) + 'px';
    mEl.k.style.opacity = 0.15 + 0.85*AU.beat;
  }
}
