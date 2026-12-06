'use strict';
/* Vertex buffers for beams and room, and the HDR render targets. */

/* ---------- geometry ---------- */
const instVAO = gl.createVertexArray();
gl.bindVertexArray(instVAO);
const quadBuf = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, 1,1]), gl.STATIC_DRAW);
gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
const instBuf = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
gl.bufferData(gl.ARRAY_BUFFER, inst.byteLength, gl.DYNAMIC_DRAW);
[[1,3,0],[2,3,3],[3,1,6],[4,3,7],[5,3,10]].forEach(([loc, size, off]) => {
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, size, gl.FLOAT, false, STRIDE*4, off*4);
  gl.vertexAttribDivisor(loc, 1);
});
const wallVAO = gl.createVertexArray(), wallBuf = gl.createBuffer();
gl.bindVertexArray(wallVAO);
gl.bindBuffer(gl.ARRAY_BUFFER, wallBuf);
gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
const lineVAO = gl.createVertexArray(), lineBuf = gl.createBuffer();
gl.bindVertexArray(lineVAO);
gl.bindBuffer(gl.ARRAY_BUFFER, lineBuf);
gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
let wallCount = 0, lineCount = 0;
function buildRoom(){
  const x = HX, y = HY, z = DEPTH, v = [], l = [];
  const quad = (a,b,c,d,n) => { for(const p of [a,b,c,a,c,d]) v.push(p[0],p[1],p[2], n[0],n[1],n[2]); };
  const edge = (a, b) => l.push(a[0],a[1],a[2], b[0],b[1],b[2]);
  if(S.shape === 'bowl'){
    /* half sphere, normals inward, in simulation space (axis z); rim outline at z = BOWL_R */
    const R = BOWL_R, nu = 48, nv = 12;
    const P = (u, w) => { const th = TAU*u/nu, al = Math.PI/2*w/nv; return [R*Math.sin(al)*Math.cos(th), R*Math.sin(al)*Math.sin(th), R - R*Math.cos(al)]; };
    const N = p => [-p[0]/R, -p[1]/R, (R - p[2])/R];
    for(let w = 0; w < nv; w++) for(let u = 0; u < nu; u++){
      const a = P(u, w), b = P(u+1, w), c = P(u+1, w+1), d = P(u, w+1);
      for(const p of [a,b,c,a,c,d]){ const n = N(p); v.push(p[0],p[1],p[2], n[0],n[1],n[2]); }
    }
    for(let u = 0; u < nu; u++) edge(P(u, nv), P(u+1, nv));
  } else if(S.shape === 'box'){
    quad([-x,-y,0],[-x,-y,z],[-x,y,z],[-x,y,0],[1,0,0]);
    quad([x,-y,0],[x,-y,z],[x,y,z],[x,y,0],[-1,0,0]);
    quad([-x,-y,0],[x,-y,0],[x,-y,z],[-x,-y,z],[0,1,0]);
    quad([-x,y,0],[x,y,0],[x,y,z],[-x,y,z],[0,-1,0]);
    quad([-x,-y,z],[x,-y,z],[x,y,z],[-x,y,z],[0,0,-1]);
    const c = [[-x,-y],[x,-y],[x,y],[-x,y]];
    for(let i = 0; i < 4; i++){ const a = c[i], b = c[(i+1)%4];
      edge([a[0],a[1],0], [b[0],b[1],0]); edge([a[0],a[1],z], [b[0],b[1],z]); edge([a[0],a[1],0], [a[0],a[1],z]); }
  } else {
    /* curved wall in thin strips (normals point inward), back wall as a fan, outline at both ends */
    const {R, cy} = SHAPES[S.shape], full = S.shape === 'cyl', seg = full ? 64 : 40;
    const t0 = 0, t1 = full ? TAU : Math.PI;
    const pt = i => { const t = t0 + (t1 - t0) * i / seg; return [R*Math.cos(t), cy + R*Math.sin(t), Math.cos(t), Math.sin(t)]; };
    for(let i = 0; i < seg; i++){
      const a = pt(i), b = pt(i + 1), m = (t0 + (t1 - t0) * (i + 0.5) / seg), n = [-Math.cos(m), -Math.sin(m), 0];
      quad([a[0],a[1],0], [a[0],a[1],z], [b[0],b[1],z], [b[0],b[1],0], n);
      quad([0,cy,z], [a[0],a[1],z], [b[0],b[1],z], [0,cy,z], [0,0,-1]);
      edge([a[0],a[1],0], [b[0],b[1],0]); edge([a[0],a[1],z], [b[0],b[1],z]);
    }
    if(!full){
      quad([-R,-y,0], [R,-y,0], [R,-y,z], [-R,-y,z], [0,1,0]);
      for(const e of [-R, R]) edge([e,-y,0], [e,-y,z]);
      edge([-R,-y,0], [R,-y,0]); edge([-R,-y,z], [R,-y,z]);
    }
  }
  wallCount = v.length / 6; lineCount = l.length / 3;
  gl.bindBuffer(gl.ARRAY_BUFFER, wallBuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.DYNAMIC_DRAW);
  gl.bindBuffer(gl.ARRAY_BUFFER, lineBuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(l), gl.DYNAMIC_DRAW);
}
buildRoom();
const fsVAO = gl.createVertexArray();
gl.bindVertexArray(null);

/* ---------- render targets (HDR when the device allows it) ---------- */
const HDR = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
function target(){ return {tex:gl.createTexture(), fbo:gl.createFramebuffer(), w:0, h:0}; }
function sizeTarget(t, w, h){
  t.w = w; t.h = h;
  gl.bindTexture(gl.TEXTURE_2D, t.tex);
  if(HDR) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
  else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.tex, 0);
}
const scene = target(), bA = target(), bB = target();
let scale = 1, cw = 0, ch = 0;
function resize(){
  const dpr = Math.min(window.devicePixelRatio || 1, 2) * scale;
  const w = Math.max(2, Math.round(canvas.clientWidth * dpr)), h = Math.max(2, Math.round(canvas.clientHeight * dpr));
  if(w === cw && h === ch) return;
  cw = w; ch = h; canvas.width = w; canvas.height = h;
  sizeTarget(scene, w, h);
  const qw = Math.max(2, w >> 2), qh = Math.max(2, h >> 2);
  sizeTarget(bA, qw, qh); sizeTarget(bB, qw, qh);
}
new ResizeObserver(resize).observe(canvas);
