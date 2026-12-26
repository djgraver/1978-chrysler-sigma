// robot(part,of,mode): drives the real car along every lane of every road ('road') or through every turn ('turn')
window.robot=function(part,of,mode,only){
 const S=__sim,n=S.net(),c=S.car,K=S.keys,out={runs:0,km:0,bad:[],secs:0};S.lock.on=false;c.engineOn=true;S.setTraffic(0);S.others.forEach(o=>{o.i=-1});
 const inc=window.__inc||(window.__inc=(()=>{const I={};for(let e=0;e<n.NE;e++){(I[n.EA[e]]=I[n.EA[e]]||[]).push([e,0]);(I[n.EB[e]]=I[n.EB[e]]||[]).push([e,1])}return I})());
 const Len=e=>n.PL[n.ES[e+1]-1];
 function H(e,s){let a=n.ES[e],b=n.ES[e+1]-1;while(b-a>1){const m=(a+b)>>1;if(n.PL[m]<=s)a=m;else b=m}const t=(s-n.PL[a])/((n.PL[a+1]-n.PL[a])||1);return n.PH[a]+(n.PH[a+1]-n.PH[a])*Math.min(1,Math.max(0,t))}
 function lane(e,dir,s0,s1,P,ln){const L=Len(e),N=Math.max(1,Math.ceil((s1-s0)/2));for(let k=0;k<=N;k++){const u=s0+(s1-s0)*k/N,s=dir>0?u:L-u,q=S.pointOn(e,s,S.lanePos(e,s,dir,ln||0));P.push([q[0],q[1],H(e,s)])}}
 function next(e,dir){const v=dir>0?n.EB[e]:n.EA[e];const a=dir>0?n.ES[e+1]-1:n.ES[e],b=a-dir*Math.min(3,n.ES[e+1]-1-n.ES[e]);const dx=n.PX[a]-n.PX[b],dz=n.PZ[a]-n.PZ[b],l=Math.hypot(dx,dz);let best=.5,bk=null;for(const [g,end] of inc[v]){if(g===e||(end&&n.EF[g]&1))continue;const j=end?n.ES[g+1]-1:n.ES[g],j2=j+(end?-1:1)*Math.min(3,n.ES[g+1]-1-n.ES[g]);const ux=n.PX[j2]-n.PX[j],uz=n.PZ[j2]-n.PZ[j],m=Math.hypot(ux,uz);const cs=(dx*ux+dz*uz)/l/m;if(cs>best){best=cs;bk=[g,end?-1:1]}}return bk}
 function drive(P,tag,vmax){
  // thin duplicates, curvature speed
  const Q=[P[0]];for(const p of P)if(Math.hypot(p[0]-Q[Q.length-1][0],p[1]-Q[Q.length-1][1])>.7)Q.push(p);if(Q.length<4)return;P=Q;const m=P.length,V=new Float64Array(m).fill(vmax);
  for(let i=2;i<m-2;i++){const a=P[i-2],b=P[i],d=P[i+2],A=Math.hypot(b[0]-a[0],b[1]-a[1]),B=Math.hypot(d[0]-b[0],d[1]-b[1]),C=Math.hypot(d[0]-a[0],d[1]-a[1]),ar=Math.abs((b[0]-a[0])*(d[1]-a[1])-(b[1]-a[1])*(d[0]-a[0]))/2,k=4*ar/(A*B*C||1);V[i]=Math.min(vmax,Math.max(2.6,Math.sqrt(3.0/Math.max(k,1e-4))))}
  for(let i=m-2;i>=0;i--)V[i]=Math.min(V[i],Math.sqrt(V[i+1]**2+2*3.2*Math.hypot(P[i+1][0]-P[i][0],P[i+1][1]-P[i][1])));V[0]=V[1]=Math.min(V[0],V[2]);
  c.x=P[0][0];c.z=P[0][1];c.h=Math.atan2(-(P[1][1]-P[0][1]),P[1][0]-P[0][0]);c.vx=V[0];c.vy=0;c.r=0;c.sIn=0;c.steer=0;c.gear=V[0]>14?3:V[0]>7?2:1;c.shiftT=0;c._next=0;c.rpm=1500;c.ax=c.ay=0;c.thr=.4;c.brk=0;
  let y=S.groundAt(c.x,c.z,P[0][2]);const h0=c.yb-c.y;c.y=y;c.yb=y+.52;c.vyb=0;c.pitch=Math.atan2(P[3][2]-P[0][2],Math.hypot(P[3][0]-P[0][0],P[3][1]-P[0][1]));c.roll=0;c.vpitch=c.vroll=0;c.impact=0;
  for(let q=0;q<4;q++){const w=S.cornerWorld(q);c.gnd[q]=S.groundAt(w[0],w[1],y);c.comp[q]=0;c.F[q]=2800;c.gndV[q]=0}c.vyb=c.vx*c.pitch;
  let I0=0,idx=0,t=0,off=0,air=0,stuck=0,hit=0,hitAt=null,maxA=0,maxAt=null,px=c.x,pz=c.z,pv=c.vyb,dist=0,need=0,wrong=0,wAt=null,wide=0,wiAt=null;for(let i=1;i<m;i++)need+=Math.hypot(P[i][0]-P[i-1][0],P[i][1]-P[i-1][1]);const dt=1/30,lim=10+need/2.2;let why=null;
  while(t<lim){
   while(idx<m-1&&((P[idx+1][0]-c.x)**2+(P[idx+1][1]-c.z)**2<(P[idx][0]-c.x)**2+(P[idx][1]-c.z)**2))idx++;
   if(idx>=m-2)break;
   const la=2.8+Math.abs(c.vx)*.42;let j=idx;while(j<m-1&&Math.hypot(P[j][0]-c.x,P[j][1]-c.z)<la)j++;
   const ang=Math.atan2(-(P[j][1]-c.z),P[j][0]-c.x),da=Math.atan2(Math.sin(ang-c.h),Math.cos(ang-c.h));
   const p0=P[Math.max(0,idx-1)],p1=P[Math.min(m-1,idx+1)],tx=p1[0]-p0[0],tz=p1[1]-p0[1],tl=Math.hypot(tx,tz)||1,side=((c.x-P[idx][0])*tz-(c.z-P[idx][1])*tx)/tl; /* above 0: left of the line */
   I0=Math.max(-.25,Math.min(.25,I0-side*dt*.10));
   const want=Math.max(-1,Math.min(1,(2*2.515*Math.sin(da)/Math.max(la,3)*1.12+I0*.12)*(1+Math.pow(Math.abs(c.vx)/7,1.6))/.6)),vt=Math.min(V[Math.min(m-1,idx+1)],Math.abs(side)>1.2?5:99); /* off its line: a driver slows down */
   K.ArrowLeft=want>c.sIn+.03;K.ArrowRight=want<c.sIn-.03;if(Math.abs(want-c.sIn)<.03)c.sIn=want;K.ArrowUp=c.vx<vt;K.ArrowDown=c.vx>vt+.8&&c.vx>1;
   S.stepCar(dt);t+=dt;const st=Math.hypot(c.x-px,c.z-pz);dist+=st;if(st>4){why='teleport';hitAt=[px,pz];break}px=c.x;pz=c.z;
   if(c.impact>.8&&c.impact>hit){hit=c.impact;hitAt=[c.x,c.z]}
   if(!c.onRoad)off+=dt;if(c.airborne)air+=dt;
   if(t>.5){const A=Math.abs(c.vyb-pv)/dt;if(A>maxA){maxA=A;maxAt=[c.x,c.z]}}pv=c.vyb;
   const dy=Math.abs(c.y-P[idx][2]);if(dy>wrong){wrong=dy;wAt=[c.x,c.z]}
   const dl=Math.hypot(P[idx][0]-c.x,P[idx][1]-c.z);if(dl>wide){wide=dl;wiAt=[c.x,c.z]}
   if(Math.abs(c.vx)<.3){stuck+=dt;if(stuck>3){why='stuck';hitAt=[c.x,c.z];break}}else stuck=0;
  }
  if(!why&&t>=lim)why='slow',hitAt=[c.x,c.z];
  K.ArrowLeft=K.ArrowRight=K.ArrowUp=K.ArrowDown=false;out.runs++;out.km+=dist/1000;out.secs+=t;
  const R=(a)=>a&&a.map(v=>Math.round(v));
  if(why)out.bad.push([why,tag,R(hitAt),+c.vx.toFixed(1)]);
  else if(hit>1)out.bad.push(['hit',tag,R(hitAt),+hit.toFixed(1)]);
  else if(wrong>1.6)out.bad.push(['fall',tag,R(wAt),+wrong.toFixed(1)]);
  else if(air>.25)out.bad.push(['air',tag,R(maxAt),+air.toFixed(2)]);
  else if(maxA>9)out.bad.push(['jolt',tag,R(maxAt),+maxA.toFixed(1)]);
  else if(wide>3.4)out.bad.push(['wide',tag,R(wiAt),+wide.toFixed(1)]);
  if(!why&&off>.4)out.bad.push(['off',tag,R(wiAt),+off.toFixed(1)]);
 }
 const E=only||null;let k=0;const EIN=S.js().EIN;
 const wayOn=(P,W)=>{W.P.forEach(p=>P.push([p[0],p[1],p[2]]));lane(W.b,W.db,W.rb,Math.min(Len(W.b)-1,W.rb+24),P,W.lb)};
 if(mode==='road'){for(let e=0;e<n.NE;e++){if(E&&!E.includes(e))continue;if(!E&&(e*7919)%of!==part)continue;
   for(const dir of [1,-1]){if(dir<0&&n.EF[e]&1)continue;const L=Len(e);if(L<4)continue;const nl=(dir>0?n.ELF[e]:n.ELB[e])||1;
    for(let ln=0;ln<nl;ln++){const P=[];let W=null;if(!EIN[e]){const key=e*2+(dir>0?1:0),R=S.waysFrom(key).filter(o=>o.cos>-.3).sort((a,b)=>b.cos-a.cos);if(R.length)W=S.wayThrough(key,R[0],ln)}
     lane(e,dir,0,W?L-W.ra:L,P,ln);if(W)wayOn(P,W);if(P.length>3)drive(P,[e,dir,ln],Math.min(24,n.ESP[e]/3.6))}}}}
 else{for(let e=0;e<n.NE;e++){if(EIN[e])continue;if(E?!E.includes(e):(e*7919)%of!==part)continue;for(const dir of [1,-1]){if(dir<0&&n.EF[e]&1)continue;const key=e*2+(dir>0?1:0),R=S.waysFrom(key),nl=(dir>0?n.ELF[e]:n.ELB[e])||1;if(R.length<2)continue;
   for(const o of R)for(const ln of nl>1?[0,nl-1]:[0]){if(o.cos<-.8)continue;if(nl>1&&(o.turn<0&&ln||o.turn>0&&!ln))continue;const W=S.wayThrough(key,o,ln),L=Len(e),P=[];if(L-W.ra>2)lane(e,dir,Math.max(0,L-W.ra-22),L-W.ra,P,ln);wayOn(P,W);if(P.length>4)drive(P,[e,dir,ln,o.out>>1,W.vmax|0],11)}}}}
 return out};
