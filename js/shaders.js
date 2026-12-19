'use strict';
/* GLSL sources and program setup. BEAM_FS holds the mist scattering model. */

/* A focused lamp images its aperture onto the target with residual angular spread.
   Use the same radius for the enclosing quad, scattering and the footprint on a wall. */
const BEAM_RADIUS = `
float beamRadius(float t, float focus){
  if(focus <= 0.) return u_r0 + u_tan*t;
  return max(0.002, length(vec2(u_r0*(1. - t/focus), u_tan*t)));
}`;
const INST_IN = `
layout(location=0) in vec2 a_q;
layout(location=1) in vec3 i_p;
layout(location=2) in vec3 i_d;
layout(location=3) in float i_len;
layout(location=4) in vec3 i_col;
layout(location=5) in vec3 i_n;
layout(location=6) in float i_focus;
uniform mat4 u_vp; uniform vec3 u_cam; uniform float u_r0; uniform float u_tan; uniform float u_open;
${BEAM_RADIUS}`;
const BEAM_VS = `#version 300 es
precision highp float;${INST_IN}
uniform float u_pxw;
out vec3 v_w; out float v_offset; out float v_end; out float v_pw; flat out float v_focus; flat out vec3 v_p; flat out vec3 v_d; flat out vec3 v_col;
void main(){
  /* the cone meets a wall in a slanted ellipse, not at a square end: run the quad on past the
     axis' hit point so the fragment shader can trim each pixel against the room itself */
  v_focus = i_focus;
  float rEnd = beamRadius(i_len, i_focus);
  bool wall = dot(i_n, i_n) > 0.5, gate = !wall && u_open < 0.5;   /* gate: leaves through the open entrance */
  float cosi = abs(dot(i_d, gate ? vec3(0,0,1) : i_n));
  float over = wall || gate ? rEnd*(1. + min(sqrt(max(1. - cosi*cosi, 0.))/max(cosi, 0.03), 12.)) + (gate ? 0.6/max(cosi, 0.2) : 0.) : 0.;
  float tl = (a_q.x*0.5+0.5) * (i_len + over);
  /* beams that hit no wall (into the open) fade out over their last stretch instead of ending square */
  v_end = u_open > 0.5 && dot(i_n, i_n) < 0.5 ? tl/max(i_len, 1e-3) : 0.;
  /* never thinner than about two pixels of the render target: a beam narrower than a pixel breaks up
     into steps (most of all in VR, drawn at reduced size). The 1/r falloff keeps its total brightness. */
  v_pw = max((u_vp*vec4(i_p + i_d*tl, 1.)).w, 0.05) * u_pxw;
  float r = length(vec2(beamRadius(tl, i_focus), v_pw));
  vec3 side = cross(i_d, u_cam - i_p);
  float sl = length(side);
  side = sl > 1e-4 ? side/sl : vec3(0.);
  v_offset = a_q.y*r;
  vec3 w = i_p + i_d*tl + side*v_offset;
  v_w = w; v_p = i_p; v_d = i_d; v_col = i_col;
  gl_Position = dot(i_col, vec3(1.)) < 1e-4 ? vec4(2.,2.,2.,1.) : u_vp*vec4(w,1.);
}`;
const BEAM_FS = `#version 300 es
precision highp float;
in vec3 v_w; in float v_offset; in float v_end; in float v_pw; flat in float v_focus; flat in vec3 v_p; flat in vec3 v_d; flat in vec3 v_col;
uniform vec3 u_cam; uniform float u_r0; uniform float u_tan; uniform float u_sigma; uniform float u_dens; uniform float u_time; uniform float u_gain;
uniform int u_shape; uniform vec3 u_room; uniform float u_rad;
out vec4 o;
${BEAM_RADIUS}
/* Share of the lit chord (centre w, half length c along the view ray e) that lies inside the room
   across one surface, h = signed distance into the room, n = its inward normal. */
float keep(float h, vec3 n, vec3 e, float c, float soft){ return clamp(0.5 + h/(2.*c*abs(dot(e, n)) + soft), 0., 1.); }
float inRoom(vec3 w, vec3 e, float c, float soft){
  float k;
  if(u_shape == 2){                                  /* bowl (u_room = radius, depth, shape power), open above the rim */
    float H = u_room.y, n = u_room.z;
    if(w.z >= H) return 1.;
    float rr = max(length(w.xy), 1e-4), u = rr/u_room.x, v = max(H - w.z, 0.)/H;
    float pu = pow(u, n - 1.), pv = pow(v, n - 1.);
    vec2 g = vec2(n*pu/u_room.x, -n*pv/H);           /* gradient of u^n + v^n - 1 in (radial, z) */
    float gl = max(length(g), 1e-4);
    vec3 nin = -vec3(g.x*w.xy/rr, g.y)/gl;
    return keep(-(pu*u + pv*v - 1.)/gl, nin, e, c, soft);
  }
  if(u_shape == 1){                                  /* round tube */
    float l = max(length(w.xy), 1e-4);
    k = keep(u_rad - l, vec3(-w.xy/l, 0.), e, c, soft);
  } else {
    k = keep(u_room.x - w.x, vec3(-1,0,0), e, c, soft) * keep(u_room.x + w.x, vec3(1,0,0), e, c, soft)
      * keep(u_room.y - w.y, vec3(0,-1,0), e, c, soft) * keep(u_room.y + w.y, vec3(0,1,0), e, c, soft);
  }
  k *= keep(u_room.z - w.z, vec3(0,0,-1), e, c, soft);
  return k * keep(w.z, vec3(0,0,1), e, c, 0.6);      /* the open entrance lets light out with a soft edge */
}
float hash(vec3 p){ p = fract(p*0.3183099 + vec3(0.1,0.2,0.3)); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float vn(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.-2.*f);
  return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x), mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x), f.y),
             mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x), mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x), f.y), f.z); }
void main(){
  vec3 rel = v_w - v_p;
  float tl = dot(rel, v_d);
  /* widened to the pixel footprint as in the vertex shader; the 1/r falloff below
     preserves the integrated brightness as the apparent width changes */
  float r = length(vec2(beamRadius(tl, v_focus), v_pw));
  float s = abs(v_offset) / r;
  if(s >= 1.) discard;
  float prof = pow(1. - s*s, 1.5) * (0.8 + 1.6*exp(-s*s*44.));                 /* chord through a soft-edged cone */
  vec3 toCam = u_cam - v_w;
  float dc = length(toCam);
  float cosT = dot(v_d, toCam/dc);
  float sinT = sqrt(max(1. - cosT*cosT, 0.));
  float thick = 1. / max(sinT, 0.25);              /* longer path when looking along the beam */
  const float g = 0.35;                            /* forward-scattering mist droplets */
  float phase = (1.-g*g) / pow(1. + g*g - 2.*g*cosT, 1.5) / 0.738;
  float fall = u_r0 / r;                           /* same flux through a widening cone */
  float ext = exp(-u_sigma*(tl + 0.5*dc));
  vec3 d1 = vec3(0.03, -0.05, 0.08)*u_time;
  float mist = 0.6 + 0.55*vn(v_w*1.1 + d1) + 0.3*vn(v_w*3.1 - d1*1.7);
  float tail = 1. - smoothstep(0.55, 1., v_end);
  float room = inRoom(v_w, toCam/dc, r*sqrt(1. - s*s)*thick, 0.02 + 0.2*r);
  if(room <= 0.) discard;
  o = vec4(v_col * (prof*thick*phase*fall*ext*mist*u_dens*u_gain*tail*room), 1.);
}`;
const SPOT_VS = `#version 300 es
precision highp float;${INST_IN}
out vec2 v_q; flat out vec3 v_col;
void main(){
  vec3 hit = i_p + i_d*i_len;
  float nl = dot(i_n, i_n);
  float cosi = max(abs(dot(i_d, i_n)), 0.2);
  vec3 u = i_d - i_n*dot(i_d, i_n);
  float ul = length(u);
  u = ul > 1e-3 ? u/ul : normalize(cross(i_n, vec3(0.31,0.52,0.79)));
  vec3 v = cross(i_n, u);
  float r = beamRadius(i_len, i_focus);
  vec3 w = hit + i_n*0.004 + u*a_q.x*r/cosi + v*a_q.y*r;
  float fall = u_r0/r;
  v_q = a_q; v_col = i_col * fall*fall*cosi;
  bool hide = nl < 0.5 || dot(i_n, u_cam - hit) <= 0. || dot(i_col, vec3(1.)) < 1e-4;
  gl_Position = hide ? vec4(2.,2.,2.,1.) : u_vp*vec4(w,1.);
}`;
const SPOT_FS = `#version 300 es
precision highp float;
in vec2 v_q; flat in vec3 v_col; uniform float u_gain; out vec4 o;
void main(){ float s2 = dot(v_q,v_q); if(s2 >= 1.) discard; o = vec4(v_col*pow(1.-s2,1.5)*u_gain, 1.); }`;
const GLOW_VS = `#version 300 es
precision highp float;${INST_IN}
uniform vec3 u_right; uniform vec3 u_up;
out vec2 v_q; flat out vec3 v_col;
void main(){
  vec3 toCam = normalize(u_cam - i_p);
  float facing = pow(max(dot(i_d, toCam), 0.), 10.);
  float lum = clamp(dot(i_col, vec3(0.34)), 0., 1.);
  float size = 0.045 + 0.24*facing*lum;
  vec3 w = i_p + (u_right*a_q.x + u_up*a_q.y)*size;
  v_q = a_q; v_col = vec3(0.003,0.004,0.006) + i_col*(0.8 + 5.*facing);
  gl_Position = u_vp*vec4(w,1.);
}`;
const GLOW_FS = `#version 300 es
precision highp float;
in vec2 v_q; flat in vec3 v_col; out vec4 o;
void main(){ float r2 = dot(v_q,v_q); if(r2 >= 1.) discard;
  float a = (exp(-r2*9.) + 0.25*exp(-r2*2.5)) * (1.-r2); o = vec4(v_col*a, 1.); }`;
const WALL_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 a_p; layout(location=1) in vec3 a_n;
uniform mat4 u_vp; out vec3 v_w; out vec3 v_n;
void main(){ v_w = a_p; v_n = a_n; gl_Position = u_vp*vec4(a_p,1.); }`;
const WALL_FS = `#version 300 es
precision highp float;
in vec3 v_w; in vec3 v_n; uniform vec3 u_cam; uniform vec3 u_amb; uniform float u_sigma; uniform float u_dens; out vec4 o;
void main(){
  vec3 toCam = u_cam - v_w;
  if(dot(v_n, toCam) <= 0.) discard;                /* walls between camera and room are removed */
  vec3 g = abs(fract(v_w - 0.5) - 0.5) / max(fwidth(v_w), vec3(1e-5)) + abs(v_n)*1e3;
  float line = 1. - clamp(min(min(g.x, g.y), g.z), 0., 1.);   /* 1 m grid */
  vec3 base = vec3(0.0012,0.0015,0.0022) + vec3(0.006,0.0075,0.010)*line + u_amb*0.010;
  float fog = exp(-u_sigma*length(toCam));
  o = vec4(base*fog + u_amb*u_dens*0.012*(1.-fog), 1.);
}`;
const LINE_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 a_p; uniform mat4 u_vp;
void main(){ gl_Position = u_vp*vec4(a_p,1.); }`;
const LINE_FS = `#version 300 es
precision highp float; out vec4 o; void main(){ o = vec4(0.020,0.026,0.036,1.); }`;
const FS_VS = `#version 300 es
precision highp float; out vec2 v_uv;
void main(){ vec2 p = vec2(float((gl_VertexID<<1)&2), float(gl_VertexID&2)); v_uv = p; gl_Position = vec4(p*2.-1., 0., 1.); }`;
const DOWN_FS = `#version 300 es
precision highp float; in vec2 v_uv; uniform sampler2D u_tex; uniform vec2 u_px; out vec4 o;
void main(){ vec3 c = texture(u_tex, v_uv + u_px*vec2(-1,-1)).rgb + texture(u_tex, v_uv + u_px*vec2(1,-1)).rgb
  + texture(u_tex, v_uv + u_px*vec2(-1,1)).rgb + texture(u_tex, v_uv + u_px*vec2(1,1)).rgb; o = vec4(min(c*0.25, vec3(24.)), 1.); }`;
const BLUR_FS = `#version 300 es
precision highp float; in vec2 v_uv; uniform sampler2D u_tex; uniform vec2 u_dir; out vec4 o;
void main(){ vec3 c = texture(u_tex, v_uv).rgb*0.227027;
  c += (texture(u_tex, v_uv + u_dir*1.3846).rgb + texture(u_tex, v_uv - u_dir*1.3846).rgb)*0.316216;
  c += (texture(u_tex, v_uv + u_dir*3.2308).rgb + texture(u_tex, v_uv - u_dir*3.2308).rgb)*0.070270;
  o = vec4(c, 1.); }`;
const COMP_FS = `#version 300 es
precision highp float; in vec2 v_uv; uniform sampler2D u_scene; uniform sampler2D u_bloom; uniform float u_expo; uniform float u_bloomK; uniform float u_vig; out vec4 o;
void main(){
  vec3 c = texture(u_scene, v_uv).rgb + texture(u_bloom, v_uv).rgb*u_bloomK;
  c = 1. - exp(-c*u_expo);
  c = smoothstep(vec3(0.),vec3(1.), c)*0.4 + 0.6*c;
  c = pow(c, vec3(1./2.2));
  vec2 q = v_uv - 0.5; c *= 1. - u_vig*dot(q,q);
  float n = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898,78.233)))*43758.5453);
  o = vec4(c + (n-0.5)/255., 1.);
}`;

function prog(vs, fs){
  const p = gl.createProgram();
  for(const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]){
    const sh = gl.createShader(type); gl.shaderSource(sh, src); gl.compileShader(sh);
    if(!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) console.error('shader:', gl.getShaderInfoLog(sh));
    gl.attachShader(p, sh);
  }
  gl.linkProgram(p);
  if(!gl.getProgramParameter(p, gl.LINK_STATUS)) console.error('link:', gl.getProgramInfoLog(p));
  const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for(let i = 0; i < n; i++){ const name = gl.getActiveUniform(p, i).name; u[name] = gl.getUniformLocation(p, name); }
  return {p, u};
}
const P = {
  beam:prog(BEAM_VS, BEAM_FS), spot:prog(SPOT_VS, SPOT_FS), glow:prog(GLOW_VS, GLOW_FS), wall:prog(WALL_VS, WALL_FS),
  line:prog(LINE_VS, LINE_FS), down:prog(FS_VS, DOWN_FS), blur:prog(FS_VS, BLUR_FS), comp:prog(FS_VS, COMP_FS)
};
