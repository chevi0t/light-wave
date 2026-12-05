'use strict';
/* Room dimensions, the settings object and the fixture layout (30 cm pitch). */

const HX = 2, HY = 2, NC = 13, INSET = 0.03, MAX_DEPTH = 20;
const nzFor = d => Math.floor((d - 0.4) / 0.3 + 1e-6) + 1;   /* 30 cm pitch along the depth */
let DEPTH = 10, NZ = nzFor(DEPTH);
const TAU = Math.PI * 2;
const S = {modes:['helix'], mix:'sum', wings:'square', follow:'calm', sens:1, vol:0.6, react:{amp:true, bright:true, speed:true, angle:false}, angleAuto:'off', period:16, speed:1, lambda:5, amp:1, mist:0.55, angle:6, arms:2, faces:'all', rows:'3', color:'white', depth:10, playing:true};
const DESC = {
  helix:'各断面のスポットが1点に集光し、焦点が奥へ向かってらせんを描きます。',
  vortex:'全ビームが中心軸のまわりの円に接するように傾き、渦の目が奥行き方向に脈動します。',
  wave:'向かいの壁への照射位置を正弦波でずらし、光の面がうねりながら進みます。',
  standing:'節と腹が固定された定在波。腹の位置だけが上下に振れます。',
  twist:'各断面のビームを平行にそろえ、その向きを奥行きで少しずつ回します。光の帯がスクリュー状にねじれます。',
  hyper:'全ビームを中心の円に接するよう傾け、さらに奥行き方向へ倒します。くびれた筒が編まれ、伸縮しながらねじれます。',
  wings:'向かい合う面のビームを逆向きに振り、中心線を割って四角い窓を開閉します。列ごとの扇の動きが奥へ遅れて伝わります。',
  beat:'波長の少し違う2つの波を重ねます。大きな山と静かな谷がゆっくり移動します。',
  string:'糸掛けの要領で、角度 φ の灯具が角度 m×φ の位置を狙います。直線の束からハート形や花形の曲線が浮かび、倍率 m が整数の間をゆっくり移ります。正面・13列向き。',
  kaleido:'列ごとに向きを変えた平行ビームの組で、三角形や星形の格子を編みます。格子は奥行きで少しずつ回ります。条数で向きの数が変わります。',
  worm:'接する円を奥へ行くほど小さくし、漏斗状のトンネルを作ります。波紋が奥の穴へ吸い込まれていきます。',
  petal:'接する円の半径を角度で波打たせ、花びら形の暗い開口を作ります。花弁は深くなったり浅くなったりしながら、ゆっくり回ります。条数で花弁の数が変わります。',
  lid:'縦に開閉する楕円に接するようビームを当て、目の形の暗い開口を作ります。',
  sphere:'全ビームを部屋中央の球に接するように当てます。球の内側には光が入らず、中空の球が浮かびます。半径は「振幅・半径」で変わります。'
};
const ROWS = {'1':[6], '3':[2,6,10], '5':[0,3,6,9,12], '13':[0,1,2,3,4,5,6,7,8,9,10,11,12]};
const FACES = {lr:[0,1], lrc:[0,1,3], all:[0,1,2,3]};
let fixtures = [];
const MAXI = 4 * NC * nzFor(MAX_DEPTH);
const STRIDE = 13;
const inst = new Float32Array(MAXI * STRIDE);
let instCount = 0;

function buildFixtures(){
  fixtures = [];
  NZ = nzFor(DEPTH);
  const faces = FACES[S.faces], rows = ROWS[S.rows];
  let per = 0;
  for(const f of faces){
    for(const j of rows){
      const c = -1.8 + 0.3 * j;
      for(let i = 0; i < NZ; i++){
        const z = 0.2 + 0.3 * i;
        let p, n, s;
        if(f === 0){ p = [-HX + INSET, c, z]; n = [1,0,0];  s = [0,1,0]; }
        else if(f === 1){ p = [HX - INSET, c, z]; n = [-1,0,0]; s = [0,1,0]; }
        else if(f === 2){ p = [c, -HY + INSET, z]; n = [0,1,0];  s = [1,0,0]; }
        else { p = [c, HY - INSET, z]; n = [0,-1,0]; s = [1,0,0]; }
        fixtures.push({p, n, s, z, c, iz:i, face:f, per, rnd:Math.abs(Math.sin(fixtures.length*12.9898 + 4.1)*43758.5453) % 1, phi:Math.atan2(p[1], p[0]), rxy:Math.hypot(p[0], p[1])});
      }
      per++;
    }
  }
  $('#count').textContent = 'スポット ' + fixtures.length + ' 灯（奥行き方向 ' + NZ + ' 灯）';
  $('#dims').textContent = 'W 4.0 × H 4.0 × D ' + DEPTH.toFixed(1) + ' m ／ スポット 30 cm ピッチ';
}
