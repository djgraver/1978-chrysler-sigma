/* Light and surfaces. Everything solid in the shed is drawn by three's own physical material with the same things added to it:
   - a stack of sixteen scanned surfaces (cast metal, brushed steel, paint, rubber, cloth, timber ...) laid on from all sides;
   - light that was worked out beforehand: a map for the room, and a grid of light probes for the car and whatever you move;
   - dark corners, close up from the picture itself (see 13_frame) and further off from the shape of the car (see 14_open);
   - reflections of the room that stay put when you walk, because they are bent to fit its walls. */
const LAYERS = 'flat steel cast paint plastic rubber cloth vinyl carpet wood concrete galv card rust block board'.split(' ');
/*            how many times each repeats in a metre, and how deep it is */
const TILE = [2.2, 5.0, 9.0, 3.6, 6.5, 8.0, 7.0, 6.5, 2.6, 1.15, 0.62, 1.7, 2.6, 2.2, 0.85, 1.0], BUMP = [0.6, 0.7, 0.85, 0.8, 0.9, 0.8, 0.9, 0.9, 1.0, 0.8, 0.7, 1.0, 0.9, 0.8, 0.9, 0.9];
const ROOM = { min: V3(-4.3, 0, -3.5), max: V3(4.4, 3.35, 3.5), eye: V3(0.6, 1.35, 0.9), probes: [12, 5, 9] };
const dummy0 = (() => { const t = new THREE.DataTexture(new Float32Array([0, 0, 0, 1]), 1, 1, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return t; })(), dummy3 = (() => { const t = new THREE.Data3DTexture(new Uint8Array([60, 60, 60, 128]), 1, 1, 1); t.needsUpdate = true; return t; })(), dummyA = (() => { const t = new THREE.DataArrayTexture(new Uint8Array([128, 128, 128, 128]), 1, 1, 1); t.needsUpdate = true; return t; })(), dummy2 = (() => { const t = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); t.needsUpdate = true; return t; })();
/* shared by every material: change a value here and it changes everywhere */
const LIT = {
  tStack: { value: dummyA }, uTile: { value: TILE }, uBump: { value: BUMP }, tGrit: GRIT,
  tProbe: { value: dummy3 }, uPN: { value: new THREE.Vector3(...ROOM.probes) }, uB0: { value: ROOM.min }, uB1: { value: ROOM.max }, uEye: { value: ROOM.eye },
  tDark: { value: dummy2 }, uPix: { value: new THREE.Vector2(1, 1) }, uTick: { value: 0 },
  tOpen: { value: dummy0 }, uSun: { value: new THREE.Vector4(0.0125 * 18, 1 / 9.6, 1 / 7.4, 0.09) },   /* how wide the sun is, the size of its map, the widest edge of a shadow */
  uStage: { value: 1 },        /* 1 in the shed, 0 for the little studio where tools and parts have their picture taken */
  uRise: { value: 0 }          /* how far up the hoist is, 0..1: the underside gets its light from further away */
};
const LOGK = 40, LOGV = Math.log2(1 + 24 * LOGK);      /* how the light map is packed: see pack() in tools/shed/pack.py */
const LIT_V = `
centroid varying vec3 vP; centroid varying vec3 vG; centroid varying vec3 vN0;
#ifdef WELD
 attribute vec4 aC; attribute vec4 aM; varying vec4 vC; varying vec4 vM;
#endif
#ifndef STILL
 attribute float aV; uniform highp sampler2D tOpen; varying vec4 vO;
#endif
#ifdef STILL
 attribute vec4 aC; attribute vec4 aM; attribute vec2 aU; attribute vec2 aL; varying vec4 vC; varying vec4 vM; varying vec2 vU; centroid varying vec2 vL;
#endif
`;
const LIT_V2 = `
 vG=position; vN0=objectNormal; vP=(modelMatrix*vec4(transformed,1.0)).xyz;
#ifdef WELD
 vC=vec4(aC.rgb*aC.rgb,aC.a*255.0); vM=aM;
#endif
#ifndef STILL
 { int id=int(aV+0.5), w=textureSize(tOpen,0).x; vO=texelFetch(tOpen,ivec2(id%w,id/w),0); }
#endif
#ifdef STILL
 vC=vec4(aC.rgb*aC.rgb,aC.a*255.0); vM=vec4(aM.rgb,aM.a*255.0); vU=aU/2048.0; vL=aL;
#endif
`;
const LIT_F = `
uniform highp sampler2DArray tStack; uniform highp sampler3D tProbe; uniform sampler2D tGrit; uniform sampler2D tDark; uniform float uTile[16]; uniform float uBump[16];
uniform vec3 uPN; uniform vec3 uB0; uniform vec3 uB1; uniform vec3 uEye; uniform vec2 uPix; uniform float uTick; uniform vec4 uSun; uniform float uStage; uniform float uRise; uniform mat3 normalMatrix;
centroid varying vec3 vP; centroid varying vec3 vG; centroid varying vec3 vN0;
#if defined(WELD) || defined(STILL)
 varying vec4 vC; varying vec4 vM;
#endif
#ifndef STILL
 varying vec4 vO;
#endif
#ifdef STILL
 varying vec2 vU; centroid varying vec2 vL;
#endif
vec4 lyS=vec4(0.0,0.0,0.0,1.0); vec3 lyD=vec3(0.0); float lyGrime=0.0, lyOpen=1.0, lyNear=1.0, lyShine=1.0;
/* one layer of the stack from three sides; lyD is how it tips the surface */
vec4 allRound(vec3 p,vec3 n,float k){
 vec3 w=abs(n); w*=w; w*=w; w/=w.x+w.y+w.z; vec3 dx=dFdx(p),dy=dFdy(p); vec4 t=vec4(0.0); lyD=vec3(0.0);
 if(w.x>0.04){ vec4 s=textureGrad(tStack,vec3(p.zy,k),dx.zy,dy.zy); t+=s*w.x; lyD+=w.x*vec3(0.0,1.0-2.0*s.y,2.0*s.x-1.0); }
 if(w.y>0.04){ vec4 s=textureGrad(tStack,vec3(p.xz,k),dx.xz,dy.xz); t+=s*w.y; lyD+=w.y*vec3(2.0*s.x-1.0,0.0,1.0-2.0*s.y); }
 if(w.z>0.04){ vec4 s=textureGrad(tStack,vec3(p.xy,k),dx.xy,dy.xy); t+=s*w.z; lyD+=w.z*vec3(2.0*s.x-1.0,1.0-2.0*s.y,0.0); }
 return t;
}
vec4 grit(vec3 p,vec3 n){ vec3 a=abs(n); vec2 u=a.y>max(a.x,a.z)?p.xz:a.x>a.z?p.zy:p.xy; vec4 s=texture2D(tGrit,u*2.0833), b=texture2D(tGrit,mat2(0.8,0.6,-0.6,0.8)*u*0.37+0.31); return vec4(mix(s.r,b.r,0.5)*1.25-0.125,s.g,s.b,1.0); }
/* the light at a place in the shed, from the eight probes round it */
vec3 probeLight(vec3 p,vec3 n){
 vec3 u=clamp((p+n*0.10-uB0)/(uB1-uB0),0.5/uPN,1.0-0.5/uPN); float d=uPN.z*3.0+6.0, z=u.z*uPN.z+1.0, s=uPN.z+2.0;
 vec4 a=textureLod(tProbe,vec3(u.xy,z/d),0.0), b=textureLod(tProbe,vec3(u.xy,(z+s)/d),0.0), c=textureLod(tProbe,vec3(u.xy,(z+2.0*s)/d),0.0);
 return max(a.rgb*0.886227+1.023328*(vec3(a.a,b.rg)*n.y+vec3(b.ba,c.r)*n.z+c.gba*n.x),a.rgb*0.08);
}
/* a reflection seen from p, turned so that it meets the wall where it should */
vec3 fitRoom(vec3 r,vec3 p){ p=clamp(p,uB0+0.02,uB1-0.02); vec3 f=max((uB1-p)/r,(uB0-p)/r); return p+r*min(min(f.x,f.y),f.z)-uEye; }
float grain(vec2 p){ return fract(52.9829189*fract(dot(p+5.588238*uTick,vec2(0.06711056,0.00583715)))); }
/* how much of the sky is open from here, seen along n: kept as the open share and the way it lies */
float openTo(vec4 o,vec3 n){ return clamp(o.w+2.0*dot(o.xyz,n),0.0,1.0); }
float nearDark(){ return uStage>0.5?texture2D(tDark,gl_FragCoord.xy*uPix).r:1.0; }
/* light that gets into a corner bounces about in there: the paler the walls, the more of it comes out */
vec3 bounced(float a,vec3 c){ return max(vec3(a),((a*(2.0404*c-0.3324)+(-4.7951*c+0.6417))*a+(2.7552*c+0.6903))*a); }
/* the sun is a disc, so the edge of a shadow gets softer the further it is from what throws it */
float softSun(sampler2D map,vec2 size,float k,float bias,float rad,vec4 c){
 c.z+=bias; if(c.x<0.0||c.x>1.0||c.y<0.0||c.y>1.0||c.z>1.0) return 1.0; float ph=grain(gl_FragCoord.xy)*6.2831853, sum=0.0, n=0.0; vec2 m=uSun.yz;
 for(int i=0;i<10;i++){ float r=sqrt((float(i)+0.5)/10.0),t=float(i)*2.3999632+ph; float d=texture2D(map,c.xy+vec2(cos(t),sin(t))*r*uSun.w*m).r; if(d<c.z){ sum+=d; n+=1.0; } }
 if(n<0.5) return 1.0; if(n>9.5&&c.z-sum/n>0.06) return 0.0; float w=clamp((c.z-sum/n)*uSun.x,0.0035,uSun.w), lit=0.0;
 for(int i=0;i<18;i++){ float r=sqrt((float(i)+0.5)/18.0),t=float(i)*2.3999632+ph; lit+=step(c.z,texture2D(map,c.xy+vec2(cos(t),sin(t))*r*w*m).r); } return lit/18.0;
}
vec3 unlog(vec3 c){ return (exp2(c*${LOGV.toFixed(6)})-1.0)/${LOGK.toFixed(1)}; }
mat3 frameOf(vec3 p,vec3 n,vec2 uv){ vec3 q0=dFdx(p),q1=dFdy(p); vec2 s0=dFdx(uv),s1=dFdy(uv); vec3 a=cross(q1,n),b=cross(n,q0),T=a*s0.x+b*s1.x,B=a*s0.y+b*s1.y; float d=max(dot(T,T),dot(B,B)),k=d==0.0?0.0:inversesqrt(d); return mat3(T*k,B*k,n); }
`;
/* what the surface is, before any light: colour, then the look of the layer, then the workshop's grime on top */
const LIT_COLOR = `
#if defined(WELD) || defined(STILL)
 diffuseColor.rgb=vC.rgb; vec4 look=vec4(vM.xyz,1.0);
#else
 vec4 look=vec4(metalness,roughness,uGrime,1.0);
#endif
#ifdef WELD
 float lay=floor(vC.a/8.0+0.01), under=vC.a-8.0*lay; look.z=vM.w; lyShine=vM.z*2.0;
 if(!gl_FrontFacing&&under>0.5&&under<3.5){ diffuseColor.rgb=under<1.5?vec3(0.62,0.57,0.49):under<2.5?vec3(0.05):vec3(0.60,0.105,0.008); if(under<1.5) lay=7.0; }
#elif defined(STILL)
 float lay=floor(vC.a+0.5);
#else
 float lay=uLayer;
#endif
 vec3 on=normalize(vN0); lyNear=nearDark();
#ifndef STILL
 lyOpen=openTo(vO,normalize(cross(dFdx(vP),dFdy(vP))));
#endif
#ifdef STILL
 { float k=uTile[int(lay)]; lyS=texture(tStack,vec3(vU*k,lay)); }
#else
 lyS=allRound(vG*uTile[int(lay)],on,lay);
#endif
#ifdef EXTRA_COLOR
 EXTRA_COLOR
#endif
 vec4 gT=grit(vG,on); diffuseColor.rgb*=mix(1.0,lyS.a*2.0,0.95); float gO=step(0.01,look.z); lyGrime=smoothstep(0.42,0.82,gT.r+(1.0-lyOpen*lyNear)*0.30)*look.z;
 diffuseColor.rgb=mix(diffuseColor.rgb,vec3(0.040,0.030,0.021)*(0.6+0.8*gT.g),lyGrime*0.9)*mix(1.0,0.90+0.20*gT.g,gO);
`;
const LIT_ROUGH = ` float roughnessFactor=clamp(look.y+(lyS.b-0.5)*0.9*(0.35+look.y)+lyGrime*0.42+(gT.b-0.5)*0.10*gO,0.045,1.0);`;
const LIT_METAL = ` float metalnessFactor=look.x*(1.0-0.8*lyGrime);`;
const LIT_NORMAL = `
#ifdef STILL
 { vec2 q=vec2(2.0*lyS.x-1.0,1.0-2.0*lyS.y)*uBump[int(lay)]; mat3 f=frameOf(-vViewPosition,normal,vU); normal=normalize(f*vec3(q,1.0)); }
#else
 { vec3 d=lyD*uBump[int(lay)]; d-=on*dot(d,on); normal=normalize(normal+normalMatrix*d*faceDirection*(gl_FrontFacing?1.0:-1.0)); }
#endif
`;
/* light that has been round the room */
const LIT_MAPS = `
#if defined(RE_IndirectDiffuse)
 lyNear=LOOKS_THROUGH?1.0:nearDark(); vec3 wn=inverseTransformDirection(geometryNormal,viewMatrix), on2=wn; float soft=lyNear;
 #ifndef STILL
  soft*=openTo(vO,wn); on2=normalize(wn+vO.xyz*4.0*(1.0-soft));
 #endif
 #ifdef ROOMLIGHT
  irradiance+=PI*ROOMLIGHT*bounced(lyNear,diffuseColor.rgb);
 #else
  if(uStage>0.5) irradiance+=probeLight(vP,on2)*bounced(soft,diffuseColor.rgb);
  #ifdef USE_ENVMAP
  else irradiance+=getIBLIrradiance(geometryNormal);
  #endif
 #endif
#endif
#if defined(USE_ENVMAP) && defined(RE_IndirectSpecular)
 { float nv=saturate(dot(geometryNormal,geometryViewDir));
  #ifndef STILL
   float away=lyNear*smoothstep(0.0,0.55,openTo(vO,inverseTransformDirection(reflect(-geometryViewDir,geometryNormal),viewMatrix))); float so=mix(away,soft,material.roughness*0.7);
  #else
   float so=saturate(pow(nv+soft,exp2(-16.0*material.roughness-1.0))-1.0+soft);
  #endif
  vec3 seen=getIBLRadiance(geometryViewDir,geometryNormal,material.roughness);
  #ifdef MIRRORED
   seen=MIRRORED;
  #endif
  radiance+=seen*uShine*lyShine*so;
  #ifdef USE_CLEARCOAT
   clearcoatRadiance+=getIBLRadiance(geometryViewDir,geometryClearcoatNormal,material.clearcoatRoughness)*so;
  #endif
 }
#endif
`;
const CHUNK = THREE.ShaderChunk, ENV_FIT = CHUNK.envmap_physical_pars_fragment.replace(/envMapRotation \* reflectVec, roughnessToMip/g, 'envMapRotation * (uStage>0.5?fitRoom(reflectVec,vP):reflectVec), roughnessToMip');
const BEGIN_SUN = CHUNK.lights_fragment_begin.replace('getShadow( directionalShadowMap[ i ]', 'softSun( directionalShadowMap[ i ]'), BEGIN_STILL = BEGIN_SUN.replace('#if ( NUM_SPOT_LIGHTS > 0 ) && defined( RE_Direct )', '#if ( NUM_SPOT_LIGHTS > 0 ) && defined( RE_Direct ) && ! defined( STILL )');
/* at the very edge of a shape the middle of a pixel can lie past it. Take the light from a spot that is really on the shape, or a dark edge sparkles */
for (const k of ['normal_pars_vertex', 'normal_pars_fragment', 'shadowmap_pars_vertex', 'shadowmap_pars_fragment']) CHUNK[k] = CHUNK[k].replace(/varying vec3 vNormal;/g, 'centroid varying vec3 vNormal;').replace(/varying vec4 vDirectionalShadowCoord/g, 'centroid varying vec4 vDirectionalShadowCoord');
if (ENV_FIT === CHUNK.envmap_physical_pars_fragment || BEGIN_SUN === CHUNK.lights_fragment_begin || BEGIN_STILL === BEGIN_SUN) console.error('The light code no longer fits this release of three.js');
/* Bright things are squeezed while they are being drawn, so that the edge of a lamp comes out smooth. 13_frame lets them out again */
const SQUASH = 0.25; CHUNK.tonemapping_fragment = ' { float m=max(gl_FragColor.r,max(gl_FragColor.g,gl_FragColor.b)); gl_FragColor.rgb/=1.0+' + SQUASH + '*max(m,0.0); }';
const UNSQUASH = 'vec3 letOut(vec3 c){ float m=max(c.r,max(c.g,c.b)); return c/max(1.0-' + SQUASH + '*m,0.004); }\n';

/* give a material all of the above. o.as: 'weld' or 'still' for the two big batches; o.layer: a name from LAYERS to lay on a
   plain coloured material; o.own: leave its colour and surface alone and only light it (the car's own paint, glass and lamps) */
/* pressed steel is never quite flat and sprayed enamel never quite smooth: both show in what it reflects (the same as COAT in ../src/car.js) */
const ENAMEL = ' { vec3 q=vP*vec3(5.1,6.3,5.7); clearcoatNormal=normalize(clearcoatNormal+0.0032*sin(q.yzx*1.7+2.0*sin(q.zxy))+0.0022*sin(vP.zxy*610.0+3.0*sin(vP.yzx*430.0))*clamp(1.0-fwidth(vP.x+vP.y+vP.z)*500.0,0.0,1.0)); }\n';
const LITS = new WeakSet();
function lit(mat, o) {
  o = o || {}; if (LITS.has(mat) || !mat.isMeshStandardMaterial) return mat; LITS.add(mat); if (mat.transparent && !mat.map) mat.premultipliedAlpha = true;
  const first = mat.onBeforeCompile, key = mat.customProgramCacheKey, full = !o.own, tag = ['lit', o.as || '', full ? 'f' : 'o', o.key || '', mat.transparent ? 't' : ''].join('|'), U = { uLayer: { value: LAYERS.indexOf(o.layer || 'flat') }, uGrime: { value: o.grime === undefined ? 0 : o.grime }, uShine: { value: mat.envMapIntensity } };
  mat.onBeforeCompile = function (sh, r) {
    first.call(mat, sh, r); Object.assign(sh.uniforms, LIT, U, o.uniforms || {});
    const D = (o.as === 'weld' ? '#define WELD\n' : o.as === 'still' ? '#define STILL\n' : '') + (o.light ? '#define ROOMLIGHT ' + o.light + '\n' : '') + (o.color ? '#define EXTRA_COLOR ' + o.color + '\n' : '') + (o.mirrored ? '#define MIRRORED ' + o.mirrored + '\n' : '') + '#define LOOKS_THROUGH ' + !!mat.transparent + '\n';
    sh.vertexShader = D + sh.vertexShader.replace('#include <common>', '#include <common>\n' + LIT_V).replace('#include <project_vertex>', LIT_V2 + '\n#include <project_vertex>');
    let f = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uLayer; uniform float uGrime; uniform float uShine;\n' + LIT_F + (o.head || '')).replace('#include <envmap_physical_pars_fragment>', ENV_FIT).replace('#include <lights_fragment_maps>', LIT_MAPS).replace('#include <lights_fragment_begin>', BEGIN_STILL);
    if (full) f = f.replace('#include <color_fragment>', '#include <color_fragment>\n' + LIT_COLOR).replace('#include <roughnessmap_fragment>', LIT_ROUGH).replace('#include <metalnessmap_fragment>', LIT_METAL).replace('#include <normal_fragment_maps>', LIT_NORMAL + '\n#include <normal_fragment_maps>');
    if (mat.isMeshPhysicalMaterial && mat.clearcoat > 0) f = f.replace('#include <clearcoat_normal_fragment_maps>', '#include <clearcoat_normal_fragment_maps>\n' + ENAMEL);
    /* a pane reflects as strongly as any other glass, however clear it is */
    if (mat.transparent && !mat.map) { f = f.replace('#include <premultiplied_alpha_fragment>', '').replace('#include <opaque_fragment>', '#include <opaque_fragment>\n gl_FragColor.rgb=(outgoingLight-totalSpecular)*diffuseColor.a+totalSpecular; gl_FragColor.a=clamp(diffuseColor.a+0.5*dot(material.specularColorBlended,vec3(0.3333)),0.0,1.0);'); }
    for (const k of ['vertexShader', 'fragmentShader']) sh[k] = (k === 'vertexShader' ? sh[k] : D + f).replace('varying vec3 vViewPosition;', 'centroid varying vec3 vViewPosition;');
  };
  mat.customProgramCacheKey = () => tag + (key ? key.call(mat) : ''); mat.needsUpdate = true; return mat;
}

/* ---------- the materials: a handful of surfaces, coloured by vertex ---------- */
const std = o => new THREE.MeshStandardMaterial(Object.assign({ vertexColors: true, side: THREE.DoubleSide }, o));
const MAT = {}, HI = {}, GHOST = new THREE.MeshBasicMaterial({ color: COL('#ffb545'), transparent: true, opacity: 0.30, depthWrite: false, side: THREE.DoubleSide });
/*         metal rough grime layer */
const SURF = {
  steel: [0.94, 0.33, 0.32, 'steel'], cast: [0.55, 0.60, 0.60, 'cast'], paint: [0.0, 0.40, 0.28, 'paint'], plastic: [0, 0.50, 0.12, 'plastic'], rubber: [0, 0.82, 0.18, 'rubber'], clean: [0, 0.60, 0, 'flat'], chrome: [1, 0.10, 0, 'flat'],
  vinyl: [0, 0.46, 0.06, 'vinyl'], cloth: [0, 0.92, 0.06, 'cloth'], carpet: [0, 0.96, 0.10, 'carpet'], wood: [0, 0.48, 0.10, 'wood'], galv: [0.85, 0.42, 0.30, 'galv'], rust: [0.25, 0.85, 0.30, 'rust'], card: [0, 0.90, 0.20, 'card']
};
for (const k in SURF) {
  const [m, r, g, layer] = SURF[k], make = hot => { const q = std({ metalness: m, roughness: r }); if (hot) { q.emissive = COL('#7a3200'); q.emissiveIntensity = 1.6; q.polygonOffset = true; q.polygonOffsetFactor = q.polygonOffsetUnits = -1; } q.userData.grime = g; q.userData.layer = layer; return lit(q, { layer, grime: g }); };
  MAT[k] = make(false); HI[k] = make(true);
}
MAT.glass = lit(std({ metalness: 0, roughness: 0.04, transparent: true, opacity: 0.30, depthWrite: false }), { own: true }); HI.glass = lit(std({ metalness: 0, roughness: 0.04, transparent: true, opacity: 0.5, depthWrite: false, emissive: COL('#7a3200') }), { own: true });
MAT.glow = HI.glow = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
/* every other solid material in the scene, made wherever it was made, gets the same light */
const lightAll = root => root.traverse(o => { if (!o.isMesh) return; o.receiveShadow = true; [].concat(o.material).forEach(m => lit(m, { own: true })); });

/* ---------- fetching: pictures and shapes ---------- */
const grab = f => new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => no(new Error('Could not fetch art/' + f)); im.src = 'art/' + f; });
const ART = { stack: LAYERS.map(n => [grab('surf/' + n + '_n.jpg'), grab('surf/' + n + '_l.jpg')]), walls: grab('light_walls.jpg'), down: grab('light_floor_down.jpg'), up: grab('light_floor_up.jpg'), floor: grab('floor.jpg'), worn: grab('floor_worn.jpg'), view: grab('view.jpg') };
for (const k in ART) [].concat(ART[k]).flat().forEach(p => p.catch(() => { }));
const picture = (im, o) => { const t = new THREE.Texture(im); Object.assign(t, { anisotropy: 8, flipY: false }, o || {}); t.needsUpdate = true; return t; };
/* numbers packed with gzip and written as letters */
const unpack = async s => { const b = atob(s), a = new Uint8Array(b.length); for (let i = 0; i < a.length; i++) a[i] = b.charCodeAt(i); return new Response(new Blob([a]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(); };
/* tilt in red and green, dullness in blue, how light it is in the fourth: sixteen of them, one behind the other */
async function buildStack() {
  const N = LITE ? 512 : 1024, D = new Uint8Array(N * N * 4 * LAYERS.length), c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d', { willReadFrequently: true }), read = im => { g.drawImage(im, 0, 0, N, N); return g.getImageData(0, 0, N, N).data; };
  for (let k = 0; k < LAYERS.length; k++) { const [n, l] = await Promise.all(ART.stack[k]), a = read(n), b = read(l), o = k * N * N * 4; for (let i = 0; i < a.length; i += 4) { D[o + i] = a[i]; D[o + i + 1] = a[i + 1]; D[o + i + 2] = a[i + 2]; D[o + i + 3] = b[i]; } await new Promise(r => setTimeout(r, 0)); }
  const t = new THREE.DataArrayTexture(D, N, N, LAYERS.length); t.format = THREE.RGBAFormat; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = LITE ? 2 : 8; t.needsUpdate = true; LIT.tStack.value = t;
}
/* twelve half-size numbers for each probe: three slabs of four, each slab with its first and last slice doubled */
async function buildProbes() {
  const P = new Uint16Array(await unpack(SHED_DATA.probes)), [X, Y, Z] = ROOM.probes, D = new Uint16Array(X * Y * (Z + 2) * 3 * 4);
  for (let s = 0; s < 3; s++) for (let k = 0; k < Z + 2; k++) for (let j = 0; j < Y; j++) for (let i = 0; i < X; i++) { const from = ((clamp(k - 1, 0, Z - 1) * Y + j) * X + i) * 12 + s * 4, o = (((s * (Z + 2) + k) * Y + j) * X + i) * 4; for (let n = 0; n < 4; n++) D[o + n] = P[from + n]; }
  const t = new THREE.Data3DTexture(D, X, Y, (Z + 2) * 3); t.format = THREE.RGBAFormat; t.type = THREE.HalfFloatType; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; LIT.tProbe.value = t;
}
