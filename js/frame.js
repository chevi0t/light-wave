'use strict';
/* The per-frame loop: sound analysis, beam update, drawing and the haze pass.
   drawView() draws one eye's view, so the screen and the VR headset (xr.js) share it. */

let ph = 0, tm = 0, last = 0, slow = 0, frameCount = 0, tick8 = 0;
const AA_PX = 1;   /* least beam half-width, in render-target pixels (xr.js raises it in VR) */
let aaPx = AA_PX;
const STEP_RAD = 0.7, STEP_RATE = 16;          /* 拍で刻む: phase per beat, and how fast the heads get there (1/s) */
let stepGoal = null, stepBeat = 0;
/* time, sound and pattern state: once per frame, shared by the screen and the headset */
function advance(now){
  const elapsed = last ? Math.max(0, (now - last)/1000) : 0;
  const dt = Math.min(elapsed, 0.1); last = now;
  if(S.playing || AU.src === 'off') analyse(dt);
  if(S.playing){
    const live = AU.src !== 'off', sync = live && S.react.speed;
    const F = FOLLOW[S.follow];
    if(live && S.reactStyle === 'step'){
      /* 拍で刻む: each beat sets the next stop a step ahead and the heads snap there; between beats
         they creep on slowly, so a quiet passage does not freeze the room */
      if(stepGoal === null){ stepGoal = ph; stepBeat = AU.moveN; }
      if(AU.moveN !== stepBeat){ stepGoal += STEP_RAD * S.speed * (0.8 + 0.6*AU.sLevel); stepBeat = AU.moveN; }
      stepGoal += dt * S.speed * TAU * 0.2 * 0.12;
      ph += (stepGoal - ph) * (1 - Math.exp(-dt*STEP_RATE));
    } else {
      stepGoal = null;
      ph += dt * S.speed * TAU * 0.2 * (sync ? F.sp0 + F.sp1*AU.sLevel : 1) * (1 + 0.5*fx.excite);
      if(sync) ph += AU.mom * F.pd * dt * Math.sign(S.speed || 1);   /* each beat eases the motion forward a little */
    }
    AU.mom *= Math.exp(-F.pd * dt);
    autoT += dt;
    if(S.auto === 'on') stepAuto(elapsed);
    if(S.colorDrift === 'on') driftColor(dt);
  }
  if(S.playing) tm += dt;
  tick8++;
  computeBeams(ph);
  return dt;
}
/* mist and beam-cone values for this frame */
function look(){
  const sigma = 0.01 + 0.16*S.mist, dens = 0.03 + 1.7*S.mist;
  let angle = S.angle;
  if(S.angleAuto === 'on'){
    angle = S.angle * (1 + 0.62*Math.sin(TAU*autoT/(S.period*1.37)));
    if(tick8 % 8 === 0) angleOut.textContent = FMT.angle(S.angle) + ' → ' + angle.toFixed(1) + '°';
  }
  angle = Math.min(Math.max(angle * fx.angle, 0.5), 22);
  return {sigma, dens, r0:S.width/100, tanH:Math.tan(angle*0.5*Math.PI/180), gain:HDR ? 1 : 0.45};
}
/* the screen's own render targets; the headset has its own set (xr.js) */
const DESK = {scene, bA, bB};

function frame(now){
  if(XR.session) return;              /* the headset drives the loop while a VR session runs */
  requestAnimationFrame(frame);
  if(!S.playing && !goal && !redraw){ last = now; return; }
  redraw = false;
  const dt = advance(now);
  if(S.playing && orbiting && !goal) cam.yaw += dt*0.14;
  if(goal){
    const a = 1 - Math.exp(-dt*5);
    cam.yaw += (goal.yaw - cam.yaw)*a; cam.pitch += (goal.pitch - cam.pitch)*a; cam.dist += (goal.dist - cam.dist)*a;
    for(let i = 0; i < 3; i++) cam.t[i] += (goal.t[i] - cam.t[i])*a;
    if(Math.abs(goal.yaw-cam.yaw) + Math.abs(goal.pitch-cam.pitch) + Math.abs(goal.dist-cam.dist)*0.1 +
      Math.hypot(...goal.t.map((x,i) => x-cam.t[i])) < 1e-3){
      Object.assign(cam, goal); goal = null;
    }
  }
  /* drop resolution once if the device cannot keep up */
  if(S.playing){ frameCount++; if(dt > 0.03) slow++; }
  if(frameCount >= 90){ if(slow > 55 && scale > 0.5){ scale *= 0.75; cw = 0; } frameCount = 0; slow = 0; }
  resize();

  renderStage();
}
function renderStage(){
  const asp = cw/ch, cp = Math.cos(cam.pitch);
  const eye = [cam.t[0] + cam.dist*Math.sin(cam.yaw)*cp, cam.t[1] + cam.dist*Math.sin(cam.pitch), cam.t[2] - cam.dist*Math.cos(cam.yaw)*cp];
  const half = 25*Math.PI/180;
  const fovy = asp >= 1 ? 2*half : Math.min(2*Math.atan(Math.tan(half)/asp), 1.75);
  const V = lookAt(eye, cam.t);
  drawView(DESK, look(), mul(persp(fovy, asp, 0.05, 80), V.m), eye, V.right, V.up, null, 0, 0, cw, ch, 0.35);
}

/* Draw the room once from one eye. vp, eye, right and up are in drawing space (y up);
   T = render targets already sized for this view; the result lands in fbo at (x, y, w, h). */
function drawView(T, L, vp, eye, right, up, fbo, x, y, w, h, vig){
  if(S.shape === 'bowl'){
    /* the bowl is simulated like the tunnel, its axis along z; on screen that axis points up */
    vp = mul(vp, BOWL_M); eye = toSim(eye); right = toSim(right); up = toSim(up);
  }
  const {sigma, dens} = L, sw = T.scene.w, sh = T.scene.h;

  gl.bindFramebuffer(gl.FRAMEBUFFER, T.scene.fbo);
  gl.viewport(0, 0, sw, sh);
  gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
  gl.clearColor(0.0004, 0.0005, 0.0008, 1); gl.clear(gl.COLOR_BUFFER_BIT);

  if(S.grid==='on'){
    gl.useProgram(P.wall.p); gl.bindVertexArray(wallVAO);
    gl.uniformMatrix4fv(P.wall.u.u_vp, false, vp); gl.uniform3fv(P.wall.u.u_cam, eye);
    gl.uniform3f(P.wall.u.u_amb, amb[0], amb[1], amb[2]); gl.uniform1f(P.wall.u.u_sigma, sigma); gl.uniform1f(P.wall.u.u_dens, dens);
    gl.drawArrays(gl.TRIANGLES, 0, wallCount);
    gl.useProgram(P.line.p); gl.bindVertexArray(lineVAO);
    gl.uniformMatrix4fv(P.line.u.u_vp, false, vp);
    gl.drawArrays(gl.LINES, 0, lineCount);
  }

  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
  if(instCount) drawBeams(vp, eye, right, up, L, sh);
  gl.disable(gl.BLEND);

  /* haze: quarter-size blur added back before tone mapping */
  const {bA:A, bB:B} = T;
  gl.bindVertexArray(fsVAO);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, A.fbo); gl.viewport(0, 0, A.w, A.h);
  gl.useProgram(P.down.p); gl.bindTexture(gl.TEXTURE_2D, T.scene.tex); gl.uniform1i(P.down.u.u_tex, 0); gl.uniform2f(P.down.u.u_px, 1/sw, 1/sh);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.useProgram(P.blur.p); gl.uniform1i(P.blur.u.u_tex, 0);
  for(let i = 0; i < 2; i++){
    const k = i === 0 ? 1 : 2.2;
    gl.bindFramebuffer(gl.FRAMEBUFFER, B.fbo); gl.bindTexture(gl.TEXTURE_2D, A.tex); gl.uniform2f(P.blur.u.u_dir, k/A.w, 0); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, A.fbo); gl.bindTexture(gl.TEXTURE_2D, B.tex); gl.uniform2f(P.blur.u.u_dir, 0, k/A.h); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.viewport(x, y, w, h);
  gl.useProgram(P.comp.p);
  gl.bindTexture(gl.TEXTURE_2D, T.scene.tex); gl.uniform1i(P.comp.u.u_scene, 0);
  gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, A.tex); gl.uniform1i(P.comp.u.u_bloom, 1);
  gl.uniform1f(P.comp.u.u_expo, S.exposure*(HDR ? 1.25 : 2.2)); gl.uniform1f(P.comp.u.u_bloomK, S.bloom*(0.12 + 0.5*S.mist)); gl.uniform1f(P.comp.u.u_vig, vig);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.activeTexture(gl.TEXTURE0);
}

function drawBeams(vp, eye, right, up, L, sh){
  const {sigma, dens, r0, tanH, gain} = L;
  gl.bindVertexArray(instVAO);
  gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
  gl.bufferSubData(gl.ARRAY_BUFFER, 0, inst, 0, instCount*STRIDE);
  const common = pr => { gl.useProgram(pr.p);
    gl.uniformMatrix4fv(pr.u.u_vp, false, vp); gl.uniform3fv(pr.u.u_cam, eye);
    if(pr.u.u_r0) gl.uniform1f(pr.u.u_r0, r0); if(pr.u.u_tan) gl.uniform1f(pr.u.u_tan, tanH); };
  common(P.beam);   /* wall spots are intentionally not drawn: only the beams in the mist */
  gl.uniform1f(P.beam.u.u_sigma, sigma); gl.uniform1f(P.beam.u.u_dens, dens); gl.uniform1f(P.beam.u.u_time, tm); gl.uniform1f(P.beam.u.u_gain, 0.20*gain); gl.uniform1f(P.beam.u.u_open, S.shape === 'bowl' ? 1 : 0);
  /* world size of one render-target pixel per metre of depth: vp's y row has the length of the projection's y scale */
  gl.uniform1f(P.beam.u.u_pxw, aaPx * 2 / (sh * Math.hypot(vp[1], vp[5], vp[9])));
  gl.uniform1i(P.beam.u.u_shape, S.shape === 'bowl' ? 2 : S.shape === 'cyl' ? 1 : 0);
  if(S.shape === 'bowl') gl.uniform3f(P.beam.u.u_room, BOWL_R, S.bowlDepth, S.bowlShape); else gl.uniform3f(P.beam.u.u_room, HX, HY, DEPTH); gl.uniform1f(P.beam.u.u_rad, S.shape === 'bowl' ? BOWL_R : CYL_R);
  gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, instCount);
  common(P.glow); gl.uniform3fv(P.glow.u.u_right, right); gl.uniform3fv(P.glow.u.u_up, up);
  gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, instCount);
}
