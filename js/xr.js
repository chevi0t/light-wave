'use strict';
/* VR through WebXR (immersive-vr): the headset's two eyes each get the same drawing as the screen
   (drawView in frame.js), from the head pose instead of the orbit camera.
   The viewer stands on the room's floor facing into the room. Settings are changed in VR on the
   console (xrpanel.js): the grip shows it, the trigger works it; standing spots are chosen there too. The mist is heavy, so each eye is drawn at a reduced size that drops further
   when the headset cannot keep its frame rate. */

const XR = {session:null, ref:null, floor:true, spot:0, scale:0.85, cap:1, n:0, slow:0};
const XRT = {scene:target(), bA:target(), bB:target()};   /* one set, reused for both eyes */
const vrBtn = $('#vr'), vrMsg = $('#vrmsg');

/* standing spots in drawing space (y up, metres): where the feet are; every spot faces +z */
function vrSpots(){
  if(S.shape === 'bowl'){
    const H = S.bowlDepth;
    return [{name:'底', p:[0, 0, 0]}, {name:'縁の外', p:[0, H, -(BOWL_R + 0.6)]}];
  }
  const fl = S.shape === 'cyl' ? -CYL_R : -HY;
  return [{name:'入口', p:[0, fl, 0.6]}, {name:'中央', p:[0, fl, DEPTH/2]}];
}

if(navigator.xr && window.isSecureContext){
  navigator.xr.isSessionSupported('immersive-vr').then(ok => { vrBtn.hidden = !ok; }).catch(() => {});
}

function vrNote(text){ vrMsg.textContent = text; vrMsg.hidden = !text; }

vrBtn.addEventListener('click', () => {
  if(XR.session){ XR.session.end(); return; }
  vrNote('');
  /* requestSession has to run straight from the click */
  navigator.xr.requestSession('immersive-vr', {optionalFeatures:['local-floor']}).then(async s => {
    try{
      await gl.makeXRCompatible();
      s.updateRenderState({
        baseLayer:new XRWebGLLayer(s, gl, {antialias:false, depth:false, framebufferScaleFactor:1}),
        depthNear:0.05, depthFar:80
      });
      try{ XR.ref = await s.requestReferenceSpace('local-floor'); XR.floor = true; }
      catch(e){ XR.ref = await s.requestReferenceSpace('local'); XR.floor = false; }
    } catch(e){ s.end(); vrNote('VRを開始できませんでした（' + e.message + '）'); return; }
    XR.session = s; XR.n = 0; XR.slow = 0; XR.scale = 0.85; XR.cap = 1; aaPx = 1.3;
    if(XR.spot >= vrSpots().length) XR.spot = 0;
    vrBtn.textContent = 'VRを終了';
    xpBind(s);
    s.addEventListener('end', () => {
      XR.session = null; XR.ref = null; xpShow(false); aaPx = AA_PX;
      vrBtn.textContent = 'VRで見る';
      cw = 0; last = performance.now();
      requestAnimationFrame(frame);
    });
    s.requestAnimationFrame(xrFrame);
  }).catch(e => vrNote('VRを開始できませんでした（' + e.message + '）'));
});

function xrFrame(now, f){
  const s = f.session;
  s.requestAnimationFrame(xrFrame);
  const dt = advance(now);
  const pose = f.getViewerPose(XR.ref), layer = s.renderState.baseLayer;
  if(!pose || !layer) return;
  xpFrame(f, pose);

  /* each eye's mist resolution follows the frame rate (Quest: 72-90 Hz): down a step when many
     frames run long, back up slowly while all of them keep time. Thin beams need the pixels. */
  XR.n++; if(dt > 0.017) XR.slow++;
  if(XR.n >= 90){
    if(XR.slow > 30 && XR.scale > 0.4){ XR.cap = XR.scale * 0.95; XR.scale *= 0.85; }   /* never climb back to a size that was too slow */
    else if(XR.slow < 2 && XR.scale < XR.cap) XR.scale = Math.min(XR.cap, XR.scale * 1.06);
    XR.n = 0; XR.slow = 0;
  }

  /* drawing space from the headset's space: turn half round (so the headset's forward, -z, looks
     down the room's +z) and move the origin onto the chosen spot */
  const sp = vrSpots()[XR.spot] || vrSpots()[0];
  const px = sp.p[0], py = sp.p[1] + (XR.floor ? 0 : 1.6), pz = sp.p[2];
  const M = new Float32Array([-1,0,0,0, 0,1,0,0, 0,0,-1,0, px,-py,pz,1]);   /* drawing -> headset */
  const toRoom = v => [-v[0], v[1], -v[2]];
  const L = look();

  for(const view of pose.views){
    const vp = layer.getViewport(view);
    if(!vp) continue;
    const w = Math.max(2, Math.round(vp.width * XR.scale)), h = Math.max(2, Math.round(vp.height * XR.scale));
    if(XRT.scene.w !== w || XRT.scene.h !== h){
      sizeTarget(XRT.scene, w, h);
      sizeTarget(XRT.bA, Math.max(2, w >> 2), Math.max(2, h >> 2)); sizeTarget(XRT.bB, Math.max(2, w >> 2), Math.max(2, h >> 2));
    }
    const t = view.transform, m = t.matrix, pos = t.position;
    const viewProj = mul(view.projectionMatrix, mul(t.inverse.matrix, M));
    const eye = [px - pos.x, py + pos.y, pz - pos.z];
    drawView(XRT, L, viewProj, eye, toRoom([m[0], m[1], m[2]]), toRoom([m[4], m[5], m[6]]),
      layer.framebuffer, vp.x, vp.y, vp.width, vp.height, 0);
    xpDrawEye(view, layer, vp);
  }
}
