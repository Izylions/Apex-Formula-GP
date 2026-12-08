/* Apex GP 3D · world.js — TX/mkTX textures, Track geometry, materials, mkCar, Parts */
const TX={};
let ANISO=8;
function mkt(w,h,fn){const c=document.createElement('canvas');c.width=w;c.height=h;fn(c.getContext('2d'),w,h);const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=ANISO;return t}
function mkt2(w,h,k,fn){return mkt(w*k,h*k,x=>{x.scale(k,k);fn(x,w,h)})}
// Fast procedural Sobel height-to-normal generator for crisp PBR asphalt, carbon-weave & concrete micro-relief
function mkNormal(srcTex,strength,size){
 try{
  const S=size||256,c=document.createElement('canvas');c.width=c.height=S;const x=c.getContext('2d');
  x.drawImage(srcTex.image,0,0,S,S);
  const src=x.getImageData(0,0,S,S).data,out=x.createImageData(S,S),dst=out.data,st=strength||2.0;
  const lum=(px,py)=>{const ix=((py+S)%S)*S+((px+S)%S),o=ix*4;return(src[o]*.3+src[o+1]*.59+src[o+2]*.11)/255};
  for(let y=0;y<S;y++)for(let X=0;X<S;X++){
   const tl=lum(X-1,y-1),tc=lum(X,y-1),tr=lum(X+1,y-1),ml=lum(X-1,y),mr=lum(X+1,y),bl=lum(X-1,y+1),bc=lum(X,y+1),br=lum(X+1,y+1);
   const dx=(tr+2*mr+br-tl-2*ml-bl)*st,dy=(bl+2*bc+br-tl-2*tc-tr)*st,dz=1,inv=1/Math.hypot(dx,dy,dz);
   const o=(y*S+X)*4;
   dst[o]=((dx*inv)*.5+.5)*255;dst[o+1]=((dy*inv)*.5+.5)*255;dst[o+2]=((dz*inv)*.5+.5)*255;dst[o+3]=255;
  }
  x.putImageData(out,0,0);
  const nt=new THREE.CanvasTexture(c);nt.wrapS=nt.wrapT=THREE.RepeatWrapping;nt.anisotropy=ANISO;
  if(srcTex.repeat)nt.repeat.copy(srcTex.repeat);
  return nt;
 }catch(e){return null}
}
function mkTX(){if(TX.a)return;
 const wrap=(w,h,x0,y0,pad,fn)=>{const xs=x0<pad?[0,w]:x0>w-pad?[0,-w]:[0],ys=y0<pad?[0,h]:y0>h-pad?[0,-h]:[0];for(const ox of xs)for(const oy of ys)fn(x0+ox,y0+oy)};
 TX.a=mkt(1024,1024,(x,w,h)=>{x.fillStyle='#333840';x.fillRect(0,0,w,h);
  for(let i=0;i<60;i++){const px=Math.random()*w,py=Math.random()*h,r=24+Math.random()*24,lt=Math.random()<.5,al=.018+Math.random()*.012;
   wrap(w,h,px,py,r+2,(ox,oy)=>{const g=x.createRadialGradient(ox,oy,0,ox,oy,r);g.addColorStop(0,lt?`rgba(186,198,214,${al})`:`rgba(12,14,18,${al})`);g.addColorStop(1,'rgba(0,0,0,0)');x.fillStyle=g;x.beginPath();x.arc(ox,oy,r,0,TAU);x.fill()})}
  for(let i=0;i<160000;i++){const v=36+Math.random()*43|0,px=Math.random()*w,py=Math.random()*h,sw=1+Math.random(),sh=1+Math.random();x.fillStyle=`rgb(${v},${v+2},${v+5})`;
   wrap(w,h,px,py,3,(ox,oy)=>x.fillRect(ox,oy,sw,sh))}});
 TX.r=mkt(512,512,(x,w,h)=>{x.fillStyle='#c8c8c8';x.fillRect(0,0,w,h);
  for(let i=0;i<140;i++){const v=180+Math.random()*43|0,px=Math.random()*w,py=Math.random()*h,r=8+Math.random()*14;
   wrap(w,h,px,py,r+2,(ox,oy)=>{const g=x.createRadialGradient(ox,oy,0,ox,oy,r);g.addColorStop(0,`rgba(${v},${v},${v},.12)`);g.addColorStop(1,`rgba(${v},${v},${v},0)`);x.fillStyle=g;x.beginPath();x.arc(ox,oy,r,0,TAU);x.fill()})}
  for(let i=0;i<18000;i++){const v=175+Math.random()*51|0,px=Math.random()*w,py=Math.random()*h,sw=1+Math.random(),sh=1+Math.random();x.fillStyle=`rgb(${v},${v},${v})`;
   wrap(w,h,px,py,3,(ox,oy)=>x.fillRect(ox,oy,sw,sh))}});
 // Diagonal twill carbon fiber weave for F1 floor, wings & diffuser
 TX.cf=mkt(64,64,(x,w,h)=>{x.fillStyle='#14161b';x.fillRect(0,0,w,h);for(let y=0;y<h;y+=4)for(let X=0;X<w;X+=4){x.fillStyle=((X+y)&4)?'#232730':'#0f1115';x.fillRect(X,y,3,3)}});TX.cf.repeat.set(6,6);
 // Natural mowed turf grass texture (replaces flat plastic green)
 TX.g=mkt(512,512,(x,w,h)=>{x.fillStyle='#d4ddd0';x.fillRect(0,0,w,h);for(let s=0;s<8;s++){x.fillStyle=s%2?'rgba(0,0,0,.055)':'rgba(255,255,255,.04)';x.fillRect(0,s*64,w,64)}for(let i=0;i<42000;i++){const v=170+Math.random()*75|0;x.fillStyle=`rgb(${v-12},${v},${v-16})`;x.fillRect(Math.random()*w,Math.random()*h,1.5,3)}for(let i=0;i<140;i++){x.fillStyle=`rgba(${Math.random()<.5?'30,50,20':'210,225,180'},.06)`;x.beginPath();x.arc(Math.random()*w,Math.random()*h,10+Math.random()*32,0,TAU);x.fill()}});
 // Grainy pebble gravel trap texture
 TX.gr=mkt(256,256,(x,w,h)=>{x.fillStyle='#d6caa8';x.fillRect(0,0,w,h);for(let i=0;i<16000;i++){const v=145+Math.random()*95|0;x.fillStyle=`rgb(${v},${v-8},${v-22})`;x.fillRect(Math.random()*w,Math.random()*h,2,2)}});
 // Modern motorsport reflective glass & aluminum louver building facade
 TX.b=mkt(256,256,(x,w,h)=>{x.fillStyle='#dce2ea';x.fillRect(0,0,w,h);for(let r=0;r<4;r++){const y=10+r*62;const g=x.createLinearGradient(0,y,0,y+40);g.addColorStop(0,'#1a3552');g.addColorStop(.5,'#2e587e');g.addColorStop(1,'#0d1e30');x.fillStyle=g;x.fillRect(8,y,w-16,40);x.fillStyle='rgba(255,255,255,.16)';x.fillRect(10,y+4,w-20,6);x.fillStyle='#6c7684';for(let c=0;c<6;c++)x.fillRect(8+c*40,y,3,40)}});
 // Detailed daylight European/urban apartment & tower facade with balconies and recessed windows
 TX.city=mkt(256,256,(x,w,h)=>{x.fillStyle='#e8e2d6';x.fillRect(0,0,w,h);for(let r=0;r<8;r++){const y=4+r*32;x.fillStyle='rgba(0,0,0,.08)';x.fillRect(0,y+26,w,4);for(let c=0;c<6;c++){const X=8+c*41;const g=x.createLinearGradient(0,y,0,y+20);g.addColorStop(0,'#27425d');g.addColorStop(1,'#142538');x.fillStyle=g;x.fillRect(X,y+2,26,20);x.fillStyle='rgba(255,255,255,.22)';x.fillRect(X+2,y+4,22,4);x.fillStyle='#c4bcb0';x.fillRect(X-3,y+21,32,4)}}});
 // Organic mountain slope rock & tropical forest texture
 TX.mt=mkt(256,256,(x,w,h)=>{const g=x.createLinearGradient(0,0,0,h);g.addColorStop(0,'#d4dcd8');g.addColorStop(.28,'#9ea9a2');g.addColorStop(.62,'#6f8772');g.addColorStop(1,'#4d6852');x.fillStyle=g;x.fillRect(0,0,w,h);for(let i=0;i<4200;i++){const v=100+Math.random()*100|0;x.fillStyle=`rgba(${v},${v+10},${v},.20)`;x.fillRect(Math.random()*w,Math.random()*h,3,6)}});
 TX.n=mkt(512,512,(x,w,h)=>{x.fillStyle='#d8d8d8';x.fillRect(0,0,w,h);for(let i=0;i<30000;i++){const v=165+Math.random()*90|0;x.fillStyle=`rgb(${v},${v},${v})`;x.fillRect(Math.random()*w,Math.random()*h,1.5+Math.random()*1.5,1.5+Math.random()*1.5)}});
 TX.w=mkt2(256,64,4,(x,w,h)=>{x.fillStyle='#d6d8dc';x.fillRect(0,0,w,h);x.fillStyle='rgba(0,0,0,.18)';for(let i=1;i<4;i++)x.fillRect(i*64-1,0,2,h);x.fillRect(0,h-6,w,6);for(let i=0;i<500;i++){x.fillStyle=`rgba(0,0,0,${Math.random()*.08})`;x.fillRect(Math.random()*w,Math.random()*h,3,3)}});
 TX.sp=mkt2(SP.length*300,64,2,(x,w,h)=>{x.textAlign='center';x.textBaseline='middle';SP.forEach((b,i)=>{const pw=300;x.fillStyle=b[1];x.fillRect(i*pw,0,pw,h);x.fillStyle='rgba(255,255,255,.12)';x.fillRect(i*pw,0,pw,h*.1);let fs=34;do{x.font='bold '+fs+'px Arial';fs--}while(fs>12&&x.measureText(b[0]).width>pw-36);x.fillStyle=b[2];x.fillText(b[0],i*pw+pw/2,h/2+1);x.fillStyle='rgba(255,255,255,.4)';x.fillRect(i*pw,0,3,h)});x.fillStyle='rgba(0,0,0,.3)';x.fillRect(0,h-5,w,5)});
 TX.s=mkt2(1024,64,2,(x,w,h)=>{const B=[['#d01010','APEX ENERGY'],['#0a2a6a','NOVA BANK'],['#f2f2f2','VELOCITY OIL','#111'],['#0e7a4a','TURBO CLOUD'],['#ffcc00','AETHER TYRES','#111'],['#222','HYPERDRIVE'],['#7a1fa2','QUANTUM']],bw=w/B.length;B.forEach((b,i)=>{x.fillStyle=b[0];x.fillRect(i*bw,0,bw,h);x.fillStyle='rgba(255,255,255,.14)';x.fillRect(i*bw,0,bw,h*.12);let fs=26;x.textAlign='center';x.textBaseline='middle';do{x.font='bold '+fs+'px Arial';fs--}while(fs>12&&x.measureText(b[1]).width>bw-22);x.fillStyle=b[2]||'#fff';x.fillText(b[1],i*bw+bw/2,h/2+1);x.fillStyle='rgba(255,255,255,.35)';x.fillRect(i*bw,0,3,h)});x.fillStyle='rgba(0,0,0,.3)';x.fillRect(0,h-5,w,5)});
 // Authentic Singapore GP night street barrier panels (deep navy/gold, bright yellow, emerald/blue, crimson, dark slate)
 TX.sg=mkt2(1536,64,2,(x,w,h)=>{const B=[['#0b1c40','#SingaporeGP','#f0c454'],['#0a2352','SKYLINE AIR','#ffffff'],['#ffd200','AETHER TYRES','#d4141c'],['#006d5b','APEX ENERGY','#ffffff'],['#103478','CLOUDWORKS','#ffffff'],['#141923','MARINA BAY','#f4f6fa'],['#c8102e','VELOCITY OIL','#ffffff'],['#0b1c40','NOVA BANK','#f0c454']],bw=w/B.length;B.forEach((b,i)=>{x.fillStyle=b[0];x.fillRect(i*bw,0,bw,h);x.fillStyle='rgba(255,255,255,.12)';x.fillRect(i*bw,0,bw,4);x.fillStyle='rgba(0,0,0,.35)';x.fillRect(i*bw,h-6,bw,6);let fs=26;x.textAlign='center';x.textBaseline='middle';do{x.font='900 '+fs+'px Arial';fs--}while(fs>12&&x.measureText(b[1]).width>bw-20);x.fillStyle=b[2];x.fillText(b[1],i*bw+bw/2,h/2+1);x.fillStyle='rgba(255,255,255,.28)';x.fillRect(i*bw,0,2,h)})});
 // PBR micro-relief normal maps (asphalt aggregate, carbon weave, mowed grass, concrete barriers)
 TX.aN=mkNormal(TX.a,1.5,512);
 TX.cfN=mkNormal(TX.cf,2.4,64);
 TX.gN=mkNormal(TX.g,1.4,128);
 TX.wN=mkNormal(TX.w,1.8,128);
 // MeshCrafted-style diamond chain-link catch-fence cutout texture (crisp alphaTest mesh)
 TX.fence=mkt(64,64,(x,w,h)=>{x.clearRect(0,0,w,h);x.strokeStyle='#b8c4d4';x.lineWidth=2.6;for(let k=-64;k<=128;k+=16){x.beginPath();x.moveTo(k,0);x.lineTo(k+64,64);x.stroke();x.beginPath();x.moveTo(k+64,0);x.lineTo(k,64);x.stroke()}x.fillStyle='rgba(200,214,230,.55)';x.fillRect(0,18,w,2);x.fillRect(0,46,w,2)});
 TX.fence.repeat.set(6,3);
 // Vertical trackside racing banner flag texture ("APEX GP · RACING")
 TX.flag=tex2SafeFlag();}
function tex2SafeFlag(){const c=document.createElement('canvas');c.width=128;c.height=512;const x=c.getContext('2d');
 x.fillStyle='#101726';x.fillRect(0,0,128,512);
 x.fillStyle='#f5b800';x.fillRect(0,0,18,512);
 x.fillStyle='#e10600';x.fillRect(114,0,14,512);
 x.save();x.translate(66,256);x.rotate(-Math.PI/2);
 x.fillStyle='#ffffff';x.font='900 54px "Segoe UI",Arial,sans-serif';x.textAlign='center';x.textBaseline='middle';
 x.fillText('APEX GP',0,0);x.restore();
 const t=new THREE.CanvasTexture(c);t.anisotropy=ANISO;return t;}

class Track{
 constructor(d){
  const P=d.pts,n=P.length,dense=[];
  for(let i=0;i<n;i++){const q=[(i+n-1)%n,i,(i+1)%n,(i+2)%n];
   for(let k=0;k<24;k++){const t=k/24,t2=t*t,t3=t2*t,cr=(a,b,c,e)=>.5*(2*b+(-a+c)*t+(2*a-5*b+4*c-e)*t2+(-a+3*b-3*c+e)*t3);
    dense.push([cr(P[q[0]][0],P[q[1]][0],P[q[2]][0],P[q[3]][0]),cr(P[q[0]][1],P[q[1]][1],P[q[2]][1],P[q[3]][1])])}}
  const M=dense.length,cum=[0];for(let i=0;i<M;i++){const a=dense[i],b=dense[(i+1)%M];cum.push(cum[i]+Math.hypot(b[0]-a[0],b[1]-a[1]))}
  const sc=(d.len*1000/.2)/cum[M],N=this.N=Math.round(cum[M]*sc/18);this.x=[];this.y=[];let j=0;
  for(let i=0;i<N;i++){const s=i*cum[M]/N;while(cum[j+1]<s)j++;const f=(s-cum[j])/(cum[j+1]-cum[j]||1),a=dense[j],b=dense[(j+1)%M];this.x.push((a[0]+(b[0]-a[0])*f)*sc);this.y.push((a[1]+(b[1]-a[1])*f)*sc)}
  // Multi-pass arc-length smoothing removes polygonal kinks & wobbly S-bends while preserving apexes
  for(let p=0;p<5;p++){const nx=new Array(N),ny=new Array(N);for(let i=0;i<N;i++){const a=(i+N-1)%N,b=(i+1)%N;nx[i]=this.x[a]*.25+this.x[i]*.5+this.x[b]*.25;ny[i]=this.y[a]*.25+this.y[i]*.5+this.y[b]*.25}this.x=nx;this.y=ny}
  this.bw=d.bw;this.gv=d.gv;this.hw=d.hw||54;this.S=this.hw-40;this.pe=d.pe||50;this.px=d.px||90;this.ps=d.pitSide||1;this.pitFastOff=72+this.S;this.pitLaneSep=92+this.S;this.pitBoxOff=109+this.S;this.pitWallOut=128+this.S;this.tx=[];this.ty=[];this.h=[];this.s=[];this.ds=[];this.ks=[];this.vl=[];let s=0;
  for(let i=0;i<N;i++){const a=(i+N-1)%N,b=(i+1)%N,dx=this.x[b]-this.x[a],dy=this.y[b]-this.y[a],l=Math.hypot(dx,dy);this.tx[i]=dx/l;this.ty[i]=dy/l;this.h[i]=Math.atan2(dy,dx);this.s[i]=s;const e=Math.hypot(this.x[b]-this.x[i],this.y[b]-this.y[i]);this.ds[i]=e;s+=e}
  this.L=s;
  // Smooth curvature first so gentle sweepers/straights never trigger false braking spikes
  const rawK=new Array(N);
  for(let i=0;i<N;i++){const a=(i+N-1)%N,b=(i+1)%N;rawK[i]=angd(this.h[b],this.h[a])/(this.ds[a]+this.ds[i])}
  for(let i=0;i<N;i++){let t=0;for(let q=-2;q<=2;q++)t+=rawK[(i+q+N)%N];this.ks[i]=t/5}
  // F1 aero downforce cornering speeds: mild sweepers are flat-out (480), only real corners require braking
  const cg=(d.cg||175)*1.48;
  for(let i=0;i<N;i++){const ak=Math.abs(this.ks[i]);this.vl[i]=ak<.00105?480:Math.min(480,Math.sqrt(cg/ak))}
  for(let p=0;p<3;p++)for(let i=N-1;i>=0;i--){const q=(i+1)%N;this.vl[i]=Math.min(this.vl[i],Math.sqrt(this.vl[q]**2+2*210*this.ds[i]))}
  let pv=60;const rv=[];for(let q=0;q<2;q++)for(let i=0;i<N;i++){pv=Math.min(this.vl[i]*.93,Math.sqrt(pv*pv+2*85*(1-pv/520)*this.ds[i]));rv[i]=pv}this.R=0;for(let i=0;i<N;i++)this.R+=this.ds[i]*2/(rv[i]+rv[(i+1)%N]);this.pw=d.pw||this.hw+11;
  this.dec=[];for(let i=0;i<N;i++){const q=(i+1)%N;this.dec[i]=Math.max(0,(this.vl[i]*this.vl[i]-this.vl[q]*this.vl[q])/(2*this.ds[i]))}
  // Smooth F1 racing line (outside entry -> clip inside apex -> unwind outside exit; natural S-bend flow)
  {const raw=new Float64Array(N),wt=new Float64Array(N);
   for(let i=0;i<N;i++){
    const k=this.ks[i],ak=Math.abs(k);
    if(ak>.0011){
     const s=Math.sign(k),str=clamp((ak-.0011)/.0028,0,1);
     for(let q=-5;q<=5;q++){const j=(i+q+N)%N,w=str*(1-Math.abs(q)/6)*2.4;raw[j]+=s*this.hw*.74*w;wt[j]+=w}
     for(let q=9;q<=28;q++){const j=(i-q+N)%N,w=str*Math.sin((q-9)/19*Math.PI)*.95;raw[j]+=-s*this.hw*.68*w;wt[j]+=w}
     for(let q=9;q<=28;q++){const j=(i+q+N)%N,w=str*Math.sin((q-9)/19*Math.PI)*.95;raw[j]+=-s*this.hw*.68*w;wt[j]+=w}
    }
   }
   let a=new Array(N);for(let i=0;i<N;i++)a[i]=wt[i]>.01?clamp(raw[i]/wt[i],-this.hw*.72,this.hw*.72):0;
   for(let p=0;p<6;p++){const b=new Array(N);for(let i=0;i<N;i++){let t=0;for(let q=-6;q<=6;q++)t+=a[(i+q+N)%N];b[i]=t/13}a=b}
   this.lo=a}
  const low=this.ks.map(k=>Math.abs(k)<.0008),s0=Math.max(0,low.findIndex(v=>!v)),runs=[];let run=null;
  for(let q=0;q<N;q++){const i=(s0+q)%N;if(low[i]){if(!run)run=[i,0];run[1]++}else if(run){runs.push(run);run=null}}if(run)runs.push(run);
  this.dz=runs.filter(r=>r[1]>=45).sort((a,b)=>b[1]-a[1]).slice(0,d.dzn||2).map(r=>[r[0]+8,r[0]+r[1]-8]);if(!this.dz.length)this.dz=[[3,90]];
  const E=d.el||[[0,0],[1,0]],el=t=>{for(let q=0;q<E.length-1;q++)if(t<=E[q+1][0]){const u=(t-E[q][0])/(E[q+1][0]-E[q][0]||1);return(E[q][1]+(E[q+1][1]-E[q][1])*(1-Math.cos(u*Math.PI))/2)*5}return E[E.length-1][1]*5};
  this.ey=this.s.map(v=>el(v/this.L));this.gy=Math.min(...this.ey)-4;
  this.tun=null;if(d.tun){let b=1e18,bi=0;for(let i=0;i<N;i++){const dx=this.x[i]-d.tun[0]*sc,dy=this.y[i]-d.tun[1]*sc,q=dx*dx+dy*dy;if(q<b){b=q;bi=i}}this.tun=[bi,d.tun[2]||90]}
  // Per-segment, per-side safe dynamic barrier & gravel/sand offsets (zero curve bow-tie fold, zero adjacent-lane intrusion)
  this.bwL=new Float32Array(N);this.bwR=new Float32Array(N);this.gvL=new Float32Array(N);this.gvR=new Float32Array(N);
  const hw=this.hw,minBw=hw+12,pitMinR=Math.min(d.bw,128+this.S),st=d.gv>1e8,ps=this.ps;
  for(const s of[-1,1]){
   const cap=new Float32Array(N);
   for(let i=0;i<N;i++){
    let c=d.bw;
    const ap=this.pitApron(i);
    if(s===ps&&ap!=null)c=Math.max(c,Math.max(pitMinR,ap[1]+34));
    const kIn=Math.max(0,s*rawK[i],s*this.ks[i]);
    if(kIn>1e-5)c=Math.min(c,Math.max(minBw,.80/kIn));
    if(this.tun&&((i-this.tun[0]+N)%N)<this.tun[1])c=Math.min(c,62);
    const nx=-this.ty[i]*s,ny=this.tx[i]*s;
    for(let j=0;j<N;j++){
     const dj=Math.min(Math.abs(j-i),N-Math.abs(j-i));
     if(dj<14)continue;
     const dx=this.x[j]-this.x[i],dy=this.y[j]-this.y[i],pn=dx*nx+dy*ny;
     if(pn<=0||pn>c+hw+24)continue;
     const pt=Math.abs(dx*this.tx[i]+dy*this.ty[i]);
     if(pt<hw+18){
      const clr=pn-Math.sqrt(Math.max(0,(hw+18)*(hw+18)-pt*pt));
      const mid=pn*.5-5;
      c=Math.min(c,Math.max(minBw,Math.min(clr,mid)));
     }
    }
    if(s===ps&&ap!=null)c=Math.max(c,Math.min(164+this.S,ap[1]+34));
    cap[i]=c;
   }
   // Envelope-safe smoothing: smooth transitions into/out of tight corners while NEVER exceeding hard safety cap
   let arr=new Float32Array(cap);
   for(let p=0;p<8;p++){const nxt=new Float32Array(N);for(let i=0;i<N;i++){const a=(i+N-1)%N,b=(i+1)%N;nxt[i]=Math.min(cap[i],arr[a]*.25+arr[i]*.5+arr[b]*.25)}arr=nxt}
   // Final segment-level backfold & road-clearance guarantee
   for(let p=0;p<6;p++){
    for(let i=0;i<N;i++){
     const j=(i+1)%N,ax=this.x[i]-this.ty[i]*(s*arr[i]),ay=this.y[i]+this.tx[i]*(s*arr[i]),bx=this.x[j]-this.ty[j]*(s*arr[j]),by=this.y[j]+this.tx[j]*(s*arr[j]);
     if((bx-ax)*this.tx[i]+(by-ay)*this.ty[i]<=1.5){arr[i]=Math.max(minBw,arr[i]*.92);arr[j]=Math.max(minBw,arr[j]*.92)}
    }
   }
   const dstBw=s<0?this.bwL:this.bwR,dstGv=s<0?this.gvL:this.gvR;
   for(let i=0;i<N;i++){
    dstBw[i]=arr[i];
    if(st)dstGv[i]=1e9;
    else dstGv[i]=arr[i]>=hw+32?Math.max(hw+24,Math.min(d.gv,arr[i]-14)):arr[i];
   }
  }
 }
 strip(o1,d1,o2,d2,col,i0,cnt,ab,uvf,smooth){const N=this.N,P=[],C=[],U=[],I=[],O=(o,q)=>typeof o==='function'?o(q):o;i0=i0||0;cnt=cnt||N;
  if(!smooth){
   for(let k=0;k<cnt;k++){const i=(i0+k)%N,j=(i+1)%N,c=new THREE.Color(typeof col==='function'?col(i):col);
    for(const v of[[i,O(o1,i),d1,0],[i,O(o2,i),d2,ab],[j,O(o2,j),d2,ab],[j,O(o1,j),d1,0]]){P.push(this.x[v[0]]-this.ty[v[0]]*v[1],(v[3]?0:this.ey[v[0]])+v[2],this.y[v[0]]+this.tx[v[0]]*v[1]);C.push(c.r,c.g,c.b);
     const uv=uvf?uvf(v[0],v[1],v[2]):[v[1]/40,this.s[v[0]]/40];U.push(uv[0],uv[1])}
    I.push(k*4,k*4+1,k*4+2,k*4,k*4+2,k*4+3)}
  }else{
   let sCum=0;
   for(let k=0;k<=cnt;k++){const i=((i0+k)%N+N)%N,c=new THREE.Color(typeof col==='function'?col(i):col);
    for(const v of[[i,O(o1,i),d1,0],[i,O(o2,i),d2,ab]]){P.push(this.x[v[0]]-this.ty[v[0]]*v[1],(v[3]?0:this.ey[v[0]])+v[2],this.y[v[0]]+this.tx[v[0]]*v[1]);C.push(c.r,c.g,c.b);
     const uv=uvf?uvf(v[0],v[1],v[2]):[v[1]/40,sCum/40];U.push(uv[0],uv[1])}
    if(k<cnt){sCum+=this.ds[i];const a=k*2,b=a+1,c2=a+2,d=a+3;I.push(a,b,d,a,d,c2)}}
  }
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(P,3));g.setAttribute('color',new THREE.Float32BufferAttribute(C,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(U,2));g.setIndex(I);g.computeVertexNormals();
  if(smooth&&(((i0%N)+N)%N===0)&&cnt===N){const nrm=g.attributes.normal;for(let q=0;q<2;q++){const iA=q,iB=cnt*2+q,nx=nrm.getX(iA)+nrm.getX(iB),ny=nrm.getY(iA)+nrm.getY(iB),nz=nrm.getZ(iA)+nrm.getZ(iB),l=Math.hypot(nx,ny,nz)||1;nrm.setXYZ(iA,nx/l,ny/l,nz/l);nrm.setXYZ(iB,nx/l,ny/l,nz/l)}nrm.needsUpdate=true}
  return g}
 at(i,o){const N=this.N;i=(i%N+N)%N;return{x:this.x[i]-this.ty[i]*o,y:this.ey[i],z:this.y[i]+this.tx[i]*o}}
 near(x,y,h){const N=this.N,full=h<0,R=full?N:61;let b=1e18,bi=0;for(let k=0;k<R;k++){const i=full?k:((h-30+k)%N+N)%N,dx=x-this.x[i],dy=y-this.y[i],q=dx*dx+dy*dy;if(q<b){b=q;bi=i}}return bi}
 side(x,y,i){return -(x-this.x[i])*this.ty[i]+(y-this.y[i])*this.tx[i]}
 bwAt(i,s){const q=(i%this.N+this.N)%this.N,b=s<0?this.bwL[q]:s>0?this.bwR[q]:Math.min(this.bwL[q],this.bwR[q]);return this.tun&&((q-this.tun[0]+this.N)%this.N)<this.tun[1]?Math.min(62,b):b}
 gvAt(i,s){const q=(i%this.N+this.N)%this.N;return s<0?this.gvL[q]:this.gvR[q]}
 inDrs(i){return this.dz.some(z=>(i-z[0]+this.N)%this.N<=z[1]-z[0])}
 lineHeat(i){const N=this.N;let m=0;for(let q=0;q<4;q++)m=Math.max(m,this.dec[(i+q)%N]);return Math.max(clamp(m/150,0,1),clamp((380-this.vl[i])/200,0,.55))}
 pitOff(i){const N=this.N,pe=this.pe,px=this.px,u=i>=N-pe?i-N:i;if(u<-pe||u>px)return null;const r=20,S=this.S,f=this.pitFastOff,s0=36+S,mag=u<-pe+r?s0+(f-s0)*(u+pe)/r:u>px-r?f-(f-s0)*(u-px+r)/r:f;return this.ps*mag}
 pitApron(i){const N=this.N,pe=this.pe,px=this.px,u=i>=N-pe?i-N:i;if(u<-pe||u>px)return null;const r=20,S=this.S,f=this.pitFastOff,s0=36+S,mag=u<-pe+r?s0+(f-s0)*(u+pe)/r:u>px-r?f-(f-s0)*(u-px+r)/r:f,inM=mag-13;let bay=0;if(u>-pe+14&&u<px-12){if(u<-pe+22)bay=(u-(-pe+14))/8;else if(u>px-20)bay=(px-12-u)/8;else bay=1}const outM=mag+13+(this.pitWallOut-(f+13))*clamp(bay,0,1);return[inM,outM]}
}

const MC={},mat=c=>MC[c]||(MC[c]=new THREE.MeshLambertMaterial({color:c}));
// Fast cross-browser PBR material cache: FrontSide backface culling + MeshStandardMaterial (eliminates heavy dual-lobe clearcoat shader stalls on Chrome/Edge/Safari while preserving glossy metallic F1 sheen)
const SM={},sm=(c,r,m,cc,ds)=>{const k=c+'_'+r+'_'+m+'_'+(cc?1:0)+'_'+(ds?1:0);return SM[k]||(SM[k]=new THREE.MeshStandardMaterial({color:c,roughness:cc?Math.max(.12,r*.78):r,metalness:cc?Math.min(.92,m+.12):m,side:ds?THREE.DoubleSide:THREE.FrontSide}))};
function loft(S,R,zc){const P=[],I=[];S.forEach(s=>{for(let k=0;k<R;k++){const a=k/R*TAU,ca=Math.cos(a),sa=Math.sin(a),e=s.p||2.4,cx=Math.sign(ca)*Math.pow(Math.abs(ca),2/e),cy=Math.sign(sa)*Math.pow(Math.abs(sa),2/e);P.push(s.x,(s.yb+s.yt)/2+cy*(s.yt-s.yb)/2,(zc||0)+cx*s.w)}});
 for(let i=0;i<S.length-1;i++)for(let k=0;k<R;k++){const a=i*R+k,b=i*R+(k+1)%R,c=(i+1)*R+k,d=(i+1)*R+(k+1)%R;I.push(a,b,c,b,d,c)}
 for(const e of[0,S.length-1]){const s=S[e],ci=P.length/3;P.push(s.x,(s.yb+s.yt)/2,zc||0);for(let k=0;k<R;k++){const a=e*R+k,b=e*R+(k+1)%R;e?I.push(ci,a,b):I.push(ci,b,a)}}
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(P,3));g.setIndex(I);g.computeVertexNormals();return g}
function wing(span,chord,th){const sh=new THREE.Shape();sh.moveTo(0,0);sh.quadraticCurveTo(-chord*.45,th*1.8,-chord,th*.25);sh.lineTo(-chord,-th*.25);sh.quadraticCurveTo(-chord*.45,-th*.5,0,-th*.1);sh.lineTo(0,0);const g=new THREE.ExtrudeGeometry(sh,{depth:span,bevelEnabled:false,curveSegments:6});g.translate(0,0,-span/2);return g}
function plate(len,h,th){const sh=new THREE.Shape();sh.moveTo(-len/2,0);sh.lineTo(len/2,0);sh.quadraticCurveTo(len/2,h*.7,len*.2,h);sh.quadraticCurveTo(-len*.2,h*1.05,-len/2,h*.55);sh.lineTo(-len/2,0);const g=new THREE.ExtrudeGeometry(sh,{depth:th,bevelEnabled:false,curveSegments:6});g.translate(0,0,-th/2);return g}
let AOTEX=null,WAOTEX=null;
function aoTex(){if(AOTEX)return AOTEX;const c=document.createElement('canvas');c.width=128;c.height=64;const x=c.getContext('2d');const g=x.createRadialGradient(64,32,6,64,32,60);g.addColorStop(0,'rgba(0,0,0,.86)');g.addColorStop(.52,'rgba(0,0,0,.56)');g.addColorStop(.82,'rgba(0,0,0,.16)');g.addColorStop(1,'rgba(0,0,0,0)');x.fillStyle=g;x.fillRect(0,0,128,64);return AOTEX=new THREE.CanvasTexture(c)}
function wheelAoTex(){if(WAOTEX)return WAOTEX;const c=document.createElement('canvas');c.width=64;c.height=64;const x=c.getContext('2d');const g=x.createRadialGradient(32,32,4,32,32,30);g.addColorStop(0,'rgba(0,0,0,.88)');g.addColorStop(.55,'rgba(0,0,0,.48)');g.addColorStop(1,'rgba(0,0,0,0)');x.fillStyle=g;x.fillRect(0,0,64,64);return WAOTEX=new THREE.CanvasTexture(c)}
const WCTEX={};
function wheelCoverTex(tm){
 if(WCTEX[tm.a])return WCTEX[tm.a];
 const c=document.createElement('canvas');c.width=c.height=128;const x=c.getContext('2d');
 const bg=hex(tm.wc||0x22252d);
 const g=x.createRadialGradient(64,64,10,64,64,62);g.addColorStop(0,'#2c303a');g.addColorStop(.65,bg);g.addColorStop(1,'#14161c');
 x.fillStyle=g;x.fillRect(0,0,128,128);
 // Crisp thin silver inner-rim ring (matches modern F1 aero rim silhouette)
 x.strokeStyle='#d6dbe4';x.lineWidth=4.5;x.beginPath();x.arc(64,64,55,0,TAU);x.stroke();
 x.strokeStyle='rgba(255,255,255,.10)';x.lineWidth=2;x.beginPath();x.arc(64,64,38,0,TAU);x.stroke();
 if(tm.mcl){
  const cols=['#ea4335','#fbbc05','#34a853','#4285f4'];
  cols.forEach((cl,i)=>{x.strokeStyle=cl;x.lineWidth=7;x.beginPath();x.arc(64,64,34,i*Math.PI/2,(i+1)*Math.PI/2);x.stroke()});
 }
 // Clean silver center hub nut
 x.fillStyle='#cfd5de';x.beginPath();x.arc(64,64,14,0,TAU);x.fill();
 x.fillStyle='#161920';x.beginPath();x.arc(64,64,6,0,TAU);x.fill();
 return WCTEX[tm.a]=new THREE.CanvasTexture(c);
}
const RWTEX={};
function rearWingTex(tm){
 if(RWTEX[tm.a])return RWTEX[tm.a];
 const c=document.createElement('canvas');c.width=256;c.height=64;const x=c.getContext('2d');
 const bg=tm.rw!=null?tm.rw:tm.c;
 x.fillStyle=hex(bg);x.fillRect(0,0,256,64);
 const lum=((bg>>16&255)*.3+(bg>>8&255)*.6+(bg&255)*.1)>155;
 x.fillStyle=hex(tm.apx?tm.c:tm.d);x.fillRect(0,0,256,6);x.fillRect(0,58,256,6);
 x.fillStyle=lum?'#11151d':'#f4f6fa';x.font='900 30px Arial';x.textAlign='center';x.textBaseline='middle';
 x.fillText((tm.b||tm.n).toUpperCase(),128,33);
 const t=new THREE.CanvasTexture(c);t.anisotropy=4;return RWTEX[tm.a]=t;
}
const SPTEX={};
function sidepodTex(tm){
 if(SPTEX[tm.a])return SPTEX[tm.a];
 const c=document.createElement('canvas');c.width=512;c.height=96;const x=c.getContext('2d');
 x.clearRect(0,0,512,96);
 // Sleek tapered horizontal teal/accent stripe across sidepod flank
 x.fillStyle=hex(tm.d);
 x.beginPath();x.moveTo(16,66);x.lineTo(496,26);x.lineTo(496,54);x.lineTo(16,86);x.closePath();x.fill();
 // Subtle highlight edge
 x.fillStyle='rgba(255,255,255,.22)';x.fillRect(24,42,464,4);
 // Crisp upright badge wordmark (e.g. VORTEX)
 const lum=((tm.d>>16&255)*.3+(tm.d>>8&255)*.6+(tm.d&255)*.1)>150;
 x.save();x.translate(230,56);x.rotate(-.06);
 x.font='italic 900 38px "Segoe UI",Arial,sans-serif';x.textAlign='center';x.textBaseline='middle';
 x.lineWidth=6;x.strokeStyle=lum?'rgba(12,16,28,.85)':'rgba(0,0,0,.65)';
 const txt=(tm.b||tm.a).toUpperCase();
 x.strokeText(txt,0,0);x.fillStyle='#ffffff';x.fillText(txt,0,0);x.restore();
 const t=new THREE.CanvasTexture(c);t.anisotropy=4;return SPTEX[tm.a]=t;
}
const FINTEX={};
function finTex(num,tm){
 const key=(num||1)+'_'+(tm.apx?1:0);
 if(FINTEX[key])return FINTEX[key];
 const c=document.createElement('canvas');c.width=256;c.height=128;const x=c.getContext('2d');
 x.fillStyle='#f2f4f8';x.fillRect(0,0,256,128);
 x.fillStyle='rgba(20,26,44,.10)';x.fillRect(0,116,256,12);
 x.fillStyle='#161a24';x.font='900 84px "Segoe UI",Arial,sans-serif';x.textAlign='center';x.textBaseline='middle';
 x.fillText(String(num||1),128,64);
 const t=new THREE.CanvasTexture(c);t.anisotropy=4;return FINTEX[key]=t;
}
function mkCar(tm,tire,drvNum){
 mkTX();
 if(window.ASSETS&&ASSETS.ready.car){const bc=ASSETS.buildCar(tm,tire,drvNum);if(bc)return bc}
 const g=new THREE.Group(),o={g,root:g,sp:[],fwL:[],bd:[],fwFlaps:[],wheels:[],susp:[],isBlender:false},tcm=o.tcm=new THREE.MeshBasicMaterial({color:TIRES[tire].c,side:THREE.DoubleSide}),rl=o.rl=new THREE.MeshBasicMaterial({color:0x660000}),c=tm.c,d=tm.d,c3=tm.c3!=null?tm.c3:d;
 const isMatte=tm.a==='RBR'||tm.a==='MER'||tm.a==='CAD';
 const body=sm(c,isMatte?.34:.14,isMatte?.24:.36,isMatte?.35:1.0);
 const acc=sm(d,.16,.24,.92);
 const acc3=sm(c3,.2,.28,.8);
 const noseMat=tm.n2!=null?sm(tm.n2,.18,.65,.92):tm.a==='RBR'?acc:body;
 const engMat=tm.mcl?sm(0x16181e,.48,.22,.25):body;
 const cf=new THREE.MeshStandardMaterial({color:0xffffff,map:TX.cf,roughness:.56,metalness:.20});
 const cfGloss=new THREE.MeshStandardMaterial({color:0xd8dde8,map:TX.cf,roughness:.24,metalness:.38});
 const tyre=sm(0x13151a,.64,.05),metal=sm(0x9aa2ad,.20,.92),white=sm(0xf2f4f8,.22,.12,.65);
 // Cast shadows only on primary chassis/wings (baked AO contact shadow planes ground all 4 wheels & floor -> ~85% fewer shadow draw calls!)
 const add=(geo,m,x,y,z,cast,p)=>{const k=new THREE.Mesh(geo,m);k.position.set(x,y,z);k.castShadow=cast===true;(p||g).add(k);return k};
 // Tight dark grounded AO contact shadow beneath chassis + 4 wheel contact patches
 const sh=new THREE.Mesh(new THREE.PlaneGeometry(52,22),new THREE.MeshBasicMaterial({map:aoTex(),transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1}));sh.rotation.x=-Math.PI/2;sh.position.set(0,.15,0);g.add(sh);
 const waoMat=new THREE.MeshBasicMaterial({map:wheelAoTex(),transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2});
 for(const [wx,wz,wl,ww] of [[12.2,6.6,9.5,5.8],[12.2,-6.6,9.5,5.8],[-11.8,6.7,10.5,7.2],[-11.8,-6.7,10.5,7.2]]){const wp=new THREE.Mesh(new THREE.PlaneGeometry(wl,ww),waoMat);wp.rotation.x=-Math.PI/2;wp.position.set(wx,.14,wz);g.add(wp)}
 // Sleek modern F1 monocoque + long contoured tapered nosecone with crisp teal/accent tip
 const nose=o.nose=new THREE.Group();g.add(nose);
 add(loft([{x:24.2,w:.42,yb:1.18,yt:1.68},{x:20.4,w:.76,yb:1.22,yt:2.18}],12),tm.apx?acc:noseMat,0,0,0,false,nose);
 add(loft([{x:20.5,w:.75,yb:1.22,yt:2.17},{x:14.4,w:1.28,yb:1.26,yt:2.92},{x:8.5,w:1.88,yb:1.18,yt:3.68}],12),noseMat,0,0,0,true,nose);
 add(loft([{x:8.6,w:1.88,yb:1.18,yt:3.68},{x:2.5,w:2.48,yb:1.12,yt:4.38},{x:-3.5,w:2.76,yb:1.12,yt:5.05},{x:-9.5,w:2.05,yb:1.28,yt:4.52},{x:-15.5,w:1.08,yb:1.48,yt:3.38},{x:-18.8,w:.68,yb:1.88,yt:2.82}],12),engMat,0,0,0,true);
 // Nose accent pinstripe
 if(!tm.apx)add(new THREE.BoxGeometry(15,.14,.85),acc,13.5,2.72,0,false,nose);
 if(tm.a==='FER'){
  const wb=add(new THREE.BoxGeometry(7.2,2.45,3.25),acc,-6.8,3.6,0);wb.rotation.z=-.18;
 }else if(tm.a==='MER'){
  for(const s of[-1,1])add(new THREE.BoxGeometry(18,.28,.35),acc,5.5,3.4,s*1.65,false);
 }
 // Raised sculpted airbox / roll-hoop scoop
 const airMat=tm.a==='MER'?acc3:tm.a==='RBR'?acc:body;
 add(loft([{x:-1.8,w:1.18,yb:4.5,yt:6.15},{x:-4.8,w:1.36,yb:4.5,yt:6.22},{x:-9.6,w:.86,yb:4.1,yt:5.38},{x:-14.5,w:.38,yb:3.1,yt:4.18}],12),airMat,0,0,0);
 const ib=new THREE.CylinderGeometry(.92,1.1,1.1,12);ib.rotateZ(Math.PI/2);add(ib,cf,-1.65,5.35,0);
 // Tall crisp white shark-fin panel with upright driver number on both sides (zero mirroring)
 const finGeo=new THREE.BoxGeometry(8.6,2.45,.24);
 add(finGeo,tm.apx||tm.a==='FER'?white:engMat,-11.2,4.78,0);
 const fMat=new THREE.MeshStandardMaterial({map:finTex(drvNum||1,tm),roughness:.32,metalness:.08});
 for(const s of[-1,1]){
  const fp=new THREE.Mesh(new THREE.PlaneGeometry(7.8,2.25),fMat);
  fp.position.set(-11.2,4.78,s*.14);if(s<0)fp.rotation.y=Math.PI;g.add(fp);
 }
 // T-cam pod on top of airbox
 add(new THREE.BoxGeometry(.65,.85,.42),cf,-3.4,6.48,0,false);add(new THREE.BoxGeometry(.78,.34,3.2),tm.mcl?sm(0xd8ff00,.3,.1):cf,-3.4,6.96,0,false);
 // Sculpted rounded teardrop sidepods with deep undercut, dark intake & upright VORTEX/team sidepod decal
 const sidepodL=o.sidepodL=new THREE.Group(),sidepodR=o.sidepodR=new THREE.Group();g.add(sidepodL,sidepodR);
 const spDecalMat=new THREE.MeshBasicMaterial({map:sidepodTex(tm),transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2});
 for(const s of[-1,1]){
  const spGrp=s>0?sidepodL:sidepodR;
  add(loft([{x:6.1,w:1.42,yb:2.18,yt:3.86},{x:1.8,w:2.32,yb:1.52,yt:4.08},{x:-4.4,w:2.12,yb:1.28,yt:3.48},{x:-10.8,w:1.25,yb:1.32,yt:2.45},{x:-15.2,w:.55,yb:1.48,yt:2.0}],12,s*4.38),body,0,0,0,false,spGrp);
  // Recessed dark matte carbon sidepod intake mouth + sleek upper lip
  add(new THREE.BoxGeometry(.85,1.25,2.55),cf,6.15,2.92,s*4.35,false,spGrp);
  add(new THREE.BoxGeometry(1.45,.22,2.72),body,6.35,3.58,s*4.35,false,spGrp);
  // Outward-facing upright sidepod stripe + VORTEX/team badge (never mirrored on either side)
  const spDec=new THREE.Mesh(new THREE.PlaneGeometry(14.8,2.3),spDecalMat);
  spDec.position.set(-1.8,2.98,s*6.62);
  if(s<0)spDec.rotation.y=Math.PI;
  spGrp.add(spDec);
  // Flat matte-carbon Venturi floor edge
  add(new THREE.BoxGeometry(22,.24,1.7),cf,-2.2,1.02,s*6.05,false,spGrp);
  // Sleek wing mirrors on thin carbon stalks
  add(new THREE.BoxGeometry(.75,.16,1.15),cf,4.1,4.02,s*3.5,false,spGrp);
  add(new THREE.BoxGeometry(1.15,.54,1.58),body,4.1,4.34,s*4.38,false,spGrp);
 }
 // Carbon Venturi floor + 5-strake rear diffuser + central exhaust
 add(new THREE.BoxGeometry(30.5,.36,11.6),cf,-.5,.96,0);
 add(new THREE.BoxGeometry(2.8,1.25,10.4),cf,-17.0,1.45,0);
 for(const sz of[-4.2,-2.1,0,2.1,4.2])add(new THREE.BoxGeometry(3.6,1.45,.22),cf,-17.4,1.5,sz);
 const ex=new THREE.CylinderGeometry(.52,.6,1.8,10);ex.rotateZ(Math.PI/2);o.ex=add(ex,metal,-18.8,3.9,0,false);
 // Sleek dark matte carbon Halo + cockpit steering wheel + teal/yellow visor helmet
 const haloMat=tm.apx||tm.a==='MER'?cf:body;
 const hp=new THREE.CatmullRomCurve3([new THREE.Vector3(-3.1,4.65,-2.22),new THREE.Vector3(-.5,6.32,-2.02),new THREE.Vector3(3.8,5.08,0),new THREE.Vector3(-.5,6.32,2.02),new THREE.Vector3(-3.1,4.65,2.22)]);
 add(new THREE.TubeGeometry(hp,18,.28,6),haloMat,0,0,0,false);add(new THREE.CylinderGeometry(.24,.30,1.52,6),haloMat,3.9,4.36,0,false);
 // F1 Steering wheel with illuminated telemetry screen (visible in T-Cam & Halo Cockpit)
 {const sw=new THREE.Group();sw.position.set(2.05,4.15,0);sw.rotation.z=-.38;
  add(new THREE.BoxGeometry(.28,1.15,2.1),cf,0,0,0,false,sw);
  add(new THREE.BoxGeometry(.32,.52,1.05),new THREE.MeshBasicMaterial({color:0x102840}),-.06,.12,0,false,sw);
  add(new THREE.BoxGeometry(.34,.1,.95),new THREE.MeshBasicMaterial({color:0x22e066}),-.08,.44,0,false,sw);
  g.add(sw);o.sw=sw}
 // Driver helmet (teal/yellow Apex GP style or team accent) with dark glossy visor
 {const hg=new THREE.Group();hg.position.set(-1.1,4.95,0);
  add(new THREE.SphereGeometry(1.22,14,12),tm.apx?sm(0xf2d024,.22,.15,.7):tm.a==='RBR'?acc:white,0,0,0,true,hg);
  if(tm.apx)add(new THREE.SphereGeometry(1.24,14,10,0,TAU,0,Math.PI*.42),acc,0,.04,0,false,hg);
  add(new THREE.BoxGeometry(.85,.48,1.56),sm(0x090b10,.06,.9,.95),.82,.14,0,false,hg);
  g.add(hg);o.helm=hg}
 // Multi-element swept front wing (off-white mainplanes + teal pinstripes + bold two-tone sculpted endplates)
 const fw=o.fw=new THREE.Group();g.add(fw);
 const fwMain=tm.apx?white:body,fwSub=tm.apx?white:acc;
 [[22.2,.46,0,17.8,cf],[21.2,.88,-.08,17.2,fwMain],[20.1,1.42,-.18,16.2,fwMain],[19.1,1.98,-.26,14.8,tm.apx?acc:fwSub]].forEach((e,idx)=>{
  const m=new THREE.Mesh(wing(e[3],2.45,.30),e[4]);m.rotation.z=e[2];m.castShadow=idx===0;
  if(idx>=2){const teX=e[0]-2.45*Math.cos(e[2]),teY=e[1]-2.45*Math.sin(e[2]),piv=new THREE.Group();piv.position.set(teX,teY,0);m.position.set(e[0]-teX,e[1]-teY,0);piv.add(m);fw.add(piv);o.fwFlaps.push(piv)}
  else{m.position.set(e[0],e[1],0);fw.add(m)}
 });
 if(tm.apx){
  // Crisp thin teal/cyan pinstripes across white front wing planes
  add(new THREE.BoxGeometry(.35,.08,16.8),acc,20.8,1.25,0,false,fw);
  add(new THREE.BoxGeometry(.35,.08,15.8),acc,19.8,1.76,0,false,fw);
 }
 // Dual nose-to-front-wing pylons
 for(const s of[-1,1])add(new THREE.BoxGeometry(1.8,1.15,.22),cf,20.2,1.15,s*.58,false,fw);
 // Sculpted two-tone front wing endplates (dark navy rear + crisp teal/accent forward wedge)
 for(const s of[-1,1]){
  const ep=add(plate(6.0,3.6,.30),tm.apx?body:cfGloss,19.8,.22,s*8.85,true,fw);ep.rotation.x=s*-.12;
  add(new THREE.BoxGeometry(3.4,1.95,.34),acc,21.2,1.15,s*8.92,false,fw);
  add(new THREE.BoxGeometry(4.8,.38,.34),acc,19.9,3.05,s*8.88,false,fw);
 }
 // Dual-plane sculpted Rear Wing: tall dark navy endplates + curved teal/accent DRS upper plane + beam wing + pylon
 const rw=o.rw=new THREE.Group();g.add(rw);
 const rwMat=new THREE.MeshStandardMaterial({map:rearWingTex(tm),roughness:.28,metalness:.22,side:THREE.DoubleSide});
 add(wing(11.6,3.1,.4),tm.apx?acc:(tm.rw!=null?sm(tm.rw,.22,.24,.8):body),-15.8,7.05,0,false,rw);
 add(wing(10.8,2.3,.3),cf,-16.3,4.45,0,false,rw);
 add(new THREE.BoxGeometry(.65,4.4,.55),cf,-14.6,5.2,0,false,rw);
 for(const s of[-1,1]){
  add(plate(6.8,6.4,.32),tm.apx?body:cfGloss,-17.5,3.4,s*5.95,false,rw);
  add(new THREE.BoxGeometry(5.8,.38,.36),acc,-17.4,8.65,s*5.98,false,rw);
 }
 const fp=o.flap=new THREE.Group();fp.position.set(-18.25,8.02,0);rw.add(fp);
 add(wing(11.2,2.25,.3),tm.apx?acc:(tm.rw!=null?sm(tm.rw,.22,.24,.8):acc),2.25,0,0,true,fp);
 const rwSign=new THREE.Mesh(new THREE.PlaneGeometry(10.8,1.95),rwMat);rwSign.rotation.y=-Math.PI/2;rwSign.position.set(-.10,.05,0);fp.add(rwSign);
 // Rear crash structure housing + glowing square rain/ERS light
 add(new THREE.BoxGeometry(1.4,1.6,1.75),cf,-18.5,2.9,0,false);
 add(new THREE.BoxGeometry(.35,1.1,1.1),rl,-19.25,2.9,0,false);
 // 18-inch Low-Profile F1 Slicks with dark rims, thin inner silver ring & vivid rotating compound sidewall ring
 const wcMat=new THREE.MeshStandardMaterial({map:wheelCoverTex(tm),roughness:.36,metalness:.42});
 const wh=(x,y,z,r,w,front)=>{const st=new THREE.Group(),sp=new THREE.Group();st.position.set(x,y,z);st.add(sp);const hw=w/2,pf=[[.64,-1],[.93,-1],[1,-.78],[1,.78],[.93,1],[.64,1]].map(q=>new THREE.Vector2(r*q[0],hw*q[1])),tg=new THREE.LatheGeometry(pf,20);tg.rotateX(Math.PI/2);
  add(tg,tyre,0,0,0,false,sp);const sd=Math.sign(z);
  // Crisp rotating colored tyre compound sidewall ring (Yellow Medium, Red Soft, White Hard)
  add(new THREE.RingGeometry(r*.77,r*.87,24),tcm,0,0,sd*(hw+.025),false,sp);
  // Dark concave aero rim cover with silver inner ring & hub nut
  const cov=new THREE.Mesh(new THREE.CircleGeometry(r*.72,20),wcMat);cov.position.set(0,0,sd*(hw+.035));if(sd<0)cov.rotation.y=Math.PI;sp.add(cov);
  const rim=new THREE.CylinderGeometry(r*.68,r*.68,w*.88,16);rim.rotateX(Math.PI/2);add(rim,cf,0,0,0,false,sp);
  // Carbon brake disc inside inner wheel hub (glows hot orange under heavy braking)
  const bdm=new THREE.MeshBasicMaterial({color:0x221008,side:THREE.DoubleSide});
  const bd=new THREE.Mesh(new THREE.RingGeometry(r*.32,r*.58,14),bdm);bd.position.set(0,0,-sd*(hw-.15));st.add(bd);o.bd.push(bdm);
  g.add(st);o.wheels.push(st);o.sp.push(sp);if(front)o.fwL.push(st)};
 wh(12.2,3.55,6.6,3.55,3.9,1);wh(12.2,3.55,-6.6,3.55,3.9,1);wh(-11.8,3.95,6.7,3.95,5.2);wh(-11.8,3.95,-6.7,3.95,5.2);
 const suspFL=new THREE.Group(),suspFR=new THREE.Group(),suspRL=new THREE.Group(),suspRR=new THREE.Group();
 g.add(suspFL,suspFR,suspRL,suspRR);o.susp=[suspFL,suspFR,suspRL,suspRR];
 const rod=(a,b,r,p)=>{const A=new THREE.Vector3(a[0],a[1],a[2]),B=new THREE.Vector3(b[0],b[1],b[2]),L=A.distanceTo(B),m=new THREE.Mesh(new THREE.CylinderGeometry(r,r,L,6),cf);m.position.copy(A).add(B).multiplyScalar(.5);m.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),B.clone().sub(A).normalize());(p||g).add(m)};
 for(const s of[-1,1]){const sf=s>0?suspFL:suspFR,sr=s>0?suspRL:suspRR;rod([12.2,2.55,s*1.9],[12.2,3.55,s*5.9],.18,sf);rod([10.2,1.82,s*1.9],[12.2,3.15,s*5.9],.18,sf);rod([-11.8,2.55,s*1.9],[-11.8,3.95,s*6.0],.2,sr);rod([-9.8,1.95,s*1.9],[-11.8,3.55,s*6.0],.2,sr)}
 g.rotation.order='YZX';return o}

// Articulated stylized 3D F1 Driver (Blender-proportioned 1.78m athletic rig standing beside team car with per-driver pose animation)
function mkDriver(tm,drv,slotIdx){
 if(window.ASSETS&&ASSETS.ready.driver){const bd=ASSETS.buildDriver(tm,drv,slotIdx);if(bd)return bd}
 const g=new THREE.Group(),c=tm.c,d=tm.d,c3=tm.c3!=null?tm.c3:d,pose=(drv&&drv[4]!=null)?drv[4]:(slotIdx||0)%4;
 const suit=sm(c,.56,.08,.12),acc=sm(d,.42,.14,.35),acc3=sm(c3,.42,.18,.3),dark=sm(0x13161e,.55,.22),boot=sm(0x101218,.38,.18,.2);
 const helm=sm(slotIdx?d:0xf0f3f8,.14,.25,.92),vis=sm(0x060a14,.05,.94,1.0),gold=sm(0xf2c938,.26,.7,.6);
 const add=(geo,m,x,y,z,p,rx,ry,rz)=>{const k=new THREE.Mesh(geo,m);k.position.set(x,y,z);if(rx)k.rotation.x=rx;if(ry)k.rotation.y=ry;if(rz)k.rotation.z=rz;k.castShadow=true;(p||g).add(k);return k};
 const ao=new THREE.Mesh(new THREE.CircleGeometry(3.8,20),new THREE.MeshBasicMaterial({map:wheelAoTex(),transparent:true,depthWrite:false}));ao.rotation.x=-Math.PI/2;ao.position.y=.12;g.add(ao);
 // Scale S=8.1 maps 1.78m height to ~14.4 world units (authentic 1:1 scale beside 44-unit F1 car)
 const S=8.1,body=new THREE.Group();body.scale.setScalar(S);g.add(body);
 const stWide=pose===0?.145:pose===2?.155:.13;
 for(const s of[-1,1]){
  add(new THREE.BoxGeometry(.11,.13,.27),boot,s*stWide,.065,.04,body,0,s*.1,0);
  add(new THREE.BoxGeometry(.115,.03,.28),acc,s*stWide,.015,.04,body,0,s*.1,0);
  add(new THREE.CylinderGeometry(.064,.054,.42,10),suit,s*stWide,.31,0,body,.02,0,s*-.03);
  add(new THREE.SphereGeometry(.070,10,8),dark,s*stWide,.51,.025,body);
  add(new THREE.CylinderGeometry(.084,.068,.44,10),suit,s*(stWide-.01),.70,0,body,-.02,0,s*.03);
 }
 const pelv=add(new THREE.SphereGeometry(.175,14,10),suit,0,.91,0,body);pelv.scale.set(1.12,.74,.78);
 const belt=add(new THREE.CylinderGeometry(.175,.17,.055,14),dark,0,.99,0,body);belt.scale.set(1.1,1,.78);
 add(new THREE.BoxGeometry(.08,.05,.04),gold,0,.99,.145,body);
 const upper=new THREE.Group();upper.position.set(0,1.01,0);body.add(upper);
 const tor=add(new THREE.CylinderGeometry(.205,.165,.46,14),suit,0,.23,0,upper);tor.scale.set(1.24,1,.76);
 const yoke=add(new THREE.SphereGeometry(.225,14,10),acc,0,.38,.01,upper);yoke.scale.set(1.28,.58,.74);
 // Sculpted carbon HANS device shoulder wings + race suit sponsor chest panel & piping
 for(const s of[-1,1])add(new THREE.BoxGeometry(.055,.045,.17),dark,s*.125,.455,.02,upper,.22,s*-.16,0);
 add(new THREE.BoxGeometry(.30,.095,.036),acc,0,.22,.146,upper);
 add(new THREE.BoxGeometry(.22,.038,.038),acc3,0,.13,.142,upper);
 add(new THREE.BoxGeometry(.025,.42,.03),dark,0,.22,.152,upper);
 const col=add(new THREE.TorusGeometry(.108,.036,8,16),dark,0,.48,0,upper,Math.PI/2+.08,0,0);col.scale.set(1.06,1.12,.95);
 const head=new THREE.Group();head.position.set(0,.52,0);upper.add(head);
 add(new THREE.CylinderGeometry(.062,.068,.11,10),dark,0,.03,0,head);
 const hs=add(new THREE.SphereGeometry(.148,18,14),helm,0,.15,.01,head,.04,0,0);hs.scale.set(.96,1.02,1.12);
 const hc=add(new THREE.CylinderGeometry(.118,.11,.10,12),helm,0,.085,.045,head,.18,0,0);hc.scale.set(.94,1,1.04);
 // Reflective tinted F1 visor + colored top visor strip + rear aero ducktail spoiler + chin air vent
 const hv=add(new THREE.CylinderGeometry(.145,.143,.074,18,1,false,-Math.PI*.48,Math.PI*.96),vis,0,.155,.024,head,.04,0,0);hv.scale.set(.99,1,1.08);
 add(new THREE.CylinderGeometry(.147,.147,.018,16,1,false,-Math.PI*.46,Math.PI*.92),acc,0,.194,.024,head,.04,0,0).scale.set(.99,1,1.08);
 add(new THREE.BoxGeometry(.045,.026,.02),dark,0,.075,.152,head);
 add(new THREE.BoxGeometry(.055,.03,.23),slotIdx?suit:acc,0,.288,.01,head);
 add(new THREE.BoxGeometry(.165,.035,.065),acc,0,.11,-.148,head,.34,0,0);
 const mkArm=s=>{
  const sh=new THREE.Group();sh.position.set(s*.26,.40,0);upper.add(sh);
  add(new THREE.SphereGeometry(.082,10,8),suit,0,0,0,sh);
  add(new THREE.CylinderGeometry(.058,.048,.29,10),suit,0,-.15,0,sh);
  const el=new THREE.Group();el.position.set(0,-.29,0);sh.add(el);
  add(new THREE.SphereGeometry(.048,8,6),acc,0,0,0,el);
  add(new THREE.CylinderGeometry(.046,.040,.25,10),suit,0,-.13,0,el);
  add(new THREE.CylinderGeometry(.046,.044,.045,10),acc,0,-.22,0,el);
  const gl=add(new THREE.SphereGeometry(.054,10,8),dark,0,-.275,0,el);gl.scale.set(1.05,.92,.85);
  return {sh,el};
 };
 const L=mkArm(1),R=mkArm(-1);
 const step=t=>{
  const br=Math.sin(t*2.1),sw=Math.sin(t*1.05);
  upper.position.y=1.01+br*.007;
  if(pose===0){
   upper.rotation.set(br*.015,sw*.07,0);
   head.rotation.set(Math.sin(t*1.3)*.04,Math.sin(t*.85)*.22,0);
   L.sh.rotation.set(-.58,.15,-.34);L.el.rotation.set(-1.38,-.35,-.92);
   R.sh.rotation.set(-.64,-.15,.34);R.el.rotation.set(-1.46,.35,.92);
  }else if(pose===1){
   const check=.5+.5*Math.sin(t*1.6);
   upper.rotation.set(-.03+br*.015,-.10+sw*.06,.02);
   head.rotation.set(-.04+check*.06,.16-check*.14,.03);
   L.sh.rotation.set(.08,.1,-.46);L.el.rotation.set(-.35,0,.95);
   R.sh.rotation.set(-1.25-check*.22,-.25,.28);R.el.rotation.set(-1.68-check*.18,.2,.42);
  }else if(pose===2){
   const pump=Math.max(0,Math.sin(t*2.4));
   upper.rotation.set(.03+br*.02,.14+sw*.08,-.05);
   head.rotation.set(-.05+pump*.05,-.12+sw*.16,-.04);
   L.sh.rotation.set(-.18,.08,-.22);L.el.rotation.set(-.45,0,.22);
   R.sh.rotation.set(-1.05-pump*.38,-.15,.34);R.el.rotation.set(-1.15-pump*.32,0,.18);
  }else{
   const tug=Math.sin(t*2.8)*.08;
   upper.rotation.set(.05+br*.015,sw*.05,0);
   head.rotation.set(.10-Math.sin(t*1.1)*.09,sw*.14,0);
   L.sh.rotation.set(-.52+tug,.28,-.22);L.el.rotation.set(-1.12,-.25,-.58);
   R.sh.rotation.set(-.52-tug,-.28,.22);R.el.rotation.set(-1.12,.25,.58);
  }
 };
 step(0);
 return {g,step,pose};
}

const LBLTEX={};
function mkLabel(txt,colHex){
 const key=txt+'_'+colHex;
 if(!LBLTEX[key]){
  const c=document.createElement('canvas');c.width=256;c.height=64;const x=c.getContext('2d');
  x.fillStyle='rgba(10,14,24,.82)';x.beginPath();x.roundRect(6,10,244,44,10);x.fill();
  x.strokeStyle='rgba(255,255,255,.32)';x.lineWidth=2;x.stroke();
  x.fillStyle=colHex||'#ff3b30';x.fillRect(12,16,8,32);
  x.fillStyle='#ffffff';x.font='800 24px "Segoe UI",Arial,sans-serif';x.textAlign='center';x.textBaseline='middle';
  x.fillText(String(txt||'DRIVER').toUpperCase().slice(0,13),134,33);
  const t=new THREE.CanvasTexture(c);t.anisotropy=4;LBLTEX[key]=t;
 }
 const sp=new THREE.Sprite(new THREE.SpriteMaterial({map:LBLTEX[key],transparent:true,depthTest:true,depthWrite:false}));
 sp.scale.set(26,6.5,1);sp.position.set(0,13.5,0);return sp;
}
let PTEX=null;
function partTex(){if(PTEX)return PTEX;const c=document.createElement('canvas');c.width=c.height=64;const x=c.getContext('2d'),g=x.createRadialGradient(32,32,0,32,32,32);g.addColorStop(0,'rgba(255,255,255,1)');g.addColorStop(.3,'rgba(255,255,255,.7)');g.addColorStop(.7,'rgba(255,255,255,.15)');g.addColorStop(1,'rgba(255,255,255,0)');x.fillStyle=g;x.fillRect(0,0,64,64);return PTEX=new THREE.CanvasTexture(c)}
class Parts{
 constructor(n,col,size,opts){
  opts=opts||{};
  this.n=n;this.p=new Float32Array(n*3).fill(-9999);this.v=new Float32Array(n*3);
  this.c=new Float32Array(n*3);this.sc=new Float32Array(n*3);this.ec=new Float32Array(n*3);
  this.al=new Float32Array(n);this.sz=new Float32Array(n).fill(1);this.bsz=new Float32Array(n).fill(1);
  this.t=new Float32Array(n);this.lt=new Float32Array(n);this.gy=new Float32Array(n).fill(-9999);
  this.i=0;this._act=0;
  this.baseCol=col!=null?col:0xffffff;this.endCol=opts.endCol!=null?opts.endCol:null;
  this.drag=opts.drag||0;this.bounce=opts.bounce||0;this.fade=opts.fade!==false;
  this.sizeGrow=opts.sizeGrow||0;this.floorY=opts.floorY!=null?opts.floorY:null;
  this._colTmp=new THREE.Color();this._colEnd=new THREE.Color();
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.BufferAttribute(this.p,3));
  g.setAttribute('color',new THREE.BufferAttribute(this.c,3));
  g.setAttribute('aAlpha',new THREE.BufferAttribute(this.al,1));
  g.setAttribute('aSize',new THREE.BufferAttribute(this.sz,1));
  const mat=new THREE.PointsMaterial({
   map:partTex(),color:0xffffff,size,vertexColors:true,transparent:true,
   opacity:opts.opacity!=null?opts.opacity:.85,
   blending:opts.blending||THREE.AdditiveBlending,depthWrite:false
  });
  mat.customProgramCacheKey=()=>'parts_v15';
  mat.onBeforeCompile=sh=>{
   sh.vertexShader=sh.vertexShader
    .replace('#include <color_pars_vertex>','attribute float aAlpha;\nattribute float aSize;\nvarying float vAlpha;\n#include <color_pars_vertex>')
    .replace('gl_PointSize = size;','vAlpha = aAlpha;\ngl_PointSize = size * aSize;');
   sh.fragmentShader=sh.fragmentShader
    .replace('#include <color_pars_fragment>','varying float vAlpha;\n#include <color_pars_fragment>')
    .replace('#include <color_fragment>','#include <color_fragment>\ndiffuseColor.a *= vAlpha;');
  };
  this.m=new THREE.Points(g,mat);this.m.frustumCulled=false;
 }
 clear(){
  this.p.fill(-9999);this.v.fill(0);this.t.fill(0);this.lt.fill(0);this.al.fill(0);this.sz.fill(1);this._act=0;
  const a=this.m.geometry.attributes;a.position.needsUpdate=true;a.aAlpha.needsUpdate=true;a.aSize.needsUpdate=true;
 }
 emit(x,y,z,vx,vy,vz,l,colHex,sizeMul,groundY){
  const k=this.i++%this.n,j=k*3,life=Math.max(.02,l||.5);
  this.p[j]=x;this.p[j+1]=y;this.p[j+2]=z;
  this.v[j]=vx;this.v[j+1]=vy;this.v[j+2]=vz;
  this.t[k]=life;this.lt[k]=life;
  this.bsz[k]=sizeMul||1;this.sz[k]=this.bsz[k];
  this.al[k]=this.m.material.blending===THREE.NormalBlending?.15:1;
  this.gy[k]=groundY!=null?groundY:(this.floorY!=null?this.floorY:y-1.2);
  const c0=this._colTmp.setHex(colHex!=null?colHex:this.baseCol);
  this.sc[j]=this.c[j]=c0.r;this.sc[j+1]=this.c[j+1]=c0.g;this.sc[j+2]=this.c[j+2]=c0.b;
  if(this.endCol!=null){const c1=this._colEnd.setHex(this.endCol);this.ec[j]=c1.r;this.ec[j+1]=c1.g;this.ec[j+2]=c1.b}
  else{this.ec[j]=c0.r;this.ec[j+1]=c0.g;this.ec[j+2]=c0.b}
  this._act=1;
 }
 step(dt,g){
  if(!this._act)return;
  let alive=0;
  const drag=this.drag>0?Math.exp(-dt*this.drag):1,isNorm=this.m.material.blending===THREE.NormalBlending,hasEnd=this.endCol!=null;
  for(let k=0;k<this.n;k++){
   if(this.t[k]<=0)continue;
   this.t[k]-=dt;const j=k*3;
   if(this.t[k]<=0){this.p[j+1]=-9999;this.al[k]=0;continue}
   alive++;
   this.v[j]*=drag;this.v[j+1]=this.v[j+1]*drag-(g||0)*dt;this.v[j+2]*=drag;
   this.p[j]+=this.v[j]*dt;this.p[j+1]+=this.v[j+1]*dt;this.p[j+2]+=this.v[j+2]*dt;
   if(this.bounce>0&&this.p[j+1]<this.gy[k]&&this.v[j+1]<0){
    this.p[j+1]=this.gy[k];this.v[j+1]=-this.v[j+1]*this.bounce;this.v[j]*=.84;this.v[j+2]*=.84;
   }
   const rem=clamp(this.t[k]/Math.max(.02,this.lt[k]),0,1),u=1-rem;
   const alpha=this.fade?(isNorm?Math.min(1,u*4.5)*Math.pow(rem,1.25):Math.pow(rem,.85)):1;
   this.al[k]=alpha;
   this.sz[k]=Math.max(.05,this.bsz[k]*(1+this.sizeGrow*u));
   if(hasEnd){
    this.c[j]=this.sc[j]+(this.ec[j]-this.sc[j])*u;
    this.c[j+1]=this.sc[j+1]+(this.ec[j+1]-this.sc[j+1])*u;
    this.c[j+2]=this.sc[j+2]+(this.ec[j+2]-this.sc[j+2])*u;
   }else{
    this.c[j]=this.sc[j];this.c[j+1]=this.sc[j+1];this.c[j+2]=this.sc[j+2];
   }
  }
  const a=this.m.geometry.attributes;
  a.position.needsUpdate=true;a.color.needsUpdate=true;a.aAlpha.needsUpdate=true;a.aSize.needsUpdate=true;
  if(!alive)this._act=0;
 }
}

// Pooled multi-color 3D radial Fireworks particle system (victory/podium celebration, zero GC churn)
class Fireworks{
 constructor(n,size){
  this.n=n;this.p=new Float32Array(n*3).fill(-9999);this.v=new Float32Array(n*3);this.c=new Float32Array(n*3);this.bc=new Float32Array(n*3);this.t=new Float32Array(n);this.lt=new Float32Array(n);this.i=0;this.active=0;
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.BufferAttribute(this.p,3));
  g.setAttribute('color',new THREE.BufferAttribute(this.c,3));
  this.m=new THREE.Points(g,new THREE.PointsMaterial({map:partTex(),size:size||5.8,vertexColors:true,transparent:true,opacity:.96,blending:THREE.AdditiveBlending,depthWrite:false,fog:false}));
  this.m.frustumCulled=false;
 }
 burst(x,y,z,colHex,count){
  const col=new THREE.Color(colHex||0xffd43b),col2=col.clone().lerp(new THREE.Color(0xffffff),.42),cnt=count||56;
  for(let q=0;q<cnt;q++){
   const k=this.i++%this.n,j=k*3,th=Math.random()*TAU,ph=Math.acos(rnd(-1,1)),sp=rnd(38,118);
   const vx=Math.sin(ph)*Math.cos(th)*sp,vy=Math.cos(ph)*sp+26,vz=Math.sin(ph)*Math.sin(th)*sp;
   const cc=q%3===0?col2:col;
   this.p[j]=x;this.p[j+1]=y;this.p[j+2]=z;this.v[j]=vx;this.v[j+1]=vy;this.v[j+2]=vz;
   this.bc[j]=this.c[j]=cc.r;this.bc[j+1]=this.c[j+1]=cc.g;this.bc[j+2]=this.c[j+2]=cc.b;
   this.t[k]=this.lt[k]=rnd(1.05,1.85);
  }
  this.active=1;
 }
 clear(){this.p.fill(-9999);this.t.fill(0);this.active=0;this.m.geometry.attributes.position.needsUpdate=true}
 step(dt){
  if(!this.active)return;let alive=0;const drag=Math.exp(-dt*1.35);
  for(let k=0;k<this.n;k++){
   if(this.t[k]<=0)continue;
   this.t[k]-=dt;const j=k*3;
   if(this.t[k]<=0){this.p[j+1]=-9999;continue}
   alive++;
   this.v[j]*=drag;this.v[j+1]=this.v[j+1]*drag-46*dt;this.v[j+2]*=drag;
   this.p[j]+=this.v[j]*dt;this.p[j+1]+=this.v[j+1]*dt;this.p[j+2]+=this.v[j+2]*dt;
   const life=clamp(this.t[k]/Math.max(.1,this.lt[k]),0,1),tw=life<.35?(.55+.45*Math.sin(this.t[k]*48+k)):1,fade=life*tw;
   this.c[j]=this.bc[j]*fade;this.c[j+1]=this.bc[j+1]*fade;this.c[j+2]=this.bc[j+2]*fade;
  }
  this.m.geometry.attributes.position.needsUpdate=true;
  this.m.geometry.attributes.color.needsUpdate=true;
  if(!alive)this.active=0;
 }
}

// Smooth natural rolling mountain ridge geometry (eliminates sharp angular pyramid peaks)
function mkMountainGeo(){
 const g=new THREE.SphereGeometry(1,16,10,0,TAU,0,Math.PI*.52),p=g.attributes.position;
 for(let i=0;i<p.count;i++){
  const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
  const ang=Math.atan2(z,x),ridge=1+.14*Math.sin(ang*3.0+y*2.8)+.08*Math.cos(ang*5.0-y*2.0);
  p.setX(i,x*ridge*.82);p.setZ(i,z*ridge*.82);p.setY(i,y-.42);
 }
 g.computeVertexNormals();return g;
}

