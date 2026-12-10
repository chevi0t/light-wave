'use strict';
/* The per-frame loop: sound analysis, beam update, drawing and the haze pass. */

let ph = 0, tm = 0, last = 0, slow = 0, frameCount = 0;
function frame(now){
  requestAnimationFrame(frame);
  const dt = Math.min((now - last)/1000 || 0, 0.1); last = now;
  analyse(dt);
  if(S.playing){
    const sync = AU.src !== 'off' && S.react.speed;
    const F = FOLLOW[S.follow];
    ph += dt * S.speed * TAU * 0.2 * (sync ? F.sp0 + F.sp1*AU.sLevel : 1);
    if(sync) ph += AU.mom * F.pd * dt * Math.sign(S.speed || 1);   /* each beat eases the motion forward a little */
    AU.mom *= Math.exp(-F.pd * dt);
    autoT += dt;
    if(S.auto === 'on') stepAuto(dt);
    if(S.colorDrift === 'on') driftColor(dt);
  }
  tm += dt;
  if(goal){
    const a = 1 - Math.exp(-dt*5);
    cam.yaw += (goal.yaw - cam.yaw)*a; cam.pitch += (goal.pitch - cam.pitch)*a; cam.dist += (goal.dist - cam.dist)*a;
    for(let i = 0; i < 3; i++) cam.t[i] += (goal.t[i] - cam.t[i])*a;
    if(Math.abs(goal.yaw-cam.yaw) + Math.abs(goal.pitch-cam.pitch) + Math.abs(goal.dist-cam.dist)*0.1 < 1e-3) goal = null;
  }
  /* drop resolution once if the device cannot keep up */
  frameCount++; if(dt > 0.03) slow++;
  if(frameCount >= 90){ if(slow > 55 && scale > 0.5){ scale *= 0.75; cw = 0; } frameCount = 0; slow = 0; }
  resize();
  computeBeams(ph);

  const asp = cw/ch, cp = Math.cos(cam.pitch);
  let eye = [cam.t[0] + cam.dist*Math.sin(cam.yaw)*cp, cam.t[1] + cam.dist*Math.sin(cam.pitch), cam.t[2] - cam.dist*Math.cos(cam.yaw)*cp];
  const half = 25*Math.PI/180;
  const fovy = asp >= 1 ? 2*half : Math.min(2*Math.atan(Math.tan(half)/asp), 1.75);
  const V = lookAt(eye, cam.t);
  let vp = mul(persp(fovy, asp, 0.05, 80), V.m);
  if(S.shape === 'bowl'){
    /* the bowl is simulated like the tunnel, its axis along z; on screen that axis points up */
    vp = mul(vp, BOWL_M); eye = toSim(eye); V.right = toSim(V.right); V.up = toSim(V.up);
  }
  const sigma = 0.01 + 0.16*S.mist, dens = 0.03 + 1.7*S.mist;
  let angle = S.angle;
  if(S.angleAuto === 'on'){
    angle = S.angle * (1 + 0.62*Math.sin(TAU*autoT/(S.period*1.37)));
    if(frameCount % 8 === 0) angleOut.textContent = FMT.angle(S.angle) + ' → ' + angle.toFixed(1) + '°';
  }
  angle = Math.min(Math.max(angle * fx.angle, 1.5), 22);
  const r0 = 0.04, tanH = Math.tan(angle*0.5*Math.PI/180);
  const gain = HDR ? 1 : 0.45;

  gl.bindFramebuffer(gl.FRAMEBUFFER, scene.fbo);
  gl.viewport(0, 0, cw, ch);
  gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
  gl.clearColor(0.0004, 0.0005, 0.0008, 1); gl.clear(gl.COLOR_BUFFER_BIT);

  gl.useProgram(P.wall.p); gl.bindVertexArray(wallVAO);
  gl.uniformMatrix4fv(P.wall.u.u_vp, false, vp); gl.uniform3fv(P.wall.u.u_cam, eye);
  gl.uniform3f(P.wall.u.u_amb, amb[0], amb[1], amb[2]); gl.uniform1f(P.wall.u.u_sigma, sigma); gl.uniform1f(P.wall.u.u_dens, dens);
  gl.drawArrays(gl.TRIANGLES, 0, wallCount);
  gl.useProgram(P.line.p); gl.bindVertexArray(lineVAO);
  gl.uniformMatrix4fv(P.line.u.u_vp, false, vp);
  gl.drawArrays(gl.LINES, 0, lineCount);

  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
  gl.bindVertexArray(instVAO);
  gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
  gl.bufferSubData(gl.ARRAY_BUFFER, 0, inst, 0, instCount*STRIDE);
  const common = pr => { gl.useProgram(pr.p);
    gl.uniformMatrix4fv(pr.u.u_vp, false, vp); gl.uniform3fv(pr.u.u_cam, eye);
    if(pr.u.u_r0) gl.uniform1f(pr.u.u_r0, r0); if(pr.u.u_tan) gl.uniform1f(pr.u.u_tan, tanH); };
  common(P.beam);   /* wall spots are intentionally not drawn: only the beams in the mist */
  gl.uniform1f(P.beam.u.u_sigma, sigma); gl.uniform1f(P.beam.u.u_dens, dens); gl.uniform1f(P.beam.u.u_time, tm); gl.uniform1f(P.beam.u.u_gain, 0.20*gain); gl.uniform1f(P.beam.u.u_open, S.shape === 'bowl' ? 1 : 0);
  gl.uniform1i(P.beam.u.u_shape, S.shape === 'bowl' ? 2 : S.shape === 'cyl' ? 1 : 0);
  if(S.shape === 'bowl') gl.uniform3f(P.beam.u.u_room, BOWL_R, S.bowlDepth, S.bowlShape); else gl.uniform3f(P.beam.u.u_room, HX, HY, DEPTH); gl.uniform1f(P.beam.u.u_rad, S.shape === 'bowl' ? BOWL_R : CYL_R);
  gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, instCount);
  common(P.glow); gl.uniform3fv(P.glow.u.u_right, V.right); gl.uniform3fv(P.glow.u.u_up, V.up);
  gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, instCount);
  gl.disable(gl.BLEND);

  /* haze: quarter-size blur added back before tone mapping */
  gl.bindVertexArray(fsVAO);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, bA.fbo); gl.viewport(0, 0, bA.w, bA.h);
  gl.useProgram(P.down.p); gl.bindTexture(gl.TEXTURE_2D, scene.tex); gl.uniform1i(P.down.u.u_tex, 0); gl.uniform2f(P.down.u.u_px, 1/cw, 1/ch);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.useProgram(P.blur.p); gl.uniform1i(P.blur.u.u_tex, 0);
  for(let i = 0; i < 2; i++){
    const k = i === 0 ? 1 : 2.2;
    gl.bindFramebuffer(gl.FRAMEBUFFER, bB.fbo); gl.bindTexture(gl.TEXTURE_2D, bA.tex); gl.uniform2f(P.blur.u.u_dir, k/bA.w, 0); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, bA.fbo); gl.bindTexture(gl.TEXTURE_2D, bB.tex); gl.uniform2f(P.blur.u.u_dir, 0, k/bA.h); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, cw, ch);
  gl.useProgram(P.comp.p);
  gl.bindTexture(gl.TEXTURE_2D, scene.tex); gl.uniform1i(P.comp.u.u_scene, 0);
  gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, bA.tex); gl.uniform1i(P.comp.u.u_bloom, 1);
  gl.uniform1f(P.comp.u.u_expo, HDR ? 1.25 : 2.2); gl.uniform1f(P.comp.u.u_bloomK, 0.12 + 0.5*S.mist);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.activeTexture(gl.TEXTURE0);
}
