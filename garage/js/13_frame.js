/* How a picture is taken. The shed is drawn in real brightness first and then developed like a photograph:
   depth, dark corners, the wet-looking floor, the picture itself, the glow round bright things, sun in the dust, the print.
   While nothing moves the same picture is taken again and again from a hair's breadth to the side and averaged, which takes the
   last of the steps off every edge and the grain out of the soft shadows. */
const FRAME = (() => {
  const HF = THREE.HalfFloatType, quad = new THREE.Mesh(new THREE.BufferGeometry()), qs = new THREE.Scene(), qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); quad.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); quad.frustumCulled = false; qs.add(quad); qs.matrixWorldAutoUpdate = false;
  const pass = (u, frag, o) => new THREE.ShaderMaterial(Object.assign({ uniforms: u, depthTest: false, depthWrite: false, blending: THREE.NoBlending, vertexShader: 'varying vec2 vUv; void main(){ vUv=position.xy*0.5+0.5; gl_Position=vec4(position.xy,0.0,1.0); }', fragmentShader: 'varying vec2 vUv;\n' + frag }, o || {}));
  const run = (m, to, face) => { const ac = renderer.autoClear; renderer.autoClear = false; quad.material = m; renderer.setRenderTarget(to, face || 0); renderer.render(qs, qc); renderer.autoClear = ac; };
  const rt = (w, h, o) => new THREE.WebGLRenderTarget(Math.max(1, Math.round(w)), Math.max(1, Math.round(h)), Object.assign({ type: HF, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false }, o || {}));
  const NO = { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }, v = x => ({ value: x }), V2 = (a, b) => new THREE.Vector2(a, b), M4 = () => new THREE.Matrix4();
  const PICK_Z = 'uniform sampler2D tZ; uniform mat4 uInv; uniform vec2 uSize;\nfloat rawZ(vec2 u){ return textureLod(tZ,u,0.0).r; }\nvec3 eyeAt(vec2 u,float d){ vec4 q=uInv*vec4(vec3(u,d)*2.0-1.0,1.0); return q.xyz/q.w; }\n';
  const cam = { uInv: v(M4()), uSize: v(V2(1, 1)), tZ: v(null) }, T = {}; let W = 0, H = 0, tick = 0;

  /* ---------- dark corners (ground truth ambient occlusion: how high the horizon is on each side, along a few lines) ---------- */
  const gtao = pass(Object.assign({ uTick: LIT.uTick, uReach: v(0.28), uF: v(1) }, cam), PICK_Z + `uniform float uTick; uniform float uReach; uniform float uF;
float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(0.06711056,0.00583715)))); }
void main(){
 float d=rawZ(vUv); if(d>=0.99999){ gl_FragColor=vec4(1.0); return; } vec2 px=1.0/uSize; vec3 P=eyeAt(vUv,d);
 vec3 r=eyeAt(vUv+vec2(px.x,0.0),rawZ(vUv+vec2(px.x,0.0))),l=eyeAt(vUv-vec2(px.x,0.0),rawZ(vUv-vec2(px.x,0.0))),u=eyeAt(vUv+vec2(0.0,px.y),rawZ(vUv+vec2(0.0,px.y))),b=eyeAt(vUv-vec2(0.0,px.y),rawZ(vUv-vec2(0.0,px.y)));
 vec3 dx=abs(r.z-P.z)<abs(P.z-l.z)?r-P:P-l, dy=abs(u.z-P.z)<abs(P.z-b.z)?u-P:P-b, N=normalize(cross(dx,dy)), V=normalize(-P); if(dot(N,V)<0.0) N=-N;
 float reach=uReach, R=min(reach*uF/-P.z*uSize.y*0.5,uSize.y*0.16), n0=ign(gl_FragCoord.xy+5.588238*mod(uTick,64.0)), n1=ign(gl_FragCoord.yx+vec2(37.0,17.0)+3.1*mod(uTick,64.0)); if(R<2.0){ gl_FragColor=vec4(1.0); return; }
 P+=N*0.0006*-P.z; float vis=0.0;
 for(int s=0;s<SLICES;s++){
  float a=(float(s)+n0)*3.14159265/float(SLICES); vec2 o=vec2(cos(a),sin(a)); vec3 D=vec3(o,0.0), oD=D-dot(D,V)*V, ax=normalize(cross(oD,V)), pn=N-ax*dot(N,ax); float pl=length(pn), sg=sign(dot(oD,pn)), cn=clamp(dot(pn,V)/max(pl,1e-4),0.0,1.0), n=sg*acos(cn), l0=cos(n+1.5707963), l1=cos(n-1.5707963), h0=l0, h1=l1;
  for(int i=0;i<STEPS;i++){
   float t=(float(i)+n1)/float(STEPS); t=t*t*R+1.3; vec2 q=floor(o*t+0.5)*px; vec3 A=eyeAt(vUv+q,rawZ(vUv+q))-P,B=eyeAt(vUv-q,rawZ(vUv-q))-P; float la=length(A),lb=length(B);
   h0=max(h0,mix(l0,dot(A,V)/la,clamp(2.2*(1.0-la/reach),0.0,1.0))); h1=max(h1,mix(l1,dot(B,V)/lb,clamp(2.2*(1.0-lb/reach),0.0,1.0)));
  }
  float g0=-acos(clamp(h1,-1.0,1.0)), g1=acos(clamp(h0,-1.0,1.0)); g0=n+max(g0-n,-1.5707963); g1=n+min(g1-n,1.5707963); float sn=sin(n);
  vis+=pl*0.25*((cn+2.0*g0*sn-cos(2.0*g0-n))+(cn+2.0*g1*sn-cos(2.0*g1-n)));
 }
 gl_FragColor=vec4(clamp(vis/float(SLICES),0.0,1.0));
}`, { defines: { SLICES: LITE ? 1 : 2, STEPS: LITE ? 4 : 6 } });
  const calm = pass(Object.assign({ tA: v(null), uStep: v(V2(1, 0)) }, cam), PICK_Z + `uniform sampler2D tA; uniform vec2 uStep;
void main(){ float z=eyeAt(vUv,rawZ(vUv)).z, s=0.0, w=0.0; for(int i=-3;i<=3;i++){ vec2 u=vUv+uStep*float(i)/uSize; float q=eyeAt(u,rawZ(u)).z, k=exp(-float(i*i)*0.12)*max(0.0,1.0-abs(q-z)/(0.012*-z+0.002)); s+=texture2D(tA,u).r*k; w+=k; } gl_FragColor=vec4(s/max(w,1e-4)); }`);

  /* ---------- averaging while the picture stands still ---------- */
  const blend = pass({ tA: v(null), tB: v(null), uK: v(1) }, 'uniform sampler2D tA; uniform sampler2D tB; uniform float uK; void main(){ gl_FragColor=mix(texture2D(tB,vUv),texture2D(tA,vUv),uK); }');

  /* ---------- sun in the dust: walk from the eye to what you see and ask the sun's own map at each step whether it is lit ---------- */
  const shafts = pass(Object.assign({ tSun: v(null), uSunM: v(M4()), uCam: v(M4()), uTick: LIT.uTick, uDir: v(V3(0, 1, 0)), uCol: v(new THREE.Color(1, 1, 1)) }, cam), PICK_Z + `uniform sampler2D tSun; uniform mat4 uSunM; uniform mat4 uCam; uniform float uTick; uniform vec3 uDir; uniform vec3 uCol;
float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(0.06711056,0.00583715)))); }
void main(){ vec3 e=eyeAt(vUv,min(rawZ(vUv),0.99999)); float L=min(length(e),11.0); vec3 dir=normalize(e), a=(uCam*vec4(0.0,0.0,0.0,1.0)).xyz, b=(uCam*vec4(dir*L,1.0)).xyz; float n=ign(gl_FragCoord.xy+5.588238*mod(uTick,64.0)), s=0.0;
 for(int i=0;i<STEPS;i++){ vec3 p=mix(a,b,(float(i)+n)/float(STEPS)); if(p.x<-4.35) continue; vec4 c=uSunM*vec4(p,1.0); s+=step(c.z-0.001,texture2D(tSun,c.xy).r)*(0.7+0.3*sin(p.x*2.1+p.y*3.7+sin(p.z*2.9)*1.3)); }
 float k=dot(normalize(b-a),uDir), ph=0.35+1.5*pow(max(0.0,0.5+0.5*k),6.0); gl_FragColor=vec4(uCol*s/float(STEPS)*L*ph,1.0); }`, { defines: { STEPS: LITE ? 12 : 28 } });
  const soft = pass({ tA: v(null), uStep: v(V2(1, 0)) }, 'uniform sampler2D tA; uniform vec2 uStep; void main(){ vec3 c=texture2D(tA,vUv).rgb*0.2270; c+=(texture2D(tA,vUv+uStep*1.3846).rgb+texture2D(tA,vUv-uStep*1.3846).rgb)*0.3162; c+=(texture2D(tA,vUv+uStep*3.2308).rgb+texture2D(tA,vUv-uStep*3.2308).rgb)*0.0703; gl_FragColor=vec4(c,1.0); }');

  /* ---------- the glow round bright things: halve the picture again and again, then add the halves back up ---------- */
  const down = pass({ tA: v(null), uPx: v(V2(1, 1)), uFirst: v(0) }, UNSQUASH + `uniform sampler2D tA; uniform vec2 uPx; uniform float uFirst; vec3 g(float x,float y){ vec3 c=texture2D(tA,vUv+vec2(x,y)*uPx).rgb; return uFirst>0.5?min(letOut(c),vec3(60.0)):c; }
void main(){ vec3 a=g(-1.0,-1.0),b=g(1.0,-1.0),c=g(-1.0,1.0),d=g(1.0,1.0),e=g(0.0,0.0); if(uFirst>0.5){ float wa=1.0/(1.0+a.g),wb=1.0/(1.0+b.g),wc=1.0/(1.0+c.g),wd=1.0/(1.0+d.g),we=1.0/(1.0+e.g); gl_FragColor=vec4((a*wa+b*wb+c*wc+d*wd+e*we)/(wa+wb+wc+wd+we),1.0); }
 else gl_FragColor=vec4((a+b+c+d)*0.125+e*0.125+(g(-2.0,0.0)+g(2.0,0.0)+g(0.0,-2.0)+g(0.0,2.0))*0.09375,1.0); }`);
  const up = pass({ tA: v(null), tB: v(null), uPx: v(V2(1, 1)), uK: v(0.5) }, 'uniform sampler2D tA; uniform sampler2D tB; uniform vec2 uPx; uniform float uK; vec3 g(float x,float y){ return texture2D(tA,vUv+vec2(x,y)*uPx).rgb; } void main(){ vec3 c=(g(-1.0,-1.0)+g(1.0,-1.0)+g(-1.0,1.0)+g(1.0,1.0))*0.0625+(g(-1.0,0.0)+g(1.0,0.0)+g(0.0,-1.0)+g(0.0,1.0))*0.125+g(0.0,0.0)*0.25; gl_FragColor=vec4(mix(texture2D(tB,vUv).rgb,c,uK),1.0); }');

  /* ---------- the print: a film-like curve (AgX), a warm seventies stock, dark corners and a little grain ---------- */
  const AGX = `vec3 agx(vec3 c){ const mat3 A=mat3(0.856627153315983,0.137318972929847,0.11189821299995,0.0951212405381588,0.761241990602591,0.0767994186031903,0.0482516061458583,0.101439036467562,0.811302368396859), B=mat3(1.1271005818144368,-0.1413297634984383,-0.14132976349843826,-0.11060664309660323,1.157823702216272,-0.11060664309660294,-0.016493938717834573,-0.016493938717834257,1.2519364065950405);
  const mat3 I=mat3(0.6274,0.0691,0.0164,0.3293,0.9195,0.0880,0.0433,0.0113,0.8956), O=mat3(1.6605,-0.1246,-0.0182,-0.5876,1.1329,-0.1006,-0.0728,-0.0083,1.1187);
  c=A*(I*c); c=clamp((log2(max(c,1e-10))+12.47393)/16.5,0.0,1.0); vec3 x2=c*c,x4=x2*x2; c=15.5*x4*x2-40.14*x4*c+31.96*x4-6.868*x2*c+0.4298*x2+0.1191*c-0.00232; LOOK return O*pow(max(B*c,0.0),vec3(2.2)); }
vec3 srgb(vec3 c){ c=clamp(c,0.0,1.0); return mix(c*12.92,1.055*pow(c,vec3(0.41666))-0.055,step(0.0031308,c)); }\n`;
  const LOOK_AT = 'varying vec2 vUv; varying float vExp; uniform sampler2D tTiny; uniform float uAuto; void main(){ vUv=position.xy*0.5+0.5; gl_Position=vec4(position.xy,0.0,1.0); float s=0.0,w=0.0; for(int i=0;i<7;i++) for(int j=0;j<7;j++){ vec2 u=(vec2(float(i),float(j))+0.5)/7.0; float k=exp(-dot(u-0.5,u-0.5)*5.0); s+=k*log2(max(dot(textureLod(tTiny,u,0.0).rgb,vec3(0.2126,0.7152,0.0722)),0.002)); w+=k; } vExp=mix(1.0,clamp(pow(0.42/exp2(s/w),0.62),0.7,2.9),uAuto); }';
  const print = pass({ tTiny: v(null), uAuto: v(1), tA: v(null), tGlow: v(null), tShaft: v(null), tAir: v(null), uGlow: v(0.045), uShaft: v(1), uExp: v(1.36), uCast: v(new THREE.Vector3(0.94, 1.0, 1.13)), uSize: cam.uSize, uTick: LIT.uTick }, UNSQUASH + AGX.replace('LOOK', 'c=pow(max(c,0.0),vec3(1.17,1.185,1.2))*vec3(1.05,1.03,1.0); { float l=dot(c,vec3(0.2126,0.7152,0.0722)); c=l+(c-l)*1.30; }') + `uniform sampler2D tA; uniform vec3 uCast; uniform sampler2D tGlow; uniform sampler2D tShaft; uniform sampler2D tAir; uniform float uGlow; uniform float uShaft; uniform float uExp; uniform vec2 uSize; uniform float uTick;
float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
varying float vExp;
void main(){ vec2 q=vUv-0.5; vec3 c=letOut(texture2D(tA,vUv).rgb); c=mix(c,texture2D(tGlow,vUv).rgb,uGlow)+texture2D(tShaft,vUv).rgb*uShaft+texture2D(tAir,vUv).rgb; float r=dot(q*vec2(uSize.x/uSize.y*0.8,1.0),q*vec2(uSize.x/uSize.y*0.8,1.0)); c*=uCast*uExp*vExp/(1.0+r*r*1.5+r*0.35);
 c=srgb(agx(c)); float g=h(gl_FragCoord.xy)+h(gl_FragCoord.xy+19.7)-1.0; c+=g*(0.011*(1.0-0.6*dot(c,vec3(0.33)))+0.002); gl_FragColor=vec4(c,1.0); }`, { vertexShader: LOOK_AT });
  /* the same print for a small picture on its own, keeping what is see-through */
  const small = pass({ tA: v(null), uExp: v(1.1) }, UNSQUASH + AGX.replace('LOOK', 'c=pow(max(c,0.0),vec3(1.12))*1.04; { float l=dot(c,vec3(0.2126,0.7152,0.0722)); c=l+(c-l)*1.25; }') + 'uniform sampler2D tA; uniform float uExp; void main(){ vec4 t=texture2D(tA,vUv); gl_FragColor=vec4(srgb(agx(letOut(t.rgb)*uExp)),t.a); }');
  const open_ = pass({ tA: v(null) }, UNSQUASH + 'uniform sampler2D tA; void main(){ gl_FragColor=vec4(min(letOut(texture2D(tA,vUv).rgb),vec3(50.0)),1.0); }');

  const flatZ = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, colorWrite: false }), mirrorCam = new THREE.PerspectiveCamera(), MIR = { tMirror: v(dummy2), uMirM: v(M4()), uMirOn: v(0) }, BIAS = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
  function sizes() {
    const q = renderer.getDrawingBufferSize(V2(1, 1)); if (q.x === W && q.y === H && T.main) return; W = q.x; H = q.y; for (const k in T) [].concat(T[k]).forEach(t => t.dispose());
    T.z = rt(W, H, Object.assign({ type: THREE.UnsignedByteType, format: THREE.RedFormat, depthBuffer: true }, NO)); T.z.depthTexture = new THREE.DepthTexture(W, H, THREE.UnsignedIntType); T.ao = [0, 1].map(() => rt(W, H, { type: THREE.UnsignedByteType, format: THREE.RedFormat })); T.main = rt(W, H, { depthBuffer: true, samples: LITE ? 2 : 4 });
    T.sum = [0, 1].map(() => rt(W, H, Object.assign({ type: THREE.FloatType }, NO))); T.glow = []; T.rise = []; for (let i = 0, w = W / 2, h = H / 2; i < 6; i++, w /= 2, h /= 2) { T.glow.push(rt(w, h)); T.rise.push(rt(w, h)); } const s = LITE ? 4 : 2; T.shaft = [0, 1].map(() => rt(W / s, H / s)); T.air = rt(W / (LITE ? 2 : 1), H / (LITE ? 2 : 1)); if (!LITE) T.mir = rt(W / 2, H / 2, { depthBuffer: true, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    cam.uSize.value.set(W, H); LIT.uPix.value.set(1 / W, 1 / H); cam.tZ.value = T.z.depthTexture; n = 0;
  }
  let n = 0;                                                       /* how many pictures are in the average */
  const jog = i => { const h = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; }; return [h(i, 2) - 0.5, h(i, 3) - 0.5]; };
  const O = { MIR, run, rt, pass, develop: small, T, print, shafts, gtao, still: LITE ? 8 : 24, get count() { return n; }, floor: null, hideInMirror: [], sun: null, mirrorOn: () => true, air: new THREE.Scene() }; O.air.userData.z = { tZ: v(null), uPix: v(V2(1, 1)) };
  /* draw a little scene by itself: to is an 8 bit target */
  O.photo = (sc, cm, to, view) => { if (!O.pt || O.pt.width !== to.width || O.pt.height !== to.height) { if (O.pt) O.pt.dispose(); O.pt = rt(to.width, to.height, { depthBuffer: true, samples: 4 }); } const list = view || [[sc, cm, 0, 0, to.width, to.height]], st = LIT.uStage.value; LIT.uStage.value = 0; renderer.setRenderTarget(O.pt); renderer.clear(); O.pt.scissorTest = true; list.forEach(([s, c, x, y, w, h, before, after]) => { if (before) before(); O.pt.viewport.set(x, y, w, h); O.pt.scissor.set(x, y, w, h); renderer.setRenderTarget(O.pt); renderer.render(s, c); if (after) after(); }); O.pt.scissorTest = false; O.pt.viewport.set(0, 0, to.width, to.height); O.pt.scissor.set(0, 0, to.width, to.height); LIT.uStage.value = st; small.uniforms.tA.value = O.pt.texture; run(small, to); renderer.setRenderTarget(null); };
  /* the six sides of the reflection cube */
  O.cube = (cubeRT, at, hide) => { const N = cubeRT.width, t = rt(N, N, { depthBuffer: true, samples: 4 }), c = new THREE.PerspectiveCamera(-90, 1, 0.05, 40), L = [[[1, 0, 0], [0, 1, 0]], [[-1, 0, 0], [0, 1, 0]], [[0, 1, 0], [0, 0, -1]], [[0, -1, 0], [0, 0, 1]], [[0, 0, 1], [0, 1, 0]], [[0, 0, -1], [0, 1, 0]]], was = hide.filter(o => o.visible); was.forEach(o => { o.visible = false; }); LIT.tDark.value = dummy2; MIR.uMirOn.value = 0; c.coordinateSystem = THREE.WebGLCoordinateSystem; L.forEach(([d, u], f) => { c.position.copy(at); c.up.set(...u); c.lookAt(at.x + d[0], at.y + d[1], at.z + d[2]); c.updateMatrixWorld(); renderer.setRenderTarget(t); renderer.clear(); renderer.render(scene, c); open_.uniforms.tA.value = t.texture; run(open_, cubeRT, f); }); was.forEach(o => { o.visible = true; }); t.dispose(); renderer.setRenderTarget(null); };
  /* one picture. fresh: something has moved, so start the average again */
  O.take = fresh => {
    sizes(); if (fresh) n = 0; const still = O.still, go = n < still; if (!go && !fresh) return false; const j = n ? jog(n) : [0, 0], P = camera.projectionMatrix, e8 = P.elements[8], e9 = P.elements[9]; if (n) { P.elements[8] += 2 * j[0] / W; P.elements[9] += 2 * j[1] / H; } camera.projectionMatrixInverse.copy(P).invert(); LIT.uTick.value = n; tick++;
    cam.uInv.value.copy(camera.projectionMatrixInverse); gtao.uniforms.uF.value = P.elements[5];
    /* depth */
    LIT.tDark.value = dummy2; const sm = renderer.shadowMap, need = sm.needsUpdate; sm.needsUpdate = false; scene.overrideMaterial = flatZ; renderer.setRenderTarget(T.z); renderer.clear(); renderer.render(scene, camera); scene.overrideMaterial = null; sm.needsUpdate = need;
    run(gtao, T.ao[0]); calm.uniforms.tA.value = T.ao[0].texture; calm.uniforms.uStep.value.set(1, 0); run(calm, T.ao[1]); calm.uniforms.tA.value = T.ao[1].texture; calm.uniforms.uStep.value.set(0, 1); run(calm, T.ao[0]);
    /* the floor's reflection: the same view from under the floor */
    MIR.uMirOn.value = 0; if (T.mir && O.floor && O.floor.visible && O.mirrorOn()) { const c = camera.matrixWorld.elements, M = mirrorCam.matrixWorld; M.set(-c[0], c[4], c[8], c[12], c[1], -c[5], -c[9], -c[13], -c[2], c[6], c[10], c[14], 0, 0, 0, 1); mirrorCam.matrixAutoUpdate = mirrorCam.matrixWorldAutoUpdate = false; mirrorCam.matrixWorldInverse.copy(M).invert(); mirrorCam.projectionMatrix.copy(P); mirrorCam.projectionMatrix.elements[8] *= -1; mirrorCam.projectionMatrixInverse.copy(mirrorCam.projectionMatrix).invert(); mirrorCam.layers.mask = camera.layers.mask; const hid = [O.floor, ...O.hideInMirror].filter(o => o.visible); hid.forEach(o => { o.visible = false; }); renderer.setRenderTarget(T.mir); renderer.clear(); renderer.render(scene, mirrorCam); hid.forEach(o => { o.visible = true; }); MIR.tMirror.value = T.mir.texture; MIR.uMirM.value.copy(BIAS).multiply(mirrorCam.projectionMatrix).multiply(mirrorCam.matrixWorldInverse); MIR.uMirOn.value = 1; }
    /* the picture */
    LIT.tDark.value = T.ao[0].texture; renderer.setRenderTarget(T.main); renderer.clear(); renderer.render(scene, camera); let pic = T.main;
    if (n > 0 || go) { blend.uniforms.tA.value = T.main.texture; blend.uniforms.tB.value = T.sum[0].texture; blend.uniforms.uK.value = 1 / (n + 1); run(blend, T.sum[1]); T.sum.reverse(); pic = T.sum[0]; }
    if (O.sun && O.sun.shadow.map) { shafts.uniforms.tSun.value = O.sun.shadow.map.depthTexture; shafts.uniforms.uSunM.value.copy(O.sun.shadow.matrix); shafts.uniforms.uCam.value.copy(camera.matrixWorld); if (n < 8) { run(shafts, T.shaft[0]); for (let k = 0; k < 2; k++) { soft.uniforms.tA.value = T.shaft[0].texture; soft.uniforms.uStep.value.set((1 + k) / T.shaft[0].width, 0); run(soft, T.shaft[1]); soft.uniforms.tA.value = T.shaft[1].texture; soft.uniforms.uStep.value.set(0, (1 + k) / T.shaft[0].height); run(soft, T.shaft[0]); } } }
    P.elements[8] = e8; P.elements[9] = e9; camera.projectionMatrixInverse.copy(P).invert(); n++; O.pic = pic; O.finish(); return true;
  };
  /* glow, air and print: cheap enough to do again by itself when only the dust has moved */
  O.finish = () => {
    if (!O.pic) return; let src = O.pic.texture, w = W, h = H; renderer.setRenderTarget(T.air); renderer.clear(); if (O.air.children.length) { const e = O.air.userData.z; e.tZ.value = T.z.depthTexture; e.uPix.value.set(1 / W, 1 / H).multiplyScalar(W / T.air.width); renderer.render(O.air, camera); }
    T.glow.forEach((t, i) => { down.uniforms.tA.value = src; down.uniforms.uPx.value.set(1 / w, 1 / h); down.uniforms.uFirst.value = i ? 0 : 1; run(down, t); src = t.texture; w = t.width; h = t.height; }); let low = T.glow[5]; for (let i = 4; i >= 0; i--) { up.uniforms.tA.value = low.texture; up.uniforms.tB.value = T.glow[i].texture; up.uniforms.uPx.value.set(1 / low.width, 1 / low.height); up.uniforms.uK.value = 0.62; run(up, T.rise[i]); low = T.rise[i]; }
    print.uniforms.tA.value = O.pic.texture; print.uniforms.tGlow.value = low.texture; print.uniforms.tTiny.value = T.glow[5].texture; print.uniforms.tShaft.value = T.shaft[0].texture; print.uniforms.tAir.value = T.air.texture; run(print, null);
  };
  O.again = () => { n = 0; W = 0; };
  return O;
})();
