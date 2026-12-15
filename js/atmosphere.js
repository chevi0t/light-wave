'use strict';
/* Additional scattering effects. Lamp assignments are made in computeBeams, once
   for both eyes. Render in room coordinates into the same HDR buffer as the beams. */
const focusData = new Float32Array(inst.length);
// Each depth ring uses at most 11 targets (52 columns * 4 arms / 20).
const focusFirst = new Int32Array(nzFor(MAX_DEPTH)*11);
let focusCount, silkGain, silkAmp, silkCount, fabricPhase;
function beginAtmosphere(phase){
  focusCount = silkGain = silkAmp = silkCount = 0;
  focusFirst.fill(-1);
  fabricPhase = phase;
}
function feedSilk(){
  silkCount++;
  silkGain += rx.gain;
  silkAmp += rx.amp;
}

/* Lamps at the same depth share a small set of wandering targets. Use stable
   seeds and a common motion envelope so even delayed audio can't split a focus. */
function focusLamp(f, phase, k, arms){
  const groups = Math.max(1, Math.round(colCount*arms/20));
  const id = 1 + f.iz*23 + f.per%groups;
  const a = TAU*fract(id*0.618034), b = TAU*fract(id*0.414214);
  const seed = fract(Math.sin(id*34.17)*43758.545);
  const t = phase*(0.48 + 0.43*seed);
  const bowl = S.shape==='bowl';
  const swing = Math.min(S.amp*fx.amp,2)*0.21;
  const r = (bowl ? 2.4 : 1.47)*Math.sqrt(fract(id*0.324718));
  const x = r*Math.cos(a) + swing*(Math.sin(t+b)+0.23*Math.sin(2.8*t+a));
  const y = r*Math.sin(a)*0.82 + swing*(Math.cos(1.17*t+a)+0.29*Math.sin(3*t+b));
  const along = (f.iz+0.5+0.45*Math.sin(t+b))/NZ;
  const z = bowl ? S.bowlDepth + 0.15 + 3.3*along : DEPTH*along;
  const pulse = 0.5 + 0.5*Math.sin(phase*(1.32+seed*0.85) + b + k*z);
  const light = (0.008 + 2.4*pulse**3)*(0.4+seed)*rx.gain*groups/colCount;
  pickColor(b + 0.32*Math.sin(t),f);
  const o = focusCount++ * STRIDE;
  focusData[o]=f.p[0]; focusData[o+1]=f.p[1]; focusData[o+2]=f.p[2];
  focusData[o+3]=x; focusData[o+4]=y; focusData[o+5]=z;
  focusData[o+6]=0.58 + 0.85*seed;
  // Draw only one halo per target. Many lamps can share a large on-screen halo.
  const index = f.iz*groups + f.per%groups;
  if(focusFirst[index]===-1) focusFirst[index]=o;
  for(let i=0;i<3;i++){
    focusData[o+7+i]=colTmp[i]*light;
    focusData[o+10+i]=0;
    focusData[focusFirst[index]+10+i]+=colTmp[i]*light;
  }
}

/* Reuse the beam instance layout: i_d is the focal point, i_n its summed RGB. Render the
   narrowing bundle and the light scattered around its waist in two passes. */
const fireProgram = prog(`#version 300 es
precision highp float;
${INST_IN}
uniform vec3 u_right, u_up;
uniform bool u_core;
uniform float u_sigma, u_dens;
out vec2 v_q;
flat out vec3 v_col;
void main(){
  vec3 pos;
  float d = length(u_cam-i_d);
  if(u_core){
    if(dot(i_n, i_n)==0.){ gl_Position=vec4(2.,2.,2.,1.); return; }
    float size = (0.17 + 3.8*u_r0 + 0.6*u_tan)*i_len;
    pos = i_d + size*(a_q.x*u_right+a_q.y*u_up);
  }else{
    float t = a_q.x*0.5+0.5;
    vec3 side = cross(i_d-i_p,u_cam-i_p);
    float radius = mix(u_r0+0.5*u_tan,0.004,t);
    pos = mix(i_p,i_d,t) + radius*a_q.y*side/max(length(side),0.00001);
  }
  v_q = a_q;
  v_col = (u_core ? i_n : i_col)*u_dens*exp(-u_sigma*d)*smoothstep(0.12,0.78,d);
  gl_Position = u_vp*vec4(pos,1.);
}`, `#version 300 es
precision highp float;
uniform bool u_core;
in vec2 v_q;
flat in vec3 v_col;
out vec4 o;
void main(){
  if(u_core){
    float r2=dot(v_q,v_q);
    float core=exp(-r2*1100.);
    float halo=0.42*exp(-r2*95.) + 0.085*exp(-r2*7.);
    o=vec4(v_col*(halo+5.*core) + vec3(0.75*core*length(v_col)),1.);
  }else{
    float t = v_q.x*0.5+0.5;
    float cone = exp(-6.*v_q.y*v_q.y) * (0.0018+0.069*pow(t,7.));
    o=vec4(v_col*cone,1.);
  }
}`);
function drawFireflies(vp, eye, right, up, L){
  const {p,u}=fireProgram;
  gl.bindVertexArray(instVAO);
  gl.bindBuffer(gl.ARRAY_BUFFER,instBuf);
  gl.bufferSubData(gl.ARRAY_BUFFER,0,focusData,0,focusCount*STRIDE);
  gl.useProgram(p);
  gl.uniformMatrix4fv(u.u_vp,false,vp);
  gl.uniform3fv(u.u_cam,eye);
  gl.uniform3fv(u.u_right,right);
  gl.uniform3fv(u.u_up,up);
  gl.uniform1f(u.u_sigma,L.sigma);
  gl.uniform1f(u.u_dens,L.dens*L.gain);
  gl.uniform1f(u.u_r0,L.r0);
  gl.uniform1f(u.u_tan,L.tanH);
  for(let pass=0;pass<2;pass++){
    gl.uniform1i(u.u_core,pass);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,focusCount);
  }
}

/* A continuous sheet of light with two scales of travelling folds. Each
   triangle strip spans a row. The ends join with degenerate triangles. */
const SILK_U = 192, SILK_V = 36;
const silkProgram = prog(`#version 300 es
precision highp float;
uniform mat4 u_vp;
uniform vec4 u_motion;    // phase, amplitude, spatial frequency, layer count
uniform vec3 u_room;      // tunnel depth, bowl rim height (or zero), sheet height scale
out vec2 v_uv;
out vec3 v_world;
flat out float v_layer;
void main(){
  const int columns = ${SILK_U}, stride = 2*(columns+2);
  int idx = gl_VertexID%stride;
  int j = clamp(idx-1,0,2*columns+1);
  float u = float(j/2)/float(columns);
  float v = float(gl_VertexID/stride+j%2)/${SILK_V}.;
  float layer = float(gl_InstanceID);
  float t = 0.67*u_motion.x + 2.31*layer, amp = u_motion.y;
  float a = (u-0.5)*u_motion.z + 1.87*layer;
  float wind = sin(0.74*t + a*0.52);
  float fold = a + 0.68*t + 0.4*sin(a*1.4-t) + 0.29*v*wind;
  float pleat = sin(3.3*a-t+1.5*v+wind);
  float crest = 0.49*sin(fold) + 0.15*sin(2.1*fold-t) + 0.052*pleat;
  float radius = u_room.y>0. ? 2.95 : 1.97;
  float x = radius*(2.*u-1.) + sin(3.14159*u)*amp*(0.115*sin(1.72*fold+v) + 0.34*(v-0.5)*wind);
  float height = (v-0.43)*(1.66 + 0.32*cos(fold-t))*u_room.z;
  float y = amp*crest + height + 0.24*sin(t+v*2.);
  float wave = amp*(0.60*cos(fold) + 0.32*pleat + 0.16*wind*v);
  float center = (layer+0.63)/(u_motion.w+0.45);
  float depth = center*u_room.x + wave*min(1.,u_room.x*0.15);
  if(u_room.y>0.) v_world = vec3(x, (center-0.5)*3.6 + wave, u_room.y+1.2+y*1.35);
  else v_world = vec3(x,y,depth);
  v_layer = layer;
  v_uv = vec2(u,v);
  gl_Position = u_vp*vec4(v_world,1.);
}`, `#version 300 es
precision highp float;
uniform vec3 u_colors[4], u_cam;
uniform vec4 u_motion;
uniform vec3 u_room;
uniform float u_sigma, u_energy, u_edge;
uniform bool u_cylinder;
in vec2 v_uv;
in vec3 v_world;
flat in float v_layer;
out vec4 o;
void main(){
  float u = v_uv.x, v = v_uv.y, t = u_motion.x;
  vec3 ray = u_cam-v_world;
  vec3 n = cross(dFdx(v_world),dFdy(v_world));
  float grazing = 1.-abs(dot(n/max(length(n),1.e-9),normalize(ray)));
  float edge = smoothstep(0.,0.14,min(u,1.-u));
  if(u_room.y==0.){
    float radial = u_cylinder ? length(v_world.xy) : max(abs(v_world.x),abs(v_world.y));
    edge *= smoothstep(0.,0.32,2.-radial)*smoothstep(0.,0.26,min(v_world.z,u_room.x-v_world.z));
  }
  float f = u*36. + 0.43*sin(27.*u+t+v) + 0.15*v;
  float threads = 0.82+0.13*cos(5.*f)+0.09*sin(12.*f+2.*sin(f))+0.055*cos(19.*f+t);
  float border = v-0.15-0.036*sin(0.31*f+t);
  float hem = exp(-abs(border)*u_edge) + 0.21*exp(-abs(border-0.086-0.04*sin(f*0.44+t))*u_edge*0.82);
  float body = smoothstep(-0.08,0.065,border)*pow(max(1.-v,0.),1.8);
  float shimmer = 0.67+0.33*sin(f*0.38-1.4*t+2.*v_layer);
  float intensity = (0.72*hem + 0.92*body)*threads*(0.38+1.65*grazing*grazing)*shimmer;
  float h = clamp(3.5*v + 0.58*sin(f*0.21+t*0.6) + 0.62*v_layer - 0.55,0.,3.);
  int i = min(2,int(h));
  vec3 color = mix(u_colors[i],u_colors[i+1],h-float(i));
  o=vec4(color*intensity*edge*exp(-u_sigma*length(ray))*u_energy,1.);
}`);
const silkColors = new Float32Array(12);
function drawSilk(vp, eye, L){
  const {p,u}=silkProgram;
  gl.bindVertexArray(fsVAO);
  gl.useProgram(p);
  gl.uniformMatrix4fv(u.u_vp,false,vp);
  gl.uniform3fv(u.u_cam,eye);
  gl.uniform4f(u.u_motion,fabricPhase,Math.min(1.85,S.amp*silkAmp/silkCount),TAU*6/S.lambda,S.arms);
  gl.uniform3f(u.u_room,DEPTH,S.shape==='bowl' ? S.bowlDepth : 0,0.8+4*L.tanH+5*L.r0);
  gl.uniform1i(u.u_cylinder,S.shape==='cyl');
  gl.uniform1f(u.u_sigma,L.sigma);
  gl.uniform1f(u.u_edge,1/(0.011+0.3*L.tanH+0.23*L.r0));
  gl.uniform1f(u.u_energy,2.8*L.dens*L.gain*silkGain/fixtures.length/Math.sqrt(S.arms));
  for(let i=0;i<4;i++){
    pickColor(S.color==='phase' ? i*TAU/4+fabricPhase*0.2 : Math.asin(i/1.5-1),{iz:i,per:0});
    silkColors.set(colTmp,3*i);
  }
  gl.uniform3fv(u['u_colors[0]'],silkColors);
  gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,2*(SILK_U+2)*SILK_V,S.arms);
}
