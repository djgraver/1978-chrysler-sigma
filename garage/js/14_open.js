/* How open every corner of the car is to the light of the shed. The sky of a point in an engine bay is a slot between the wing
   and the rocker cover; under the car it is a strip along each side. To find it, the car is looked at from some hundred directions,
   spread evenly all round, and every corner of every shape in it asks each time whether it can be seen from there. The answers are added up
   as the open share of the sky and the way it lies (see openTo in 11_light). It is done afresh, a few directions at a time, whenever a
   part comes off, a lid opens or the hoist moves, so a hole lets the light in. */
const GAPS = (() => {
  const W = 2048, N = LITE ? 32 : 112, RES = LITE ? 512 : 1280, R = 2.75, C = V3(0, 0.62, 0), sc = new THREE.Scene(), pts = new THREE.Scene(), cm = new THREE.OrthographicCamera(-R, R, R, -R, 0.1, 2 * R + 0.4), v = x => ({ value: x }), O = { n: 1, on: false, k: -1, want: false, fade: 0 };
  sc.matrixWorldAutoUpdate = pts.matrixWorldAutoUpdate = false; let deep, sum, now, mix_, H = 1;
  const DIRS = Array.from({ length: N }, (_, i) => { const y = 1 - 2 * (i + 0.5) / N, r = Math.sqrt(1 - y * y), a = i * 2.3999632; return V3(Math.cos(a) * r, y, Math.sin(a) * r); }), ORDER_ = DIRS.map((_, i) => (i * (LITE ? 13 : 45)) % N);
  const solid = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, colorWrite: false });
  const ask = new THREE.ShaderMaterial({
    uniforms: { tD: v(null), uM: v(new THREE.Matrix4()), uDir: v(V3(0, 1, 0)), uW: v(new THREE.Vector2(W, 1)), uLift: v(0), uN: v(1 / N) }, depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor,
    vertexShader: 'attribute float aV; uniform vec2 uW; uniform vec3 uDir; uniform mat4 uM; varying vec3 vC; varying vec3 vW; void main(){ vec3 n=normalize(mat3(modelMatrix)*normal), p=(modelMatrix*vec4(position,1.0)).xyz; float s=dot(n,uDir); p+=n*(s>0.0?0.007:-0.007)+uDir*0.004; vW=p; vC=(uM*vec4(p,1.0)).xyz; gl_Position=vec4((vec2(mod(aV,uW.x),floor(aV/uW.x))+0.5)/uW*2.0-1.0,0.0,1.0); gl_PointSize=1.0; }',
    fragmentShader: `uniform sampler2D tD; uniform vec3 uDir; uniform float uLift; uniform float uN; varying vec3 vC; varying vec3 vW;
float at(vec2 i){ return step(vC.z-0.0004,texelFetch(tD,ivec2(i),0).r); }
void main(){ vec2 s=vec2(textureSize(tD,0)), q=vC.xy*s-0.5, i=floor(q), f=q-i; float o=mix(mix(at(i),at(i+vec2(1.0,0.0)),f.x),mix(at(i+vec2(0.0,1.0)),at(i+vec2(1.0,1.0)),f.x),f.y);
 /* looking down: the floor under the car is itself in the dark */
 if(uDir.y<-0.02){ vec3 h=vW-uDir*(vW.y/uDir.y); vec2 e=max(abs(h.xz)-vec2(1.95,0.72),0.0); o*=mix(mix(0.10,0.80,smoothstep(0.1,1.5,uLift)),1.0,smoothstep(0.0,0.7,length(e))); }
 gl_FragColor=vec4(uDir*o,o)*uN; }`
  });
  const merge = FRAME.pass({ tA: v(null), tB: v(null), uK: v(1) }, 'uniform sampler2D tA; uniform sampler2D tB; uniform float uK; void main(){ ivec2 i=ivec2(gl_FragCoord.xy); gl_FragColor=i.x+i.y==0?vec4(0.0,0.0,0.0,1.0):mix(texelFetch(tB,i,0),texelFetch(tA,i,0),uK); }');
  const kinds = { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false };
  /* give every corner of a shape its own place in the picture; place 0 is for things that stand in the open */
  O.number = g => { const n = g.attributes.position.count, a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = O.n + i; O.n += n; g.setAttribute('aV', new THREE.BufferAttribute(a, 1)); return g; };
  /* from now on ask for these: [mesh] */
  O.follow = list => { O.list = list.map(m => { const p = new THREE.Points(new THREE.BufferGeometry(), ask); ['position', 'normal', 'aV'].forEach(k => p.geometry.setAttribute(k, m.geometry.attributes[k])); p.frustumCulled = false; p.matrixAutoUpdate = false; p.matrixWorld = m.matrixWorld; pts.children.push(p); return p; }); sc.children = [lift]; sc.overrideMaterial = solid; O.make(); };
  O.make = () => { H = Math.ceil(O.n / W); ask.uniforms.uW.value.set(W, H); [deep, sum, now, mix_].forEach(t => t && t.dispose()); deep = new THREE.WebGLRenderTarget(RES, RES, { type: THREE.UnsignedByteType, format: THREE.RedFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); deep.depthTexture = new THREE.DepthTexture(RES, RES, THREE.UnsignedIntType); [sum, now, mix_] = [0, 1, 2].map(() => new THREE.WebGLRenderTarget(W, H, kinds)); O.on = true; O.k = -1; O.fade = 0; O.first = true; };
  O.want = false; O.ask = () => { O.want = true; };
  const B = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1), look = k => {
    const d = DIRS[ORDER_[k]], c = V3(C.x, C.y + LIFT.h, C.z); cm.position.copy(c).addScaledVector(d, R + 0.2); cm.up.set(Math.abs(d.y) > 0.9 ? 1 : 0, Math.abs(d.y) > 0.9 ? 0 : 1, 0); cm.lookAt(c); cm.updateMatrixWorld(); cm.matrixWorldInverse.copy(cm.matrixWorld).invert();
    renderer.setRenderTarget(deep); renderer.clear(); renderer.render(sc, cm); const u = ask.uniforms; u.tD.value = deep.depthTexture; u.uM.value.copy(B).multiply(cm.projectionMatrix).multiply(cm.matrixWorldInverse); u.uDir.value.copy(d); u.uLift.value = LIFT.h;
    const ac = renderer.autoClear; renderer.setRenderTarget(sum); renderer.autoClear = false; if (k === 0) { renderer.setClearColor(0, 0); renderer.clear(); } renderer.render(pts, cm); renderer.autoClear = ac;
  };
  /* some more of it. True while the light is still changing */
  O.step = many => {
    if (!O.on) return false; if (O.k < 0 && O.want && O.fade <= 0) { O.want = false; O.k = 0; } if (O.k < 0 && O.fade <= 0) return false; const need = renderer.shadowMap.needsUpdate; renderer.shadowMap.needsUpdate = false;
    if (O.k >= 0) { for (let i = 0; i < many && O.k < N; i++) look(O.k++); if (O.k >= N) { O.k = -1; O.fade = 1; } else if (!O.first) { renderer.setRenderTarget(null); renderer.shadowMap.needsUpdate = need; return false; } }
    if (O.fade > 0) { const k = O.first ? 1 : O.fade > 0.15 ? 0.3 : 1; merge.uniforms.tA.value = sum.texture; merge.uniforms.tB.value = now.texture; merge.uniforms.uK.value = k; FRAME.run(merge, mix_); [now, mix_] = [mix_, now]; O.fade = k === 1 ? 0 : O.fade * 0.72; if (O.first && O.fade === 0) O.first = false; }
    LIT.tOpen.value = now.texture; renderer.setRenderTarget(null); renderer.shadowMap.needsUpdate = need; return true;
  };
  O.all = () => { O.want = true; for (let i = 0; i < N + 30 && (O.want || O.k >= 0 || O.fade > 0); i++) O.step(8); };
  O.again = () => { if (!O.on) return; O.make(); O.all(); };
  return O;
})();
