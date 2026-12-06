'use strict';
/* Room dimensions, the settings object and the fixture layout (30 cm pitch). */

const HX = 2, HY = 2, NC = 13, INSET = 0.03, MAX_DEPTH = 20;
const nzFor = d => Math.floor((d - 0.4) / 0.3 + 1e-6) + 1;   /* 30 cm pitch along the depth */
let DEPTH = 10, NZ = nzFor(DEPTH);
const TAU = Math.PI * 2;
const S = {modes:['helix'], mix:'sum', follow:'calm', sens:1, vol:0.6, react:{amp:true, bright:true, speed:true, angle:false}, angleAuto:'off', period:16, speed:1, lambda:2.5, amp:1.3, mist:0.3, angle:4, arms:2, faces:'all', rows:3, color:'single', hue:0.58, sat:0.2, depth:10, shape:'box', playing:true};
const DESC = {
  helix:'各断面のスポットが1点に集光し、焦点が奥へ向かってらせんを描きます。',
  vortex:'全ビームが中心軸のまわりの円に接するように傾き、渦の目が奥行き方向に脈動します。',
  wave:'向かいの壁への照射位置を正弦波でずらし、光の面がうねりながら進みます。',
  standing:'節と腹が固定された定在波。腹の位置だけが上下に振れます。',
  twist:'各断面のビームを平行にそろえ、その向きを奥行きで少しずつ回します。光の帯がスクリュー状にねじれます。',
  hyper:'全ビームを中心の円に接するよう傾け、さらに奥行き方向へ倒します。くびれた筒が編まれ、伸縮しながらねじれます。',
  wings:'向かい合う面のビームを逆向きに振り、中心線を割って四角い窓を開閉します。列ごとの扇の動きが奥へ遅れて伝わります。',
  beat:'波長の少し違う2つの波を重ねます。大きな山と静かな谷がゆっくり移動します。',
  worm:'接する円を奥へ行くほど小さくし、漏斗状のトンネルを作ります。穴の中心は部屋の軸からずれて回り、トンネルがうねりながら奥へ続きます。',
  sphere:'全ビームを部屋中央の球に接するように当てます。球の内側には光が入らず、中空の球が浮かびます。半径は「振幅・半径」で変わります。'
};
/* n rows out of the 13 grid lines, centred and spread evenly (at most 4 lines = 1.2 m apart);
   3 gives [2,6,10], 5 gives [0,3,6,9,12] and 13 fills the wall */
function rowsFor(n){
  const s = Math.min(4, 12 / Math.max(n - 1, 1)), out = [];
  for(let j = 0; j < n; j++){ const o = (j - (n - 1)/2) * s; out.push(6 + Math.sign(o) * Math.round(Math.abs(o))); }
  return out;
}
const FACES = {lr:[0,1], lrc:[0,1,3], all:[0,1,2,3]};
/* Room cross-sections. box: 4 x 4 m square. cyl: round tube 4 m across, lights all the way round.
   semi: half tube (a vault) with a flat floor, 8 m wide and 4 m high, lights along the arc.
   cy is the height of the circle's centre, R its radius; the room axis stays at x = y = 0. */
const SHAPES = {box:{R:0, cy:0}, cyl:{R:HX, cy:0}, semi:{R:2*HY, cy:-HY}, bowl:{R:3, cy:0}};
/* bowl: a half sphere 6 m across, opening upward. It is simulated like the tunnel with its axis on z
   (bottom at z = 0, rim at z = BOWL_R), so every pattern keeps working ring by ring; frame.js stands z up.
   Lamps sit in rings on the inside and every beam is tilted up by BOWL_LIFT (about 40 degrees). */
const BOWL_R = 3, BOWL_DEPTH = 6, BOWL_LIFT = 0.85, BOWL_SKY = 9;
const ARC_MAX = 41;                  /* both curved walls are about 12.6 m round: 41 columns at 30 cm */
/* columns on a curved wall: four per step of the slider, like the four flat walls, up to the 30 cm pitch */
const arcCols = () => Math.min(4 * S.rows, ARC_MAX);
let colCount = 12;                   /* columns in use, for the brightness balance */
let fixtures = [];
const MAXI = 4 * NC * nzFor(MAX_DEPTH);   /* the bowl needs far fewer */
const STRIDE = 13;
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
    const R = BOWL_R - INSET, rim = arcCols();
    let ring = 0;
    for(let al = 0.45 / BOWL_R; al <= Math.PI/2 - 0.02; al += 0.3 / BOWL_R, ring++){
      const r = R * Math.sin(al), z = BOWL_R - R * Math.cos(al), N = Math.max(3, Math.round(rim * Math.sin(al)));
      for(let j = 0; j < N; j++){
        const th = Math.PI + (j + 0.5 * (ring % 2)) * TAU / N, ct = Math.cos(th), st = Math.sin(th);
        const p = [r * ct, r * st, z], face = Math.abs(ct) >= Math.abs(st) ? (ct < 0 ? 0 : 1) : (st < 0 ? 2 : 3);
        fixtures.push({p, n:[-ct, -st, 0], s:[-st, ct, 0], z, c:face < 2 ? p[1] : p[0], iz:ring, face, per:j,
          rnd:Math.abs(Math.sin(fixtures.length*12.9898 + 4.1)*43758.5453) % 1, phi:th, rxy:r});
      }
    }
    NZ = ring; colCount = rim;
  } else {
    const {R, cy} = SHAPES[S.shape], N = arcCols(), full = S.shape === 'cyl';
    for(let j = 0; j < N; j++){
      /* cyl: start on the left wall and go round evenly; semi: spread over the arc, clear of the floor */
      const th = full ? Math.PI + j * TAU / N : Math.PI - (j + 0.5) * Math.PI / N;
      const ct = Math.cos(th), st = Math.sin(th), r = R - INSET;
      const n = [-ct, -st, 0], s = [-st, ct, 0];
      /* "face": the flat wall this column is closest to, so patterns that treat walls differently still work */
      const face = Math.abs(ct) >= Math.abs(st) ? (ct < 0 ? 0 : 1) : (st < 0 ? 2 : 3);
      const p = [r * ct, cy + r * st];
      add(p, n, s, face, face < 2 ? p[1] : p[0], j);
    }
    colCount = N;
  }
  if(S.shape === 'bowl'){
    $('#count').textContent = 'スポット ' + fixtures.length + ' 灯（縁 ' + colCount + ' 列 × ' + NZ + ' 段）';
    $('#dims').textContent = 'ボウル 直径 6.0 × 深さ 3.0 m（上向き） ／ スポット 30 cm ピッチ';
    return;
  }
  const dims = S.shape === 'cyl' ? '円筒 直径 4.0 × D ' : S.shape === 'semi' ? '半円筒 W 8.0 × H 4.0 × D ' : 'W 4.0 × H 4.0 × D ';
  $('#count').textContent = 'スポット ' + fixtures.length + ' 灯（' + (S.shape === 'box' ? '' : '円周 ' + colCount + ' 列 × ') + '奥行き方向 ' + NZ + ' 灯）';
  $('#dims').textContent = dims + DEPTH.toFixed(1) + ' m ／ スポット 30 cm ピッチ';
}
