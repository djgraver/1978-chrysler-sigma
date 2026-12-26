// steps(part,of): road surface that jumps, across or along
window.steps=function(part,of){const S=__sim,n=S.net(),out=[];let km=0;const v=[];
 for(let e=0;e<n.NE;e++){if((e*7919)%of!==part)continue;const L=n.PL[n.ES[e+1]-1];let prev=null,worst=0,at=null,wl=0,al=null,cnt=0,cl=0;km+=L/1000;
  for(let s=0;s<=L;s+=2){let i=n.ES[e],b=n.ES[e+1]-1;while(b-i>1){const m=(i+b)>>1;if(n.PL[m]<=s)i=m;else b=m}const hw=S.hwAt(e,s),q=S.pointOn(e,s,0),dk=n.PB[i],ph=n.PH[i]+(n.PH[i+1]-n.PH[i])*Math.min(1,(s-n.PL[i])/((n.PL[i+1]-n.PL[i])||1)),m=Math.ceil((hw+2)/.6),row=[];
   for(let k=-m;k<=m;k++){const o=k*.6,x=q[0]+q[2]*o,z=q[1]+q[3]*o,road=dk?Math.abs(o)<hw-.1:S.codeAt(x,z)===0;if(!road){row.push(null);continue}const F=S.field(x,z,dk),h=F.h;row.push(h);if(k>-m&&row[row.length-2]!=null){const d=Math.abs(h-row[row.length-2]);if(d>.12)cnt++;if(d>worst){worst=d;at=[Math.round(x),Math.round(z),k]}}}
   if(prev&&prev.length===row.length)for(let k=0;k<row.length;k++)if(row[k]!=null&&prev[k]!=null){const d=Math.abs((row[k]-prev[k])-(ph-prev.ph));if(d>.25)cl++;if(d>wl){wl=d;al=[Math.round(q[0]),Math.round(q[1]),k-m]}}
   row.ph=ph;prev=row}
  if(worst>.12)out.push(['across',+worst.toFixed(2),e,at,cnt]);if(wl>.25)out.push(['along',+wl.toFixed(2),e,al,cl])}
 return {km,out}};
