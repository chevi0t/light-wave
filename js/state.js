'use strict';
/* Room dimensions, the settings object and the fixture layout (30 cm pitch). */

const HX = 2, HY = 2, NC = 13, INSET = 0.03, MAX_DEPTH = 20;
const nzFor = d => Math.floor((d - 0.4) / 0.3 + 1e-6) + 1;   /* 30 cm pitch along the depth */
let DEPTH = 10, NZ = nzFor(DEPTH);
const TAU = Math.PI * 2;
const S = {grid:'on', exposure:1, bloom:1, width:4, modes:['helix'], mix:'single', auto:'on', autoInt:10, autoBy:'time', autoBeats:16, colorDrift:'off', follow:'normal', reactStyle:'whole', beatLead:50, vol:0.6, react:{amp:true, bright:true, speed:true, angle:false, vocal:false}, chorus:'on', angleAuto:'off', period:16, speed:1, lambda:2.5, amp:1.3, mist:0.3, angle:4, arms:2, faces:'all', rows:10, color:'rgb', hue:0.58, sat:0.2, depth:10, shape:'box', bowlDepth:3, bowlShape:2, playing:true};
const DESC = {
  rush:'奥から手前へ光の帯が駆け抜けます。速度をマイナスにすると、光が奥へ遠ざかります。',
  vault:'左右の光が頭上で交差し、アーチが連なります。振幅でアーチの高さ、波長で間隔を変えられます。',
  firefly:'蛍が前後左右、上下に漂うと、周囲のスポットが順に交代して追いかけます。振幅で移動幅、条数で蛍の数を調整できます。',
  silk:'奥行きに沿ってスポットの向きをずらし、ビームが重なる位置を波打たせます。横から見ると、光のひだがよく見えます。',
  bloom:'光の花びらが少しずつ開いては閉じ、輪を描いて回ります。「条数」で花びらの数を変えられます。',
  tide:'波のように光の輪が奥へと押し寄せ、輪郭がゆらぎながらほどけていきます。',
  iris:'花びらのように重なる光が、中心の暗がりを囲んでゆっくり開閉します。',
  braid:'逆向きに進む光の束が、編み目を描きながら交差します。',
  helix:'各断面のスポットが1点に集光し、焦点が奥へ向かってらせんを描きます。',
  vortex:'全ビームが中心軸のまわりの円に接するように傾き、渦の目が奥行き方向に脈動します。',
  wave:'向かいの壁への照射位置を正弦波でずらし、光の面がうねりながら進みます。',
  standing:'節と腹が固定された定在波。腹の位置だけが上下に振れます。',
  twist:'各断面のビームを平行にそろえ、その向きを奥行きで少しずつ回します。光の帯がスクリュー状にねじれます。',
  hyper:'全ビームを中心の円に接するよう傾け、さらに奥行き方向へ倒します。くびれた筒が編まれ、伸縮しながらねじれます。',
  wings:'向かい合う面のビームを逆向きに振り、中心線を割って四角い窓を開閉します。列ごとの扇の動きが奥へ遅れて伝わります。',
  beat:'波長の少し違う2つの波を重ねます。大きな山と静かな谷がゆっくり移動します。',
  worm:'接する円を奥へ行くほど小さくし、漏斗状のトンネルを作ります。穴の中心は部屋の軸からずれて回り、トンネルがうねりながら奥へ続きます。',
  sphere:'全ビームを部屋中央の球に接するように当てます。球の内側には光が入らず、中空の球が浮かびます。半径は「振幅・半径」で変わります。',
  star:'壁から壁へまっすぐ渡したビームで星を描き、奥へ少しずつねじって星のトンネルにします。「条数」で五芒星から八芒星まで変わります。',
  torii:'縦2本と横木のビームで鳥居を組み、奥から手前へ次々に迎えます。「振幅・半径」で柱の間隔、「波長」で鳥居の間隔が変わります。',
  moon:'ビームを月の輪郭に沿わせ、三日月から満月へ、また細い月へと満ち欠けさせます。入口から見ると形がわかります。',
  heart:'ビームをハートの輪郭に沿わせ、鼓動のように2回続けて脈打たせます。入口から見ると形がわかります。',
  butterfly:'中心を通る光の束で4枚の羽を作り、開いたり閉じたりしながら奥へ羽ばたいていきます。',
  rain:'天井側の灯具から真下へ、光のしずくをぽつぽつと落とします。「振幅・半径」で雨の強さが変わります。ボウルでは空へ昇ります。'
};
/* n rows out of the 13 grid lines, centred and spread evenly (at most 4 lines = 1.2 m apart);
   3 gives [2,6,10], 5 gives [0,3,6,9,12] and 13 fills the wall */
function rowsFor(n){
  const s = Math.min(4, 12 / Math.max(n - 1, 1)), out = [];
  for(let j = 0; j < n; j++){ const o = (j - (n - 1)/2) * s; out.push(6 + Math.sign(o) * Math.round(Math.abs(o))); }
  return out;
}
const FACES = {lr:[0,1], lrc:[0,1,3], all:[0,1,2,3]};
/* Room shapes. box: 4 x 4 m square tunnel. cyl: round tube 4 m across, lights all the way round. */
const CYL_R = HX;
/* bowl: a round dish 6 m across, opening upward. It is simulated like the tunnel with its axis on z
   (bottom at z = 0, rim at z = S.bowlDepth), so every pattern keeps working ring by ring; frame.js stands z up.
   Its side is a superellipse turned round the axis: (r/R)^n + ((H - z)/H)^n = 1 with H = S.bowlDepth and
   n = S.bowlShape. n = 2 is a round dish (a half sphere when H = R), n = 1 a cone, a large n a flat
   bottom with steep sides. Lamps sit in rings on the inside and every beam is tilted up by BOWL_LIFT
   (about 40 degrees). */
const BOWL_R = 3, BOWL_DEPTH = 6, BOWL_LIFT = 0.85, BOWL_SKY = 9;
/* inside < 0 < outside, for points no higher than the rim */
function bowlF(x, y, z){
  const H = S.bowlDepth, n = S.bowlShape;
  return Math.pow(Math.hypot(x, y) / BOWL_R, n) + Math.pow(Math.abs(H - z) / H, n) - 1;
}
/* the side's outline from the bottom (t = 0) to the rim (t = 1), with its inward normal (radial, up) */
function bowlProfile(t){
  const n = S.bowlShape, H = S.bowlDepth, a = t * Math.PI / 2;
  const u = Math.pow(Math.sin(a), 2/n), v = Math.pow(Math.cos(a), 2/n);
  const gr = Math.pow(u, n - 1) / BOWL_R, gz = Math.pow(v, n - 1) / H, gl = Math.hypot(gr, gz) || 1;
  return {r:BOWL_R * u, z:H * (1 - v), nr:-gr/gl, nz:gz/gl};
}
/* columns round a curved wall: four per step of the slider (like the four flat walls) for the tube,
   up to the 30 cm pitch: 41 for the tube (12.6 m round), 62 at the bowl's rim (18.8 m round) */
const arcCols = () => S.shape === 'bowl' ? Math.min(5 * S.rows, 62) : Math.min(4 * S.rows, 41);
let colCount = 12;                   /* columns in use, for the brightness balance */
let fixtures = [];
const MAXI = 4 * NC * nzFor(MAX_DEPTH);   /* the bowl needs far fewer */
const STRIDE = 14; // origin, direction, length, RGB, wall normal, lens focus distance
const inst = new Float32Array(MAXI * STRIDE);
let instCount = 0;

function buildFixtures(){
  fixtures = [];
  NZ = nzFor(DEPTH);
  const add = (p, n, s, face, c, per) => {
    for(let i = 0; i < NZ; i++){
      const z = 0.2 + 0.3 * i, q = [p[0], p[1], z];
      fixtures.push({p:q, n, s, z, c, iz:i, face, per, rnd:Math.abs(Math.sin(fixtures.length*12.9898 + 4.1)*43758.5453) % 1, phi:Math.atan2(q[1], q[0]), rxy:Math.hypot(q[0], q[1])});
    }
  };
  if(S.shape === 'box'){
    const faces = FACES[S.faces], rows = rowsFor(S.rows);
    let per = 0;
    for(const f of faces){
      for(const j of rows){
        const c = -1.8 + 0.3 * j;
        if(f === 0) add([-HX + INSET, c], [1,0,0], [0,1,0], f, c, per);
        else if(f === 1) add([HX - INSET, c], [-1,0,0], [0,1,0], f, c, per);
        else if(f === 2) add([c, -HY + INSET], [0,1,0], [1,0,0], f, c, per);
        else add([c, HY - INSET], [0,-1,0], [1,0,0], f, c, per);
        per++;
      }
    }
    colCount = per;
  } else if(S.shape === 'bowl'){
    /* rings every 30 cm along the inside, from near the bottom to the rim; fewer lamps on the small rings */
    const rim = arcCols(), M = 400, prof = [];
    let len = 0, ring = 0;
    for(let i = 0; i <= M; i++){
      const q = bowlProfile(i / M);
      if(i) len += Math.hypot(q.r - prof[i-1].r, q.z - prof[i-1].z);
      q.s = len; prof.push(q);
    }
    for(let at = 0.45, i = 0; at <= len - 0.06; at += 0.3, ring++){
      while(i < M - 1 && prof[i+1].s < at) i++;
      const A = prof[i], B = prof[i+1], w = (at - A.s) / Math.max(B.s - A.s, 1e-9);
      const lerp = k => A[k] + (B[k] - A[k]) * w;
      const r = lerp('r') + INSET * lerp('nr'), z = lerp('z') + INSET * lerp('nz');
      const N = Math.max(3, Math.round(rim * lerp('r') / BOWL_R));
      for(let j = 0; j < N; j++){
        const th = Math.PI + (j + 0.5 * (ring % 2)) * TAU / N, ct = Math.cos(th), st = Math.sin(th);
        const p = [r * ct, r * st, z], face = Math.abs(ct) >= Math.abs(st) ? (ct < 0 ? 0 : 1) : (st < 0 ? 2 : 3);
        fixtures.push({p, n:[-ct, -st, 0], s:[-st, ct, 0], z, c:face < 2 ? p[1] : p[0], iz:ring, face, per:j,
          rnd:Math.abs(Math.sin(fixtures.length*12.9898 + 4.1)*43758.5453) % 1, phi:th, rxy:r});
      }
    }
    NZ = ring; colCount = rim;
  } else {
    const N = arcCols();
    for(let j = 0; j < N; j++){
      /* start on the left wall and go round evenly */
      const th = Math.PI + j * TAU / N;
      const ct = Math.cos(th), st = Math.sin(th), r = CYL_R - INSET;
      const n = [-ct, -st, 0], s = [-st, ct, 0];
      /* "face": the flat wall this column is closest to, so patterns that treat walls differently still work */
      const face = Math.abs(ct) >= Math.abs(st) ? (ct < 0 ? 0 : 1) : (st < 0 ? 2 : 3);
      const p = [r * ct, r * st];
      add(p, n, s, face, face < 2 ? p[1] : p[0], j);
    }
    colCount = N;
  }
  $('#lamps').textContent = fixtures.length.toLocaleString('en-US') + ' LIGHTS';
  if(S.shape === 'bowl'){
    $('#count').textContent = 'スポット ' + fixtures.length + ' 灯（縁 ' + colCount + ' 列 × ' + NZ + ' 段）';
    $('#dims').textContent = 'ボウル 直径 6.0 × 深さ ' + S.bowlDepth.toFixed(1) + ' m（上向き） ／ スポット 30 cm ピッチ';
    return;
  }
  const dims = S.shape === 'cyl' ? '円筒 直径 4.0 × D ' : 'W 4.0 × H 4.0 × D ';
  $('#count').textContent = 'スポット ' + fixtures.length + ' 灯（' + (S.shape === 'box' ? '' : '円周 ' + colCount + ' 列 × ') + '奥行き方向 ' + NZ + ' 灯）';
  $('#dims').textContent = dims + DEPTH.toFixed(1) + ' m ／ スポット 30 cm ピッチ';
}
