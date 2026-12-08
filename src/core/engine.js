/* Apex Formula GP · src/core/engine.js — Shared Core (Sfx, Car physics, AI, Pit stops, Phase 3 MP Sync, Game) */
// Fallback profiles if platform adapter (src/pc/pc.js or src/mobile/mobile.js) is not preloaded
const PERF_CFG={
 mobile:{dprCap:1.25,shadowSize:512,aniso:4,sparks:120,ersP:90,fire:75,smoke:110,hudMs:80,mmMs:100,crowdWave:false,fxVignette:false},
 desktop:{dprCap:1.5,shadowSize:2048,aniso:16,sparks:400,ersP:300,fire:180,smoke:280,hudMs:33,mmMs:50,crowdWave:true,fxVignette:true}
};
// Phase 3: Cross-Play Multiplayer (STUN + public TURN relay) & Fixed-Timestep Physics Tuning
const NET_CFG={fixedDt:1/60,maxSubSteps:4,sendHz:20,interpMs:90,maxExtrapMs:120,snapDist:130,pingMs:1500,peerOpts:{
 debug:1,pingInterval:5000,config:{
  iceServers:[
   {urls:'stun:stun.l.google.com:19302'},
   {urls:'stun:stun1.l.google.com:19302'},
   {urls:'stun:stun2.l.google.com:19302'},
   {urls:'stun:stun.cloudflare.com:3478'},
   {urls:'turn:openrelay.metered.ca:80',username:'openrelayproject',credential:'openrelayproject'},
   {urls:'turn:openrelay.metered.ca:443',username:'openrelayproject',credential:'openrelayproject'},
   {urls:'turn:openrelay.metered.ca:443?transport=tcp',username:'openrelayproject',credential:'openrelayproject'}
  ],iceCandidatePoolSize:4
 }
}};
// Sfx engine is loaded from src/core/audio.js (V6 Turbo-Hybrid, Doppler passing & trackside ambience)
class Car{
 constructor(team,tire,isP,skill,line,drv,customTm,customNum){const dIdx=drv||0,dNum=customNum!=null?customNum:((DR[team]&&DR[team][dIdx])?DR[team][dIdx][1]:1);Object.assign(this,{team,tire,usedTires:new Set([tire]),isP,skill,line,x:0,y:0,a:0,vx:0,vy:0,steer:0,thr:0,brk:0,ers:100,ersOn:false,ersActive:false,drs:false,drsOpen:0,drsAv:false,boost:false,boostOpen:0,brakeHeat:0,_lastGear:1,wear:0,dmg:0,dmgParts:{fw:0,rw:0,fl:0,fr:0,rl:0,rr:0,sideL:0,sideR:0,engine:0,floor:0},wheelsLost:[false,false,false,false],tyreTemp:[78,78,78,78],brakeTemp:[310,310,310,310],engineTemp:98,gripPct:100,spinRate:0,spinT:0,secTimes:[0,0,0],curSec:0,secStart:0,prevLap:0,_fwOff:false,_rwOff:false,dnf:false,towT:0,towed:false,warm:0,lap:-1,maxLap:-1,idx:0,pidx:0,best:1e9,lapStart:0,laps:[],fin:null,topV:0,rpm:.3,gear:1,spd:0,prog:0,gap:0,d:0,_prevD:0,slip:0,pits:0,pitDone:false,inPit:false,pos:1,ws:0,ey:0,pitL:0,drv:dIdx,hold:false,pitS:0,pitT:0,pitWait:0,pitStackT:0,pitStuckT:0,stopFor:0,pitAt:.70+(team%4)*.03+Math.random()*.04,lastPitLap:-2,evadeOff:0,sAdd:0,bAs:0});this.o=mkCar(customTm||TEAMS[team],tire,dNum)}
 _worldPt(lx,ly,lz,out){
  const a=this.a,fx=Math.cos(a),fy=Math.sin(a),rx=-fy,ry=fx,o=out||(this._wp||(this._wp={x:0,y:0,z:0}));
  o.x=this.x+fx*lx+rx*lz;o.y=(this.ey||0)+(this.pitL||0)+ly;o.z=this.y+fy*lx+ry*lz;
  return o;
 }
 _exhaustPt(out){
  const o=this.o;
  if(o&&o.ex&&o.ex.parent)return this._worldPt(o.ex.position.x-.85,o.ex.position.y+.03,o.ex.position.z,out);
  const bl=!!(o&&o.isBlender);
  return this._worldPt(bl?-18.45:-19.5,bl?3.28:3.9,0,out);
 }
 _wheelXZ(idx){
  const o=this.o;
  if(o&&o.wheels&&o.wheels[idx]&&o.wheels[idx].parent){const p=o.wheels[idx].position;return[p.x,p.z]}
  const bl=!!(o&&o.isBlender);
  return(bl?[[14.6,6.25],[14.6,-6.25],[-14.8,5.95],[-14.8,-5.95]]:[[12.2,6.6],[12.2,-6.6],[-11.8,6.7],[-11.8,-6.7]])[idx];
 }
 update(dt,G){
  const T=G.T,N=T.N,tc=TIRES[this.tire],st=G.set.steer;
  const prevD=this._prevD!=null?this._prevD:this.d;
  this.pidx=this.idx;this.idx=T.near(this.x,this.y,this.idx);
  if(this.pidx>N*.8&&this.idx<N*.2){this.lap++;if(this.lap>this.maxLap){this.maxLap=this.lap;G.cross(this)}}else if(this.pidx<N*.2&&this.idx>N*.8)this.lap--;
  const i=this.idx,u=i>N/2?i-N:i,po=T.pitOff(i),ap=T.pitApron(i);
  let d=T.side(this.x,this.y,i);
  // Active Pit Entry Gate (blocks race-start / Lap 0 accidental or abusive pit entry) + Solid Pit Wall + Garage Outer Boundary
  const ps=T.ps||1,sd=d*ps,prevSD=prevD*ps,wallD=54+T.S,gateShut=!!(G.pitGateClosed&&G.pitGateClosed(this));
  if(po!=null&&ap){
   if(gateShut&&u>=-T.pe-2&&u<=-T.pe+22&&sd>T.hw+2){
    d=ps*(T.hw+2);this.x=T.x[i]-T.ty[i]*d;this.y=T.y[i]+T.tx[i]*d;
    const nx=-T.ty[i]*ps,ny=T.tx[i]*ps,vn=this.vx*nx+this.vy*ny;
    if(vn>0){this.vx-=1.25*vn*nx;this.vy-=1.25*vn*ny;this.vx*=.88;this.vy*=.88}
    if(this.isP&&(G._pgWarn||0)<=0){G._pgWarn=2.5;G.msg('PIT ENTRY GATE CLOSED AT RACE START','warn')}
   }else if(u>=-T.pe+22&&u<=T.px-22){
    if(prevSD<=wallD&&sd>wallD-4){
     d=ps*(wallD-4);this.x=T.x[i]-T.ty[i]*d;this.y=T.y[i]+T.tx[i]*d;
     const nx=-T.ty[i]*ps,ny=T.tx[i]*ps,vn=this.vx*nx+this.vy*ny;
     if(vn>0){this.vx-=1.25*vn*nx;this.vy-=1.25*vn*ny;this.vx*=.85;this.vy*=.85;const dm=(G.sel&&G.sel.dmg)||'reduced',thrV=dm==='realistic'?32:65;if(vn>thrV){const h=clamp((vn-thrV)/(dm==='realistic'?360:520),.04,.65);G.hit(this,h,nx,ny);if(this.isP){G.sfx.crash(Math.min(1,vn/200),h);if(dm!=='off')G.msg('PIT WALL IMPACT','warn')}}}
    }else if(prevSD>wallD&&sd<wallD+4){
     d=ps*(wallD+4);this.x=T.x[i]-T.ty[i]*d;this.y=T.y[i]+T.tx[i]*d;
     const nx=T.ty[i]*ps,ny=-T.tx[i]*ps,vn=this.vx*nx+this.vy*ny;
     if(vn>0){this.vx-=1.2*vn*nx;this.vy-=1.2*vn*ny}
    }else if(prevSD>wallD&&sd>ap[1]-5){
     // Keep pitting cars cleanly inside the working bay apron (never clip garages or static garage crew)
     d=ps*(ap[1]-5);this.x=T.x[i]-T.ty[i]*d;this.y=T.y[i]+T.tx[i]*d;
     const nx=-T.ty[i]*ps,ny=T.tx[i]*ps,vn=this.vx*nx+this.vy*ny;
     if(vn>0){this.vx-=1.15*vn*nx;this.vy-=1.15*vn*ny}
    }
   }
  }
  this.d=d;this._prevD=d;
  const ad=Math.abs(d);
  this.inPit=!!(po!=null&&ap&&!gateShut&&d*ps>wallD+1&&d*ps<=ap[1]+2);
  let sg=1,roll=0;const snD=Math.sign(d)||1,GV=T.gvAt(i,snD);if(!this.inPit){if(ad>GV){sg=.32;roll=1.6}else if(ad>T.pw){sg=.5;roll=.7}else if(ad>T.hw)sg=.95}
  const BW=T.bwAt(i,snD);if(ad>BW){const sn=snD,nx=-T.ty[i]*sn,ny=T.tx[i]*sn,vn=this.vx*nx+this.vy*ny;this.x=T.x[i]-T.ty[i]*BW*sn;this.y=T.y[i]+T.tx[i]*BW*sn;this._prevD=this.d=BW*sn;
   if(vn>0){this.vx-=1.3*vn*nx;this.vy-=1.3*vn*ny;this.vx*=.75;this.vy*=.75;const dm=(G.sel&&G.sel.dmg)||'reduced',thrV=dm==='realistic'?30:68;if(vn>thrV){const h=clamp((vn-thrV)/(dm==='realistic'?320:480),.05,.75);G.hit(this,h,nx,ny);if(this.isP){G.sfx.crash(Math.min(1,vn/200),h);if(dm!=='off')G.msg(h>.28?'HEAVY BARRIER IMPACT — DAMAGE!':'BARRIER IMPACT: WING / FLOOR DAMAGE','warn')}}}}
  if(this.isP&&G.state!=='done2'&&G.doneT<0)G.ctrlP(this,dt);else G.ctrlAI(this,dt);
  let fx=Math.cos(this.a),fy=Math.sin(this.a),vf=this.vx*fx+this.vy*fy;
  const av=Math.abs(vf),dp=this.dmgParts||(this.dmgParts={fw:0,rw:0,fl:0,fr:0,rl:0,rr:0,sideL:0,sideR:0,engine:0,floor:0});
  const wl=this.wheelsLost||(this.wheelsLost=[false,false,false,false]);
  // Per-corner tyre & brake thermal simulation + engine temp affecting grip
  const corLoad=clamp(Math.abs(this.steer)*(av/260),0,1.4),stSign=Math.sign(this.steer);
  let tSum=0,tCnt=0;
  for(let q=0;q<4;q++){
   const isR=(q===1||q===3),loadMul=stSign!==0&&((stSign>0)!==isR)?1.32:.88;
   const eqT=58+clamp(av/340,0,1)*28+corLoad*24*loadMul+((this.slip||0)/42)*18+(this.brk>.2?9*this.brk:0)+(sg<.85?8:0);
   this.tyreTemp[q]+=(eqT-this.tyreTemp[q])*Math.min(1,dt*(this.spd>15?.38:.14));
   const bHeat=this.brk>.15&&vf>35?640*this.brk*clamp(vf/280,.2,1.15):0;
   const eqB=180+bHeat-clamp(av/360,0,1)*75;
   this.brakeTemp[q]+=(eqB-this.brakeTemp[q])*Math.min(1,dt*(bHeat>0?1.8:.42));
   if(!wl[q]){tSum+=this.tyreTemp[q];tCnt++}
  }
  const eqE=88+clamp(this.rpm,0,1.2)*26+(this.ersActive?8:0)+(dp.engine||0)*32-clamp(av/380,0,1)*7;
  this.engineTemp+=(eqE-this.engineTemp)*Math.min(1,dt*.45);
  const avgT=tCnt?tSum/tCnt:85;
  const tGrip=avgT<75?clamp(.86+(avgT-50)/25*.14,.86,1):avgT<=108?1:clamp(1-(avgT-108)/35*.22,.78,1);
  // 3-stage F1 tyre degradation curve + structural damage + lost wheel handling penalties
  const w=this.wear,wMul=w<.6?1-.08*(w/.6):w<.8?.92-.16*((w-.6)/.2):.76-.34*((w-.8)/.2);
  const lostL=(wl[0]||wl[2])?1:0,lostR=(wl[1]||wl[3])?1:0,lostCnt=(wl[0]?1:0)+(wl[1]?1:0)+(wl[2]?1:0)+(wl[3]?1:0);
  const wheelMul=lostCnt>=2?.22:lostCnt===1?.48:1;
  const aeroMul=clamp(1-.18*(dp.fw||0)-.14*(dp.rw||0)-.10*(dp.floor||0),.42,1);
  const grip=tc.g*wMul*(.90+.10*this.warm)*tGrip*aeroMul*(1-.20*this.dmg)*wheelMul*sg;
  this.gripPct=Math.round(clamp(grip/Math.max(.1,tc.g),.08,1.08)*100);
  const maxLat=grip*(212+.00108*(1-.50*this.dmg)*vf*vf);
  const brkStab=1-.24*clamp(this.brk,0,1);
  if(this.spinT>0){this.spinT=Math.max(0,this.spinT-dt);this.a+=this.spinRate*dt;this.spinRate*=Math.exp(-dt*2.9)}
  const spinCtrl=this.spinT>0?clamp(1-this.spinT*.65,.22,1):1;
  const yawMax=Math.min(av/21*.58,.88*maxLat/Math.max(av,42))*brkStab*spinCtrl;
  const pull=(lostL-lostR)*-.28+((dp.fl||0)-(dp.fr||0))*-.08;
  let effSteer=clamp(this.steer+(this.sAdd||0)+pull,-1.25,1.25);
  if(this.isP&&Math.abs(this.steer)>.06&&Math.sign(effSteer)!==Math.sign(this.steer))effSteer=this.steer*.45;
  this.a+=effSteer*st*yawMax*clamp(vf/15,-1,1)*dt;
  fx=Math.cos(this.a);fy=Math.sin(this.a);const rx=-fy,ry=fx;
  vf=this.vx*fx+this.vy*fy;let vl=this.vx*rx+this.vy*ry,ac=0;
  // Realistic F1 8-speed power-limited torque taper (crisp 1-4 pull, strong 5-7 climb to 305+ km/h Gear 8 on Sepang straights, 345+ km/h DRS+ERS)
  const gIdx=clamp((this.gear||1)-1,0,7);
  const GT=[1.08,.99,.92,.85,.79,.73,.68,.61];
  if(this._shiftCut>0)this._shiftCut=Math.max(0,this._shiftCut-dt);
  if(this.thr>0&&!(this._shiftCut>0))ac+=Math.min(92*GT[gIdx]*this.thr,146*grip)*(1-.28*(dp.engine||0));
  let ersAct=false;
  if(this.ersOn&&this.ers>0){ac+=18*clamp(1-vf/580,.35,1);this.ers=Math.max(0,this.ers-12*dt);ersAct=true}
  ac-=(this.drs?.000236:.000268)*(1+.3*this.dmg)*vf*Math.abs(vf)+(roll+lostCnt*1.8)*.9*vf;
  if(lostCnt>=1&&vf>165)vf=Math.max(165,vf-95*dt);
  if(this.brk>0&&vf>2){ac-=242*Math.min(1.05,grip)*this.brk;if(vf>60)this.ers=Math.min(100,this.ers+20*dt*this.brk)}
  else if(this.brk>0&&this.thr==0)ac-=vf>-70?70*this.brk:0;else if(this.thr==0)ac-=10*Math.sign(vf);
  vf+=ac*dt;
  // Crisp F1 lateral traction recovery & slip damping (reduces drift slide under heavy cornering/braking)
  vl+=clamp(-vl/dt,-maxLat*1.12,maxLat*1.12)*dt;
  vl*=Math.exp(-dt*(3.6+2.2*grip));
  const slip=this.slip=Math.abs(vl);
  vf-=Math.sign(vf)*Math.min(slip*.85,120)*dt*.5;if(this.inPit&&vf>111)vf=Math.max(111,vf-500*dt);
  // FIA VSC (180 km/h) & SC catch-up speed limiter (smooth like pit limiter, prevents illegal speeding/overtaking)
  if(G.state==='race'&&G.fia&&!this.inPit){
   if(G.fia.mode==='vsc'&&vf>250)vf=Math.max(250,vf-420*dt);
   else if(G.fia.mode==='sc'&&vf>295)vf=Math.max(295,vf-380*dt);
  }
  this.vx=fx*vf+rx*vl;this.vy=fy*vf+ry*vl;this.x+=this.vx*dt;this.y+=this.vy*dt;
  this.spd=Math.hypot(this.vx,this.vy);this.topV=Math.max(this.topV,this.spd*.72);
  if(G.state==='race'&&!this.dnf&&this.lap>=0){const sec=Math.min(2,Math.floor(this.idx/N*3));if(sec>this.curSec&&sec-this.curSec===1){this.secTimes[this.curSec]=G.raceT-(this.secStart||this.lapStart||0);this.secStart=G.raceT;this.curSec=sec}}
  // Distance-normalized tyre wear per lap (Soft ~5-10 laps, Medium ~10-15 laps, Hard ~15-20 laps; 0% stationary)
  if(this.spd>2&&!this.inPit){const stress=.84+Math.abs(this.steer)*av/400+slip/110+(this.brk>0?.24:0);this.wear=Math.min(1,this.wear+(this.spd*dt/T.L)*tc.w*stress)}
  this.warm=Math.min(1,this.warm+dt/tc.t*(1+slip/60));if(!this.ersOn)this.ers=Math.min(100,this.ers+1.2*dt);
  // Realistic F1 8-speed ratios (km/h: G1<=102, G2<=141, G3<=179, G4<=215, G5<=249, G6<=281, G7<=305, G8 305-360+ km/h on long straights) with hysteresis
  const UP=[142,196,248,298,346,390,424,515],DN=[0,120,170,218,266,310,354,394];
  let g=clamp((this.gear||1)-1,0,7);
  while(g<7&&this.spd>UP[g])g++;
  while(g>0&&this.spd<DN[g])g--;
  const newGear=g+1;
  if(this._lastGear!=null&&newGear!==this._lastGear){
   if(newGear>this._lastGear){this._shiftCut=.055;this.rpm=Math.max(.52,this.rpm-.28)}
   else{this._revBlip=.09;this.rpm=Math.min(1.02,this.rpm+.20)}
  }
  this.gear=newGear;
  const lo=g?DN[g]:0,hi=UP[g],gFrac=clamp((this.spd-lo)/Math.max(1,hi-lo),0,1);
  if(this._revBlip>0)this._revBlip=Math.max(0,this._revBlip-dt);
  const tgtRpm=(g?.50:.26)+(g?.50:.74)*gFrac+(this._revBlip>0?.14:0);
  this.rpm+=(tgtRpm-this.rpm)*Math.min(1,dt*(newGear===1?12:14));
  this.drsOpen+=((this.drs?1:0)-this.drsOpen)*Math.min(1,dt*10);
  this.ersActive=ersAct;
  const wantBoost=!!(ersAct||this.boost);
  this.boostOpen+=((wantBoost?1:0)-this.boostOpen)*Math.min(1,dt*10);
  const brkLoad=(this.brk>.12&&this.spd>45)?clamp(this.brk*(this.spd/340),0,1):0;
  const bRate=brkLoad>this.brakeHeat?dt*4.2:dt*(.55+this.spd/360);
  this.brakeHeat+=(brkLoad-(this.brakeHeat||0))*Math.min(1,bRate);
  const ey=this.ey,floorY=ey+.15,SC=[0xfff6d6,0xffd040,0xff7a1a,0xff3808];
  if(this._lastGear!=null&&this.gear<this._lastGear&&this.spd>95&&G.fire){
   const ep=this._exhaustPt();
   for(let q=0;q<5;q++)G.fire.emit(ep.x+rnd(-.4,.4),ep.y+rnd(-.2,.2),ep.z+rnd(-.4,.4),-fx*(this.spd*.22+65)+rnd(-12,12),rnd(4,16),-fy*(this.spd*.22+65)+rnd(-12,12),rnd(.14,.22),q<2?0xfff2b0:0xff6a14,rnd(.85,1.25));
  }else if(this.thr<.08&&this.brk>.2&&this.rpm>.55&&this.spd>135&&Math.random()<.16&&G.fire){
   const ep=this._exhaustPt();
   G.fire.emit(ep.x,ep.y,ep.z,-fx*(this.spd*.2+55)+rnd(-10,10),rnd(3,12),-fy*(this.spd*.2+55)+rnd(-10,10),rnd(.10,.18),0xff8c24,rnd(.75,1.05));
  }
  this._lastGear=this.gear;
  if(ersAct&&this.spd>40){
   const ep=this._exhaustPt();
   for(let q=0;q<2;q++)G.ersP.emit(ep.x,ep.y,ep.z,-fx*(this.spd*.3+40)+rnd(-15,15),rnd(0,12),-fy*(this.spd*.3+40)+rnd(-15,15),rnd(.32,.48),q%2?0x38b6ff:0x92e6ff);
   if(this.thr>.7&&G.fire&&Math.random()<.45)G.fire.emit(ep.x,ep.y,ep.z,-fx*(this.spd*.25+60)+rnd(-8,8),rnd(2,10),-fy*(this.spd*.25+60)+rnd(-8,8),.14,Math.random()<.5?0x66d8ff:0xffe8a0,.9);
  }
  const e1=T.ey[(i+1)%N]-2*T.ey[i]+T.ey[(i+N-1)%N];
  if(this.spd>150&&(G.state==='menu'||G.state==='setup'?Math.random()<.04:ad>T.hw&&ad<T.hw+9&&Math.random()<.35)){
   const sp=this._worldPt(-13,.75,rnd(-3,3));
   G.sparks.emit(sp.x,sp.y,sp.z,-fx*this.spd*.22+rnd(-30,30),rnd(20,80),-fy*this.spd*.22+rnd(-30,30),.48,SC[Math.random()*SC.length|0],1,floorY);
  }
  if((this.spd>215&&Math.abs(e1)>.025&&Math.random()<.48)||(this.spd>315&&Math.random()<(this.spd-300)/420)){
   for(let q=0;q<3;q++){
    const sp=this._worldPt(-13.5,.65,rnd(-3.5,3.5));
    G.sparks.emit(sp.x,sp.y,sp.z,-fx*this.spd*.26+rnd(-40,40),rnd(22,88),-fy*this.spd*.26+rnd(-40,40),rnd(.35,.5),SC[Math.random()*SC.length|0],rnd(.85,1.25),floorY);
   }
  }
  if(ad>BW-16&&this.spd>95&&Math.random()<.65){
   const sn=Math.sign(d),wp=this._worldPt(rnd(-6,6),2.0,sn*9);
   for(let q=0;q<2;q++)G.sparks.emit(wp.x,wp.y,wp.z,-fx*this.spd*.2+rnd(-32,32),rnd(14,72),-fy*this.spd*.2+rnd(-32,32),.45,SC[Math.random()*SC.length|0],1,floorY);
  }
  if((slip>42||(this.brk>.85&&vf>165)||(this.thr>.85&&vf>8&&vf<95&&slip>18))&&sg>.9){
   this.lsk=this.lsk||{};
   for(const idx of[2,3]){
    const [lx,lz]=this._wheelXZ(idx),wp=this._worldPt(lx,1.2,lz),l=this.lsk[idx];
    if(l&&Math.hypot(wp.x-l[0],wp.z-l[1])<30)G.skid(l[0],l[1],wp.x,wp.z,ey);
    this.lsk[idx]=[wp.x,wp.z];
    if(G.smoke&&Math.random()<.48)G.smoke.emit(wp.x,ey+1.3,wp.z,-fx*this.spd*.12+rnd(-14,14),rnd(8,22),-fy*this.spd*.12+rnd(-14,14),rnd(.55,.85),0xdbe2ec,rnd(.85,1.15));
   }
  }else this.lsk=null;
  if(this.brk>.78&&vf>135&&sg>.9&&G.smoke&&Math.random()<.45){
   for(const idx of[0,1]){
    const [lx,lz]=this._wheelXZ(idx),wp=this._worldPt(lx,.9,lz);
    G.smoke.emit(wp.x,wp.y,wp.z,-fx*this.spd*.1+rnd(-12,12),rnd(8,20),-fy*this.spd*.1+rnd(-12,12),rnd(.45,.72),0xe8edf4,rnd(.75,1.0));
   }
  }
  if(sg<.85&&this.spd>45&&G.smoke&&Math.random()<.42){
   const dustCol=sg<.4?0x7d8a68:0xc8b48a;
   for(const idx of[2,3]){
    const [lx,lz]=this._wheelXZ(idx),wp=this._worldPt(lx,1.0,lz);
    G.smoke.emit(wp.x,wp.y,wp.z,-fx*this.spd*.15+rnd(-16,16),rnd(10,28),-fy*this.spd*.15+rnd(-16,16),rnd(.55,.9),dustCol,rnd(.9,1.25));
   }
  }
  const engDmg=Math.max(this.dmg||0,(this.dmgParts&&this.dmgParts.engine)||0);
  const ckView=this.isP&&(G.view===2||G.view===3)&&this.spd<25;
  if(engDmg>=.35&&G.smoke&&Math.random()<clamp((engDmg-.25)*.9,.12,.72)*(ckView?.35:1)){
   const ep=this._worldPt(-9.0+rnd(-1.5,1.5),3.3,rnd(-1.1,1.1));
   G.smoke.emit(ep.x,ep.y,ep.z,-fx*this.spd*.18+rnd(-12,12),rnd(16,36),-fy*this.spd*.18+rnd(-12,12),rnd(.75,1.25),engDmg>.65?0x1a1c22:0x343840,rnd(.95,1.35));
  }
  if(engDmg>=.65&&G.fire&&Math.random()<clamp((engDmg-.55)*1.4,.25,.85)){
   const fp=this._worldPt(-9.2+rnd(-1.5,1.0),3.1,rnd(-1.0,1.0));
   const fc=[0xffdd55,0xff6a14,0xe02208][Math.random()*3|0];
   G.fire.emit(fp.x,fp.y,fp.z,-fx*this.spd*.2+rnd(-14,14),rnd(18,42),-fy*this.spd*.2+rnd(-14,14),rnd(.18,.36),fc,rnd(.85,1.35));
   if(Math.random()<.25)G.sparks.emit(fp.x,fp.y,fp.z,-fx*this.spd*.22+rnd(-24,24),rnd(12,48),-fy*this.spd*.22+rnd(-24,24),.42,0xffb43c,.8,floorY);
  }
 }
 sync(G,dt){const o=this.o,T=G.T,i=this.idx,j=(i+1)%T.N,k=(i+T.N-1)%T.N;this.ey+=(T.ey[i]-this.ey)*Math.min(1,dt*14);this.pitL+=((this.hold?3:0)-this.pitL)*Math.min(1,dt*10);
  if(!o||!o.g)return;
  const wl=this.wheelsLost,dp=this.dmgParts||{};
  const dropY=(wl&&(wl[0]||wl[1]||wl[2]||wl[3]))?-.52:0;
  const tiltX=wl?(((wl[0]?1:0)+(wl[2]?1:0))-((wl[1]?1:0)+(wl[3]?1:0)))*.055:0;
  o.g.position.set(this.x,this.ey+this.pitL+dropY,this.y);o.g.rotation.y=-this.a;o.g.rotation.x=tiltX;o.g.rotation.z=Math.atan2(T.ey[j]-T.ey[k],T.ds[k]+T.ds[i]);
  this.ws+=this.spd/3.7*dt;
  if(o.sp)for(const s of o.sp)s.rotation.z=-this.ws;
  if(o.fwL)for(const f of o.fwL)f.rotation.y=-this.steer*.4;
  if(o.sw)o.sw.rotation.x=-this.steer*.55;
  if(o.bd&&o.bd.length){
   const h=clamp(this.brakeHeat||0,0,1),bc=Car._bc||(Car._bc=new THREE.Color()),bc2=Car._bc2||(Car._bc2=new THREE.Color());
   if(h<.33)bc.setHex(0x221008).lerp(bc2.setHex(0xb81d00),h/.33);
   else if(h<.66)bc.setHex(0xb81d00).lerp(bc2.setHex(0xff5a0a),(h-.33)/.33);
   else bc.setHex(0xff5a0a).lerp(bc2.setHex(0xffb428),(h-.66)/.34);
   for(const m of o.bd)m.color.copy(bc);
  }
  const hasNewRW=!!(o.rw&&o.rw.parent);
  const rearOpen=Math.max(this.drsOpen||0,(this.boostOpen||0)*.78);
  const frontOpen=Math.max((this.drsOpen||0)*.90,this.boostOpen||0);
  if(o.flap)o.flap.rotation.z=hasNewRW?rearOpen*.38:-rearOpen*.65;
  if(o.fwFlaps&&o.fwFlaps.length){for(let q=0;q<o.fwFlaps.length;q++)o.fwFlaps[q].rotation.z=frontOpen*(q===0?.28:.38)}
  if(o.fw){const fwD=dp.fw||0;o.fw.visible=fwD<.55;o.fw.rotation.x=fwD*.24;o.fw.scale.z=1-.38*fwD;o.fw.position.y=-fwD*.42}
  if(o.rw){const rwD=dp.rw||0;o.rw.visible=rwD<.58;o.rw.rotation.x=-rwD*.26;o.rw.scale.z=1-.25*rwD}
  if(o.nose){const fwD=dp.fw||0;o.nose.scale.x=1-.12*fwD;o.nose.rotation.z=-fwD*.08}
  if(o.sidepodL){const sL=dp.sideL||0;o.sidepodL.scale.z=1-.24*sL;o.sidepodL.rotation.x=sL*.08}
  if(o.sidepodR){const sR=dp.sideR||0;o.sidepodR.scale.z=1-.24*sR;o.sidepodR.rotation.x=-sR*.08}
  if(o.wheels){for(let idx=0;idx<o.wheels.length;idx++){const w=o.wheels[idx];if(w)w.visible=!(wl&&wl[idx])}}
  if(o.rl)o.rl.color.setHex(this.brk>0?0xff2222:this.ersActive?0x66ccff:0x550000);
  if(o.tcm)o.tcm.color.setHex(TIRES[this.tire].c)}
}

class Game{
 constructor(){
  this.set={ev:.7,sv:.7,mu:false,shadows:true,shq:'low',rt:true,res:1,detail:'high',gfx:'balanced',fpsCap:120,fov:75,steer:1,line:true,bsz:1.15,dbg:false};this.sel={team:0,tire:'M',track:0,laps:3,mode:0};
  const plat=this.plat=window.APEX_PLATFORM||null;
  const isMob=this.isMob=plat?!!plat.isMobile:('ontouchstart' in window||navigator.maxTouchPoints>0||Math.min(innerWidth,innerHeight)<=600);
  if(isMob){this.set.shq='low';this.set.rt=false}
  this.view=plat&&plat.defaultCam!=null?plat.defaultCam:1;this.keys={};this.sfx=new Sfx();this.sfx.ev=.7;this.sfx.sv=.7;this.sfx.mode='v8';this.sfx.mus=true;this.state='menu';this.cars=[];this.cam={a:0};this.laps=3;this.msgT=0;this.tick=0;this.acc=0;this.rtt=0;this.netHz=0;this._netCnt=0;this._netSec=0;this._pingT=0;this._orderBuf=[];this._lastFov=70;this._rlDirty=true;this._lastRender=0;this._shTick=0;this._mcTgt=new THREE.Vector3();this._mcRecent=[];
  const prof=this.prof=(plat&&plat.perf)||PERF_CFG[isMob?'mobile':'desktop'];
  if(prof.defaultFpsCap)this.set.fpsCap=prof.defaultFpsCap;
  const R=this.r=new THREE.WebGLRenderer({canvas:$('gl'),antialias:!isMob,powerPreference:'high-performance',stencil:false});R.shadowMap.enabled=true;R.shadowMap.type=THREE.PCFShadowMap;R.shadowMap.autoUpdate=false;R.shadowMap.needsUpdate=true;ANISO=Math.max(4,Math.min(prof.aniso,+R.capabilities.getMaxAnisotropy()||4));R.toneMapping=THREE.ACESFilmicToneMapping;R.toneMappingExposure=1.18;
  $('gl').addEventListener('webglcontextlost',e=>{e.preventDefault();this.ctxLost=true;this.msg('GRAPHICS CONTEXT LOST · RESTORING…','warn')},false);
  $('gl').addEventListener('webglcontextrestored',()=>{this.ctxLost=false;this.resize();this.clearFade();this.msg('GRAPHICS RESTORED')},false);
  {const es=new THREE.Scene(),eg=new THREE.SphereGeometry(50,24,16),ep=eg.attributes.position,ec=[],a1=new THREE.Color(0x82b4f2),a2=new THREE.Color(0xf5f8fc),a3=new THREE.Color(0x1b1e24),cc=new THREE.Color();
   for(let i=0;i<ep.count;i++){const y=ep.getY(i)/50;y>0?cc.copy(a2).lerp(a1,Math.pow(y,.55)):cc.copy(a2).lerp(a3,Math.min(1,-y*2.2));ec.push(cc.r,cc.g,cc.b)}eg.setAttribute('color',new THREE.Float32BufferAttribute(ec,3));
   es.add(new THREE.Mesh(eg,new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.BackSide})));
   const hb=new THREE.Mesh(new THREE.CylinderGeometry(48,48,14,24,1,true),new THREE.MeshBasicMaterial({color:new THREE.Color(1.45,1.5,1.58),side:THREE.BackSide}));hb.position.y=6;es.add(hb);
   const sn=new THREE.Mesh(new THREE.SphereGeometry(9,10,8),new THREE.MeshBasicMaterial({color:new THREE.Color(9,8.6,7.8)}));sn.position.set(28,34,18);es.add(sn);
   this.env=new THREE.PMREMGenerator(R).fromScene(es,.018).texture}
  this.scene=new THREE.Scene();this.scene.environment=this.env;this.camera=new THREE.PerspectiveCamera(70,1,.5,18000);
  this.hemi=new THREE.HemisphereLight(0xdff0ff,0x355a36,1.0);this.sun=new THREE.DirectionalLight(0xfff1d6,1.55);this.sun.castShadow=true;this.sun.shadow.mapSize.set(prof.shadowSize,prof.shadowSize);
  const sc=this.sun.shadow.camera;sc.left=sc.bottom=-220;sc.right=sc.top=220;sc.near=10;sc.far=1400;this.sun.shadow.bias=-.0004;this.pl=new THREE.PointLight(0xfff0cc,0,900);
  this.scene.add(this.hemi,this.sun,this.sun.target,this.pl);
  this.sparks=new Parts(prof.sparks,0xffb43c,2.2,{drag:1.4,bounce:.42,fade:true,sizeGrow:-.35,endCol:0xff3b10});this.ersP=new Parts(prof.ersP,0x38b6ff,2.6,{drag:2.0,fade:true,sizeGrow:.2,endCol:0x9ae6ff});this.smoke=new Parts(prof.smoke||(isMob?110:280),0xdbe2ec,isMob?5.2:7.2,{drag:2.8,fade:true,sizeGrow:1.4,blending:THREE.NormalBlending,opacity:.34});this.fire=new Parts(prof.fire||(isMob?75:180),0xff7020,isMob?3.2:3.8,{drag:3.4,fade:true,sizeGrow:-.25,endCol:0xcc1c04});this.fireworks=new Fireworks(isMob?240:480,isMob?5.2:6.6);this.scene.add(this.sparks.m,this.ersP.m,this.smoke.m,this.fire.m,this.fireworks.m);
  const SK=1400,spp=new Float32Array(SK*12).fill(-9999),sI=[];for(let i=0;i<SK;i++)sI.push(i*4,i*4+1,i*4+2,i*4,i*4+2,i*4+3);const sgm=new THREE.BufferGeometry();sgm.setAttribute('position',new THREE.BufferAttribute(spp,3));sgm.setIndex(sI);
  this.skP=spp;this.skI=0;this.skD=false;this.skM=new THREE.Mesh(sgm,new THREE.MeshBasicMaterial({color:0x08080a,transparent:true,opacity:.55,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2,side:THREE.DoubleSide}));this.skM.frustumCulled=false;this.scene.add(this.skM);
  this.comp=null;this.useBloom=false;this.tunK=0;this._v1=new THREE.Vector3();this._v2=new THREE.Vector3();this._hudT=0;this._hs={};
  const resize=()=>{const w=Math.max(1,(window.visualViewport&&window.visualViewport.width)||innerWidth),h=Math.max(1,(window.visualViewport&&window.visualViewport.height)||innerHeight),g=this.set.gfx||'balanced',cap=g==='maxfps'?.9:g==='ultra'?Math.min(1.5,this.prof.dprCap+.5):this.prof.dprCap,rs=clamp(this.set.res||1,.6,1.5);document.documentElement.style.setProperty('--vvh',Math.round(h)+'px');R.setPixelRatio(clamp((devicePixelRatio||1)*rs,.5,Math.min(cap*rs,1.5)));R.setSize(w,h,false);this.camera.aspect=w/h;this.camera.updateProjectionMatrix();if(this.show){this.show.cam.aspect=w/h;this.show.cam.updateProjectionMatrix()}};
  this.resize=resize;addEventListener('resize',resize);addEventListener('orientationchange',()=>{setTimeout(resize,120);setTimeout(resize,360)});if(window.visualViewport){window.visualViewport.addEventListener('resize',resize);window.visualViewport.addEventListener('scroll',resize)}resize();
  this.ui();this.loadP();this.syncSet();this.loadTrack(this.sel.track);this.spawnBG();this.makeShow();
  if(window.ASSETS)ASSETS.onReady(()=>{if(this.state==='menu'){this.loadTrack(this.sel.track);this.spawnBG();if(this.showMode&&this.show)this.showCar(this.sel.team,0)}});
  const joinQ=(new URLSearchParams(location.search).get('join')||'').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,4);
  if(joinQ.length===4){this.go('gate');if($('code'))$('code').value=joinQ;$('mps').textContent='Invite code '+joinQ+' ready — press Join'}else{this.go('main');try{if(localStorage.getItem('apexgp3d.newsRead')!==APP_VER)setTimeout(()=>{if(this.state==='menu'&&this.scr==='main')this.openNews(true)},360)}catch(e){}}
  addEventListener('keydown',e=>this.key(e,1));addEventListener('keyup',e=>this.key(e,0));
  this.last=performance.now();this._loop=t=>this.loop(t);requestAnimationFrame(this._loop);
 }
ui(){
  const S=this.set;this.hist=[];this.scr=null;this.flow={mode:'gp'};this.cs=new Set([0]);this.cirMulti=false;this.mpf=null;this.showMode=false;this.dailyActive=null;this.screens=['main','career','circuit','driver','custom','rset','ready','gate','msetup','lobby','exit'];Object.assign(this.sel,{drv:0,sess:'race',sa:'low',ba:'low',ln:'corner',ea:'on',dmg:'reduced',scMode:'auto',diff:'normal',mpai:'on',yr:2027,pname:'',eng:'v8',custom:{on:false,c:0xe10600,d:0xffd400,helm:0xf4f6f9,wc:0x1e222b,num:44}});setSeason(2027);this.sfx.mode='v8';
  this.career=typeof CareerManager!=='undefined'?new CareerManager():null;
  this.updateCareerBadge();
  if($('mpName'))$('mpName').oninput=e=>{this.sel.pname=e.target.value.trim().slice(0,14);this.saveP()};
  const chips=(el,arr,cls)=>{const k=el.dataset.k;arr.forEach(a=>{const b=document.createElement('button');b.className='btn sm'+(cls?' '+cls:'');b.innerHTML=a[1];if(a[2])b.style.cssText=a[2];b.dataset.v=a[0];b.onclick=()=>{this.sel[k]=a[0];if(k==='yr'){setSeason(a[0]);if(this.scr==='driver')this.driverUI()}if(k==='tire'&&this.show&&this.show.cur&&this.show.cur.tcm)this.show.cur.tcm.color.setHex(TIRES[a[0]].c);this.mark();this.saveP();if(this.scr==='ready')this.readyUI()};el.append(b)})};
  const tireItems=Object.keys(TIRES).map(k=>[k,`<span class="tc-top"><i class="tc-dot" style="background:${hex(TIRES[k].c)};color:${hex(TIRES[k].c)}"></i>${TIRES[k].n}</span><span class="tc-meta">${TIRES[k].meta.split('·')[1]||TIRES[k].meta}</span>`]);
  for(const id of['tires','tiresM'])if($(id))chips($(id),tireItems,'tchip');
  const lenItems=RACE_LENGTHS.map(r=>[r.v,`<span class="lc-n">${r.n}</span><span class="lc-s">${r.sub}</span>`]);
  for(const id of['lapc','lapm'])if($(id))chips($(id),lenItems,'lchip');
  for(const id of['diffr','diffm','diffc'])if($(id))chips($(id),[['easy','Easy'],['normal','Normal'],['hard','Hard']]);
  for(const id of['yrd','yrc'])if($(id))chips($(id),[[2026,'2026'],[2027,'2027']]);
  if($('mpaic'))chips($('mpaic'),[['on','On (Fill to '+TEAMS.length+')'],['off','Players only']]);
  if($('sessc'))chips($('sessc'),[['race','<span class="lc-n">Race</span><span class="lc-s">Direct grid · No prac</span>'],['practice','<span class="lc-n">Practice</span><span class="lc-s">Lap-free · Timed</span>'],['quali','<span class="lc-n">Qualifying</span><span class="lc-s">Solo grid shootout</span>'],['full','<span class="lc-n">Full Event</span><span class="lc-s">Prac → Quali → Race</span>']],'lchip');
  for(const id of['sac','bac','sar','bar2'])if($(id))chips($(id),[['off','Off'],['low','Low'],['high','High']]);
  for(const id of['lnc','lnr'])if($(id))chips($(id),[['off','Off'],['corner','Corners'],['full','Full lap']]);for(const id of['eac','ear'])if($(id))chips($(id),[['off','Off'],['on','Auto']]);
  for(const id of['dmgc','dmgr'])if($(id))chips($(id),[['off','Off'],['reduced','Reduced'],['realistic','Realistic']]);
  for(const id of['scc','scr'])if($(id))chips($(id),[['off','Off'],['auto','Auto'],['on','On']]);
  const it=[...document.querySelectorAll('#nav .mi')];it.forEach((b,i)=>{b.onmouseenter=()=>this.nsel(it,i);b.onfocus=()=>this.nsel(it,i)});if(it.length)this.nsel(it,0);
  if($('spotGo'))$('spotGo').onclick=()=>{if(this._spotBtn)this._spotBtn.click()};
  if($('bCR'))$('bCR').onclick=()=>{if(window.AUTH&&AUTH.isGuest()){this.openAuth('Sign in or create a free local account to unlock & save Career Mode.');return}this.mpf=null;this.dailyActive=null;if(this.career&&!this.career.data.created)this.career.tab='story';this.go('career')};
  if($('bCU'))$('bCU').onclick=()=>{this.mpf=null;this.dailyActive=null;this.go('custom')};
  if($('dailyCard'))$('dailyCard').onclick=()=>this.startDailyChallenge();
  $('bSP').onclick=()=>{this.mpf=null;this.dailyActive=null;if(this.career)this.career.activeRace=null;this.go('circuit')};$('bMP').onclick=()=>{this.mpf=null;this.dailyActive=null;if(this.career)this.career.activeRace=null;this.go('gate')};$('bST').onclick=()=>this.openSet('c');$('bHT').onclick=()=>this.openSet('h');if($('bFB'))$('bFB').onclick=()=>this.openFeedback(true);if($('bEX'))$('bEX').onclick=()=>this.exit();$('xb').onclick=()=>{this.hist=[];this.go('main',true)};
  this.bindCustom();this.syncDailyUI();
  $('lnb').onclick=()=>this.setLine();if($('camb'))$('camb').onclick=()=>this.nextCam();if($('qAuth'))$('qAuth').onclick=()=>this.openAuth();if($('qFb'))$('qFb').onclick=()=>this.openFeedback(true);if($('qN'))$('qN').onclick=()=>this.openNews(true);if($('qF'))$('qF').onclick=()=>this.toggleFS();$('qS').onclick=()=>this.openSet('c');$('qB').onclick=()=>this.back();$('qM').onclick=()=>this.menuBtn();
  this.bindAuth();
  if($('nx'))$('nx').onclick=()=>this.openNews(false);if($('nxTop'))$('nxTop').onclick=()=>this.openNews(false);
  if($('fbX'))$('fbX').onclick=()=>this.openFeedback(false);
  if($('fbSend'))$('fbSend').onclick=()=>this.submitFeedback();
  if($('fbGh'))$('fbGh').onclick=()=>this.openFeedbackGH();
  if($('fbMsg'))$('fbMsg').oninput=()=>{if($('fbCnt'))$('fbCnt').textContent=$('fbMsg').value.length+'/500'};
  this._fbCat='Suggestion';
  if($('fbCats'))[...$('fbCats').children].forEach(b=>b.onclick=()=>{this._fbCat=b.dataset.c||'Suggestion';[...$('fbCats').children].forEach(x=>{const on=x===b;x.classList.toggle('on',on);x.classList.toggle('is-selected',on)})});
  this.renderNews(0);
  try{if($('nDot')&&localStorage.getItem('apexgp3d.newsRead')===APP_VER)$('nDot').classList.add('read')}catch(e){}
  if($('cmSingle'))$('cmSingle').onclick=()=>{this.cirMulti=false;this.cs=new Set([this.sel.track]);this.cgrid()};
  if($('cmMulti'))$('cmMulti').onclick=()=>{this.cirMulti=true;if(!this.cs.size)this.cs.add(this.sel.track);this.cgrid()};
  if($('cAll'))$('cAll').onclick=()=>{TRACKS.forEach((_,i)=>this.cs.add(i));this.cgrid()};
  if($('cNone'))$('cNone').onclick=()=>{this.cs.clear();this.cgrid()};
  if($('cNext'))$('cNext').onclick=()=>{
   if(this.cirMulti){if(!this.cs.size){$('cnt').textContent='(pick 1+)';return}const q=[...this.cs].sort((a,b)=>a-b);this.flow={mode:q.length>1?'custom':'gp',queue:q};this.sel.track=q[0]}
   else{this.flow={mode:'gp',queue:[this.sel.track]}}
   this.go('driver')
  };
  $('tPrev').onclick=()=>this.teamUI(-1,1);$('tNext').onclick=()=>this.teamUI(1,1);$('dOk').onclick=()=>this.driverDone();
  if($('rsNext'))$('rsNext').onclick=()=>this.go('ready');
  $('rGo').onclick=()=>this.startSeries();if($('rSkip'))$('rSkip').onclick=()=>{this.sel.sess='race';this.mark();this.saveP();this.startSeries()};
  $('mp1').onclick=()=>this.pickTrack(this.sel.track-1);$('mp2').onclick=()=>this.pickTrack(this.sel.track+1);$('mOk').onclick=()=>this.toLobby();
  $('gHost').onclick=()=>this.host();$('gJoin').onclick=()=>this.join($('code').value);$('gomp').onclick=()=>this.hostStart();
  if($('cpLink'))$('cpLink').onclick=()=>{const u=location.origin+location.pathname+'?join='+this.code;if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(u).then(()=>{$('cpLink').textContent='✓ Link Copied!';setTimeout(()=>{if($('cpLink'))$('cpLink').textContent='📋 Copy Invite Link'},1800)}).catch(()=>prompt('Share this link:',u))}else prompt('Share this link:',u)};
  if($('ppOk'))$('ppOk').onclick=()=>this.confirmPitPop();
  $('sx').onclick=()=>this.settings(false);if($('sxTop'))$('sxTop').onclick=()=>this.settings(false);document.querySelectorAll('.tabs button').forEach(b=>b.onclick=()=>{document.querySelectorAll('.tabs button').forEach(x=>x.classList.toggle('on',x===b));for(const k of['c','gp','a','g','acc','h']){const el=$('t_'+k);if(el)el.hidden=k!==b.dataset.t}});
  const syncTheme=()=>this.sfx.playTheme(this.state==='menu'?'intro':this.state==='done2'?'outro':'off');
  $('s_st').oninput=e=>{S.steer=+e.target.value;$('v_st').textContent=S.steer.toFixed(2);this.saveP()};if($('s_bsz'))$('s_bsz').oninput=e=>{S.bsz=+e.target.value;$('v_bsz').textContent=S.bsz.toFixed(2)+'x';document.documentElement.style.setProperty('--btn-sc',S.bsz);this.saveP()};if($('s_dbg'))$('s_dbg').onchange=e=>{S.dbg=e.target.checked;if($('netDbg'))$('netDbg').classList.toggle('on',!!S.dbg);this.saveP()};$('s_ev').oninput=e=>{this.sfx.ev=+e.target.value;this.saveP()};$('s_sv').oninput=e=>{this.sfx.sv=+e.target.value;syncTheme();this.saveP()};if($('s_mus'))$('s_mus').onchange=e=>{this.sfx.mus=e.target.checked;syncTheme();this.saveP()};$('s_mu').onchange=e=>{this.sfx.mu=e.target.checked;syncTheme();this.saveP()};
  if($('fpsc'))[...$('fpsc').children].forEach(b=>b.onclick=()=>{S.fpsCap=+b.dataset.fps||120;this.applyVis(true)});
  if($('shqc'))[...$('shqc').children].forEach(b=>b.onclick=()=>{S.shq=b.dataset.sh;S.shadows=S.shq!=='off';this.applyVis(true)});
  if($('s_rt'))$('s_rt').onchange=e=>{S.rt=e.target.checked;this.applyVis(true)};
  if($('s_res'))$('s_res').oninput=e=>{S.res=+e.target.value;this.applyVis(true)};
  $('s_fov').oninput=e=>{S.fov=+e.target.value;$('v_fov').textContent=S.fov;this.saveP()};
  const det=d=>{S.detail=d;this.saveP();$('dl').classList.toggle('on',d==='low');$('dh').classList.toggle('on',d==='high');this.resize();if(this.state==='menu'){this.loadTrack(this.sel.track);this.spawnBG()}};$('dl').onclick=()=>det('low');$('dh').onclick=()=>det('high');
  if($('gfxc'))[...$('gfxc').children].forEach(b=>b.onclick=()=>{this.applyGfx(b.dataset.g,true)});
  $('pr').onclick=()=>this.pause(false);if($('pSkip'))$('pSkip').onclick=()=>this.skipToRace();if($('skipPrac'))$('skipPrac').onclick=()=>this.skipToRace();if($('pEnd'))$('pEnd').onclick=()=>this.endPractice();$('pc').onclick=()=>this.nextCam();$('ps').onclick=()=>this.openSet('c');$('pq').onclick=()=>this.quit();
  this.mark();
 }
 renderNews(){
  if(typeof PATCH_HISTORY==='undefined'||!$('newsList'))return;
  if($('newsSub'))$('newsSub').textContent='Current version: v'+APP_VER;
  $('newsList').innerHTML=PATCH_HISTORY.map(r=>{
   const notes=r.notes||((r.items||[]).map(x=>x.t));
   return`<div class="upd-ver"><div class="upd-vh"><b>v${r.ver}</b>${r.status?`<span class="upd-stat">${r.status}</span>`:''}</div>${r.title?`<div class="upd-sub">${r.title}</div>`:''}<ul class="upd-ul">${notes.map(n=>`<li>${n}</li>`).join('')}</ul></div>`;
  }).join('');
 }
 closePeerModals(keepId){
  for(const id of['set','newsModal','fbModal','storyModal','authModal']){
   if(id===keepId)continue;
   const el=$(id);if(el&&el.style.display!=='none')el.style.display='none';
  }
  if(keepId!=='storyModal'&&this.career&&this.career.story){cancelAnimationFrame(this.career.story.raf);this.career.story=null}
 }
 syncModalStack(){
  const top=['set','newsModal','fbModal','storyModal','authModal'].some(id=>$(id)&&$(id).style.display!=='none');
  document.body.classList.toggle('modal-over-res',top);
 }
 bindAuth(){
  this._authMode='in';
  const setMode=m=>{
   this._authMode=m;
   if($('authTabIn'))$('authTabIn').classList.toggle('on',m==='in');
   if($('authTabUp'))$('authTabUp').classList.toggle('on',m==='up');
   if($('authSubmit'))$('authSubmit').textContent=m==='in'?'Sign In':'Create Account & Unlock Career';
   if($('authErr')){$('authErr').textContent='';$('authErr').className='fb-st'}
  };
  if($('authTabIn'))$('authTabIn').onclick=()=>setMode('in');
  if($('authTabUp'))$('authTabUp').onclick=()=>setMode('up');
  if($('authX'))$('authX').onclick=()=>this.closeAuth();
  if($('authGuest'))$('authGuest').onclick=()=>{if(window.AUTH)AUTH.logout();this.syncAuthUI();this.closeAuth()};
  if($('authSubmit'))$('authSubmit').onclick=()=>{
   if(!window.AUTH)return;
   const u=$('authUser')?$('authUser').value:'',p=$('authPass')?$('authPass').value:'';
   const res=this._authMode==='up'?AUTH.register(u,p):AUTH.login(u,p);
   if(!res.ok){if($('authErr')){$('authErr').textContent=res.err;$('authErr').className='fb-st err'}return}
   if(this.career){this.career.data=this.career.load();this.career._pCache={}}
   this.syncAuthUI();this.closeAuth();
   if(this._afterAuthCareer){this._afterAuthCareer=false;if(this.career&&!this.career.data.created)this.career.tab='story';this.go('career')}
  };
  if($('accOpenAuth'))$('accOpenAuth').onclick=()=>this.openAuth();
  if($('accLogout'))$('accLogout').onclick=()=>{if(window.AUTH)AUTH.logout();if(this.career){this.career.data=this.career.load();this.career._pCache={}}this.syncAuthUI();if($('accMsg'))$('accMsg').textContent='Switched to Guest Mode.'};
  if($('accExp'))$('accExp').onclick=()=>{
   if(!window.AUTH||AUTH.isGuest()){if($('accMsg'))$('accMsg').textContent='Login first to export your Career save.';return}
   const raw=AUTH.exportSave();if(!raw)return;
   const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([raw],{type:'application/json'}));a.download='apexgp-career-'+AUTH.user().username+'.json';a.click();
   if($('accMsg'))$('accMsg').textContent='✓ Career save exported!';
  };
  if($('accImp')&&$('accFile')){
   $('accImp').onclick=()=>$('accFile').click();
   $('accFile').onchange=e=>{const f=e.target.files&&e.target.files[0];if(!f)return;const r=new FileReader();r.onload=()=>{const res=window.AUTH?AUTH.importSave(String(r.result||'')):{ok:false,err:'Unavailable'};if(res.ok&&this.career){this.career.data=this.career.load();this.career._pCache={};this.syncAuthUI()}if($('accMsg'))$('accMsg').textContent=res.ok?'✓ Career save imported!':res.err};r.readAsText(f);e.target.value=''};
  }
  if($('scBoxBtn'))$('scBoxBtn').onclick=()=>this.scPitDecision(true);
  if($('scStayBtn'))$('scStayBtn').onclick=()=>this.scPitDecision(false);
  this.syncAuthUI();
 }
 openAuth(promptTxt){
  this.closePeerModals('authModal');
  this._afterAuthCareer=!!promptTxt;
  if($('authPrompt'))$('authPrompt').textContent=promptTxt||'Sign in or create a free local account to save Career Mode progress';
  if($('authErr')){$('authErr').textContent='';$('authErr').className='fb-st'}
  if($('authPass'))$('authPass').value='';
  if($('authModal'))$('authModal').style.display='flex';
  this.syncModalStack();
 }
 closeAuth(){if($('authModal'))$('authModal').style.display='none';this.syncModalStack()}
 syncAuthUI(){
  const u=window.AUTH?AUTH.user():null,guest=!u;
  if($('qAuth'))$('qAuth').textContent=guest?'👤 Guest · Login':'👤 @'+u.displayName;
  if($('bCR'))$('bCR').classList.toggle('locked',guest);
  if($('accState'))$('accState').textContent=guest?'Guest Mode (Career Locked)':'Signed in as @'+u.displayName;
  if($('accSub'))$('accSub').textContent=guest?'Create or sign in to a local account to unlock & save Career Mode progress.':'Your F2 → F1 Career progress saves automatically to your local driver account.';
  if($('accOpenAuth'))$('accOpenAuth').style.display=guest?'':'none';
  if($('accLogout'))$('accLogout').style.display=guest?'none':'';
  this.updateCareerBadge();
  const it=[...document.querySelectorAll('#nav .mi')];const idx=it.findIndex(x=>x.classList.contains('sel'));if(idx>=0)this.nsel(it,idx);
 }
 updateCareerBadge(){
  const u=window.AUTH?AUTH.user():null,guest=!u;
  const cd=this.career&&this.career.data;
  if($('crBadge'))$('crBadge').textContent=guest?'GUEST · LOCKED':(this.career?this.career.badgeText():'NEW');
  const nm=guest?'GUEST DRIVER':((cd&&cd.created&&cd.name)?cd.name:u.displayName.toUpperCase());
  if($('drvName'))$('drvName').textContent=nm;
  if($('drvInit'))$('drvInit').textContent=(nm.replace(/[^A-Z0-9]/gi,'').slice(0,2)||'GU').toUpperCase();
  if($('apLive')){const tr=TRACKS[this.sel&&this.sel.track||0];$('apLive').textContent='LIVE · '+(tr?tr.n.toUpperCase():'CIRCUIT')+' · v'+APP_VER}
 }
 openNews(on){
  const m=$('newsModal');if(!m)return;
  if(on){this.closePeerModals('newsModal');this.renderNews()}
  m.style.display=on?'flex':'none';
  this.syncModalStack();
  if(on){if($('nDot'))$('nDot').classList.add('read');try{localStorage.setItem('apexgp3d.newsRead',APP_VER)}catch(e){}}
 }
 openFeedback(on){
  const m=$('fbModal');if(!m)return;
  if(on)this.closePeerModals('fbModal');
  m.style.display=on?'flex':'none';
  this.syncModalStack();
  if(on){
   if($('fbSt')){$('fbSt').textContent='';$('fbSt').className='fb-st'}
   if($('fbName')&&!$('fbName').value&&this.sel&&this.sel.pname)$('fbName').value=this.sel.pname;
   if($('fbCnt')&&$('fbMsg'))$('fbCnt').textContent=$('fbMsg').value.length+'/500';
   if(!this.isMob&&$('fbMsg'))try{$('fbMsg').focus()}catch(e){}
  }
 }
 fbDiagText(){
  const tr=(TRACKS[this.sel.track]&&TRACKS[this.sel.track].n)||'Unknown';
  const w=Math.round((window.visualViewport&&window.visualViewport.width)||innerWidth),h=Math.round((window.visualViewport&&window.visualViewport.height)||innerHeight);
  return `v${APP_VER} | ${this.isMob?'Mobile':'PC'} | ${w}x${h} | ${tr} | ${Math.round(this.fps||60)} FPS | ${(this.set.gfx||'balanced').toUpperCase()} | ${navigator.userAgent.slice(0,90)}`;
 }
 async submitFeedback(){
  const msgEl=$('fbMsg'),mailEl=$('fbMail'),nameEl=$('fbName'),stEl=$('fbSt'),btn=$('fbSend');
  if(!msgEl||!stEl||!btn)return;
  const msg=msgEl.value.trim(),email=(mailEl?mailEl.value.trim():''),name=(nameEl?nameEl.value.trim():'');
  const news=!($('fbNews')&&!$('fbNews').checked),diag=!($('fbDiag')&&!$('fbDiag').checked),cat=this._fbCat||'Suggestion';
  const setSt=(t,cls)=>{stEl.textContent=t;stEl.className='fb-st'+(cls?' '+cls:'')};
  if(msg.length<4&&(!email||!email.includes('@'))){setSt('Please enter a suggestion/message (or your email to join the newsletter).','err');return}
  if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){setSt('Please enter a valid email address (or leave it blank).','err');return}
  const now=Date.now();if(this._fbLast&&now-this._fbLast<25000){setSt('Please wait '+Math.ceil((25000-(now-this._fbLast))/1000)+'s before sending another message.','err');return}
  btn.disabled=true;const prevTxt=btn.textContent;btn.textContent='Sending…';setSt('Sending directly to Apex GP admin…','');
  const cfg=typeof FEEDBACK_CFG!=='undefined'?FEEDBACK_CFG:{endpoint:'https://formsubmit.co/ajax/bc7ce6c0d06d9a80467360f958caec2b',ghRepo:'Izylions/Apex-Formula-GP'};
  const payload={
   _subject:`[Apex GP v${APP_VER}] ${cat}${news&&email?' + Newsletter':''}`,
   _template:'table',_captcha:'false',
   category:cat,player:name||'Anonymous',
   newsletter_opt_in:news&&email?'YES':'NO',
   email:email||'no-reply@apexgp.local',
   message:msg||'(Newsletter sign-up only)',
   diagnostics:diag?this.fbDiagText():'Not attached'
  };
  try{
   const res=await fetch(cfg.endpoint,{method:'POST',headers:{'Content-Type':'application/json','Accept':'application/json'},body:JSON.stringify(payload)});
   const data=await res.json().catch(()=>({}));
   if(res.ok&&data.success!=='false'){
    this._fbLast=Date.now();
    setSt('✓ Sent! Thank you — admin received your feedback'+(news&&email?' & newsletter sign-up!':'!'),'ok');
    msgEl.value='';if($('fbCnt'))$('fbCnt').textContent='0/500';
   }else{
    setSt('Direct send unavailable — tap "GitHub Issue ↗" below to submit via GitHub.','err');
   }
  }catch(e){
   setSt('Offline or blocked — tap "GitHub Issue ↗" below to submit via GitHub.','err');
  }finally{btn.disabled=false;btn.textContent=prevTxt}
 }
 openFeedbackGH(){
  const msg=($('fbMsg')?$('fbMsg').value.trim():''),name=($('fbName')?$('fbName').value.trim():''),email=($('fbMail')?$('fbMail').value.trim():'');
  const news=!($('fbNews')&&!$('fbNews').checked),diag=!($('fbDiag')&&!$('fbDiag').checked),cat=this._fbCat||'Suggestion';
  const repo=(typeof FEEDBACK_CFG!=='undefined'&&FEEDBACK_CFG.ghRepo)||'Izylions/Apex-Formula-GP';
  const title=`[${cat}] ${(msg||'Player Feedback').slice(0,68)}`;
  const body=`**Category:** ${cat}\n**Player:** ${name||'Anonymous'}\n**Newsletter Opt-In:** ${news&&email?`YES (${email})`:'No'}\n\n### Feedback / Suggestion\n${msg||'(Write your suggestion or bug report here)'}\n${diag?`\n### Auto-Diagnostics\n\`${this.fbDiagText()}\``:''}`;
  const url=`https://github.com/${repo}/issues/new?title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`;
  try{window.open(url,'_blank','noopener')}catch(e){location.href=url}
 }
 applyGfx(mode,save){
  const S=this.set,m=['maxfps','balanced','ultra'].includes(mode)?mode:'balanced';S.gfx=m;
  if(m==='maxfps'){S.shq='off';S.shadows=false;S.rt=false;S.res=this.isMob?.75:.85;S.detail='low';S.fpsCap=120}
  else if(m==='balanced'){S.shq='low';S.shadows=true;S.rt=!this.isMob;S.res=1.0;S.detail='high';S.fpsCap=120}
  else{S.shq='high';S.shadows=true;S.rt=true;S.res=this.isMob?1.15:1.25;S.detail='high';S.fpsCap=120}
  this.applyVis(save);
 }
 applyVis(save){
  const S=this.set,m=S.gfx||'balanced';
  if($('gfxc'))[...$('gfxc').children].forEach(b=>{const on=b.dataset.g===m;b.classList.toggle('on',on);b.classList.toggle('is-selected',on)});
  const fc=[60,90,120].includes(+S.fpsCap)?+S.fpsCap:120;S.fpsCap=fc;
  if($('fpsc'))[...$('fpsc').children].forEach(b=>{const on=+b.dataset.fps===fc;b.classList.toggle('on',on);b.classList.toggle('is-selected',on)});
  const shq=['off','low','high'].includes(S.shq)?S.shq:(S.shadows?'low':'off');S.shq=shq;S.shadows=shq!=='off';
  if($('shqc'))[...$('shqc').children].forEach(b=>{const on=b.dataset.sh===shq;b.classList.toggle('on',on);b.classList.toggle('is-selected',on)});
  if($('s_rt'))$('s_rt').checked=!!S.rt;
  const rs=clamp(S.res||1,.6,1.5);S.res=rs;
  if($('s_res'))$('s_res').value=rs;
  if($('v_res'))$('v_res').textContent=rs.toFixed(2)+'x ('+(rs>=1.25?'Ultra HD':rs>=.95?'HD':'Perf')+')';
  $('dl').classList.toggle('on',S.detail==='low');$('dh').classList.toggle('on',S.detail==='high');
  this.r.shadowMap.enabled=S.shadows;this.r.shadowMap.needsUpdate=true;
  if(this.sun){
   this.sun.castShadow=S.shadows;
   const sz=shq==='high'?(m==='ultra'&&!this.isMob?1024:768):512;
   if(this.sun.shadow.mapSize.x!==sz){this.sun.shadow.mapSize.set(sz,sz);if(this.sun.shadow.map){this.sun.shadow.map.dispose();this.sun.shadow.map=null}}
  }
  this.r.shadowMap.type=THREE.PCFShadowMap;
  // Environment reflections via PMREM (zero CSS canvas filter — eliminates full-screen Chromium/Safari compositor readback stall!)
  this.scene.environment=S.rt?this.env:null;
  const night=!!(TRACKS[this.sel.track]&&TRACKS[this.sel.track].night),ei=S.rt?(night?.95:1.65):.28;
  for(const q in SM)SM[q].envMapIntensity=ei;
  if($('gl'))$('gl').style.filter='';
  if(this.camera){this.camera.far=m==='maxfps'?4800:(night?7200:10400);this.camera.updateProjectionMatrix()}
  this.scene.traverse(o=>{if(o.material)o.material.needsUpdate=true});
  this.resize();if(save)this.saveP();
 }
 saveP(){try{const S=this.set,e=this.sel;localStorage.setItem('apexgp3d.v3',JSON.stringify({v:5,set:{ev:this.sfx.ev,sv:this.sfx.sv,mu:!!this.sfx.mu,mus:this.sfx.mus!==false,shadows:!!S.shadows,shq:S.shq||'low',rt:!!S.rt,res:S.res||1,detail:S.detail,gfx:S.gfx||'balanced',fpsCap:S.fpsCap||120,fov:S.fov,steer:S.steer,bsz:S.bsz||1.15,dbg:!!S.dbg},sel:{team:e.team,drv:e.drv,tire:e.tire,track:e.track,laps:e.laps,sess:e.sess,sa:e.sa,ba:e.ba,ea:e.ea,ln:e.ln,dmg:e.dmg||'reduced',scMode:e.scMode||'auto',diff:e.diff,mpai:e.mpai,yr:e.yr,pname:e.pname||'',eng:'v8',custom:e.custom||null}}))}catch(x){}}
 loadP(){let d=null;try{d=JSON.parse(localStorage.getItem('apexgp3d.v3')||'null')}catch(x){return}if(!d||typeof d!=='object')return;
  try{const S=this.set,e=this.sel,o=d.set||{},s=d.sel||{},n=(v,a,b,df)=>typeof v==='number'&&isFinite(v)?clamp(v,a,b):df,pk=(v,A,df)=>A.includes(v)?v:df;
   S.fov=Math.round(n(o.fov,60,100,S.fov));S.steer=n(o.steer,.5,1.5,S.steer);S.bsz=n(o.bsz,.8,1.4,1.15);S.dbg=!!o.dbg;S.gfx=pk(o.gfx,['maxfps','balanced','ultra'],'balanced');S.fpsCap=pk(+o.fpsCap,[60,90,120],120);S.shq=pk(o.shq,['off','low','high'],typeof o.shadows==='boolean'?(o.shadows?'low':'off'):S.shq);if((d.v||0)<5&&S.gfx==='balanced')S.shq='low';S.shadows=S.shq!=='off';S.rt=typeof o.rt==='boolean'?o.rt:S.rt;S.res=n(o.res,.6,1.5,S.res);S.detail=pk(o.detail,['low','high'],S.detail);
   this.sfx.ev=n(o.ev,0,1,this.sfx.ev);this.sfx.sv=n(o.sv,0,1,this.sfx.sv);this.sfx.mu=!!o.mu;this.sfx.mus=o.mus!==false;if($('s_mus'))$('s_mus').checked=this.sfx.mus;
   e.team=Math.round(n(s.team,0,TEAMS.length-1,e.team));e.drv=Math.round(n(s.drv,0,1,e.drv));e.tire=pk(s.tire,Object.keys(TIRES),e.tire);e.track=Math.round(n(s.track,0,TRACKS.length-1,e.track));e.laps=pk(+s.laps,[3,5,15,30],3);
   e.sess=pk(s.sess,['practice','quali','race','full'],'race');e.sa=pk(s.sa,['off','low','high'],'low');e.ba=pk(s.ba,['off','low','high'],'low');e.ea=pk(s.ea,['on','off'],'on');e.ln=pk(s.ln,['full','corner','off'],'corner');e.dmg=pk(s.dmg,['off','reduced','realistic'],'reduced');e.scMode=pk(s.scMode,['off','auto','on'],'auto');e.diff=pk(s.diff,['easy','normal','hard'],'normal');e.mpai=pk(s.mpai,['on','off'],'on');e.yr=pk(+s.yr,[2026,2027],2027);e.eng='v8';this.sfx.mode='v8';e.pname=typeof s.pname==='string'?s.pname.slice(0,14):'';if(s.custom&&typeof s.custom==='object'){e.custom={on:!!s.custom.on,c:+s.custom.c||0xe10600,d:+s.custom.d||0xffd400,helm:+s.custom.helm||0xf4f6f9,wc:+s.custom.wc||0x1e222b,num:clamp(Math.round(+s.custom.num||44),1,99)}}if($('mpName'))$('mpName').value=e.pname;setSeason(e.yr)}catch(x){console.warn('settings restore failed',x)}}
 syncSet(){try{const S=this.set,v=(id,x)=>{const e=$(id);if(e)e.value=x},t=(id,x)=>{const e=$(id);if(e)e.textContent=x};v('s_st',S.steer);t('v_st',S.steer.toFixed(2));v('s_bsz',S.bsz||1.15);t('v_bsz',(S.bsz||1.15).toFixed(2)+'x');document.documentElement.style.setProperty('--btn-sc',S.bsz||1.15);if($('s_dbg'))$('s_dbg').checked=!!S.dbg;if($('netDbg'))$('netDbg').classList.toggle('on',!!S.dbg);v('s_ev',this.sfx.ev);v('s_sv',this.sfx.sv);v('s_fov',S.fov);t('v_fov',S.fov);
   const cb=$('camb');if(cb)cb.textContent='Cam: '+['Chase','Close 3P','T-Cam','Halo','Eagle'][this.view]+' (C)';
   $('s_mu').checked=!!this.sfx.mu;this.applyVis(false);this.mark()}catch(x){console.warn(x)}}
 mark(){document.querySelectorAll('.chips[data-k]').forEach(c=>[...c.children].forEach(b=>{const on=String(this.sel[c.dataset.k])===b.dataset.v;b.classList.toggle('on',on);b.classList.toggle('is-selected',on)}))}
 go(n,back){this.saveP();if(n&&this.scr&&this.scr!==n&&!back)this.hist.push(this.scr);this.scr=n;for(const s of this.screens){const el=$('s_'+s);if(el)el.classList.toggle('on',s===n)}this.showMode=(n==='driver'||n==='custom');
  if(n==='main')this.syncDailyUI();if(n==='career'&&this.career)this.career.renderHub(this);if(n==='circuit')this.cgrid();if(n==='driver'){this.teamUI(0);this.driverUI()}if(n==='custom')this.customUI();if(n==='rset')this.mark();if(n==='ready'||n==='msetup'){this.syncTrack();this.trackUI();if(n==='ready')this.readyUI()}if(n==='lobby')this.lobby();this.qbar()}
 back(){if(this.state!=='menu'){this.pause();return}const p=this.hist.pop();if(p==='gate'||p==='main'){this.netClose();this.mpf=null}if(p)this.go(p,true);else if(this.scr&&this.scr!=='main')this.go('main',true)}
 menuBtn(){if(this.state!=='menu'){this.quit();return}if(this.scr==='main')this.exit();else{this.netClose();this.mpf=null;this.hist=[];this.go('main',true)}}
 exit(){this.go('exit');try{window.close()}catch(e){}}
 qbar(){const r=this.state!=='menu',m=this.scr==='main';document.body.classList.toggle('in-menu',!r);document.body.classList.toggle('in-race',r);if($('topChrome'))$('topChrome').style.display=r?'none':'flex';if($('qAuth'))$('qAuth').style.display=(!r&&m)?'':'none';if($('qFb'))$('qFb').style.display=(!r&&m)?'':'none';if($('qN'))$('qN').style.display=(!r&&m)?'':'none';if($('qB')){$('qB').style.display=(!r&&m)?'none':'';$('qB').textContent=r?'⏸ Pause':'‹ Back';$('qB').disabled=!r&&(m||!this.scr||this.scr==='exit')}if($('qM')){$('qM').style.display=(!r&&m)?'none':'';$('qM').textContent=r?'✕ Exit':'⌂ Menu'}$('qb').style.display=this.scr||r?'flex':'none'}
 settings(on){if(on)this.closePeerModals('set');$('set').style.display=on?'flex':'none';this.syncModalStack()}
 openSet(tab){this.settings(true);const btn=document.querySelector('.tabs [data-t="'+tab+'"]');if(btn)btn.click()}
 nsel(it,i){
  if(!it||!it[i])return;
  const b=it[i],crLocked=b.id==='bCR'&&window.AUTH&&AUTH.isGuest();
  it.forEach((x,j)=>x.classList.toggle('sel',j===i));
  this._spotBtn=b;
  if($('apDots'))[...$('apDots').children].forEach((d,j)=>d.classList.toggle('on',j===i));
  if($('spotCard'))$('spotCard').classList.toggle('locked',!!crLocked);
  if($('nd'))$('nd').textContent=b.dataset.d||'';
  if($('spotEye'))$('spotEye').textContent=crLocked?'🔒 LOGIN REQUIRED · SAVE CAREER':(b.dataset.eye||'APEX GP');
  if($('spotTit'))$('spotTit').textContent=b.dataset.tit||b.textContent.trim();
  if($('spotDesc'))$('spotDesc').textContent=b.dataset.d||'';
  if($('spotGo'))$('spotGo').textContent=crLocked?'🔑 LOGIN TO UNLOCK CAREER ›':(b.dataset.cta||'SELECT ›');
  if($('spotTags')){const tg=(b.dataset.tags||'').split(',').filter(Boolean);$('spotTags').innerHTML=tg.map(t=>`<span>${t}</span>`).join('')}
 }
 navKey(e){const k=e.key,it=[...document.querySelectorAll('#nav .mi')],i=Math.max(0,it.findIndex(b=>b.classList.contains('sel')));
  if(k==='ArrowDown'||k==='ArrowUp'){this.nsel(it,(i+(k==='ArrowDown'?1:-1)+it.length)%it.length);e.preventDefault();return true}if(k==='Enter'){it[i].click();e.preventDefault();return true}return false}
 key(e,dn){if(e.target&&(e.target.tagName==='INPUT'||e.target.tagName==='TEXTAREA')){if(dn&&e.key==='Escape'){if($('fbModal')&&$('fbModal').style.display!=='none')this.openFeedback(false);if($('authModal')&&$('authModal').style.display!=='none')this.closeAuth()}return}const k=e.key.toLowerCase(),M={w:'up',arrowup:'up',s:'down',arrowdown:'down',a:'left',arrowleft:'left',d:'right',arrowright:'right',' ':'ers'};
  if(dn&&$('authModal')&&$('authModal').style.display!=='none'){if(k==='escape')this.closeAuth();return}
  if(dn&&$('fbModal')&&$('fbModal').style.display!=='none'){if(k==='escape')this.openFeedback(false);return}
  if(dn&&$('newsModal')&&$('newsModal').style.display!=='none'){if(k==='escape'||k==='enter')this.openNews(false);return}
  if(dn&&$('storyModal')&&$('storyModal').style.display!=='none'){if(k==='escape'&&$('stSkip'))$('stSkip').click();else if((k==='enter'||k===' ')&&$('stNext'))$('stNext').click();return}
  if(dn&&this.outro&&this.state!=='done2'&&(k===' '||k==='enter')){this.outro=null;this.results();return}
  if(dn&&this.scr==='main'&&this.state==='menu'&&$('set').style.display==='none'&&this.navKey(e))return;
  if(M[k]){this.keys[M[k]]=dn;if(k.startsWith('arrow')||k===' ')e.preventDefault()}if(!dn)return;
  if(k==='escape'){if($('set').style.display!=='none')this.settings(false);else if(this.state==='menu')this.back();else this.pause();return}
  if(k==='f3'){e.preventDefault();this.set.dbg=!this.set.dbg;if($('s_dbg'))$('s_dbg').checked=this.set.dbg;if($('netDbg'))$('netDbg').classList.toggle('on',this.set.dbg);return}
  if(k==='c'&&this.state!=='menu')this.nextCam();
  if(k==='m'){this.sfx.mu=!this.sfx.mu;$('s_mu').checked=this.sfx.mu;this.saveP();if(this.state!=='menu')this.msg(this.sfx.mu?'SOUND: MUTED':'SOUND: ON')}
  if(k==='l')this.setLine();
  if(k==='p')this.pause();
  if(this.pitPop&&k==='enter'){this.confirmPitPop();return}
  if(this.fia&&this.fia.scPitPopOpen&&this.state==='race'){if(k==='b'){this.scPitDecision(true);return}if(k==='x'){this.scPitDecision(false);return}}
  if(this.P&&this.state==='race'&&'123'.includes(k)&&k.length==1){const t=['S','M','H'][k-1];if(this.pitPop){this.pitPop.pick=t;this.renderPitPop()}else{this.nextTire=t;this.msg('NEXT PIT TYRE: '+TIRES[t].n,'pit')}}}
 msg(t,kind){
  const el=$('msg');if(!el)return;
  const s=String(t||'');
  const autoWarn=/BARRIER|DAMAGE|PENALTY|OFF TRACK|CRITICAL|DNF|TYRE WEAR|PUNCTURE|LOW FPS|JUMP START|OVERSHOT|LOST/i.test(s);
  const autoPit=/PIT |TYRE|BOX|RELEASE|PRACTICE/i.test(s);
  const cls=kind||(autoWarn?'warn':autoPit?'pit':'');
  el.className=cls;
  el.textContent=cls==='warn'&&s&&!s.startsWith('⚠')?'⚠ '+s:s;
  this.msgT=cls==='warn'?3.8:3.2;
 }
 openPitPop(){
  const P=this.P;if(!P||this.pitPop)return;
  const rem=this.isPrac?10:Math.max(1,this.laps-Math.max(0,P.lap));
  const rec=rem<=7?'S':rem<=14?'M':'H';
  this.pitPop={t:4.0,max:4.0,pick:rec,rec};
  this.renderPitPop();
  if($('pitPop'))$('pitPop').classList.add('on');
 }
 renderPitPop(){
  const pp=this.pitPop,g=$('ppGrid');if(!pp||!g)return;
  g.innerHTML=['S','M','H'].map(k=>`<button type="button" class="pp-btn${pp.pick===k?' on':''}" data-t="${k}">${pp.rec===k?'<span class="pp-rec">TEAM REC</span>':''}<span class="tc-top"><i class="tc-dot" style="background:${hex(TIRES[k].c)};color:${hex(TIRES[k].c)}"></i>${TIRES[k].n}</span><span class="tc-meta">${TIRES[k].meta.split('·')[1]||TIRES[k].meta}</span></button>`).join('');
  [...g.children].forEach(b=>b.onclick=()=>{if(!this.pitPop)return;const k=b.dataset.t;if(this.pitPop.pick===k){this.confirmPitPop()}else{this.pitPop.pick=k;this.renderPitPop()}});
  if($('ppSub'))$('ppSub').textContent=`80 km/h pit cruise · Default: ${TIRES[pp.rec].n} (tap twice or Confirm)`;
 }
 confirmPitPop(){
  if(!this.pitPop)return;
  this.nextTire=this.pitPop.pick;
  this.closePitPop(false);
  this.msg('PIT TYRE CONFIRMED: '+TIRES[this.nextTire].n,'pit');
 }
 closePitPop(useRec){
  if(useRec&&this.pitPop){this.nextTire=this.pitPop.rec;this.msg('AUTO TEAM CALL: '+TIRES[this.nextTire].n+' TYRES','pit')}
  this.pitPop=null;
  if($('pitPop'))$('pitPop').classList.remove('on');
 }
 stepPitPop(dt){
  const pp=this.pitPop;if(!pp)return;
  pp.t=Math.max(0,pp.t-dt);
  if($('ppTm'))$('ppTm').textContent=pp.t.toFixed(1)+'s';
  if($('ppBar'))$('ppBar').style.width=(pp.t/pp.max*100)+'%';
  if(pp.t<=0)this.closePitPop(true);
 }
 snapBox(c,dt){const T=this.T,b=(pitBox(c.team)+T.N)%T.N,o=(T.ps||1)*T.pitBoxOff,tx=T.x[b]-T.ty[b]*o,ty=T.y[b]+T.tx[b]*o,k=Math.min(1,dt*8);c.x+=(tx-c.x)*k;c.y+=(ty-c.y)*k;c.a+=angd(T.h[b],c.a)*k;c.idx=T.near(c.x,c.y,c.idx);c.d=c._prevD=T.side(c.x,c.y,c.idx)}
 pitU(c){const N=this.T.N;return c.idx>N/2?c.idx-N:c.idx}
 pitBoxBusy(c,bx){const T=this.T,ps=T.ps||1;for(let k=0;k<this.cars.length;k++){const o=this.cars[k];if(o===c)continue;const ou=this.pitU(o);if(Math.abs(ou-bx)<=2.4&&o.d*ps>T.pitLaneSep-4&&(o.hold||o.pitS===3||(o.isP&&!!this.pit)||o.spd<28))return true}return false}
 pitSafeReleaseClear(c,bx){const T=this.T,ps=T.ps||1;for(let k=0;k<this.cars.length;k++){const o=this.cars[k];if(o===c)continue;if(!(o.inPit||o.pitS===1||o.pitS===2||o.pitS===4||(o.isP&&this.pitAuto>0)))continue;if(o.hold||o.pitS===3||(o.isP&&!!this.pit))continue;if(o.d*ps>T.pitLaneSep-2)continue;const du=this.pitU(o)-bx;if(du>-5.5&&du<2.0&&o.spd>14)return false}return true}
 pitQueueSpeed(c,u,tgtMag,baseVt){const T=this.T,ps=T.ps||1,cSD=c.d*ps;let vt=baseVt;
  const cExiting=c.pitS===4||(c.isP&&this.pitAuto===3);
  for(let k=0;k<this.cars.length;k++){const o=this.cars[k];if(o===c)continue;
   if(!(o.inPit||o.pitS===1||o.pitS===2||o.pitS===4||(o.isP&&this.pitAuto>0)))continue;
   const oSD=o.d*ps,oHold=!!(o.hold||o.pitS===3||(o.isP&&!!this.pit));
   // Wide 2-lane pit bypass: cars parked/servicing in a different team's Working Bay NEVER block exiting or fast-lane cars!
   if(oHold&&(o.team!==c.team||cExiting))continue;
   // Cars inside Working Bay (> pitLaneSep-3) never block fast-lane traffic or cars exiting into Fast Travel Lane!
   if(oSD>T.pitLaneSep-3&&(tgtMag<=T.pitLaneSep-2||cExiting)&&o.team!==c.team)continue;
   const du=this.pitU(o)-u;if(du<=.15||du>8.5)continue;
   const latDiff=Math.min(Math.abs(oSD-cSD),Math.abs(oSD-tgtMag));
   if(latDiff>13.5)continue;
   const gap=Math.max(0,(du-2.1)*18);
   const cap=gap<4?(o.spd<6?0:o.spd*.75):Math.min(baseVt,o.spd*.98+Math.sqrt(200*gap));
   if(cap<vt)vt=cap;
  }
  return vt}
 pitTargetOff(c,u,tu,phase){
  const T=this.T,ps=T.ps||1,fastM=T.pitFastOff,boxM=T.pitBoxOff,bx=pitBox(c.team),ti=(c.idx+(tu-u)+T.N)%T.N,po=T.pitOff(ti),poM=po!=null?Math.abs(po):fastM;
  if(phase==='in'){
   if(u<-T.pe)return ps*(T.hw-8);
   if(u<-T.pe+18)return ps*poM;
   // Stay cleanly in wide Fast Travel Lane until immediately before own team pit box
   const prevBusy=this.pitBoxBusy(c,bx-4),sameBusy=this.pitBoxBusy(c,bx)&&(c.pitStackT||0)<5;
   if(sameBusy)return ps*(fastM+3);
   const lead=prevBusy?4.0:5.2;
   if(prevBusy&&u<bx-3.2)return ps*fastM;
   const du=bx-tu;
   if(du<=lead&&du>=-2.5){
    const t=clamp((lead-du)/Math.max(1.5,lead-1.2),0,1),smT=t*t*(3-2*t);
    return ps*(fastM+(boxM-fastM)*smT);
   }
   return ps*poM;
  }
  // phase === 'out': crisp diagonal peel-out from Service Bay (109+S) straight into wide Fast Travel Lane (72+S), bypassing any car servicing ahead!
  if(u<T.px-20){
   const dOut=tu-bx;
   if(dOut<2.8){
    const t=clamp((dOut+.4)/2.5,0,1),smT=t*t*(3-2*t);
    return ps*(boxM-(boxM-fastM)*smT);
   }
   return ps*fastM;
  }
  return po!=null?ps*Math.max(T.hw*.36,poM):ps*T.hw*.38;
 }
 mkBeacon(){const g=new THREE.Group(),mt=new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:.28,depthWrite:false,blending:THREE.AdditiveBlending,side:THREE.DoubleSide}),cy=new THREE.CylinderGeometry(5,5,260,20,1,true);cy.translate(0,130,0);const b=new THREE.Mesh(cy,mt),rg=new THREE.Mesh(new THREE.RingGeometry(11,15,32),mt.clone());rg.rotation.x=-Math.PI/2;rg.position.y=.6;g.add(b,rg);g.visible=false;g.frustumCulled=false;this.scene.add(g);return {g,mt,rg}}
 pitAid(P,pu,dt){const B=this.beacon||(this.beacon=this.mkBeacon()),T=this.T,on=P.inPit&&!P.pitDone&&this.state==='race'&&!!this.P;B.g.visible=on;if(!on){this.gT=0;return}
  const b=(pitBox(P.team)+T.N)%T.N,o=(T.ps||1)*T.pitBoxOff,col=TEAMS[P.team].c;B.mt.color.setHex(col);B.rg.material.color.setHex(col);B.g.position.set(T.x[b]-T.ty[b]*o,T.ey[b],T.y[b]+T.tx[b]*o);this.bT=(this.bT||0)+dt;B.mt.opacity=.2+.14*Math.sin(this.bT*5);B.rg.scale.setScalar(1+.12*Math.sin(this.bT*5));
  this.gT=(this.gT||0)-dt;if(this.gT>0||this.pit||P.pitDone||this.pitPop)return;this.gT=.25;const dm=(pitBox(P.team)-pu)*3.6,a=Math.abs(dm)|0;
  this.msg(this.pitAuto===1?`PIT AUTOPILOT · BOX IN ${a} m · ${Math.round(P.spd*.72)} KM/H`:dm>9?`PIT BOX AHEAD ${a} m · ${Math.round(P.spd*.72)} km/h`:dm<-9?`OVERSHOT BY ${a} m`:P.spd>=28?'IN THE BOX ZONE · BRAKE TO STOP':'STOPPING…','pit')}
 rel(c){const s=52,ps=(this.T&&this.T.ps)||1,a=c.a-ps*.34;c.vx=Math.cos(a)*s;c.vy=Math.sin(a)*s}
 flash(c){const f=[Math.cos(c.a),Math.sin(c.a)];for(let i=0;i<16;i++)this.sparks.emit(c.x+f[0]*19,c.ey+4,c.y+f[1]*19,rnd(-60,60),rnd(30,110),rnd(-60,60),.5)}
 crewRig(c){const tm=TEAMS[c.team],ps=(this.T&&this.T.ps)||1,g=new THREE.Group(),suit=sm(tm.c,.55,.15),acc=sm(tm.d,.4,.2),dark=sm(0x15161a,.65,.2),wh=sm(0xf4f6f9,.3,.2),vis=sm(0x090b10,.08,.9,.95),R={g,m:[],ps,nt:new THREE.MeshBasicMaterial({color:0xffffff}),ot:new THREE.MeshBasicMaterial({color:0x111111}),t:0};
  // Proportioned humanoid pit mechanic (tucked inside Working Bay on fast-lane side -ps so passing fast-lane cars never clip crew)
  const man=(x,z,face,tyre)=>{const m=new THREE.Group();m.position.set(x,0,z);m.rotation.y=face;
   for(const lx of[-.65,.65]){const leg=new THREE.Mesh(new THREE.CylinderGeometry(.42,.38,3.6,6),dark);leg.position.set(lx,1.8,0);m.add(leg)}
   const torso=new THREE.Mesh(new THREE.BoxGeometry(2.3,3.2,1.5),suit);torso.position.y=5.1;torso.castShadow=true;m.add(torso);
   const stripe=new THREE.Mesh(new THREE.BoxGeometry(2.38,.55,1.56),acc);stripe.position.y=5.6;m.add(stripe);
   const h=new THREE.Mesh(new THREE.SphereGeometry(1.15,10,8),wh);h.position.y=7.7;m.add(h);
   const vs=new THREE.Mesh(new THREE.BoxGeometry(1.45,.45,.65),vis);vs.position.set(0,7.75,.88);m.add(vs);
   for(const ax of[-1.4,1.4]){const arm=new THREE.Mesh(new THREE.CylinderGeometry(.32,.28,2.6,6),suit);arm.position.set(ax,5.3,1.0);arm.rotation.x=Math.PI*.36;m.add(arm)}
   if(tyre){const t=new THREE.Mesh(new THREE.CylinderGeometry(3.2,3.2,2.6,14),R.nt);t.rotation.x=Math.PI/2;t.position.set(0,4.2,2.9);m.add(t);m.userData.tyre=t}
   else{const gn=new THREE.Mesh(new THREE.BoxGeometry(.9,1.0,3.2),dark);gn.position.set(0,4.9,2.4);m.add(gn)}
   g.add(m);R.m.push(m);return m};
  for(const x of[11,-11.5])for(const s of[-1,1]){const fastSide=s===-ps,zG=fastSide?9.6:11.6,zT=fastSide?12.0:15.2;man(x,s*zG,s>0?-Math.PI/2:Math.PI/2,false);man(x+(x>0?4.5:-4.5),s*zT,s>0?-Math.PI/2:Math.PI/2,true)}
  man(24,0,Math.PI,false);man(-24,0,0,false);man(22,ps*7.5,Math.PI,false);
  const lp=man(30,ps*4.5,Math.PI,false);const pole=new THREE.Mesh(new THREE.CylinderGeometry(.3,.3,11,6),dark);pole.position.set(0,7,-3);lp.add(pole);const sg=R.sg=new THREE.Mesh(new THREE.CircleGeometry(3.4,16),new THREE.MeshBasicMaterial({color:0xff2222,side:THREE.DoubleSide}));sg.position.set(0,12,-3);lp.add(sg);
  g.visible=false;this.scene.add(g);return R}
 crewUpd(dt){this.crews=this.crews||new Map();for(const c of this.cars){let hold=c.isP?!!this.pit:c.pitS===3&&c.hold;let R=this.crews.get(c);if(!hold){if(R&&R.g.visible){R.g.visible=false;R.t=0}continue}
  if(!R){R=this.crewRig(c);this.crews.set(c,R)}const p=c.isP?Math.min(1,this.pit.t/3):Math.min(1,c.pitT/Math.max(.1,c.stopFor)),waiting=c.isP?!!(this.pit&&this.pit.wait>0):((c.pitWait||0)>0);R.t+=dt;R.g.visible=true;R.g.position.set(c.x,c.ey,c.y);R.g.rotation.y=-c.a;const k=Math.min(1,R.t*6);R.g.scale.set(1,.25+.75*k,1);
  R.nt.color.setHex(TIRES[c.isP?this.nextTire:c.tire].c);
  // Crew rush-in (0..0.15), wheel gun vibration + sparks (0.15..0.65), step back on release (0.85..1.0) — strictly bounded inside working bay!
  const slide=p<.15?(1-p/.15)*3.4:p>.85&&!waiting?((p-.85)/.15)*3.4:0;
  R.m.forEach((m,i)=>{if(m.userData.bx==null){m.userData.bx=m.position.x;m.userData.bz=m.position.z}const sd=Math.sign(m.userData.bz)||1,fastSide=sd===-R.ps;
   if(Math.abs(m.userData.bz)>6)m.position.z=m.userData.bz+sd*slide*(fastSide?.45:.85);
   const w=Math.sin(R.t*42+i*2)*(p>.14&&p<.65?.14:.025);m.rotation.z=w;
   if(m.userData.tyre)m.userData.tyre.visible=p<.55||p>.88});
  if(p>.16&&p<.62&&Math.random()<.35){const wx=c.x+rnd(-12,12),wz=c.y+rnd(-8,8);this.sparks.emit(wx,c.ey+3.2,wz,rnd(-35,35),rnd(15,55),rnd(-35,35),.32)}
  R.sg.material.color.setHex(!waiting&&p>.88?0x22dd55:0xff2222)}}
 pause(on){if(on===undefined)on=$('pm').style.display==='none';if(on){if(!['race','lights'].includes(this.state)&&this.state!=='paused')return;if(!this.mp&&this.state!=='paused'){this.ps=this.state;this.state='paused'}if($('pSkip'))$('pSkip').style.display=this.isPrac?'':'none';if($('pEnd'))$('pEnd').style.display=this.isPrac?'':'none';$('pm').style.display='flex';this.sfx.silenceRace()}else{if(this.state==='paused')this.state=this.ps;$('pm').style.display='none'}}
 endPractice(){if(!this.isPrac)return;$('pm').style.display='none';this.state='race';this.results()}
 skipToRace(){if(!this.isPrac||this.fading)return;$('pm').style.display='none';if(this.ser){this.ser.sess=this.ser.fullEvent?'quali':'race'}else this.sel.sess='race';this.runNext()}
 toggleFS(){const d=document,el=d.documentElement,fs=d.fullscreenElement||d.webkitFullscreenElement||d.mozFullScreenElement||d.msFullscreenElement;
  const toggleImmersive=()=>{const on=d.body.classList.toggle('ios-fs');if($('qF')){$('qF').textContent=on?'⤢':'⛶';$('qF').classList.toggle('on',on)}try{window.scrollTo(0,on?1:0)}catch(e){}this.resize();const isIOS=/iPhone|iPad|iPod/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1),isStandalone=window.navigator.standalone===true||(window.matchMedia&&window.matchMedia('(display-mode: fullscreen)').matches);if(on&&isIOS&&!isStandalone&&!this._iosFsShown){this._iosFsShown=true;const tip=$('iosFsTip');if(tip)tip.classList.add('on');else this.msg('SAFARI: TAP SHARE ⬆ → ADD TO HOME SCREEN FOR TRUE FULLSCREEN')}else if(!on&&$('iosFsTip'))$('iosFsTip').classList.remove('on')};
  try{if(!fs){const req=el.requestFullscreen||el.webkitRequestFullscreen||el.mozRequestFullScreen||el.msRequestFullscreen;if(req){const p=req.call(el);if(p&&typeof p.catch==='function')p.catch(()=>toggleImmersive())}else toggleImmersive()}else{const ex=d.exitFullscreen||d.webkitExitFullscreen||d.mozCancelFullScreen||d.msExitFullscreen;if(ex){const p=ex.call(d);if(p&&typeof p.catch==='function')p.catch(()=>{})}else toggleImmersive()}}catch(e){toggleImmersive()}}
 setLine(v){const O=['full','corner','off'];this.sel.ln=v||O[(O.indexOf(this.sel.ln)+1)%3];this.mark();this.lnTxt();this.saveP()}
 lnTxt(){$('lnb').textContent='Line: '+({off:'Off',corner:'Corners',full:'Full lap'}[this.sel.ln]||'')+' (L)'}
 clearFade(){const f=$('fade');if(f){f.style.opacity=0;f.style.pointerEvents='none'}this.fading=false;if(this._ft){clearTimeout(this._ft);this._ft=null}}
 fade(fn){if(this.fading){try{fn()}catch(e){this.err(e)}this.clearFade();return}this.fading=true;const f=$('fade');if(f){f.style.pointerEvents='auto';f.style.opacity=1}
  clearTimeout(this._ft);this._ft=setTimeout(()=>this.clearFade(),900);
  setTimeout(()=>{try{fn()}catch(e){this.err(e)}finally{requestAnimationFrame(()=>setTimeout(()=>this.clearFade(),80))}},260)}
 mmBuild(){const T=this.T,S=300,c=document.createElement('canvas');c.width=c.height=S;const x=c.getContext('2d');let x0=1e18,x1=-1e18,y0=1e18,y1=-1e18;
  for(let i=0;i<T.N;i++){x0=Math.min(x0,T.x[i]);x1=Math.max(x1,T.x[i]);y0=Math.min(y0,T.y[i]);y1=Math.max(y1,T.y[i])}
  const k=(S-40)/Math.max(x1-x0,y1-y0,1),ox=(S-(x1-x0)*k)/2-x0*k,oy=(S-(y1-y0)*k)/2-y0*k,path=(a,b)=>{x.beginPath();for(let i=a;i<=b;i+=2){const j=i%T.N,X=T.x[j]*k+ox,Y=T.y[j]*k+oy;i===a?x.moveTo(X,Y):x.lineTo(X,Y)}};
  x.lineJoin=x.lineCap='round';x.strokeStyle='rgba(0,0,0,.75)';x.lineWidth=13*T.hw/54;path(0,T.N);x.closePath();x.stroke();x.strokeStyle='#e8ecf4';x.lineWidth=7*T.hw/54;path(0,T.N);x.closePath();x.stroke();x.strokeStyle='#1a1f2c';x.lineWidth=4*T.hw/54;path(0,T.N);x.closePath();x.stroke();
  x.strokeStyle='#3cff8c';x.lineWidth=4;x.lineCap='butt';for(const z of T.dz){path(z[0],z[1]);x.stroke()}
  const X=T.x[0]*k+ox,Y=T.y[0]*k+oy;x.save();x.translate(X,Y);x.rotate(T.h[0]);x.fillStyle='#ff3b30';x.fillRect(-2,-9,4,18);x.restore();
  this.mm={c,k,ox,oy,T}}
 mmDraw(){const cv=$('mm'),P=this.P;if(!cv||!P||!cv.getContext)return;if(!this.mm||this.mm.T!==this.T)this.mmBuild();const m=this.mm,T=this.T,x=cv.getContext('2d'),W=cv.width,q=W/300;
  x.clearRect(0,0,W,W);x.drawImage(m.c,0,0,W,W);
  // Dynamic FIA Flag sector / circuit track color overlay on Minimap
  const fia=this.fia,pulse=.55+.45*Math.sin(performance.now()*.011);
  if(fia){
   const drawArc=(i0,i1,col,lw)=>{x.save();x.lineJoin=x.lineCap='round';x.strokeStyle=col;x.lineWidth=lw;x.beginPath();for(let i=i0;i<=i1;i+=2){const j=i%T.N,X=(T.x[j]*m.k+m.ox)*q,Y=(T.y[j]*m.k+m.oy)*q;i===i0?x.moveTo(X,Y):x.lineTo(X,Y)}x.stroke();x.restore()};
   const lw=Math.max(4.5,6.8*T.hw/54*q);
   if(fia.mode==='yellow'&&fia.sec>=0){const sLen=Math.floor(T.N/3),a0=fia.sec*sLen,a1=fia.sec===2?T.N:(fia.sec+1)*sLen;drawArc(a0,a1,`rgba(255,212,0,${(.55+.45*pulse).toFixed(2)})`,lw+1.5)}
   else if(fia.mode==='vsc'){drawArc(0,T.N,`rgba(255,204,0,${(.45+.4*pulse).toFixed(2)})`,lw+1)}
   else if(fia.mode==='sc'){drawArc(0,T.N,`rgba(255,159,10,${(.5+.45*pulse).toFixed(2)})`,lw+1.5)}
   else if(fia.mode==='red'){drawArc(0,T.N,`rgba(255,45,61,${(.6+.4*pulse).toFixed(2)})`,lw+2)}
   else if(fia.greenFlash>0){drawArc(0,T.N,`rgba(34,224,102,${Math.min(1,fia.greenFlash*.5).toFixed(2)})`,lw+1)}
  }
  for(const c of this.cars){if(c===P||c.towed)continue;const cx=(c.x*m.k+m.ox)*q,cy=(c.y*m.k+m.oy)*q;
   if(c.dnf){x.strokeStyle='#ff2d3d';x.lineWidth=2.2;x.beginPath();x.moveTo(cx-4.5,cy-4.5);x.lineTo(cx+4.5,cy+4.5);x.moveTo(cx+4.5,cy-4.5);x.lineTo(cx-4.5,cy+4.5);x.stroke();continue}
   x.fillStyle=hex(TEAMS[c.team].c);x.beginPath();x.arc(cx,cy,3.8,0,TAU);x.fill();x.strokeStyle='rgba(0,0,0,.9)';x.lineWidth=1.2;x.stroke()}
  if(this.sc&&this.sc.active){const sx=(this.sc.x*m.k+m.ox)*q,sy=(this.sc.y*m.k+m.oy)*q;x.fillStyle=this.sc.inLap?'#22e066':'#ff9f0a';x.strokeStyle='#111';x.lineWidth=1.6;x.beginPath();x.arc(sx,sy,6,0,TAU);x.fill();x.stroke();x.fillStyle='#111';x.font='900 7.5px Arial';x.textAlign='center';x.textBaseline='middle';x.fillText('SC',sx,sy+.5)}
  x.save();x.translate((P.x*m.k+m.ox)*q,(P.y*m.k+m.oy)*q);x.rotate(P.a);x.fillStyle='#ff3b30';x.strokeStyle='#fff';x.lineWidth=1.8;x.beginPath();x.moveTo(10,0);x.lineTo(-6.5,-6.5);x.lineTo(-3.5,0);x.lineTo(-6.5,6.5);x.closePath();x.fill();x.stroke();x.restore()}
 aiPit(c,dt,u){const T=this.T,bx=pitBox(c.team),maxPits=Math.max(2,Math.ceil(this.laps/5));
  // AI Race Strategist: heavy tyre wear, structural/wing/wheel damage, mandatory 2-compound stint rule (>=5 laps), & opportunistic SC/VSC free stops
  const dp=c.dmgParts||{},hasWL=!!(c.wheelsLost&&c.wheelsLost.some(Boolean));
  const needsRepair=c.dmg>.26||(dp.fw||0)>.26||(dp.rw||0)>.30||(dp.engine||0)>.40||hasWL;
  const need2Comp=this.laps>=5&&(!c.usedTires||c.usedTires.size<2);
  const stintLap=Math.max(1,Math.floor(this.laps*(.38+(c.team%4)*.07)));
  const stratCall=(need2Comp&&c.lap>=stintLap)||(this.laps>=15&&c.pits===0&&c.lap>=stintLap&&c.wear>.42);
  const fiaMode=this.fia&&this.fia.mode;
  const scOpp=(fiaMode==='sc'||fiaMode==='vsc')&&c.lap>=0&&(needsRepair||c.dmg>.12||need2Comp||(c.pits===0&&c.wear>.08&&((c.team%2===0)||fiaMode==='sc')));
  if(c.pitS===0){const canGate=!this.pitGateClosed(c);if(!c.dnf&&c.pits<maxPits&&c.lap>=0&&c.lap<this.laps-1&&canGate&&c.lastPitLap!==c.lap&&(c.wear>c.pitAt||needsRepair||stratCall||scOpp)&&u>=-T.pe-72&&u<-T.pe-1&&c.spd>24){c.pitS=1;c.pitT=0;c.pitWait=0;c.pitStackT=0;c.pitStuckT=0;c._pitRepair=needsRepair;if(needsRepair)this.msg(this.shortName(c)+' BOXING FOR DAMAGE REPAIR','pit');else if(scOpp&&!stratCall&&c.wear<=c.pitAt)this.msg(this.shortName(c)+' BOXING UNDER '+(fiaMode==='sc'?'SAFETY CAR':'VSC'),'pit')}}
  else{c.pitT+=dt;
   if(c.pitS===1&&c.inPit){c.pitS=2;c.pitStackT=0;c.pitStuckT=0}
   if(c.pitS===2){
    const busy=this.pitBoxBusy(c,bx),inBay=c.d*(T.ps||1)>T.pitLaneSep+2;
    if(busy&&(c.pitStackT||0)<5){c.pitStackT=(c.pitStackT||0)+dt}
    else if(c.inPit&&((Math.abs(bx-u)<=1.5&&(inBay||Math.abs(bx-u)<=.7)&&c.spd<38)||u>=bx+.6)){c.pitS=3;c.pitT=0;c.pitWait=0;c.pitStackT=0;c.stopFor=2.5+Math.random()*1.1+(c._pitRepair?1.5:0);c.vx=c.vy=0}
    if(c.inPit&&c.spd<4&&!busy&&Math.abs(bx-u)>4){c.pitStuckT=(c.pitStuckT||0)+dt;if(c.pitStuckT>3.2){c.vx=Math.cos(T.h[c.idx])*42;c.vy=Math.sin(T.h[c.idx])*42;c.pitStuckT=0}}else c.pitStuckT=0;
   }
   else if(c.pitS===3){
    const p=c.pitT/Math.max(.1,c.stopFor),rem=Math.max(1,this.laps-c.lap);
    if(!c.swp&&p>=.5){c.swp=1;let nextT=rem<=7?'S':rem<=14?'M':'H';
     // Enforce FIA 2-different-tyre-compounds rule on races >= 5 laps
     if(this.laps>=5&&c.usedTires&&c.usedTires.size<2&&c.usedTires.has(nextT)){nextT=nextT==='S'?'M':nextT==='H'?'M':(rem<=8?'S':'H')}
     if(!c.usedTires)c.usedTires=new Set([c.tire]);c.usedTires.add(nextT);
     Object.assign(c,{wear:0,tire:nextT,warm:.35})}
    if((c.dmg>0||c._pitRepair)&&p>=.65){this.repairCar(c);c._pitRepair=false}
    if(c.pitT>=c.stopFor){
     // Safe release: wait briefly if fast-lane traffic is passing alongside, capped at 2.2s to guarantee zero deadlock
     if(!this.pitSafeReleaseClear(c,bx)&&(c.pitWait||0)<2.2){c.pitWait=(c.pitWait||0)+dt}
     else{c.swp=0;this.repairCar(c);c.pitDone=true;c.pits++;c.lastPitLap=c.lap;c.pitS=4;c.pitT=0;c.pitWait=0;c.pitStuckT=0;this.rel(c)}
    }
   }
   else if(c.pitS===4){
    if(c.inPit&&c.spd<4){c.pitStuckT=(c.pitStuckT||0)+dt;if(c.pitStuckT>2.8){c.vx=Math.cos(T.h[c.idx])*44;c.vy=Math.sin(T.h[c.idx])*44;c.pitStuckT=0}}else c.pitStuckT=0;
    if((u>T.px&&!c.inPit)||c.pitT>25){c.pitS=0;c.pitDone=false;c.pitStuckT=0}
   }
   if((c.pitS===1||c.pitS===2)&&c.pitT>45){c.pitS=0;c.pitStackT=0;c.pitStuckT=0}}
  c.hold=c.pitS===3}
 quit(){this.fade(()=>this.quitNow())}
 cleanRun(){for(const k in this.keys)this.keys[k]=false;this.pit=null;this.pitAuto=0;this.closePitPop(false);this.outro=null;this.doneT=-1;this.lastGear=null;this.acc=0;this.isPrac=false;this.pracLim=600;this.fwT=0;this.sfx.silenceRace();if(this.resetFIA)this.resetFIA();if(this.skP){this.skP.fill(-9999);this.skD=true}if(this.sparks)this.sparks.clear();if(this.ersP)this.ersP.clear();if(this.smoke)this.smoke.clear();if(this.fire)this.fire.clear();if(this.fireworks)this.fireworks.clear();if(this._debris){for(const d of this._debris)this.scene.remove(d.m);this._debris.length=0}if(this.camera){this.camera.clearViewOffset();this.camera.fov=this.set.fov;this.camera.updateProjectionMatrix()}if($('res')){$('res').classList.remove('split');$('res').style.display='none'}if($('winBadge'))$('winBadge').style.display='none';if($('pitLim'))$('pitLim').classList.remove('on');if($('skipPrac'))$('skipPrac').style.display='none';if($('tower'))$('tower').style.visibility='visible';if(this.trophy){this.scene.remove(this.trophy);this.trophy=null}this.wasPit=false;this.wn=0;this.yel=0;this.gT=0;if(this.beacon)this.beacon.g.visible=false;if(this.crews)this.crews.forEach(r=>{r.g.visible=false;r.t=0});if($('msg')){$('msg').textContent='';$('msg').className=''}const sv=$('svc');if(sv)sv.style.display='none';document.querySelectorAll('.tb.p,.is-pressed').forEach(e=>e.classList.remove('p','is-pressed'))}
 quitNow(){this.closePeerModals(null);this.syncModalStack();this.cleanRun();this.wasPit=false;$('pm').style.display='none';$('res').style.display='none';this.netClose();$('hud').style.display='none';this.state='menu';this.P=null;this.ser=null;this.mpf=null;this.hist=[];this.loadTrack(this.sel.track);this.spawnBG();this.sfx.silenceRace();this.sfx.playTheme('intro');this.go('main',true)}
 quitToCareer(){this.closePeerModals(null);this.syncModalStack();this.cleanRun();this.wasPit=false;$('pm').style.display='none';$('res').style.display='none';this.netClose();$('hud').style.display='none';this.state='menu';this.P=null;this.ser=null;this.mpf=null;this.hist=['main'];this.loadTrack(this.sel.track);this.spawnBG();this.sfx.silenceRace();this.sfx.playTheme('intro');this.go('career',true)}
 /* ---- showcase (Team Car + Animated Sculpted 3D Driver Posing Beside Car) ---- */
 makeShow(){const sc=new THREE.Scene();sc.background=new THREE.Color(0x06080e);sc.environment=this.env;const cam=new THREE.PerspectiveCamera(36,innerWidth/innerHeight,.5,600);cam.position.set(4,18,78);cam.lookAt(14,6,0);
  sc.add(new THREE.HemisphereLight(0xdce8ff,0x141824,.82));const a=new THREE.DirectionalLight(0xffffff,1.75);a.position.set(36,68,54);sc.add(a);const b=new THREE.DirectionalLight(0xff4a3a,1.0);b.position.set(-55,28,-38);sc.add(b);const rim=new THREE.DirectionalLight(0x38c4ff,.88);rim.position.set(55,24,-45);sc.add(rim);const keyD=new THREE.PointLight(0xfff4e0,1.2,110);keyD.position.set(16,24,38);sc.add(keyD);
  const fl=new THREE.Mesh(new THREE.CylinderGeometry(64,64,1,64),new THREE.MeshStandardMaterial({color:0x0f131c,roughness:.32,metalness:.65}));fl.position.set(20,-.5,0);sc.add(fl);
  const rg=new THREE.Mesh(new THREE.TorusGeometry(64,.75,8,80),new THREE.MeshBasicMaterial({color:0xff3b30}));rg.rotation.x=Math.PI/2;rg.position.x=20;sc.add(rg);this.show={sc,cam,fl,rg,cur:null,curGrp:null,curDrv:null,oldGrp:null,t:1,dir:1,rot:0,animT:0}}
 showX(){return innerHeight<=500?30:23}
 /* ---- Customise 3D Livery, Helmet & Number Studio + Daily Challenge ---- */
 playerTeamObj(teamIdx,forceCustom){
  const base=TEAMS[teamIdx]||TEAMS[0],cus=this.sel&&this.sel.custom;
  if(!cus||(!cus.on&&!forceCustom))return base;
  return {...base,c:cus.c,d:cus.d,c3:cus.d,wc:cus.wc,helm:cus.helm};
 }
 playerNum(teamIdx,drvIdx){
  const cus=this.sel&&this.sel.custom;
  if(cus&&cus.on)return clamp(Math.round(cus.num||44),1,99);
  return(DR[teamIdx]&&DR[teamIdx][drvIdx])?DR[teamIdx][drvIdx][1]:1;
 }
 bindCustom(){
  const BODY=[0xe10600,0xff7a00,0x00a19c,0x1e5bc6,0x10284e,0x151922,0xffd400,0x006f62,0xf4f6fa,0x8b1538];
  const ACC=[0xffd400,0xffffff,0x111318,0x38bdf8,0xff2d3d,0x22e066,0xff7a00,0xd8ff00];
  const HELM=[0xf4f6f9,0xffd400,0xe10600,0x111318,0x00d2be,0x38bdf8,0xff7a00,0xa855f7];
  const RIM=[0x1e222b,0xd4dae2,0xffd400,0xe10600,0x00d2be,0xff7a00];
  const mkSw=(id,arr,key)=>{
   const el=$(id);if(!el)return;el.innerHTML='';
   arr.forEach(col=>{
    const b=document.createElement('button');b.type='button';b.className='sw-btn';b.dataset.c=col;b.style.background=hex(col);
    b.onclick=()=>{this.sel.custom.on=true;this.sel.custom[key]=col;this.saveP();this.customUI()};
    el.append(b);
   });
  };
  mkSw('swBody',BODY,'c');mkSw('swAcc',ACC,'d');mkSw('swHelm',HELM,'helm');mkSw('swRim',RIM,'wc');
  if($('cusOff'))$('cusOff').onclick=()=>{this.sel.custom.on=false;this.saveP();this.customUI()};
  if($('cusOn'))$('cusOn').onclick=()=>{this.sel.custom.on=true;this.saveP();this.customUI()};
  if($('numDec'))$('numDec').onclick=()=>{this.sel.custom.on=true;this.sel.custom.num=this.sel.custom.num<=1?99:this.sel.custom.num-1;this.saveP();this.customUI()};
  if($('numInc'))$('numInc').onclick=()=>{this.sel.custom.on=true;this.sel.custom.num=this.sel.custom.num>=99?1:this.sel.custom.num+1;this.saveP();this.customUI()};
  if($('cusReset'))$('cusReset').onclick=()=>{this.sel.custom={on:false,c:0xe10600,d:0xffd400,helm:0xf4f6f9,wc:0x1e222b,num:44};this.saveP();this.customUI()};
  if($('cusDone'))$('cusDone').onclick=()=>{this.saveP();this.go('main',true)};
 }
 customUI(){
  const cus=this.sel.custom||(this.sel.custom={on:false,c:0xe10600,d:0xffd400,helm:0xf4f6f9,wc:0x1e222b,num:44});
  if($('cusOff'))$('cusOff').classList.toggle('on',!cus.on);
  if($('cusOn'))$('cusOn').classList.toggle('on',!!cus.on);
  if($('cusNumVal'))$('cusNumVal').textContent='#'+cus.num;
  for(const [id,key] of[['swBody','c'],['swAcc','d'],['swHelm','helm'],['swRim','wc']]){
   const el=$(id);if(!el)continue;
   [...el.children].forEach(b=>b.classList.toggle('sw-sel',+b.dataset.c===cus[key]));
  }
  this.showCar(this.sel.team,0,cus.on);
 }
 getDailyChallenge(){
  const dt=new Date(),key=`${dt.getFullYear()}-${String(dt.getMonth()+1).padStart(2,'0')}-${String(dt.getDate()).padStart(2,'0')}`;
  let h=0;for(let i=0;i<key.length;i++)h=(h*31+key.charCodeAt(i))|0;
  const idx=Math.abs(h)%TRACKS.length;
  const TARGETS=[84.0,78.5,94.0,85.0,79.0,86.0,90.0,74.5,87.0];
  const tr=TRACKS[idx],shortN=tr.n.replace('Circuit de ','').replace('Autodromo ','').replace(' International','').replace(' Circuit','');
  let done=false;try{done=!!localStorage.getItem('apexgp3d.daily.'+key)}catch(e){}
  return {key,trackIdx:idx,trackName:shortN,targetSec:TARGETS[idx]||84.0,pts:500,done};
 }
 syncDailyUI(){
  const dc=this.getDailyChallenge(),card=$('dailyCard');if(!card)return;
  card.classList.toggle('done',dc.done);
  if($('dcKicker'))$('dcKicker').textContent=dc.done?'DAILY CHALLENGE · COMPLETED':'DAILY CHALLENGE';
  if($('dcTitle'))$('dcTitle').textContent=`Beat ${fmt(dc.targetSec).slice(0,-2)} at ${dc.trackName}`;
  if($('dcPts'))$('dcPts').textContent=dc.done?'✓ +'+dc.pts:'+'+dc.pts;
 }
 startDailyChallenge(){
  const dc=this.getDailyChallenge();
  this.mpf=null;if(this.career)this.career.activeRace=null;
  this.dailyActive=dc;
  this.sel.track=dc.trackIdx;this.sel.sess='quali';this.sel.laps=2;this.sel.tire='S';
  this.flow={mode:'daily',queue:[dc.trackIdx]};
  this.startSeries();
 }
 showCar(team,dir,forceCustom){const s=this.show,cx=this.showX(),drvIdx=this.sel.drv||0,drv=(DR[team]&&DR[team][drvIdx])||['Driver',1,'GBR','DRV',0],tm=this.playerTeamObj(team,forceCustom),num=this.playerNum(team,drvIdx);
  const grp=new THREE.Group(),o=mkCar(tm,this.sel.tire,num),scCar=innerHeight<=500?1.12:1.30;
  o.g.scale.setScalar(scCar);o.g.position.set(7.5,0,-4.5);o.g.rotation.y=-.36;grp.add(o.g);
  // Articulated 3D Driver posing proudly right beside the front-left of the Team Car in clear right-hand showcase!
  const dr=mkDriver(tm,drv,drvIdx);dr.g.scale.setScalar(scCar*1.04);dr.g.position.set(-5.5,0,14);dr.g.rotation.y=.22;grp.add(dr.g);
  s.sc.add(grp);if(s.oldGrp)s.sc.remove(s.oldGrp);s.oldGrp=s.curGrp;s.curGrp=grp;s.cur=o;s.curDrv=dr;s.dir=dir||0;s.t=dir?0:1;s.animT=0;s.rg.material.color.setHex(tm.c);s.rg.position.x=s.fl.position.x=cx;
  if(!dir&&s.oldGrp){s.sc.remove(s.oldGrp);s.oldGrp=null}grp.position.set(cx+(dir?dir*95:0),0,0)}
 showStep(dt){const s=this.show,cx=this.showX();s.rg.position.x=s.fl.position.x=cx;s.animT+=dt;s.rot+=dt*.36;
  if(s.t<1){s.t=Math.min(1,s.t+dt*2.4);const e=1-Math.pow(1-s.t,3);if(s.curGrp)s.curGrp.position.x=cx+s.dir*95*(1-e);if(s.oldGrp)s.oldGrp.position.x=cx-s.dir*95*e;if(s.t>=1&&s.oldGrp){s.sc.remove(s.oldGrp);s.oldGrp=null}}else if(s.curGrp)s.curGrp.position.x=cx;
  const yaw=Math.sin(s.rot)*.28;
  if(s.curGrp)s.curGrp.rotation.y=yaw;if(s.oldGrp)s.oldGrp.rotation.y=yaw;
  if(s.curDrv)s.curDrv.step(s.animT)}
 teamUI(d,anim){const n=TEAMS.length;if(d)this.sel.team=(this.sel.team+d+n)%n;const t=TEAMS[this.sel.team],e=$('tinf');if(e){e.classList.remove('sl','sr');void e.offsetWidth;if(anim)e.classList.add(d>=0?'sl':'sr')}
  if($('tcnt'))$('tcnt').textContent=`${this.sel.team+1}/${n}`;if($('tnm'))$('tnm').textContent=t.n;if($('tco'))$('tco').textContent=t.co;if($('tsw'))$('tsw').innerHTML=`<i style="background:${hex(t.c)}"></i><i style="background:${hex(t.d)}"></i>`;
  if($('tbars'))$('tbars').innerHTML=[['Pace',t.s],['Aero',t.s-.01+.01*((this.sel.team*7)%3)],['Rel',.9+((this.sel.team*3)%5)/50]].map(b=>`<div class="bl"><span>${b[0]}</span><div class="bar"><i style="width:${Math.round(clamp((b[1]-.85)/.12,.05,1)*100)}%"></i></div></div>`).join('');
  if(d)this.driverUI(anim?d:0);else this.showCar(this.sel.team,0)}
 driverUI(dir){const t=TEAMS[this.sel.team],el=$('dcards');if(!el)return;el.innerHTML='';if($('dsub'))$('dsub').textContent=t.n+' · Select driver';
  const POSE_LBL=['Champion Stance','Visor Check','Hype Fist-Pump','Grid Focus'];
  DR[this.sel.team].forEach((d,i)=>{const b=document.createElement('button');b.className='dcard'+(this.sel.drv===i?' on is-selected':'');const c=document.createElement('canvas');c.width=180;c.height=216;drawDrv(c,t,d,i);b.insertAdjacentHTML('beforeend','<span class="sel-tag">✓ SELECTED</span>');b.append(c);const code=d[3]||d[0].slice(0,3).toUpperCase();b.insertAdjacentHTML('beforeend',`<b>${d[0]}</b><small>#${d[1]} · ${code} · ${POSE_LBL[d[4]||0]}</small>`);b.onclick=()=>{this.sel.drv=i;this.driverUI(0)};el.append(b)});
  this.showCar(this.sel.team,dir||0);this.mark()}
 driverDone(){if(this.mpf==='host')this.go('msetup');else if(this.mpf==='guest'){this.sendHello();this.go('lobby')}else this.go('rset')}
 cgrid(){const g=$('cgrid');if(!g)return;g.innerHTML='';
  if($('cmSingle'))$('cmSingle').classList.toggle('on',!this.cirMulti);
  if($('cmMulti'))$('cmMulti').classList.toggle('on',!!this.cirMulti);
  if($('cAll'))$('cAll').style.display=this.cirMulti?'':'none';
  if($('cNone'))$('cNone').style.display=this.cirMulti?'':'none';
  TRACKS.forEach((d,i)=>{const on=this.cirMulti?this.cs.has(i):this.sel.track===i;const b=document.createElement('button');b.className='tcard'+(on?' on is-selected':'');const c=document.createElement('canvas');c.width=120;c.height=64;drawTrk(c,d);b.append(c);
   b.insertAdjacentHTML('beforeend',`<b>${d.n.replace('Circuit de ','').replace('Autodromo ','').replace(' International','').replace(' Circuit','')}</b><small>${d.len.toFixed(2)} km</small>`);
   b.onclick=()=>{if(this.cirMulti){this.cs.has(i)?this.cs.delete(i):this.cs.add(i);if(this.cs.has(i)){this.sel.track=i;this.syncTrack()}}else{this.sel.track=i;this.cs=new Set([i]);this.syncTrack()}this.cgrid()};g.append(b)});
  const cur=TRACKS[this.sel.track];
  if($('cnt'))$('cnt').textContent=this.cirMulti?`(${this.cs.size} selected)`:'';
  if($('cirSub')&&cur)$('cirSub').textContent=`${cur.n} · ${cur.cc} · ${cur.len.toFixed(2)} km`;
  this.mark()}
 syncTrack(){if(this.curTrack!==this.sel.track){this.loadTrack(this.sel.track);this.spawnBG()}}
 pickTrack(i){i=(i%TRACKS.length+TRACKS.length)%TRACKS.length;this.sel.track=i;this.syncTrack();this.trackUI()}
 trackUI(){const d=TRACKS[this.sel.track];for(const q of[['rmc','rn','ri'],['mmc','mn','mi']]){if($(q[0]))drawTrk($(q[0]),d);if($(q[1]))$(q[1]).textContent=d.n;if($(q[2]))$(q[2]).textContent=d.cc+' · '+d.len.toFixed(2)+' km'}}
 readyUI(){const t=TEAMS[this.sel.team],d=DR[this.sel.team][this.sel.drv],q=(this.flow&&this.flow.queue&&this.flow.queue.length)?this.flow.queue:[this.sel.track],multi=q.length>1;
  if($('rlist'))$('rlist').innerHTML=multi?q.map((i,k)=>`<span>${k+1}. ${TRACKS[i].n.replace('Circuit de ','').replace('Autodromo ','').replace(' International','').replace(' Circuit','')}</span>`).join(''):'';
  const rl=RACE_LENGTHS.find(r=>r.v===this.sel.laps)||RACE_LENGTHS[0];
  const sName={practice:'Practice',quali:'Qualifying',race:'Race',full:'Full Event (Prac → Quali → Race)'}[this.sel.sess]||'Race';
  const lenTxt=this.sel.sess==='practice'?`Unlimited (${Math.round(rl.pracSec/60)} min)`:`${rl.n} (${this.sel.laps} laps)`;
  if($('rModeTag'))$('rModeTag').textContent=(multi?`${q.length}-Round Championship`:'Single Grand Prix')+' · '+sName;
  if($('rteam'))$('rteam').innerHTML=`<b>Team:</b> <span style="color:${hex(t.c)}">■</span> ${t.n}`;
  if($('rdrv'))$('rdrv').innerHTML=`<b>Driver:</b> #${d[1]} ${d[0]} (${d[3]||''})`;
  if($('rtyre'))$('rtyre').innerHTML=`<b>Tyre:</b> <span style="color:${hex(TIRES[this.sel.tire].c)}">●</span> ${TIRES[this.sel.tire].n} (${TIRES[this.sel.tire].meta.split('·')[1]||''})`;
  if($('rses'))$('rses').innerHTML=`<b>Session:</b> ${sName} · ${lenTxt}`;
  if($('rass'))$('rass').innerHTML=`<b>Setup:</b> AI ${(this.sel.diff||'normal').toUpperCase()} · DMG ${(this.sel.dmg||'reduced').toUpperCase()} · SC ${(this.sel.scMode||'auto').toUpperCase()} · SA ${(this.sel.sa||'low').toUpperCase()} · BA ${(this.sel.ba||'low').toUpperCase()}`;
  const cta={practice:'Start Practice',quali:'Start Qualifying',race:multi?'Start Championship':'Start Race',full:'Start Full Event'}[this.sel.sess]||'Start Race';
  if($('rGo'))$('rGo').textContent=cta;
  if($('rSkip'))$('rSkip').style.display=(this.sel.sess==='practice'||this.sel.sess==='full')?'':'none';
  this.mark()}
 toLobby(){const nm=(this.sel.pname||'').trim()||DR[this.sel.team][this.sel.drv][0];if(!this.roster.some(r=>r.id===0))this.roster.unshift({id:0,team:this.sel.team,tire:this.sel.tire,drv:this.sel.drv,name:nm});this.go('lobby');this.lobby(true)}

 /* ---------- world ---------- */
 loadTrack(ix){
  if($('apLive')&&TRACKS[ix])$('apLive').textContent='LIVE · '+TRACKS[ix].n.toUpperCase()+' · v'+APP_VER;
  this.skP.fill(-9999);this.skD=true;
  if(this.sparks)this.sparks.clear();if(this.ersP)this.ersP.clear();if(this.smoke)this.smoke.clear();if(this.fire)this.fire.clear();
  if(this.pylon&&this.pylon.tx){this.pylon.tx.dispose();this.pylon=null}
  if(this.dome&&this.dome.material&&this.dome.material.map){this.dome.material.map.dispose();this.dome=null}
  if(this.root){this.root.traverse(o=>{if(o.geometry&&!o.userData.sharedGeo&&!(o.geometry.userData&&o.geometry.userData.sharedGeo))o.geometry.dispose();if(o.material){const ms=Array.isArray(o.material)?o.material:[o.material];ms.forEach(m=>{if(m&&!Object.values(MC).includes(m)&&!Object.values(SM).includes(m)){if(m.map&&!Object.values(TX).includes(m.map))m.map.dispose();m.dispose()}})}});this.scene.remove(this.root)}
  this.mm=null;this.rl=null;this.crowdWaves=[];this.flyer=null;this.nSt=0;this.nGa=[];this.nPad=0;this.flagM=null;this.gantryBulbs=null;this.curTrack=ix;const def=TRACKS[ix],cfg=trackCfg(def.id),R=this.root=new THREE.Group();this.scene.add(R);
  const T=this.T=new Track(def),N=T.N,hw=T.hw,S=T.S,hi=this.set.detail==='high',f=this.isMob?.5:(hi?1:.45),night=!!def.night,bw=def.bw,gv=def.gv,gy=T.gy,st=gv>1e8;
  const sg=new THREE.SphereGeometry(2800,32,20),c1=new THREE.Color(def.sky[0]),c2=new THREE.Color(def.sky[1]);
  // Universal seamless procedural sky dome from shared TRACK_THEMES (zero UV seam on all 9 circuits)
  {const scv=document.createElement('canvas');scv.width=1024;scv.height=512;const sx=scv.getContext('2d');
   const SKY=cfg.sky||['#2468c6','#5b9ee4','#bdddf4','#f3e5cc','#345a32',34,.55,280];
   const grd=sx.createLinearGradient(0,0,0,512);grd.addColorStop(0,SKY[0]);grd.addColorStop(.28,SKY[1]);grd.addColorStop(.46,SKY[2]);grd.addColorStop(.52,SKY[3]);grd.addColorStop(.64,SKY[4]);grd.addColorStop(1,SKY[4]);
   sx.fillStyle=grd;sx.fillRect(0,0,1024,512);
   if(!night){
    const drawSun=ox=>{const sunG=sx.createRadialGradient(ox,165,6,ox,165,170);sunG.addColorStop(0,'rgba(255,252,235,1)');sunG.addColorStop(.14,'rgba(255,238,190,.75)');sunG.addColorStop(.45,'rgba(255,220,165,.18)');sunG.addColorStop(1,'rgba(255,220,165,0)');sx.fillStyle=sunG;sx.fillRect(ox-175,0,350,340)};
    drawSun(SKY[7]);drawSun(SKY[7]-1024);drawSun(SKY[7]+1024);
   }
   for(let cl=0;cl<SKY[5];cl++){const cx=Math.random()*1024,cy=130+Math.random()*115,cw=44+Math.random()*95,ch=12+Math.random()*24;
    for(let p=0;p<6;p++){const px=cx+(Math.random()-.5)*cw,py=cy+(Math.random()-.5)*ch,pr=10+Math.random()*24;
     for(const wx of[px-1024,px,px+1024]){if(wx+pr<0||wx-pr>1024)continue;const cg=sx.createRadialGradient(wx,py-pr*.2,pr*.1,wx,py,pr);
      cg.addColorStop(0,`rgba(255,253,248,${SKY[6]})`);cg.addColorStop(.6,`rgba(225,236,248,${SKY[6]*.5})`);cg.addColorStop(1,'rgba(220,235,250,0)');sx.fillStyle=cg;sx.beginPath();sx.arc(wx,py,pr,0,TAU);sx.fill()}}}
   const skyTex=new THREE.CanvasTexture(scv);skyTex.wrapS=THREE.RepeatWrapping;skyTex.wrapT=THREE.ClampToEdgeWrapping;
   this.dome=new THREE.Mesh(sg,new THREE.MeshBasicMaterial({map:skyTex,side:THREE.BackSide,fog:false,toneMapped:false,depthWrite:false,depthTest:false}));this.dome.renderOrder=-1000;this.dome.frustumCulled=false;R.add(this.dome);
   c2.set(SKY[2]);
  }
  const fogCol=cfg.fog!=null?new THREE.Color(cfg.fog):c2;
  this.scene.fog=new THREE.Fog(fogCol,night?1500:1500,night?6400:9800);this.scene.background=fogCol.clone();
  if($('gl'))$('gl').style.filter='';
  if(this.camera){this.camera.far=this.set.gfx==='maxfps'?4800:(night?7200:10400);this.camera.updateProjectionMatrix()}
  // True night race contrast via WebGL ACES Filmic exposure (zero CSS filter overhead across Chrome/Edge/Firefox/Safari!)
  this.hemi.intensity=this.baseHemi=night?.56:def.id==='spa'?1.05:1.15;this.r.toneMappingExposure=night?1.28:1.22;this.hemi.color.set(night?0x7b98e8:0xecf4ff);this.hemi.groundColor.set(night?0x111520:0x2d4830);this.sun.intensity=this.baseSun=night?1.26:def.id==='spa'?1.42:1.72;this.sun.color.set(night?0xeef3ff:0xfff6e6);this.pl.intensity=this.basePl=night?1.65:0;this.tunK=0;const ei=this.set.rt?(night?1.05:1.65):.28;for(const q in SM)SM[q].envMapIntensity=ei;
  const gndCol=cfg.turf||(def.bg||def.gnd);
  mkTX();
  const gnd=new THREE.Mesh(new THREE.PlaneGeometry(36000,36000),new THREE.MeshLambertMaterial({color:gndCol,map:cfg.turf?TX.g:null}));if(cfg.turf)TX.g.repeat.set(90,90);gnd.rotation.x=-Math.PI/2;gnd.position.y=gy-.5;gnd.receiveShadow=true;R.add(gnd);
  const bwS=(i,s)=>T.bwAt(i,s),gvS=(i,s)=>T.gvAt(i,s),inTun=i=>!!(T.tun&&((i-T.tun[0]+N)%N)<T.tun[1]);
  const ewL=new Float32Array(N),ewR=new Float32Array(N);
  for(const s of[-1,1]){
   const raw=new Float32Array(N);
   for(let i=0;i<N;i++){
    let m=1400;const bi=bwS(i,s),nx=-T.ty[i]*s,ny=T.tx[i]*s;
    for(let j=0;j<N;j++){
     const k=Math.min((j-i+N)%N,(i-j+N)%N);if(k<18)continue;
     const dx=T.x[j]-T.x[i],dz=T.y[j]-T.y[i],pn=dx*nx+dz*ny;
     if(pn<=0||pn>m+bi+hw+30)continue;
     const pt=Math.abs(dx*T.tx[i]+dz*T.ty[i]);
     if(pt<hw+40){const clr=pn-bi-hw-20,mid=(pn-2*bi)*.5-8;m=Math.min(m,Math.min(clr,mid))}
    }
    const kIn=Math.max(0,s*T.ks[i]);if(kIn>1e-5)m=Math.min(m,.78/kIn-bi);
    raw[i]=clamp(m,0,700);
   }
   let arr=new Float32Array(raw);
   for(let p=0;p<6;p++){const nxt=new Float32Array(N);for(let i=0;i<N;i++){const a=(i+N-1)%N,b=(i+1)%N;nxt[i]=Math.min(raw[i],arr[a]*.25+arr[i]*.5+arr[b]*.25)}arr=nxt}
   (s<0?ewL:ewR).set(arr);
  }
  const ewS=(i,s)=>(s<0?ewL:ewR)[(i%N+N)%N];
  const isSG=def.id==='marina',ps=T.ps||1,isUlt=this.set.gfx==='ultra'&&!this.isMob,useNorm=!this.isMob&&this.set.gfx!=='maxfps',Ms=(map,r,bm,rm,mt,ei,nm,ns)=>new THREE.MeshStandardMaterial({vertexColors:true,map,roughness:r||.95,metalness:mt||0,envMapIntensity:ei!=null?ei:1,side:THREE.DoubleSide,...(useNorm&&nm?{normalMap:nm,normalScale:new THREE.Vector2(ns||.55,ns||.55)}:(isUlt&&bm?{bumpMap:bm,bumpScale:isSG?.26:.42}:{})),...(isUlt&&rm?{roughnessMap:rm}:{})}),
   mA=Ms(TX.a,isSG?.50:.60,TX.a,TX.r,isSG?.14:.14,isSG?.46:night?.85:1.15,TX.aN,isSG?.42:.58),mGrr=Ms(TX.a,isSG?.36:.42,TX.a,TX.r,isSG?.18:.18,isSG?.58:night?.95:1.30,TX.aN,.35),mG=Ms(TX.g,.94,null,null,0,1,TX.gN,.45),mGr=Ms(TX.gr,.96),lam=Ms(TX.n),mK=Ms(TX.n,.58),mW=Ms(cfg.wallSg?TX.sg:st?TX.w:cfg.wallSp?TX.sp:TX.s,isSG?.48:.56,null,null,0,1,TX.wN,.35),
   L=(g,m,rs)=>{const k=new THREE.Mesh(g,m||lam);k.receiveShadow=rs!==0;R.add(k)},dk=c=>new THREE.Color(c).multiplyScalar(.88).getHex(),K=def.k,K2=def.k2||def.k,sa=i=>Math.floor(T.s[i]/14)&1,gc=cfg.turf?new THREE.Color(cfg.turf).multiplyScalar(1.10).getHex():new THREE.Color(def.gnd).multiplyScalar(1.04).getHex(),wuv=(s)=>(q,o,d)=>[(s>0?-T.s[q]:T.s[q])/(cfg.wallSg?220:st?36:cfg.wallSp?28*SP.length:170),d/(cfg.wallSg?6.8:st?9:6)];
  if(window.ASSETS)ASSETS.loadTrack(def.id,def,cfg,isUlt,this.isMob,glb=>{if(this.curTrack===ix&&this.root===R)R.add(glb)});
  for(const s of[1,-1]){const wOff=isSG?4.5:0;L(T.strip(i=>s*(bwS(i,s)+wOff),-.4,i=>s*(bwS(i,s)+wOff+ewS(i,s)),gy,gc,0,N,1,undefined,true),cfg.turf?mG:lam);L(T.strip(i=>s*Math.min(hw+8,bwS(i,s)+wOff),-.35,i=>s*Math.min(gvS(i,s),bwS(i,s)+wOff),-.35,i=>Math.floor(T.s[i]/220)&1?gc:dk(gc)),cfg.turf?mG:lam);
   if(!st&&!def.csand)L(T.strip(i=>s*Math.min(gvS(i,s),bwS(i,s)),-.3,i=>s*bwS(i,s),-.3,def.id==='bahrain'?0xe8cf94:0xc2b07e,0,N,0,undefined,true),mGr);L(T.strip(s*(hw-2.0),.12,s*(hw-.4),.12,isSG&&s===ps?0xf2f4f8:0xf6f7f9,0,N,0,undefined,true),lam,0);
   L(T.strip(i=>s*(bwS(i,s)+wOff),0,i=>s*(bwS(i,s)+wOff),cfg.wallSg?6.8:st?9:6,cfg.wallSg?0xffffff:st?0xd0d4da:0xffffff,0,N,0,wuv(s)),mW)}
  L(T.strip(-hw,0,hw,0,isSG?0x1d222a:0x4c515a,0,N,0,undefined,true),mA);
  L(T.strip(i=>T.lo[i]-11,.07,i=>T.lo[i]+11,.07,isSG?0x12151b:0x282b32,0,N,0,undefined,true),mGrr);
  if(isSG){L(T.strip(ps*(hw+1.2),.13,ps*(hw+3.0),.13,0xffd200,N-T.pe,T.pe+T.px,0,undefined,true),lam,0)}
  {const pl=T.pe+T.px;
   L(T.strip(i=>ps*T.pitApron(i)[0],.1,i=>ps*T.pitApron(i)[1],.1,0xa0a4ac,N-T.pe,pl,0,undefined,true),mA);
   // Contrasting Working / Team Service Bay apron (84+S .. 114+S) visually separated from Fast Travel Lane (58+S .. 84+S)
   L(T.strip(ps*T.pitLaneSep,.125,ps*T.pitWallOut,.125,0x858a94,(N-T.pe+22)%N,Math.max(1,pl-42),0,undefined,true),mA);
   // Fast Travel Lane yellow guide line + crisp white/yellow fast-working lane divider
   L(T.strip(i=>T.pitOff(i)-.45,.15,i=>T.pitOff(i)+.45,.15,0xffe14a,N-T.pe,pl,0,undefined,true));
   L(T.strip(ps*(T.pitLaneSep-.8),.16,ps*(T.pitLaneSep+.8),.16,i=>(i&1)?0xffffff:0xffe14a,(N-T.pe+22)%N,Math.max(1,pl-42)),lam,0)}
  const dm=new THREE.MeshBasicMaterial({vertexColors:true,transparent:true,opacity:.2,depthWrite:false,side:THREE.DoubleSide});for(const z of T.dz)L(T.strip(-hw,.12,hw,.12,0x3cff8c,z[0],z[1]-z[0]+1),dm,0);
  {const hs=[];for(let i=0;i<N;i++)hs[i]=T.lineHeat(i);const hh=hs.map((_,i)=>{let t=0;for(let q=-3;q<=3;q++)t+=hs[(i+q+N)%N];return t/7}),cG=new THREE.Color(0x2dff7a),cA=new THREE.Color(0xffc21f),cR=new THREE.Color(0xff2b2b),
   col=i=>{const h=hh[i%N];return h<.5?cG.clone().lerp(cA,h*2):cA.clone().lerp(cR,(h-.5)*2)},lo=i=>T.lo[i%N],wc=i=>clamp((hh[i%N]-.04)/.12,0,1),
   chev=(()=>{const c=document.createElement('canvas');c.width=64;c.height=64;const x=c.getContext('2d');x.clearRect(0,0,64,64);x.strokeStyle='#fff';x.lineWidth=15;x.lineJoin='miter';x.beginPath();x.moveTo(3,58);x.lineTo(32,18);x.lineTo(61,58);x.stroke();const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=4;return t})(),
   cm=()=>new THREE.MeshBasicMaterial({map:chev,vertexColors:true,transparent:true,opacity:.95,depthWrite:false,side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:-4,polygonOffsetUnits:-4}),
   hm=()=>new THREE.MeshBasicMaterial({vertexColors:true,transparent:true,opacity:.55,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:-3,polygonOffsetUnits:-3}),
   mkL=(w,k,m)=>{const g=new THREE.Mesh(T.strip(i=>lo(i)-w*k(i),.4,i=>lo(i)+w*k(i),.4,m?i=>col(i).multiplyScalar(.5):col,0,2*N,undefined,m?undefined:(i,o)=>[(o-lo(i))/(w*Math.max(k(i),.05))*.5+.5,T.s[i]/(w*1.5)]),m?hm():cm());g.frustumCulled=false;g.visible=false;g.renderOrder=m?5:6;R.add(g);return g},
   one=()=>1;
   this.rl={core:mkL(2.6,one,0),halo:mkL(6,one,1),coreC:mkL(2.8,wc,0),haloC:mkL(6.5,wc,1),n:hi?100:70}}
  const cv=document.createElement('canvas');cv.width=cv.height=32;let x=cv.getContext('2d');for(let i=0;i<4;i++)for(let j=0;j<4;j++){x.fillStyle=(i+j)%2?'#111':'#fff';x.fillRect(i*8,j*8,8,8)}
  const sl=new THREE.Mesh(new THREE.PlaneGeometry(10,hw*2),new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(cv)}));sl.rotation.x=-Math.PI/2;const p0=T.at(0,0);sl.position.set(p0.x,p0.y+.2,p0.z);sl.rotation.order='YXZ';sl.rotation.y=-T.h[0];R.add(sl);
  const inst=(geo,m,A)=>{if(!A.length)return;const im=new THREE.InstancedMesh(geo,m,A.length),o=new THREE.Object3D(),col=new THREE.Color();A.forEach((a,i)=>{o.position.set(a.x,a.y,a.z);o.scale.set(a.sx||1,a.sy||1,a.sz||1);o.rotation.set(a.rx||0,a.r||0,a.rz||0);o.updateMatrix();im.setMatrixAt(i,o.matrix);if(a.c!=null)im.setColorAt(i,col.set(a.c))});im.frustumCulled=false;R.add(im)};
  const surf=(i,o)=>{const s=o<0?-1:1,bi=bwS(i,s),ei=ewS(i,s),a=Math.abs(o),b=T.ey[i]-.4;if(a<=bi||ei<1)return b;const t=Math.min(1,(a-bi)/ei);return b+(gy-b)*t},nz=i=>(i%N+N)%N;
  const pitPts=[];for(let u=-T.pe;u<=T.px;u+=2){const q=nz(u),po=T.pitOff(q);if(po!=null){pitPts.push([T.x[q]-T.ty[q]*po,T.y[q]+T.tx[q]*po]);if(u>=-T.pe+14&&u<=T.px-12){const bo=ps*T.pitBoxOff;pitPts.push([T.x[q]-T.ty[q]*bo,T.y[q]+T.tx[q]*bo])}}}
  const free=(x,z,r)=>{const r2=r*r,pr=Math.max(36,r-hw+24),pr2=pr*pr;for(let i=0;i<N;i++){const dx=x-T.x[i],dz=z-T.y[i];if(dx*dx+dz*dz<r2)return false}for(let i=0;i<pitPts.length;i++){const dx=x-pitPts[i][0],dz=z-pitPts[i][1];if(dx*dx+dz*dz<pr2)return false}return true};
  const inLoop=(x,z)=>{let ins=false;for(let i=0,j=N-1;i<N;j=i++){const xi=T.x[i],yi=T.y[i],xj=T.x[j],yj=T.y[j];if(((yi>z)!==(yj>z))&&(x<(xj-xi)*(z-yi)/(yj-yi)+xi))ins=!ins}return ins};
  const boxFree=(cx,cz,rotY,sx,sz,pad,outOnly)=>{const c=Math.cos(rotY),s=Math.sin(rotY),rr=hw+(pad||20);for(const u of[-.5,0,.5])for(const v of[-.5,0,.5]){const wx=cx+u*sx*c+v*sz*s,wz=cz-u*sx*s+v*sz*c;if(!free(wx,wz,rr))return false;if(outOnly&&inLoop(wx,wz))return false}return true};
  const rp=(a,b,r)=>{for(let t=0;t<14;t++){const o=(Math.random()<.5?-1:1)*rnd(a,b),i=Math.random()*N|0,p=T.at(i,o);if(free(p.x,p.z,Math.max(r,bw+10,hw+58))){p.y=surf(i,o);return p}}return null},many=(n,a,b,r,fn)=>{const A=[];for(let i=0;i<n*f;i++){const p=rp(a,b,r);if(p)A.push(fn(p))}return A};
  const tex=(w,h,fn)=>{const c=document.createElement('canvas');c.width=w;c.height=h;fn(c.getContext('2d'),w,h);const t=new THREE.CanvasTexture(c);t.anisotropy=Math.min(8,ANISO);return t},tex2=(w,h,k,fn)=>tex(w*k,h*k,x=>{x.scale(k,k);fn(x,w,h)});
  const crowd=tex2(256,32,2,(x,w,h)=>{x.fillStyle='#7d7468';x.fillRect(0,0,w,h);for(let r=0;r<4;r++){x.fillStyle=r%2?'#6c645a':'#857b6e';x.fillRect(0,r*8,w,4)}for(let i=0;i<700;i++){x.fillStyle=`hsl(${[8,28,45,200,215,0][i%6]},${28+Math.random()*18}%,${42+Math.random()*24}%)`;x.fillRect(Math.random()*w,Math.random()*h,2,3)}});
  const banner=(i,txt,bg,fg)=>{if(inTun(i))return;const g=new THREE.Group(),p=T.at(i,0),bl=bwS(i,-1)+8,br=bwS(i,1)+8,span=bl+br,mid=(br-bl)*.5;g.position.set(p.x,p.y,p.z);g.rotation.y=-T.h[i];
   const b=new THREE.Mesh(new THREE.BoxGeometry(6,12,span+14),mat(0x222226));b.position.set(0,34,mid);g.add(b);
   const tb=new THREE.Mesh(new THREE.PlaneGeometry(span+4,10),new THREE.MeshBasicMaterial({map:(bg?tex2(1056,32,2,(x,w,h)=>{x.fillStyle=bg;x.fillRect(0,0,w,h);x.fillStyle='rgba(255,255,255,.14)';x.fillRect(0,0,w,3);x.fillStyle=fg||'#fff';x.font='bold 24px Arial';x.textAlign='center';x.textBaseline='middle';x.fillText(txt,w/2,h/2+1)}):tex2(512,32,2,(x,w,h)=>{x.fillStyle='#d01010';x.fillRect(0,0,w,h);x.fillStyle='#fff';x.font='bold 22px Arial';x.textAlign='center';x.fillText(txt,w/2,24)}))}));tb.rotation.y=-Math.PI/2;tb.position.set(3.2,34,mid);g.add(tb);const tb2=tb.clone();tb2.rotation.y=Math.PI/2;tb2.position.set(-3.2,34,mid);g.add(tb2);
   for(const off of[-bl,br]){const qp=T.at(i,off);if(!free(qp.x,qp.z,hw+10))continue;const pl=new THREE.Mesh(new THREE.BoxGeometry(5,30,5),mat(0x333338));pl.position.set(0,15,off);g.add(pl)}R.add(g)};
  if(def.id!=='sepang'&&def.id!=='marina'){banner(2,'APEX GP · '+def.n.toUpperCase());T.dz.forEach((z,k)=>banner(Math.floor((z[0]+z[1])/2)%N,['APEX ENERGY','VELOCITY OIL','NOVA BANK','TURBO CLOUD'][k%4]))}
  const standBays=[],standSepangBays=[];
  const stand=(i,side,len,lotus,rc)=>{const g=new THREE.Group(),p=T.at(i,0);if(![-.5,-.25,0,.25,.5].every(q=>{const pl=T.at(i,side*(bw+100));return free(pl.x+T.tx[i]*q*len,pl.z+T.ty[i]*q*len,bw+8)}))return;if(isSG){const sc2=T.at(i,side*(bw+58));if(!boxFree(sc2.x,sc2.z,-T.h[i],len,76,16,false))return}const top=surf(i,side*(bw+30)),hb=top-gy;this.nSt=(this.nSt||0)+1;g.position.set(p.x,top,p.z);g.rotation.y=-T.h[i];if(hb>2){const fb=new THREE.Mesh(new THREE.BoxGeometry(len,hb,86),mat(0x6b6f78));fb.position.set(0,-hb/2,side*(bw+62));g.add(fb)}
   const stG=window.ASSETS&&ASSETS.envParts(lotus?'grandstand_sepang':'grandstand');
   if(stG&&stG.StandConcrete&&stG.StandRoof){
    const bays=Math.max(2,Math.min(8,Math.round(len/(lotus?135:95)))),bayLen=len/bays,hScale=lotus?46:42,zOff=side*(bw+24),rotY=-T.h[i]+(side>0?0:Math.PI),seatCol=rc!=null?rc:cfg.rcAccent;
    for(let k=0;k<bays;k++){
     const bx=-len/2+bayLen*(k+.5);
     const row={x:p.x+T.tx[i]*bx-T.ty[i]*zOff,y:top,z:p.z+T.ty[i]*bx+T.tx[i]*zOff,sx:bayLen*.985,sy:hScale,sz:70,r:rotY,c:seatCol};
     (lotus?standSepangBays:standBays).push(row);
    }
    if(hb>2)R.add(g);
    return;
   }
   const m=new THREE.MeshLambertMaterial({map:crowd});
   for(let t=0;t<5;t++){const b=new THREE.Mesh(new THREE.BoxGeometry(len,5,14),m);b.position.set(0,2.5+t*5,side*(bw+30+t*13));g.add(b)}
   // Animated 3D cheering spectators + waving flags on grandstand tiers
   {const fA=[],fB=[],fl=[],FC=[0xe00000,0xffd200,0x00d2be,0xff8000,0x1e3cff,0xf4f6f9,0x22cc66,0xff4fa0];
    const step=len>700?18:16;
    for(let t=0;t<5;t++)for(let sx=-len/2+14;sx<=len/2-14;sx+=step){if(Math.random()<.22)continue;
     const bx=sx+rnd(-4,4),by=5+t*5,bz=side*(bw+28+t*13+rnd(-2.5,2.5)),col=FC[Math.random()*FC.length|0];
     ((Math.floor((sx+len)/28)+t)%2?fA:fB).push({x:bx,y:by,z:bz,c:col});
     if(Math.random()<.09)fl.push({x:bx,y:by+5.2,z:bz,c:FC[Math.random()*FC.length|0]})}
    const mkC=(arr,ph)=>{if(!arr.length)return;const wg=new THREE.Group(),bg=new THREE.BoxGeometry(2.4,3.6,1.8),hg=new THREE.SphereGeometry(1.1,6,5),ag=new THREE.BoxGeometry(4.2,.9,.8),bm=new THREE.MeshLambertMaterial({color:0xffffff}),hm=mat(0xdeb892);
     const imB=new THREE.InstancedMesh(bg,bm,arr.length),imH=new THREE.InstancedMesh(hg,hm,arr.length),imA=new THREE.InstancedMesh(ag,bm,arr.length),o=new THREE.Object3D(),cl=new THREE.Color();
     arr.forEach((a,k)=>{o.position.set(a.x,a.y+1.8,a.z);o.updateMatrix();imB.setMatrixAt(k,o.matrix);imB.setColorAt(k,cl.set(a.c));o.position.set(a.x,a.y+4.4,a.z);o.updateMatrix();imH.setMatrixAt(k,o.matrix);o.position.set(a.x,a.y+3.8,a.z);o.updateMatrix();imA.setMatrixAt(k,o.matrix);imA.setColorAt(k,cl.set(a.c))});
     wg.add(imB,imH,imA);g.add(wg);this.crowdWaves.push({g:wg,ph,baseY:0})};
    mkC(fA,0);mkC(fB,Math.PI*.55);
    if(fl.length){const fg=new THREE.Group(),fm=new THREE.InstancedMesh(new THREE.BoxGeometry(4.2,2.6,.3),new THREE.MeshBasicMaterial({color:0xffffff}),fl.length),o=new THREE.Object3D(),cl=new THREE.Color();
     fl.forEach((a,k)=>{o.position.set(a.x,a.y+2.5,a.z);o.updateMatrix();fm.setMatrixAt(k,o.matrix);fm.setColorAt(k,cl.set(a.c))});fg.add(fm);g.add(fg);this.crowdWaves.push({g:fg,ph:1.4,baseY:0,flag:1})}}
   if(lotus){
    // Sepang iconic Hibiscus / Lotus-petal cantilevered grandstand canopy + VIP glass suites
    const canopyMat=new THREE.MeshStandardMaterial({color:rc||0xf4f6fa,roughness:.35,metalness:.15,side:THREE.DoubleSide});
    const ribMat=sm(0x2a323e,.4,.7),glassMat=sm(0x10283c,.12,.85,.8),tealMat=mat(0x00b8a9);
    const vip=new THREE.Mesh(new THREE.BoxGeometry(len*.96,11,24),glassMat);vip.position.set(0,31,side*(bw+86));g.add(vip);
    const fascia=new THREE.Mesh(new THREE.BoxGeometry(len,2.6,3),tealMat);fascia.position.set(0,26.5,side*(bw+26));g.add(fascia);
    const bays=len>700?9:5;
    for(let k=0;k<bays;k++){const bx=-len/2+len/(bays*2)+k*len/bays;
     const petal=new THREE.Mesh(new THREE.SphereGeometry(1,16,10,0,TAU,0,Math.PI*.48),canopyMat);
     petal.scale.set(len/(bays*1.85),21,54);petal.position.set(bx,35,side*(bw+56));petal.castShadow=true;g.add(petal);
     const arch=new THREE.Mesh(new THREE.TorusGeometry(46,1.1,6,18,Math.PI),ribMat);
     arch.position.set(bx,36,side*(bw+56));arch.rotation.y=Math.PI/2;g.add(arch);
     const col=new THREE.Mesh(new THREE.CylinderGeometry(1.4,2.2,38,8),ribMat);
     col.position.set(bx,19,side*(bw+92));col.rotation.x=side*.16;g.add(col)}}
   else{
    // Modern cantilevered F1 stadium grandstand: angled roof, VIP glass suite, fascia accent & steel truss pillars
    const roofM=sm(0xeef1f5,.38,.2),steelM=sm(0x2d3442,.42,.72),vipM=new THREE.MeshLambertMaterial({color:night?0x8899bb:0xffffff,map:TX.b});
    const vip=new THREE.Mesh(new THREE.BoxGeometry(len*.94,10,20),vipM);vip.position.set(0,30,side*(bw+84));g.add(vip);
    const r=new THREE.Mesh(new THREE.BoxGeometry(len,1.8,74),roofM);r.position.set(0,39,side*(bw+58));r.rotation.x=side*-.07;r.castShadow=true;g.add(r);
    const te=new THREE.Mesh(new THREE.BoxGeometry(len,2.6,2.4),new THREE.MeshBasicMaterial({color:cfg.rcAccent}));te.position.set(0,36.6,side*(bw+21.5));g.add(te);
    const bays=Math.max(3,Math.min(7,Math.round(len/75)));
    for(let k=0;k<bays;k++){const bx=-len/2+len/(bays*2)+k*len/bays;
     const col=new THREE.Mesh(new THREE.CylinderGeometry(1.1,1.6,40,6),steelM);col.position.set(bx,20,side*(bw+93));col.rotation.x=side*.12;g.add(col);
     const beam=new THREE.Mesh(new THREE.BoxGeometry(1.6,1.8,68),steelM);beam.position.set(bx,37.8,side*(bw+58));beam.rotation.x=side*-.07;g.add(beam)}
   }
   for(const e of[-1,1]){const pl=new THREE.Mesh(new THREE.BoxGeometry(3,36,3),mat(0x555c68));pl.position.set(e*len/2,18,side*(bw+94));g.add(pl)}R.add(g)};
  const sc=def.id;
  this.nSt=0;this.nGa=[];this.nPad=0;this.nBr=0;
  const freeO=(x,z,i,r)=>{for(let j=0;j<N;j+=3){const dj=Math.min(Math.abs(j-i),N-Math.abs(j-i));if(dj<110)continue;const dx=x-T.x[j],dz=z-T.y[j];if(dx*dx+dz*dz<r*r)return false}return true};
  // Universal 5-pod physical F1 start light gantry (synced with countdown/lights out on ALL 9 circuits)
  this.gantryBulbs=[];
  {const sg3=new THREE.Group(),p0s=T.at(0,0);sg3.position.set(p0s.x,p0s.y,p0s.z);sg3.rotation.y=-T.h[0];
   const bar=new THREE.Mesh(new THREE.BoxGeometry(2.5,2.5,hw*2+18),mat(0x1e222a));bar.position.set(0,26,0);sg3.add(bar);
   for(const s of[-1,1]){const col=new THREE.Mesh(new THREE.BoxGeometry(3,26,3),mat(0x2d323c));col.position.set(0,13,s*(hw+10));sg3.add(col)}
   for(let k=-2;k<=2;k++){const pod=new THREE.Mesh(new THREE.BoxGeometry(2.8,6.5,4.2),mat(0x111318));pod.position.set(0,22,k*11);sg3.add(pod);
    const bm=new THREE.MeshBasicMaterial({color:0x2a0808,side:THREE.DoubleSide});
    const bulb=new THREE.Mesh(new THREE.CircleGeometry(1.3,12),bm);bulb.rotation.y=-Math.PI/2;bulb.position.set(-1.5,21,k*11);sg3.add(bulb);this.gantryBulbs.push(bm)}
   R.add(sg3)}
  // Universal Race Control Tower + Live Top-3 LED Timing Pylon near start/finish
  this.pylon=null;
  {const rcOff=ps*(Math.max(bw,150+S)+(isSG?36:116)),rp2=T.at(2,rcOff),ry2=surf(2,rcOff);if(free(rp2.x,rp2.z,bw+10)){const rc=new THREE.Group();rc.position.set(rp2.x,ry2,rp2.z);rc.rotation.y=-T.h[2];
   const core=new THREE.Mesh(new THREE.BoxGeometry(24,84,22),new THREE.MeshLambertMaterial({color:night?0x66748f:0xffffff,map:TX.b}));core.position.y=42;core.castShadow=true;rc.add(core);
   const band=new THREE.Mesh(new THREE.BoxGeometry(26,2.8,24),new THREE.MeshBasicMaterial({color:cfg.rcAccent}));band.position.y=84;rc.add(band);R.add(rc)}}
  {const pOff=-ps*(bwS(6,-ps)+16),pp=T.at(6,pOff),py=surf(6,pOff);if(free(pp.x,pp.z,bw+6)){const pg=new THREE.Group();pg.position.set(pp.x,py,pp.z);pg.rotation.y=-T.h[6];
   const body=new THREE.Mesh(new THREE.BoxGeometry(8,68,14),mat(0x11151f));body.position.y=34;body.castShadow=true;pg.add(body);
   const cv=document.createElement('canvas');cv.width=128;cv.height=256;const tx=new THREE.CanvasTexture(cv);
   const scr=new THREE.Mesh(new THREE.PlaneGeometry(12.5,52),new THREE.MeshBasicMaterial({map:tx,side:THREE.DoubleSide}));scr.rotation.y=-Math.PI/2;scr.position.set(-4.2,37,0);pg.add(scr);
   const scr2=scr.clone();scr2.rotation.y=Math.PI/2;scr2.position.set(4.2,37,0);pg.add(scr2);
   this.pylon={cv,tx,t:0};R.add(pg)}}
  // Universal authentic white/black F1 braking distance boards (150 / 100 / 50) on ALL 9 circuits
  {const ap=[];for(let i=0;i<N;i++){const v=T.vl[i];if(v>=(isSG?340:300))continue;let mn=true,mx=0;for(let q=-6;q<=6;q++)if(T.vl[nz(i+q)]<v){mn=false;break}if(!mn)continue;for(let q=1;q<=45;q++)mx=Math.max(mx,T.vl[nz(i-q)]);if(mx>v*(isSG?1.35:1.5))ap.push({i,r:mx/v})}
   ap.sort((p,q)=>q.r-p.r);const br=[];for(const c of ap)if(br.length<(isSG?11:9)&&br.every(a=>Math.min(Math.abs(a-c.i),N-Math.abs(a-c.i))>(isSG?34:50)))br.push(c.i);
   const mkNum=(n)=>tex2(128,88,2,(x,w,h)=>{x.fillStyle='#f6f7f9';x.fillRect(0,0,w,h);x.strokeStyle='#15181f';x.lineWidth=6;x.strokeRect(3,3,w-6,h-6);x.fillStyle='#10131a';x.font='900 54px Arial';x.textAlign='center';x.textBaseline='middle';x.fillText(String(n),w/2,h/2+2)}),T3={150:mkNum(150),100:mkNum(100),50:mkNum(50)};
   for(const a of br){const s=-(Math.sign(T.ks[a])||1);for(const [n,off] of[[150,42],[100,28],[50,14]]){const i=nz(a-off),o=s*(bwS(i,s)-(isSG?.4:1)),p=T.at(i,o);if(inTun(i)||!free(p.x,p.z,hw+8))continue;const gp=new THREE.Group(),sy=surf(i,o);gp.position.set(p.x,sy,p.z);gp.rotation.y=-T.h[i];
     const pl=new THREE.Mesh(new THREE.BoxGeometry(.7,isSG?13:11,.7),mat(0x464c56));pl.position.set(0,isSG?6.5:5.5,0);gp.add(pl);const bd=new THREE.Mesh(new THREE.PlaneGeometry(10,7),new THREE.MeshBasicMaterial({map:T3[n],side:THREE.DoubleSide}));bd.rotation.y=-Math.PI/2;bd.position.set(0,isSG?13.5:11.5,0);gp.add(bd);R.add(gp)}}}
  // Universal Sepang-grade F1 Circuit Factory (applied across ALL 9 tracks from shared TRACK_BASELINE + TRACK_THEMES)
  {const bx1=new THREE.BoxGeometry(1,1,1),mw1=new THREE.MeshLambertMaterial({color:0xffffff}),
    pm=lam.clone();pm.polygonOffset=true;pm.polygonOffsetFactor=-3;pm.polygonOffsetUnits=-3;
   const sg=T.ks.map(k=>Math.abs(k)>1/650?Math.sign(k):0),runs=[];{let i=0;while(i<N){if(sg[i]){let j=i;while(j<N&&sg[j]===sg[i])j++;if(j-i>=5)runs.push({a:i,b:j,sn:sg[i],k:Math.max(...T.ks.slice(i,j).map(Math.abs))});i=j}else i++}}
   const sharp=runs.slice().sort((p,q)=>q.k-p.k);
   if(sc==='sepang'){
    stand(40,-1,1500,1,0xf4f6fa);
    {const tp=T.at(12,bw+165),ty=surf(12,bw+165);if(free(tp.x,tp.z,bw+14)){const tg=new THREE.Group();tg.position.set(tp.x,ty,tp.z);
     const shaft=new THREE.Mesh(new THREE.CylinderGeometry(11,16,145,16),sm(0xeef2f6,.4,.2));shaft.position.y=72.5;shaft.castShadow=true;tg.add(shaft);
     const deck=new THREE.Mesh(new THREE.CylinderGeometry(36,24,16,24),sm(0x10283c,.12,.85,.8));deck.position.y=124;deck.castShadow=true;tg.add(deck);
     const cap=new THREE.Mesh(new THREE.CylinderGeometry(42,38,6,24),sm(0xf4f6fa,.35,.2));cap.position.y=135;tg.add(cap);
     const ring=new THREE.Mesh(new THREE.TorusGeometry(39,1.8,8,32),new THREE.MeshBasicMaterial({color:0x00d2be}));ring.rotation.x=Math.PI/2;ring.position.y=135;tg.add(ring);
     const spire=new THREE.Mesh(new THREE.CylinderGeometry(.6,3.2,48,10),sm(0xcbd2dc,.3,.8));spire.position.y=162;tg.add(spire);R.add(tg)}}
    {const cols=[0x1fb5a6,0xffcf3a,0xff8a3d,0xf4f6f8,0x1fb5a6];let n=0;for(const r of sharp){if(n>=5)break;const m=nz(Math.floor((r.a+r.b)/2));if(m>N-120||m<130)continue;const before=this.nSt;stand(m,-r.sn,300,1,cols[n%5]);if(this.nSt>before)n++}}
    {const used=[],ok=i=>{for(let q=-8;q<=8;q+=2)if(Math.abs(T.ks[nz(i+q)])>1/1800)return false;return used.every(u=>Math.abs(((u-i+N*1.5)%N)-N/2)>45)};let n=0;const put=i=>{used.push(i);this.nGa.push(i);const s=SP[n++%SP.length];banner(i,s[0],s[1],s[2])};
     if(ok(3))put(3);T.dz.forEach(z=>{const i=Math.floor((z[0]+z[1])/2)%N;if(ok(i))put(i)});
     for(let k=1;k<=7;k++){for(let dd=0;dd<70;dd++){let done=false;for(const sgn of[1,-1]){const i=nz(Math.floor(N*k/7)+sgn*dd);if(ok(i)){put(i);done=true;break}}if(done)break}}}
   }
   // Universal Team Paddock Garages & Conical Hospitality Tents (Blender env_paddock_hq.glb InstancedMesh + fallback)
   if(cfg.paddock&&!st){
    const A=[],K=[],F=[],Tnt=[],padG=window.ASSETS&&ASSETS.envParts('paddock'),box=(i,o,sx,sy,sz,c,roof)=>{const p=T.at(i,o);if(!free(p.x,p.z,bw+8))return;const top=surf(i,o),hb=top-gy;if(hb>1)F.push({x:p.x,y:gy+hb/2,z:p.z,r:-T.h[i],sx:sx+4,sy:hb,sz:sz+4,c:0x6b6f78});A.push({x:p.x,y:padG?top:top+sy/2,z:p.z,r:-T.h[i],sx,sy,sz,c});K.push({x:p.x,y:top+sy+1.5,z:p.z,r:-T.h[i],sx:sx+2,sy:3,sz:sz+2,c:roof})};
    for(let k=-3;k<=9;k++)box(nz(k*7),bw+55,62,32,38,0xeef1f4,TEAMS[(k+3)%TEAMS.length].c);
    for(let k=-3;k<=9;k++){const i=nz(k*7+3),p=T.at(i,bw+116);if(!free(p.x,p.z,bw+8))continue;const top=surf(i,bw+116);A.push({x:p.x,y:padG?top:top+7,z:p.z,r:-T.h[i],sx:26,sy:14,sz:26,c:0xf4f6f9});Tnt.push({x:p.x,y:top+21,z:p.z,sx:21,sy:15,sz:21,c:0xfafcff})}
    this.nPad=A.length;
    if(padG&&padG.PadWall){
     inst(padG.PadWall,new THREE.MeshStandardMaterial({color:0xffffff,roughness:.36,metalness:.18}),A);
     if(padG.PadGlass)inst(padG.PadGlass,sm(0x163452,.14,.84,.85),A);
     if(padG.PadSteel)inst(padG.PadSteel,sm(0x28303e,.34,.72),A);
    }else inst(bx1,new THREE.MeshLambertMaterial({color:0xffffff,map:TX.b}),A);
    inst(bx1,mw1,K);inst(bx1,mw1,F);inst(new THREE.ConeGeometry(1,1,4),mw1,Tnt)
   }
   // Universal Corner Advertising Billboards (all 9 circuits)
   if(cfg.billboards){
    const adTex={},ad=(k)=>adTex[k]||(adTex[k]=tex2(512,96,2,(x,w,h)=>{const s=SP[k];x.fillStyle=s[1];x.fillRect(0,0,w,h);x.fillStyle='rgba(255,255,255,.16)';x.fillRect(0,0,w,8);let fs=58;x.textAlign='center';x.textBaseline='middle';do{x.font='bold '+fs+'px Arial';fs--}while(fs>16&&x.measureText(s[0]).width>w-50);x.fillStyle=s[2];x.fillText(s[0],w/2,h/2+3);x.strokeStyle='rgba(255,255,255,.5)';x.lineWidth=4;x.strokeRect(2,2,w-4,h-4)}));let n=0;
    for(const r of sharp.slice(0,sc==='sepang'?10:6)){const s=-r.sn,c=nz(Math.floor((r.a+r.b)/2));for(const dd of[-9,0,9]){const i=nz(c+dd),o=s*(bwS(i,s)+7),p=T.at(i,o);if(inTun(i)||!free(p.x,p.z,hw+14))continue;const gp=new THREE.Group(),sy=surf(i,o);gp.position.set(p.x,sy,p.z);gp.rotation.y=-T.h[i];
      const back=new THREE.Mesh(new THREE.BoxGeometry(44,9,.8),mat(0x20232a));back.position.set(0,12,s*.5);gp.add(back);const face=new THREE.Mesh(new THREE.PlaneGeometry(43,8.2),new THREE.MeshBasicMaterial({map:ad(n++%SP.length)}));face.position.set(0,12,0);if(s>0)face.rotation.y=Math.PI;gp.add(face);
      for(const e of[-18,18]){const pl=new THREE.Mesh(new THREE.BoxGeometry(1,8,1),mat(0x555a63));pl.position.set(e,4,s*.5);gp.add(pl)}R.add(gp)}}
   }
   // Universal Multi-Zone Corner Run-Offs & Catch Fencing (per-side safe dynamic barrier alignment; MeshCrafted GLB provides diamond chain-link + posts on PC)
   if(!st&&sc==='sepang'){
    runs.forEach(r=>{const s=-r.sn,a0=nz(r.a-8),n=r.b-r.a+18;
     L(T.strip(i=>s*Math.min(hw+10,bwS(i,s)-2),-.18,i=>s*Math.min(hw+20,bwS(i,s)-2),-.18,0x2a7d44,a0,n,0,undefined,true),pm,0);
     L(T.strip(i=>s*Math.min(hw+20,bwS(i,s)-2),-.14,i=>s*Math.min(hw+56,bwS(i,s)-2),-.14,0x464b54,a0,n,0,undefined,true),pm,0);
     L(T.strip(i=>s*Math.min(hw+58,bwS(i,s)-4),-.10,i=>s*Math.max(Math.min(hw+58,bwS(i,s)-4),bwS(i,s)-10),-.10,0xd8c392,a0,n,0,undefined,true),pm,0);
    });
   }
   if(cfg.catchFence){
    const useGlbFence=!this.isMob&&window.ASSETS&&ASSETS._loader;
    const fm=new THREE.MeshBasicMaterial({vertexColors:true,transparent:true,opacity:isSG?.30:st?.36:.30,side:THREE.DoubleSide,depthWrite:false}),pA=[];
    if(st){
     if(!useGlbFence){
      for(const s of[-1,1]){
       const fOff=isSG?4.9:.4;
       L(T.strip(i=>s*(bwS(i,s)+fOff),isSG?6.8:9,i=>s*(bwS(i,s)+fOff),isSG?19:21,night?0x7d8a9c:0x8c94a0,0,N),fm,0);
       if(isSG)L(T.strip(i=>s*(bwS(i,s)+fOff),19,i=>s*Math.max(hw+10,bwS(i,s)+fOff-4.2),22.5,0x8d9aa8,0,N),fm,0);
       const stepF=hi?4:7;
       for(let ii=0;ii<N;ii+=stepF){if(inTun(ii))continue;const p=T.at(ii,s*(bwS(ii,s)+fOff+.1));if(free(p.x,p.z,hw+8))pA.push({x:p.x,y:p.y+10,z:p.z})}
      }
      inst(new THREE.CylinderGeometry(.5,.5,20,5),mat(isSG?0x687280:0x4a5260),pA);
     }
    }else{
     runs.forEach(r=>{const s=-r.sn,a0=nz(r.a-8),n=r.b-r.a+18;
      if(!useGlbFence){
       L(T.strip(i=>s*(bwS(i,s)+.6),5,i=>s*(bwS(i,s)+.6),17,0x9aa3ad,a0,n),fm,0);for(let q=0;q<n;q+=2){const ii=nz(a0+q),p=T.at(ii,s*(bwS(ii,s)+.6));if(free(p.x,p.z,hw+10))pA.push({x:p.x,y:p.y+8.5,z:p.z})}
      }});
     if(!useGlbFence&&pA.length)inst(new THREE.CylinderGeometry(.5,.5,17,5),mat(0x59606b),pA)
    }
   }
  }
  const matW=new THREE.MeshLambertMaterial({color:0xffffff}),B1=new THREE.BoxGeometry(1,1,1),mtGeo1=mkMountainGeo(),mtMat1=new THREE.MeshLambertMaterial({color:0xffffff,map:TX.mt});
  // Stepped architectural city tower generator (Blender env_city_tower.glb for tall skyscrapers + low-rise podiums)
  const skyline=(P,facMat,trimCol,isNight)=>{
   if(!P.length)return;
   const twG=window.ASSETS&&ASSETS.envParts('tower'),tall=[],base=[],crown=[],trim=[],spire=[];
   for(const b of P){
    const h=b.sy,sx=b.sx,sz=b.sz,by=b.y-h/2,r=b.r||0;
    if(twG&&twG.TowerBody&&h>90){
     tall.push({x:b.x,y:by,z:b.z,sx,sy:h,sz,r,c:b.c});
     trim.push({x:b.x,y:by+h*.62,z:b.z,sx:sx+1.8,sy:2.2,sz:sz+1.8,r,c:b.tc!=null?b.tc:trimCol});
    }else{
     base.push({x:b.x,y:by+h*.5,z:b.z,sx,sy:h,sz,r,c:b.c});
     const ch=h*rnd(.12,.22);
     crown.push({x:b.x,y:by+h+ch*.5,z:b.z,sx:sx*.68,sy:ch,sz:sz*.68,r,c:b.c2||b.c});
     trim.push({x:b.x,y:by+h+1.6,z:b.z,sx:sx+2.5,sy:2.6,sz:sz+2.5,r,c:b.tc!=null?b.tc:trimCol});
     if(h>210)spire.push({x:b.x,y:by+h+ch+24,z:b.z,sx:1.5,sy:48,sz:1.5,c:0xd8e0ec});
    }
   }
   if(tall.length){inst(twG.TowerBody,facMat,tall);if(twG.TowerFrame)inst(twG.TowerFrame,sm(isNight?0x263144:0x4b5362,.34,.70),tall)}
   inst(B1,facMat,base);inst(B1,facMat,crown);
   inst(B1,isNight?new THREE.MeshBasicMaterial({color:0xffffff}):matW,trim);
   if(spire.length)inst(new THREE.CylinderGeometry(.5,1.6,1,6),mat(0xcfd6e2),spire);
  };
  // Deterministic street-canyon corridor builder: places buildings right behind street walls without leaving empty gaps
  const streetRow=(step,oMin,oMax,hMin,hMax,wMin,wMax,cols,c2,sides,skipFn,outOnly)=>{
   const A=[],stStep=Math.max(4,Math.round(step/(this.isMob?.68:1)));
   for(let i=0;i<N;i+=stStep){
    for(const s of(sides||[-1,1])){
     if((s===ps||isSG)&&(i<T.px+12||i>N-T.pe-12))continue;
     if(skipFn&&skipFn(i,s))continue;
     const sx=rnd(wMin,wMax),sz=rnd(wMin*.82,wMax*.95),bi=bwS(i,s),off=s*(bi+Math.max(sz*.5+14,rnd(oMin,oMax))),p=T.at(i,off);
     if(!boxFree(p.x,p.z,-T.h[i],sx,sz,20,outOnly))continue;
     const sy=surf(i,off),h=rnd(hMin,hMax);
     A.push({x:p.x,y:sy+h/2,z:p.z,sx,sy:h,sz,r:-T.h[i],c:cols[Math.random()*cols.length|0],c2:c2||null});
    }
   }
   return A;
  };
  // Deterministic sightline landmark placer (checks full rotated footprint so huge landmarks never clip road/pit or land inside circuit)
  const placeHero=(fracs,side,off,clearR,build,dims,outOnly)=>{
   for(const fr of fracs){
    const i=nz(Math.floor(N*fr)),p=T.at(i,side*off),rot=-T.h[i];
    const ok=dims?boxFree(p.x,p.z,rot,dims[0],dims[1],Math.max(20,clearR-hw),outOnly):(free(p.x,p.z,clearR)&&(!outOnly||!inLoop(p.x,p.z)));
    if(ok){p.y=surf(i,side*off);build(p,rot,i);return true}
   }
   if(outOnly||isSG)return false;
   const p=rp(off*.8,off*1.4,clearR);if(p){build(p,0,0);return true}return false;
  };
  if(sc==='silver'){stand(30,-1,380,0);stand(30,1,380,0);stand(Math.floor(N*.3),-1,300,0);stand(Math.floor(N*.7),1,300,0);
   // Iconic swooping "Silverstone Wing" Paddock Complex overlooking the start/finish complex
   placeHero([.02,.04,.97],1,bw+130,bw+12,(p,r)=>{const g=new THREE.Group();g.position.set(p.x,p.y,p.z);g.rotation.y=r;
    const base=new THREE.Mesh(new THREE.BoxGeometry(280,26,56),new THREE.MeshLambertMaterial({color:0xf0f3f7,map:TX.b}));base.position.y=13;g.add(base);
    const wing1=new THREE.Mesh(new THREE.BoxGeometry(165,8,68),sm(0xe4e9f0,.28,.55));wing1.position.set(-72,30,0);wing1.rotation.z=.09;g.add(wing1);
    const wing2=new THREE.Mesh(new THREE.BoxGeometry(165,8,68),sm(0xe4e9f0,.28,.55));wing2.position.set(72,30,0);wing2.rotation.z=-.09;g.add(wing2);
    const red=new THREE.Mesh(new THREE.BoxGeometry(290,2.8,62),new THREE.MeshBasicMaterial({color:0xe10600}));red.position.y=26.5;g.add(red);R.add(g)});
   // British fan campsite & festival tents around open airfield perimeter
   const tnts=many(75,bw+85,bw+420,16,p=>({x:p.x,y:p.y+5,z:p.z,sx:14,sy:10,sz:14,r:rnd(0,TAU),c:[0x1e4ea8,0xe10600,0xf4f6f9,0x2a7d44,0xffcc00][Math.random()*5|0]}));
   inst(new THREE.ConeGeometry(1,1,4),matW,tnts);
   this.pP=many(110,bw+40,bw+720,16,p=>p);
   const silG=window.ASSETS&&ASSETS.envParts('tree_lush');
   if(silG&&silG.Bark&&silG.Foliage){
    const sA=this.pP.map(p=>{const h=rnd(34,48),w=h*rnd(.75,.95);return{x:p.x,y:p.y,z:p.z,sx:w,sy:h,sz:w,r:rnd(0,TAU),c:[0x2a7630,0x388836,0x226428][Math.random()*3|0]}});
    inst(silG.Bark,mat(0x4a3220),sA);inst(silG.Foliage,matW,sA);
   }else{
    inst(new THREE.CylinderGeometry(1.4,2.1,16,6),mat(0x523820),this.pP.map(p=>({x:p.x,y:p.y+8,z:p.z})));
    inst(new THREE.IcosahedronGeometry(1,0),matW,this.pP.map(p=>({x:p.x,y:p.y+23,z:p.z,sx:rnd(12,18),sy:rnd(10,16),sz:rnd(12,18),c:[0x2a7630,0x388836,0x226428][Math.random()*3|0]})));
    inst(new THREE.IcosahedronGeometry(1,0),matW,this.pP.map(p=>({x:p.x+rnd(-5,5),y:p.y+31,z:p.z+rnd(-5,5),sx:rnd(7,12),sy:rnd(7,11),sz:rnd(7,12),c:[0x3b8f3c,0x499a42][Math.random()*2|0]})));
   }}
  if(sc==='spa'){
   // Sculpted Ardennes forested valley + Eau Rouge hillside chalet grandstands + dense corridor-hugging pine wall
   inst(mtGeo1,mtMat1,many(32,540,2200,360,p=>{const r=rnd(280,540),h=rnd(190,360);return{x:p.x,y:p.y+h*.42,z:p.z,sx:r,sy:h,sz:r,r:rnd(0,TAU),c:[0x1c4627,0x255230,0x173a21][Math.random()*3|0]}}));
   stand(30,-1,360,0);stand(Math.floor(N*.14),1,280,0);stand(Math.floor(N*.18),-1,220,0);
   // Ardennes wooden trackside hospitality chalets near Eau Rouge
   const ch=many(28,bw+42,bw+260,30,p=>({x:p.x,y:p.y+12,z:p.z,sx:rnd(26,42),sy:24,sz:rnd(18,28),r:rnd(0,TAU),c:0x7a5638}));
   inst(B1,matW,ch);inst(new THREE.ConeGeometry(1,1,4),mat(0x3a2a20),ch.map(a=>({x:a.x,y:a.y+18,z:a.z,sx:a.sx*.82,sy:14,sz:a.sz*.82,r:a.r+Math.PI/4})))}
  if(sc==='bahrain'){stand(30,-1,440,0);stand(30,1,420,0);stand(Math.floor(N*.45),-1,280,0);
   // Sculpted golden desert dunes + iconic deterministic Sakhir Control Tower + traditional Arabian hospitality domes
   inst(mtGeo1,mtMat1,many(38,460,2200,290,p=>{const r=rnd(180,380),h=rnd(52,145);return{x:p.x,y:p.y+h*.36,z:p.z,sx:r,sy:h,sz:r,r:rnd(0,TAU),c:[0xc8a368,0xa07e4c,0xb8925a][Math.random()*3|0]}}));
   placeHero([.06,.10,.92,.20],-1,bw+140,bw+16,(p)=>{const g=new THREE.Group();g.position.set(p.x,p.y,p.z);
    const t=new THREE.Mesh(new THREE.CylinderGeometry(8,19,290,14),sm(0xf0ece2,.32,.25));t.position.y=145;g.add(t);
    const fin=new THREE.Mesh(new THREE.BoxGeometry(6,250,42),sm(0xe6dfd0,.35,.2));fin.position.y=125;g.add(fin);
    const deck=new THREE.Mesh(new THREE.CylinderGeometry(34,20,24,18),sm(0x16243a,.14,.85,.85));deck.position.y=260;g.add(deck);
    const ring=new THREE.Mesh(new THREE.TorusGeometry(35,3.4,8,28),new THREE.MeshBasicMaterial({color:0xffc24d}));ring.rotation.x=Math.PI/2;ring.position.y=276;g.add(ring);
    const ring2=ring.clone();ring2.scale.setScalar(.82);ring2.position.y=246;g.add(ring2);
    const top=new THREE.Mesh(new THREE.ConeGeometry(8,76,10),new THREE.MeshBasicMaterial({color:0xfff0c0}));top.position.y=318;g.add(top);R.add(g)});
   // Arabian arched hospitality pavilions with white domes & warm golden uplight bands
   const pav=many(22,bw+48,bw+260,34,p=>({x:p.x,y:p.y+10,z:p.z,sx:34,sy:20,sz:34,r:rnd(0,TAU),c:0xf2eadc}));
   inst(B1,matW,pav);inst(new THREE.SphereGeometry(1,12,8,0,TAU,0,Math.PI*.52),mat(0xfaf4e8),pav.map(a=>({x:a.x,y:a.y+10,z:a.z,sx:15,sy:13,sz:15})));
   inst(B1,new THREE.MeshBasicMaterial({color:0xffb84d}),pav.map(a=>({x:a.x,y:a.y+9,z:a.z,sx:35,sy:1.8,sz:35,r:a.r})))}
  if(sc==='marina'){
   // Complete 2023+ Singapore GP Grandstand Suite (matching Circuit Park Map & 2023 TODAY Map):
   // Pit/Super Pit/Orange@Pit (RIGHT Pit Straight), Pit Entry (T19), Turn 1 & Turn 2 Sky Suites, Sheares (inside T2-T3),
   // Stamford (T7-T8), Dual Padang (T9-T10), Orange@Empress (T11-T12), Connaught (T13-T14), T15 Waterfront Bridge (x2), Promenade (T17-T18)
   stand(nz(-24),1,720,0);stand(30,1,660,0);stand(Math.floor(N*.960),1,180,0);
   stand(Math.floor(N*.068),1,240,0);stand(Math.floor(N*.095),1,175,0);stand(Math.floor(N*.098),-1,170,0);
   stand(Math.floor(N*.382),1,220,0);stand(Math.floor(N*.458),-1,200,0);stand(Math.floor(N*.498),-1,200,0);
   stand(Math.floor(N*.556),1,170,0);stand(Math.floor(N*.682),1,240,0);stand(Math.floor(N*.655),-1,220,0);
   stand(Math.floor(N*.790),-1,240,0);stand(Math.floor(N*.832),-1,210,0);stand(Math.floor(N*.900),1,230,0);
   // Authentic Low-Slung Long 3-Storey Singapore F1 Pit Building & Paddock Club (LEFT of Pit Straight u=-64..+2, aligned seamlessly with shifted team garages u=+6..+46!)
   {const pb1=[],pb2=[],pb3=[],pbR=[],pbL=[],pbT=[],depPB=32,cyPB=ps*(114+S+depPB/2);
    for(let u=-64;u<=2;u+=6){const b=nz(u),g=T.at(b,cyPB),r=-T.h[b],f1=T.at(b,ps*(114.2+S)),f2=T.at(b,ps*(112.5+S));
     pb1.push({x:g.x,y:g.y+5.5,z:g.z,sx:108,sy:11,sz:depPB,r,c:0x232833});
     pb2.push({x:g.x,y:g.y+16.0,z:g.z,sx:108,sy:10,sz:depPB+3,r,c:0xeef3fa});
     pb3.push({x:g.x,y:g.y+25.5,z:g.z,sx:108,sy:9,sz:depPB-2,r,c:0xdce5f2});
     pbR.push({x:g.x,y:g.y+31.2,z:g.z,sx:112,sy:2.2,sz:depPB+16,r,c:0xcfd8e6});
     pbL.push({x:f1.x,y:f1.y+4.6,z:f1.z,sx:92,sy:7.2,sz:.6,r,c:0xfff4d8});
     pbT.push({x:f2.x,y:f2.y+21.4,z:f2.z,sx:108,sy:1.2,sz:1.2,r,c:0xf4d482});
    }
    const gMat=new THREE.MeshBasicMaterial({color:0xffffff,map:TX.b});
    inst(B1,matW,pb1);inst(B1,gMat,pb2);inst(B1,gMat,pb3);inst(B1,matW,pbR);inst(B1,new THREE.MeshBasicMaterial({color:0xffffff}),pbL);inst(B1,new THREE.MeshBasicMaterial({color:0xffffff}),pbT)}
   // Painted Singapore GP Street Run-Off Aprons (strictly outside track edge hw+1..wall, below asphalt y=-0.08): Sheares T1-T2 royal blue/gold + T16-T17 yellow apron
   L(T.strip(hw+1.2,-.08,q=>bwS(q,1)+4.2,-.08,q=>(Math.floor(q/4)&1)?0x164aa8:0xdca832,Math.floor(N*.056),38),lam,0);
   L(T.strip(-(hw+1.2),-.08,q=>-(bwS(q,-1)+4.2),-.08,0xd8a818,Math.floor(N*.848),44),lam,0);
   // Prominent LONG ESPLANADE BRIDGE right BEFORE the Esplanade Turn (frac 0.616..0.715, with RIGHT-side grandstand + Marina Bay/Singapore River water & Merlion!)
   // plus Bayfront Waterfront Promenade Viaduct (frac 0.758..0.855) — instanced piers & fascia strictly outside track edge!
   {const brMat=sm(0x3a4250,.52,.25),brLit=new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide}),piers=[],caps=[];
    for(const [f0,fSpan,isEsp] of [[.616,.100,1],[.758,.098,0]]){
     const b0=Math.floor(N*f0),bCnt=Math.floor(N*fSpan);
     for(const s of[-1,1]){
      L(T.strip(q=>s*(bwS(q,s)+4.8),-.35,q=>s*(bwS(q,s)+4.8),-11.5,isEsp?0x454d5c:0x343b48,b0,bCnt),brMat,0);
      L(T.strip(q=>s*(bwS(q,s)+5.2),-1.8,q=>s*(bwS(q,s)+5.2),-3.2,s>0?0x6fd8ff:0xffd878,b0,bCnt),brLit,0);
      if(isEsp)L(T.strip(q=>s*(bwS(q,s)+5.0),6.9,q=>s*(bwS(q,s)+5.0),8.4,0xefe6d4,b0,bCnt),brLit,0);
      const pStep=isEsp?7:8;
      for(let k=2;k<bCnt-2;k+=pStep){const q=nz(b0+k),o=s*(bwS(q,s)+7.8),p=T.at(q,o),ph=Math.max(13,p.y-gy+11);
       piers.push({x:p.x,y:p.y-ph*.5-.5,z:p.z,sx:6.2,sy:ph,sz:6.2,r:-T.h[q],c:isEsp?0x505a6b:0x424a58});
       caps.push({x:p.x,y:p.y-1.6,z:p.z,sx:11.5,sy:2.6,sz:13,r:-T.h[q],c:isEsp?0x7b8596:0x606b7d});
      }
     }
    }
    const ei=nz(Math.floor(N*.658)),ep=T.at(ei,0),ebWat=new THREE.Mesh(new THREE.PlaneGeometry(820,520),new THREE.MeshStandardMaterial({color:0x071a34,roughness:.14,metalness:.82}));
    ebWat.rotation.x=-Math.PI/2;ebWat.rotation.z=-T.h[ei];ebWat.position.set(ep.x,gy+.28,ep.z);R.add(ebWat);
    inst(B1,matW,piers);inst(B1,matW,caps)}
   // Authentic Singapore CBD Night Skyscraper Facade (warm white, cool glass blue & gold office bands — zero cyberpunk pink)
   const win=tex2(128,256,2,(x,w,h)=>{x.fillStyle='#08101f';x.fillRect(0,0,w,h);
    for(let i=0;i<26;i++){const fl=Math.random()<.86;for(let j=0;j<10;j++){if(fl&&Math.random()<.64){const p=Math.random();x.fillStyle=p<.52?'#fff0c8':p<.84?'#bfe4ff':'#ffffff';x.fillRect(5+j*12,4+i*9.5,8,5)}}}
    x.fillStyle='rgba(235,244,255,.30)';x.fillRect(0,0,w,5);x.fillRect(0,h-7,w,4)});
   const lowWin=tex2(256,128,2,(x,w,h)=>{x.fillStyle='#1d2432';x.fillRect(0,0,w,h);
    for(let r=0;r<4;r++){const y=10+r*29;x.fillStyle='#2a3448';x.fillRect(0,y-4,w,4);
     for(let c=0;c<12;c++){x.fillStyle=(r+c)%3===0?'#ffeec4':(r+c)%3===1?'#cce6ff':'#131c2e';x.fillRect(6+c*20.5,y,15,18)}}
    x.fillStyle='rgba(255,235,190,.38)';x.fillRect(0,0,w,5)});
   const winMat=new THREE.MeshBasicMaterial({map:win}),lowMat=new THREE.MeshBasicMaterial({map:lowWin}),colMat=sm(0xeae2d2,.48,.14),warmGlow=new THREE.MeshBasicMaterial({color:0xffe4a0}),copDome=sm(0x4a8e7c,.34,.45,.45);
   // Trackside Foreground: WIDE, LONG, LOW-RISE urban buildings (24-52u tall, 82-146u long — malls, exhibition halls, civic podiums — NOT walls of tall narrow towers!)
   // Cleared around Marina Bay water (+1 0.60..0.95), Padang (-1 0.43..0.54), Civic Heritage (+1 0.44..0.62), and Singapore Flyer plaza (-1 0.87..0.99)!
   const sgSkip=(i,s)=>{const fr=i/N;return(s===1&&fr>=.60&&fr<=.95)||(s===-1&&fr>=.43&&fr<=.54)||(s===1&&fr>=.44&&fr<=.62)||(s===-1&&fr>=.87&&fr<=.99)};
   const lowRise=[];
   {const stStep=Math.max(8,Math.round(9/(this.isMob?.68:1)));
    for(let i=0;i<N;i+=stStep){
     for(const s of[-1,1]){
      if(i<T.px+14||i>N-T.pe-14)continue;
      if(sgSkip(i,s))continue;
      const sx=rnd(82,146),sz=rnd(38,56),bi=bwS(i,s),off=s*(bi+Math.max(sz*.5+18,rnd(30,52))),p=T.at(i,off);
      if(!boxFree(p.x,p.z,-T.h[i],sx,sz,22,false))continue;
      const sy=surf(i,off),h=rnd(24,52);
      lowRise.push({x:p.x,y:sy+h/2,z:p.z,sx,sy:h,sz,r:-T.h[i],c:[0xd8e0ec,0xc6d0e0,0xe6dfd2,0xbec8da][Math.random()*4|0]});
     }
    }
    skyline(lowRise,lowMat,0xffe8b8,1)}
   // Set-Back High-Rise CBD / Hotel Skyline (offset bw+215..840 so towers frame horizon WITHOUT blocking Singapore Flyer, MBS, Esplanade, Merlion, or civic halls!)
   const flyerRef=T.at(nz(Math.floor(N*.925)),-(bw+195));
   const backdrop=[];
   for(let k=0;k<95*f;k++){
    for(let tr=0;tr<18;tr++){
     const i=Math.random()*N|0,fr=i/N,side=Math.random()<.5?-1:1;
     if(side===1&&fr>=.58&&fr<=.96)continue;
     if(side===-1&&(fr>=.42&&fr<=.55||fr>=.85||fr<=.09))continue;
     const o=side*rnd(bw+215,bw+840),p=T.at(i,o),sx=rnd(54,104),sz=rnd(54,104),r=rnd(0,.35);
     if(Math.hypot(p.x-flyerRef.x,p.z-flyerRef.z)<360)continue;
     if(!boxFree(p.x,p.z,r,sx,sz,42,false))continue;
     const h=rnd(190,520),sy=surf(i,o);
     backdrop.push({x:p.x,y:sy+h/2,z:p.z,sx,sy:h,sz,r,c:[0xb2c2e0,0x90a4cc,0xcfdaf0,0xa2b4d8][Math.random()*4|0]});break;
    }
   }
   skyline(backdrop,winMat,0xdbeeff,1);
   // Overhead Singapore GP Street Sponsor Bridges (tight urban gantries above catch-fences along Circuit Park Map sectors)
   for(const [fr,txt,bg,fg] of [[.02,'#SingaporeGP · MARINA BAY','#0b1c40','#f0c454'],[.28,'AETHER TYRES · RAFFLES BLVD','#ffd200','#d4141c'],[.47,'SKYLINE AIR · PADANG','#0a2352','#ffffff'],[.64,'AETHER TYRES · ESPLANADE BRIDGE','#ffd200','#d4141c'],[.80,'APEX ENERGY · BAYFRONT','#006d5b','#ffffff']]){
    const bi=nz(Math.floor(N*fr));banner(bi,txt,bg,fg);
   }
   // Suntec City Iconic 5-Tower Crescent + Low Exhibition Hall + Glowing Bronze Fountain of Wealth (set back north of Raffles Blvd T5-T7!)
   placeHero([.285,.315,.255],1,bw+225,bw+42,(p,r)=>{const g=new THREE.Group();g.position.set(p.x,p.y,p.z);g.rotation.y=r;
    const conv=new THREE.Mesh(new THREE.BoxGeometry(220,34,64),lowMat);conv.position.set(0,17,40);g.add(conv);
    const hs=[195,225,248,225,195];
    for(let k=0;k<5;k++){const a=(k-2)*.34,tx=Math.sin(a)*118,tz=-Math.cos(a)*54+10,h=hs[k];
     const tw=new THREE.Mesh(new THREE.BoxGeometry(36,h,34),winMat);tw.position.set(tx,h/2,tz);tw.rotation.y=-a;g.add(tw);
     const tp=new THREE.Mesh(new THREE.BoxGeometry(38,3,36),warmGlow);tp.position.set(tx,h+1.5,tz);tp.rotation.y=-a;g.add(tp)}
    const frg=new THREE.Mesh(new THREE.TorusGeometry(22,3.4,10,28),sm(0xb8863c,.28,.82,.7));frg.rotation.x=Math.PI/2;frg.position.set(0,22,22);g.add(frg);
    for(let k=0;k<4;k++){const a=k*Math.PI/2+.4,lg=new THREE.Mesh(new THREE.CylinderGeometry(1.8,2.6,24,6),sm(0x9a6d2e,.35,.75));lg.position.set(Math.cos(a)*20,11,22+Math.sin(a)*20);g.add(lg)}
    R.add(g)},[260,130],false);
   // Set-Back Inland Promenade / Millenia Walk / Ritz-Carlton / Pan Pacific Hotel District (wide low mall podium + set-back hotel towers!)
   placeHero([.26,.31,.22],-1,bw+185,bw+38,(p,r)=>{const g=new THREE.Group();g.position.set(p.x,p.y,p.z);g.rotation.y=r;
    const pod=new THREE.Mesh(new THREE.BoxGeometry(210,32,62),lowMat);pod.position.y=16;g.add(pod);
    for(const [dx,dz,w,h,d] of [[-64,8,44,225,36],[8,16,48,185,38],[74,4,42,208,34]]){
     const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),winMat);m.position.set(dx,h/2,dz);g.add(m);
     const cr=new THREE.Mesh(new THREE.BoxGeometry(w+3,3.2,d+3),warmGlow);cr.position.set(dx,h+1.6,dz);g.add(cr)}
    R.add(g)},[215,66],false);
   // Swissotel The Stamford (set-back 73-story cylindrical I.M. Pei tower) + St. Andrew's Cathedral White Gothic Spire (T8-T9!)
   placeHero([.415,.430,.392],1,bw+190,bw+38,(p,r)=>{const g=new THREE.Group();g.position.set(p.x,p.y,p.z);g.rotation.y=r;
    const sw=new THREE.Mesh(new THREE.CylinderGeometry(28,30,340,20),winMat);sw.position.set(0,170,0);g.add(sw);
    for(const ry of[88,170,252,334]){const rb=new THREE.Mesh(new THREE.TorusGeometry(29.8,1.8,6,24),warmGlow);rb.rotation.x=Math.PI/2;rb.position.y=ry;g.add(rb)}
    const pad=new THREE.Mesh(new THREE.CylinderGeometry(26,28,7,20),sm(0xdce4f0,.3,.4));pad.position.y=344;g.add(pad);
    const ch=new THREE.Mesh(new THREE.BoxGeometry(64,26,28),colMat);ch.position.set(-76,13,20);g.add(ch);
    const sp=new THREE.Mesh(new THREE.ConeGeometry(10,64,8),colMat);sp.position.set(-76,56,20);g.add(sp);
    R.add(g)},[180,82],false);
   // National Gallery Singapore & Old Supreme Court (long wide low-rise Beaux-Arts neoclassical twin-wing colonnade + oxidized green copper dome facing The Padang!)
   placeHero([.476,.462,.494],1,bw+118,bw+34,(p,r)=>{const g=new THREE.Group();g.position.set(p.x,p.y,p.z);g.rotation.y=r;
    const base=new THREE.Mesh(new THREE.BoxGeometry(228,38,50),colMat);base.position.y=19;g.add(base);
    const corn=new THREE.Mesh(new THREE.BoxGeometry(234,3.8,54),warmGlow);corn.position.y=39.5;g.add(corn);
    const drum=new THREE.Mesh(new THREE.CylinderGeometry(21,23,15,16),colMat);drum.position.set(-38,46,0);g.add(drum);
    const dome=new THREE.Mesh(new THREE.SphereGeometry(21,16,10,0,TAU,0,Math.PI*.52),copDome);dome.position.set(-38,53,0);g.add(dome);
    const ped=new THREE.Mesh(new THREE.ConeGeometry(30,13,4),colMat);ped.rotation.y=Math.PI/4;ped.position.set(46,45,-9);g.add(ped);
    for(let k=-9;k<=9;k++){const cl=new THREE.Mesh(new THREE.CylinderGeometry(1.7,2.0,30,8),colMat);cl.position.set(k*11.5,18,-25.5);g.add(cl)}
    R.add(g)},[236,58],false);
   // The Padang Illuminated Green Lawn, White Cricket Oval & Low Colonial Singapore Cricket Club Pavilion (LEFT -1 inside St Andrew's Rd T9-T10)
   placeHero([.475,.495,.455],-1,bw+120,bw+30,(p,r)=>{const g=new THREE.Group();g.position.set(p.x,p.y+.25,p.z);g.rotation.y=r;
    const turf=new THREE.Mesh(new THREE.PlaneGeometry(340,140),mat(0x1f5a30));turf.rotation.x=-Math.PI/2;g.add(turf);
    const ring=new THREE.Mesh(new THREE.RingGeometry(45,47,28),new THREE.MeshBasicMaterial({color:0xd8f0d8,side:THREE.DoubleSide}));ring.rotation.x=-Math.PI/2;ring.position.y=.12;g.add(ring);
    const scc=new THREE.Mesh(new THREE.BoxGeometry(64,16,24),colMat);scc.position.set(122,8,0);g.add(scc);
    const roof=new THREE.Mesh(new THREE.ConeGeometry(36,10,4),sm(0xa84232,.55,.1));roof.rotation.y=Math.PI/4;roof.scale.set(1.3,1,.65);roof.position.set(122,21,0);g.add(roof);
    R.add(g)},[340,140],false);
   // Victoria Theatre & Concert Hall (wide white colonial hall + tall glowing Victorian clock tower T10-T11!)
   placeHero([.532,.518,.548],1,bw+108,bw+30,(p,r)=>{const g=new THREE.Group();g.position.set(p.x,p.y,p.z);g.rotation.y=r;
    const hall=new THREE.Mesh(new THREE.BoxGeometry(114,28,38),colMat);hall.position.y=14;g.add(hall);
    const twr=new THREE.Mesh(new THREE.BoxGeometry(16,84,16),colMat);twr.position.set(0,42,-4);g.add(twr);
    const clk=new THREE.Mesh(new THREE.CircleGeometry(5.5,14),warmGlow);clk.position.set(0,68,-12.4);clk.rotation.y=Math.PI;g.add(clk);
    const cup=new THREE.Mesh(new THREE.ConeGeometry(8.5,22,8),sm(0xd4dce6,.3,.4));cup.position.set(0,95,-4);g.add(cup);
    R.add(g)},[118,42],false);
   // Iconic Anderson Bridge (white colonial vaulted steel arch trusses + heritage warm street lanterns over T12-T13 & Singapore River!)
   {const ai=nz(Math.floor(N*.585)),ap=T.at(ai,0),ab=new THREE.Group();ab.position.set(ap.x,ap.y,ap.z);ab.rotation.y=-T.h[ai];
    const wArch=sm(0xeef2f7,.34,.35),spanX=190,halfZ=hw+12;
    for(const s of[-1,1]){
     const arch=new THREE.Mesh(new THREE.TorusGeometry(spanX*.48,2.6,8,28,Math.PI),wArch);arch.position.set(0,4,s*halfZ);ab.add(arch);
     const chord=new THREE.Mesh(new THREE.BoxGeometry(spanX,3.2,3.2),wArch);chord.position.set(0,5.5,s*halfZ);ab.add(chord);
     for(let k=-3;k<=3;k++){const px=k*26,ah=Math.sqrt(Math.max(4,(spanX*.48)**2-px*px));const st2=new THREE.Mesh(new THREE.BoxGeometry(1.8,ah,1.8),wArch);st2.position.set(px,4+ah*.5,s*halfZ);ab.add(st2);
      const glb=new THREE.Mesh(new THREE.SphereGeometry(1.6,8,6),warmGlow);glb.position.set(px,15,s*(halfZ-2));ab.add(glb)}
    }
    for(const px of[-44,0,44]){const ah=Math.sqrt(Math.max(4,(spanX*.48)**2-px*px));const cr=new THREE.Mesh(new THREE.BoxGeometry(2.6,2.6,halfZ*2+4),wArch);cr.position.set(px,4+ah,0);ab.add(cr)}
    const riv=new THREE.Mesh(new THREE.PlaneGeometry(165,640),new THREE.MeshStandardMaterial({color:0x081e3a,roughness:.14,metalness:.82}));riv.rotation.x=-Math.PI/2;riv.position.set(0,gy-ap.y+.35,0);ab.add(riv);
    R.add(ab)}
   // The Fullerton Hotel (wide 1928 Palladian neoclassical pale-granite facade with fluted Doric columns & golden heritage floodlighting at T13 Hairpin!)
   placeHero([.602,.590,.610],1,bw+118,bw+32,(p,r)=>{const g=new THREE.Group();g.position.set(p.x,p.y,p.z);g.rotation.y=r;
    const body=new THREE.Mesh(new THREE.BoxGeometry(176,46,50),colMat);body.position.y=23;g.add(body);
    const band=new THREE.Mesh(new THREE.BoxGeometry(180,3.2,54),warmGlow);band.position.y=46.8;g.add(band);
    const baseB=new THREE.Mesh(new THREE.BoxGeometry(180,2.6,52),warmGlow);baseB.position.y=13;g.add(baseB);
    for(let k=-7;k<=7;k++){const cl=new THREE.Mesh(new THREE.CylinderGeometry(2.0,2.3,32,8),colMat);cl.position.set(k*11.5,28,-25.5);g.add(cl)}
    R.add(g)},[184,56],false);
   // Iconic MERLION PARK Statue & Glowing Water-Spouting Jet right beside the water at the southern mouth of Esplanade Bridge (frac 0.626, RIGHT +1 bay side!)
   placeHero([.626,.636,.618],1,bw+116,bw+26,(p,r)=>{const g=new THREE.Group();g.position.set(p.x,gy+.5,p.z);g.rotation.y=r;
    const merM=sm(0xf4f7fc,.28,.12,.45),pierM=sm(0x2c3442,.6,.18),jetM=new THREE.MeshBasicMaterial({color:0xa8f2ff,transparent:true,opacity:.86});
    const pier=new THREE.Mesh(new THREE.BoxGeometry(74,6,56),pierM);pier.position.y=3;g.add(pier);
    const pGlow=new THREE.Mesh(new THREE.BoxGeometry(76,1.4,58),warmGlow);pGlow.position.y=6.2;g.add(pGlow);
    const ped=new THREE.Mesh(new THREE.CylinderGeometry(11,14,10,12),colMat);ped.position.set(0,11,0);g.add(ped);
    const tail=new THREE.Mesh(new THREE.CylinderGeometry(5.5,9.5,20,10),merM);tail.position.set(0,24,-2);tail.rotation.x=-.22;g.add(tail);
    const fin=new THREE.Mesh(new THREE.ConeGeometry(8.5,14,4),merM);fin.position.set(0,17,-10);fin.rotation.x=-1.15;fin.scale.set(1.2,1,.35);g.add(fin);
    const chest=new THREE.Mesh(new THREE.SphereGeometry(9.2,12,10),merM);chest.position.set(0,36,2);chest.scale.set(.95,1.15,1.0);g.add(chest);
    const mane=new THREE.Mesh(new THREE.DodecahedronGeometry(10.8,0),merM);mane.position.set(0,45,3);g.add(mane);
    const snout=new THREE.Mesh(new THREE.BoxGeometry(8,7,9),merM);snout.position.set(0,45,11);g.add(snout);
    for(let k=0;k<12;k++){const t=k/11,z=16+t*44,y=44+Math.sin(t*Math.PI)*10-t*t*42;
     const drop=new THREE.Mesh(new THREE.SphereGeometry(1.6+t*1.2,6,5),jetM);drop.position.set(0,Math.max(1.5,y),z);g.add(drop)}
    const spl=new THREE.Mesh(new THREE.RingGeometry(5,12,18),jetM);spl.rotation.x=-Math.PI/2;spl.position.set(0,1.2,60);g.add(spl);
    R.add(g)},[84,78],false);
   // Dual Iconic Benjamin Sheares Elevated Highway Viaducts crossing high over Pit Straight/T1 & T16-T17!
   for(const fr of[.055,.870]){const i=nz(Math.floor(N*fr)),p=T.at(i,0);const vg=new THREE.Group();vg.position.set(p.x,p.y,p.z);vg.rotation.y=-T.h[i]+.24;
    const spanZ=Math.max(bwS(i,-1),bwS(i,1))*2+240;
    const deck=new THREE.Mesh(new THREE.BoxGeometry(42,7.5,spanZ),mat(0x282d38));deck.position.y=46;vg.add(deck);
    const guard=new THREE.Mesh(new THREE.BoxGeometry(44,2.0,spanZ),warmGlow);guard.position.y=50.4;vg.add(guard);
    for(const s of[-1,1]){const off=s*(bwS(i,s)+26),qp=T.at(i,off);if(!free(qp.x,qp.z,hw+14))continue;const col=new THREE.Mesh(new THREE.CylinderGeometry(5,6.5,46,8),mat(0x3a404c));col.position.set(0,23,off);vg.add(col)}R.add(vg)}
   // Esplanade - Theatres on the Bay (Wide, low-slung waterfront podium + Twin faceted/spiked geodesic "durian" domes right at Esplanade Turn T14-T15!)
   placeHero([.742,.758,.726],1,bw+118,bw+28,(p,r)=>{const g=new THREE.Group();g.position.set(p.x,p.y,p.z);g.rotation.y=r;
    const dm=sm(0xdce4f0,.22,.78,.88);
    const pod=new THREE.Mesh(new THREE.BoxGeometry(156,12,76),sm(0x283244,.5,.2));pod.position.y=6;g.add(pod);
    const trim=new THREE.Mesh(new THREE.BoxGeometry(158,1.8,78),warmGlow);trim.position.y=12.4;g.add(trim);
    for(const dx of[-42,42]){
     const d=new THREE.Mesh(new THREE.SphereGeometry(38,14,10,0,TAU,0,Math.PI*.52),dm);d.position.set(dx,12,0);d.scale.set(1.22,.84,1.28);g.add(d);
     const spk=new THREE.Mesh(new THREE.IcosahedronGeometry(39.4,1),new THREE.MeshBasicMaterial({color:0xd8e8ff,wireframe:true}));spk.position.set(dx,12,0);spk.scale.set(1.22,.76,1.28);g.add(spk);
    }R.add(g)},[162,82],false);
   // Iconic Marina Bay Sands (set back across open Marina Bay water: 3 slanted illuminated glass towers + wide cantilevered SkyPark boat deck!)
   placeHero([.795,.775,.825,.90],1,bw+315,bw+42,(p,r)=>{const g=new THREE.Group();g.position.set(p.x,p.y,p.z);g.rotation.y=r;
    for(let k=-1;k<=1;k++){const t=new THREE.Mesh(new THREE.BoxGeometry(44,285,72),winMat);t.position.set(k*84,142.5,0);t.rotation.x=.09;g.add(t)}
    const sh=new THREE.Mesh(new THREE.BoxGeometry(330,17,78),new THREE.MeshBasicMaterial({color:0xe8f0fc}));sh.position.set(18,289,12);g.add(sh);
    const glow=new THREE.Mesh(new THREE.BoxGeometry(334,4.5,82),new THREE.MeshBasicMaterial({color:0x78dcff}));glow.position.set(18,280,12);g.add(glow);R.add(g)},[338,88],false);
   // Iconic ArtScience Museum (wide sculptural 10-petal white blooming lotus flower silhouette right beside Marina Bay Sands!)
   placeHero([.842,.825,.860],1,bw+212,bw+36,(p)=>{const g=new THREE.Group();g.position.set(p.x,p.y,p.z);
    const petM=sm(0xf2f6fc,.24,.18,.65),bowl=new THREE.Mesh(new THREE.CylinderGeometry(34,22,16,12),petM);bowl.position.y=8;g.add(bowl);
    const glowR=new THREE.Mesh(new THREE.TorusGeometry(30,2.6,6,20),warmGlow);glowR.rotation.x=Math.PI/2;glowR.position.y=4;g.add(glowR);
    for(let k=0;k<10;k++){const a=k*TAU/10,h=k%2?64:50,pt=new THREE.Group();pt.rotation.y=a;
     const blade=new THREE.Mesh(new THREE.ConeGeometry(14,h,4),petM);blade.position.set(0,12+h*.42,24);blade.rotation.x=.48;blade.scale.set(1.15,1,.32);pt.add(blade);g.add(pt)}
    R.add(g)},[116,116],false);
   // Iconic Helix Bridge (illuminated curved double-helix DNA pedestrian footbridge spanning Marina Bay waterfront!)
   placeHero([.868,.885,.848],1,bw+150,bw+32,(p,r)=>{const g=new THREE.Group();g.position.set(p.x,p.y+6,p.z);g.rotation.y=r+.42;
    const dk=new THREE.Mesh(new THREE.BoxGeometry(220,3,14),sm(0x3a4456,.4,.6));g.add(dk);
    const stM=sm(0xdce6f2,.22,.85,.8),ledA=new THREE.MeshBasicMaterial({color:0x66dcff}),ledB=new THREE.MeshBasicMaterial({color:0xc28cff});
    for(let k=-9;k<=9;k++){const x=k*11,rg=new THREE.Mesh(new THREE.TorusGeometry(9.5,.75,6,14),stM);rg.rotation.y=Math.PI/2;rg.position.set(x,9,0);g.add(rg);
     const ph=k*.62;
     const n1=new THREE.Mesh(new THREE.SphereGeometry(1.4,6,5),ledA);n1.position.set(x,9+Math.sin(ph)*9.5,Math.cos(ph)*9.5);g.add(n1);
     const n2=new THREE.Mesh(new THREE.SphereGeometry(1.4,6,5),ledB);n2.position.set(x,9-Math.sin(ph)*9.5,-Math.cos(ph)*9.5);g.add(n2)}
    R.add(g)},[224,28],false);
   // LARGE, UNBLOCKED Iconic Singapore Flyer (R=168 giant glowing rotating LED observation wheel + 28 illuminated passenger capsules + low glass terminal pavilion!)
   placeHero([.925,.945,.90],-1,bw+195,bw+36,(p,r)=>{const g=new THREE.Group();g.position.set(p.x,p.y,p.z);g.rotation.y=r+Math.PI*.2;
    const legM=sm(0xd4dce8,.32,.65),wh=new THREE.Group();wh.position.y=196;
    const mt=new THREE.MeshBasicMaterial({color:0xe8f6ff}),mt2=new THREE.MeshBasicMaterial({color:0x66d4ff}),capM=new THREE.MeshBasicMaterial({color:0xfff2cc});
    const term=new THREE.Mesh(new THREE.BoxGeometry(132,24,48),lowMat);term.position.y=12;g.add(term);
    wh.add(new THREE.Mesh(new THREE.TorusGeometry(168,4.4,8,56),mt));wh.add(new THREE.Mesh(new THREE.TorusGeometry(158,2.8,6,56),mt2));wh.add(new THREE.Mesh(new THREE.TorusGeometry(78,2.2,6,36),mt));
    for(let k=0;k<14;k++){const sp=new THREE.Mesh(new THREE.BoxGeometry(334,1.5,1.5),mt);sp.rotation.z=k*Math.PI/14;wh.add(sp)}
    for(let k=0;k<28;k++){const a=k*TAU/28,cp=new THREE.Mesh(new THREE.BoxGeometry(9,6,11),capM);cp.position.set(Math.cos(a)*171,Math.sin(a)*171,0);cp.rotation.z=a;wh.add(cp)}
    g.add(wh);this.flyer=wh;
    for(const s of[-1,1]){const leg=new THREE.Mesh(new THREE.CylinderGeometry(3.8,6.2,198,8),legM);leg.position.set(s*48,98,0);leg.rotation.z=s*.24;g.add(leg)}R.add(g)},[345,58],false);
   // Warm Fairy-Lit Tropical Palms & Roadside Rain Trees lining Esplanade, Anderson Bridge, Padang & Raffles Blvd (Blender env_tree_palm.glb InstancedMesh!)
   {const tP=[],stStep=hi?7:12,pmG=window.ASSETS&&ASSETS.envParts('palm');
    for(let i=0;i<N;i+=stStep){const fr=i/N;if(fr<.08||fr>.91)continue;for(const s of[-1,1]){if(s===1&&fr>=.75&&fr<=.87)continue;const bi=bwS(i,s),o=s*(bi+14+rnd(0,10)),p=T.at(i,o);if(free(p.x,p.z,hw+14)){p.y=surf(i,o);tP.push(p)}}}
    if(tP.length){
     if(pmG&&pmG.Bark&&pmG.Foliage){
      const tpInst=tP.map(p=>{const h=rnd(28,38);return{x:p.x,y:p.y,z:p.z,sx:h*.95,sy:h,sz:h*.95,r:rnd(0,TAU),c:[0x1d4d2c,0x255c34,0x184224][Math.random()*3|0]}});
      inst(pmG.Bark,mat(0x523c28),tpInst);
      inst(pmG.Foliage,matW,tpInst);
      inst(new THREE.CylinderGeometry(1.1,1.6,12,6),warmGlow,tP.map(p=>({x:p.x,y:p.y+8,z:p.z})));
     }else{
      inst(new THREE.CylinderGeometry(.9,1.5,24,6),mat(0x523c28),tP.map(p=>({x:p.x,y:p.y+12,z:p.z})));
      inst(new THREE.CylinderGeometry(1.15,1.65,12,6),warmGlow,tP.map(p=>({x:p.x,y:p.y+9,z:p.z})));
      inst(new THREE.IcosahedronGeometry(1,0),matW,tP.map(p=>({x:p.x,y:p.y+27,z:p.z,sx:rnd(9,14),sy:rnd(6,9),sz:rnd(9,14),c:[0x1d4d2c,0x255c34,0x184224][Math.random()*3|0]})));
     }
    }}
   // Shimmering Marina Bay dark waterfront water plane
   const bay=new THREE.Mesh(new THREE.PlaneGeometry(16000,16000),new THREE.MeshStandardMaterial({color:0x061428,roughness:.16,metalness:.78}));bay.rotation.x=-Math.PI/2;bay.position.y=gy-.25;R.add(bay)}
  if(sc==='monaco'){stand(30,-1,220,0);stand(Math.floor(N*.65),1,220,0);
   // Dense Riviera cliffside pastel/terracotta apartment canyon right behind the street barriers + terraced hill backdrop
   const mCanyon=streetRow(5,26,56,54,165,36,68,[0xf6ead6,0xedd4b2,0xf3c5ac,0xfaf7f0,0xe0c4a0],0xc86444);
   const mHills=many(140,bw+78,bw+580,52,p=>{const h=rnd(68,215);return{x:p.x,y:p.y+h/2,z:p.z,sx:rnd(42,88),sy:h,sz:rnd(42,88),r:rnd(0,3),c:[0xf4e8d2,0xebd2b0,0xf2c2aa,0xf8f6f0,0xdcc2a0][Math.random()*5|0],c2:0xc66446}});
   skyline([...mCanyon,...mHills],new THREE.MeshLambertMaterial({color:0xffffff,map:TX.city}),0xc65d42,0);
   // Iconic Casino de Monte-Carlo ornate Belle Epoque dome palace overlooking Casino Square
   placeHero([.24,.28,.32],-1,bw+95,bw+18,(p,r)=>{const g=new THREE.Group();g.position.set(p.x,p.y,p.z);g.rotation.y=r;
    const pal=new THREE.Mesh(new THREE.BoxGeometry(110,42,58),new THREE.MeshLambertMaterial({color:0xf8eedb,map:TX.city}));pal.position.y=21;g.add(pal);
    for(const dx of[-34,34]){const d=new THREE.Mesh(new THREE.SphereGeometry(15,12,8,0,TAU,0,Math.PI*.55),sm(0x4a8e7c,.35,.5));d.position.set(dx,42,0);g.add(d)}
    const mid=new THREE.Mesh(new THREE.SphereGeometry(20,14,10,0,TAU,0,Math.PI*.55),sm(0x529b88,.3,.55));mid.position.set(0,44,0);g.add(mid);R.add(g)});
   const hu=[],cb=[],br=[],ms=[];for(let i=0;i<60*f;i++){const p=rp(520,1800,520);if(p){const l=rnd(64,132),r=rnd(0,TAU);hu.push({x:p.x,y:gy+3.5,z:p.z,sx:l,sy:7,sz:l*.26,r,c:0xffffff});cb.push({x:p.x,y:gy+10.5,z:p.z,sx:l*.62,sy:6.5,sz:l*.21,r,c:0xe8eef6});br.push({x:p.x,y:gy+16,z:p.z,sx:l*.34,sy:5,sz:l*.16,r,c:0x1b2b44});ms.push({x:p.x,y:gy+24,z:p.z,sx:1,sy:14,sz:1})}}inst(B1,matW,hu);inst(B1,matW,cb);inst(B1,matW,br);inst(new THREE.CylinderGeometry(.4,.7,1,5),mat(0xdfe6ee),ms);
   const t0=T.tun[0],tw=new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide});for(const s of[-1,1])L(T.strip(s*62,0,s*62,38,0x8a8478,t0,T.tun[1]));L(T.strip(-62,38,62,38,0x6e6a62,t0,T.tun[1]));for(const o of[-26,26])L(T.strip(o-3,37.5,o+3,37.5,0xffd9a0,t0,T.tun[1]),tw,0)}
  if(sc==='imola'){stand(30,-1,360,0);stand(30,1,300,0);stand(Math.floor(N*.5),-1,260,0);
   inst(mtGeo1,mtMat1,many(24,460,1800,360,p=>{const r=rnd(220,440),h=rnd(125,250);return{x:p.x,y:p.y+h*.4,z:p.z,sx:r,sy:h,sz:r,r:rnd(0,TAU),c:[0x316b35,0x3d7a3c,0x4c7c3a][Math.random()*3|0]}}));
   // Warm ochre/terracotta Emilia-Romagna riverside town villas hugging parts of the parkland perimeter
   skyline(streetRow(14,42,95,28,62,34,58,[0xe8c494,0xf0d8b2,0xdca47c,0xf2e8d6],0xb85234),new THREE.MeshLambertMaterial({color:0xffffff,map:TX.city}),0xb84c30,0);
   // Ayrton Senna Tamburello Tribute Monument in Acque Minerali / Tamburello parkland
   placeHero([.12,.16,.20],1,bw+42,bw+8,(p)=>{const g=new THREE.Group();g.position.set(p.x,p.y,p.z);
    const pd=new THREE.Mesh(new THREE.BoxGeometry(14,6,14),mat(0xd4d0c8));pd.position.y=3;g.add(pd);
    const st2=new THREE.Mesh(new THREE.CylinderGeometry(1.8,2.4,10,8),sm(0x8c6b3a,.35,.75));st2.position.y=11;g.add(st2);
    const hl=new THREE.Mesh(new THREE.SphereGeometry(2.2,10,8),sm(0xffd200,.22,.2));hl.position.y=17.5;g.add(hl);R.add(g)});
   // Tall Tuscan cypress rows lining Imola parkland
   const cyp=many(170,bw+22,bw+300,14,p=>p);inst(new THREE.CylinderGeometry(.9,1.3,8,5),mat(0x4a321e),cyp.map(p=>({x:p.x,y:p.y+4,z:p.z})));inst(new THREE.ConeGeometry(5.5,40,7),mat(0x1e5226),cyp.map(p=>({x:p.x,y:p.y+26,z:p.z,sy:rnd(.85,1.3)})))}
  if(sc==='monza'){stand(30,-1,540,0);stand(30,1,520,0);stand(Math.floor(N*.9),-1,320,0);
   // Iconic Historic Concrete Banked Oval (Sopraelevata) looming visibly beside the main straight!
   {const bg=new THREE.Group(),p=T.at(nz(Math.floor(N*.08)),-(bw+115));if(free(p.x,p.z,bw+18)){bg.position.set(p.x,p.y,p.z);bg.rotation.y=-T.h[nz(Math.floor(N*.08))];
    const bank=new THREE.Mesh(new THREE.BoxGeometry(620,4,56),mat(0x9a9c9e));bank.position.set(0,22,0);bank.rotation.x=.52;bg.add(bank);
    const rail=new THREE.Mesh(new THREE.BoxGeometry(620,4,2),mat(0xc8cacd));rail.position.set(0,37,-24);bg.add(rail);
    for(let x=-280;x<=280;x+=56){const col=new THREE.Mesh(new THREE.BoxGeometry(6,34,6),mat(0x7c8086));col.position.set(x,17,-20);bg.add(col)}R.add(bg)}}}
  if(sc==='jeddah'){stand(30,-1,340,0);stand(Math.floor(N*.45),1,260,0);
   const wt=tex2(128,256,2,(x,w,h)=>{x.fillStyle='#061024';x.fillRect(0,0,w,h);for(let i=0;i<24;i++)for(let j=0;j<10;j++)if(Math.random()<.68){x.fillStyle=Math.random()<.45?'#fff2b0':Math.random()<.8?'#6fd8ff':'#ff72c6';x.fillRect(5+j*12,4+i*10,8,5)}});
   const wtMat=new THREE.MeshBasicMaterial({map:wt});
   // Dense futuristic Corniche waterfront skyscraper canyon + Red Sea glowing skyline
   const jCanyon=streetRow(6,30,68,145,420,42,80,[0xc4dcff,0xa8c4f4,0xdceaff],0x88b4f0);
   const jBack=many(110,bw+95,bw+880,60,p=>{const h=rnd(200,720);return{x:p.x,y:p.y+h/2,z:p.z,sx:rnd(48,100),sy:h,sz:rnd(48,100),r:rnd(0,.35),c:[0xc4daff,0xaec8f4,0xdce8ff][Math.random()*3|0]}});
   skyline([...jCanyon,...jBack],wtMat,0xff5fae,1);
   // Futuristic Jeddah Corniche Twisted Spire Landmark
   placeHero([.15,.35,.75],-1,bw+180,bw+30,(p)=>{const g=new THREE.Group();g.position.set(p.x,p.y,p.z);
    for(let k=0;k<8;k++){const seg=new THREE.Mesh(new THREE.BoxGeometry(36-k*3,42,36-k*3),wtMat);seg.position.y=21+k*40;seg.rotation.y=k*.26;g.add(seg)}
    const sp=new THREE.Mesh(new THREE.CylinderGeometry(1,5,110,8),new THREE.MeshBasicMaterial({color:0x6fd8ff}));sp.position.y=395;g.add(sp);R.add(g)});
   const led=new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide});for(const s of[1,-1])L(T.strip(i=>s*(bwS(i,s)-.2),4,i=>s*(bwS(i,s)-.2),5.8,i=>(i>>4)&1?0x6fd8ff:0xff5fae),led,0)}
  if(night){const P=[],H=[],B=[],hp=[],pl=[],gap=Math.round((isSG?8:st?12:18)/(f>.5?1:.68)),gt=tex2(64,64,2,(x,w,h)=>{const g=x.createRadialGradient(32,32,0,32,32,32);g.addColorStop(0,'rgba(255,255,255,1)');g.addColorStop(.3,'rgba(255,255,255,.45)');g.addColorStop(1,'rgba(255,255,255,0)');x.fillStyle=g;x.fillRect(0,0,64,64)});
   const flH=isSG?44:74;
   for(let i=0;i<N;i+=gap){const s=(i/gap|0)%2?1:-1,bi=bwS(i,s),p=T.at(i,s*(bi+5));if(!free(p.x,p.z,hw+8))continue;const q=T.at(i,s*(isSG?Math.min(hw*.62,30):st?Math.min(bi*.42,58):bi+3)),w=T.at(i,s*Math.min(bi*.35,36));P.push({x:p.x,y:p.y+flH*.5,z:p.z});H.push({x:q.x,y:q.y+flH+1,z:q.z,r:-T.h[i],sx:isSG?1.35:st?1.6:1.3});if(st)B.push({x:(p.x+q.x)*.5,y:p.y+flH,z:(p.z+q.z)*.5,r:-T.h[i],sz:Math.hypot(p.x-q.x,p.z-q.z)});hp.push(q.x,q.y+flH,q.z);pl.push({x:w.x,y:w.y+.3,z:w.z})}
   inst(new THREE.CylinderGeometry(isSG?.85:1.2,isSG?1.25:1.8,flH,6),mat(isSG?0x707886:0x555560),P);if(B.length)inst(new THREE.BoxGeometry(1.1,1.3,1),mat(isSG?0x7c8492:0x4b5260),B);inst(new THREE.BoxGeometry(isSG?14:18,2.6,isSG?7:9),new THREE.MeshBasicMaterial({color:isSG?0xf8fbff:0xfff7da}),H);
   const hg=new THREE.BufferGeometry();hg.setAttribute('position',new THREE.Float32BufferAttribute(hp,3));const hpts=new THREE.Points(hg,new THREE.PointsMaterial({map:gt,color:isSG?0xf6faff:0xfff5d8,size:isSG?34:44,sizeAttenuation:true,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,fog:false}));hpts.frustumCulled=false;R.add(hpts);
   const pg=new THREE.PlaneGeometry(isSG?135:210,isSG?135:210);pg.rotateX(-Math.PI/2);inst(pg,new THREE.MeshBasicMaterial({map:gt,color:isSG?0xddeaff:0xffe9b0,transparent:true,opacity:isSG?.14:.48,blending:THREE.AdditiveBlending,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1}),pl);
   if(!isSG){
    const nc=def.id==='bahrain'?[0xffa63a,0xfff0c8]:[0x6fd8ff,0xff5fae],cf=i=>new THREE.Color(nc[(i>>3)&1]),
     gl=new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide}),gh=new THREE.MeshBasicMaterial({vertexColors:true,transparent:true,opacity:.32,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide});
    for(const s of[1,-1]){if(def.id!=='jeddah')L(T.strip(i=>s*(bwS(i,s)-.5),4,i=>s*(bwS(i,s)-.5),5.8,cf,0,N),gl,0);L(T.strip(i=>s*(bwS(i,s)-.6),1,i=>s*(bwS(i,s)-.6),18,i=>cf(i).multiplyScalar(.5),0,N),gh,0)}
   }
   const bm=new THREE.MeshBasicMaterial({color:0x9fd0ff,transparent:true,opacity:.09,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide,fog:false});
   for(let k=0;k<(hi?6:3);k++){const p=rp(300,1100,150);if(!p)continue;const b=new THREE.Mesh(new THREE.CylinderGeometry(5,26,1000,10,1,true),bm);b.position.set(p.x,p.y+460,p.z);b.rotation.set(rnd(-.4,.4),0,rnd(-.4,.4));R.add(b)}
   const sp=[];for(let k=0;k<(hi?1100:480);k++){const a=Math.random()*TAU,v=Math.random()*.95+.05,r=Math.sqrt(1-v*v);sp.push(Math.cos(a)*r*2700,v*2700,Math.sin(a)*r*2700)}
   const sg2=new THREE.BufferGeometry();sg2.setAttribute('position',new THREE.Float32BufferAttribute(sp,3));const stars=new THREE.Points(sg2,new THREE.PointsMaterial({color:0xffffff,size:2.4,sizeAttenuation:false,transparent:true,opacity:.9,fog:false,depthWrite:false,depthTest:false}));stars.renderOrder=-999;stars.frustumCulled=false;this.dome.add(stars)}
  {const cr=[];for(let i=0;i<N;i++){const v=T.vl[i];if(v>=300)continue;let mn=true,mx=0;for(let q=-6;q<=6;q++)if(T.vl[(i+q+N)%N]<v){mn=false;break}if(!mn)continue;for(let q=1;q<=45;q++)mx=Math.max(mx,T.vl[(i-q+N)%N]);if(mx>v*1.7)cr.push({i,r:mx/v})}
   const cn=[];cr.sort((a,b)=>b.r-a.r);for(const c of cr)if(cn.length<7&&cn.every(a=>Math.abs(a-c.i)>60&&Math.abs(a-c.i)<N-60))cn.push(c.i);
   const skm=new THREE.MeshBasicMaterial({vertexColors:true,transparent:true,opacity:.5,depthWrite:false,side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2}),tyr=[],tec=[],msh=[],roof=[],mp=(i,s,o)=>{const ii=nz(i),m=T.at(ii,s*o),h=-T.h[ii];if(inTun(ii)||!free(m.x,m.z,hw+14))return;msh.push({x:m.x,y:m.y+4,z:m.z,sx:7,sy:8,sz:7,r:h,c:0xff7a00});roof.push({x:m.x,y:m.y+8.5,z:m.z,sx:9,sy:1,sz:9,r:h,c:0x222222})};
   for(const a of cn){const s=-Math.sign(T.ks[a])||1;
    for(const o of[5,11])L(T.strip(s*o-1.1,.1,s*o+1.1,.1,0x0a0a0c,a-36,28),skm,0);
    if(!st){if(def.id==='silver'){L(T.strip(i=>s*Math.min(hw+8,bwS(i,s)-2),-.12,i=>s*Math.min(108,bwS(i,s)-2),-.12,0x555963,a-24,52),lam,0);L(T.strip(i=>s*Math.min(hw+8,bwS(i,s)-2),-.05,i=>s*Math.min(hw+20,bwS(i,s)-2),-.05,i=>((T.s[i]/9)|0)&1?K[0]:K[1],a-24,52),mK,0);L(T.strip(i=>s*Math.min(107,bwS(i,s)-3),-.05,i=>s*Math.min(109,bwS(i,s)-1),-.05,0xffffff,a-24,52),lam,0)}
     else{L(T.strip(i=>s*Math.min(hw+8,bwS(i,s)-2),-.12,i=>s*Math.min(hw+44,bwS(i,s)-4),-.12,0x4a4d55,a-14,30),lam,0);L(T.strip(i=>s*Math.min(hw+44,bwS(i,s)-4),-.14,i=>s*Math.max(Math.min(hw+44,bwS(i,s)-4),bwS(i,s)-16),-.14,def.id==='bahrain'?0xdcc085:0xb3a272,a-14,30),lam,0)}}
    for(let k=a-12;k<=a+14;k+=2){const kk=nz(k),bk=bwS(kk,s);if(inTun(kk)||bk<hw+22)continue;const p=T.at(kk,s*(bk-7));if(free(p.x,p.z,hw+10))for(let y=0;y<3;y++)tyr.push({x:p.x,y:p.y+1.6+y*3.2,z:p.z,c:((k>>1)+y)%3?0x1a1a1a:0xdd2222});
     if(k%4==0){const q=T.at(kk,s*(bk-1.5));if(free(q.x,q.z,hw+10))tec.push({x:q.x,y:q.y+2.5,z:q.z,sx:8,sy:5,sz:3.5,r:-T.h[kk],c:cfg.tecPro[(k>>2)&1]})}}
    mp(a+6,s,bwS(a+6,s)+16)}
   const fl=[],fp=[],gp=Math.round(N/16);for(let i=20;i<N;i+=gp){if(inTun(i))continue;const s=(i/gp|0)%2?1:-1,p=T.at(i,s*(bwS(i,s)+8));if(!free(p.x,p.z,hw+12))continue;fp.push({x:p.x,y:p.y+9,z:p.z});fl.push({x:p.x,y:p.y+18,z:p.z,r:-T.h[i]})}
   for(let i=40;i<N;i+=65){const s=(i/65|0)%2?1:-1;mp(i,s,bwS(i,s)+14)}
   inst(new THREE.CylinderGeometry(3.6,3.6,3,10),matW,tyr);inst(B1,matW,tec);inst(B1,matW,msh);inst(B1,matW,roof);inst(new THREE.CylinderGeometry(.6,.6,18,5),mat(0x444444),fp);
   this.flagM=new THREE.MeshBasicMaterial({color:0x39d353});inst(new THREE.BoxGeometry(9,5,.8),this.flagM,fl);
   // MeshCrafted-style Blender trackside feather flag banners lining corner approaches
   const flG=window.ASSETS&&ASSETS.envParts('flag');
   if(flG&&flG.FlagPole&&flG.FlagCloth){
    const fbA=[],FC2=[0xe10600,0xffd200,0x00d2be,0xff7a00,0x1e60ff,0xf4f6f9];
    for(const a of cn){const s=-Math.sign(T.ks[a])||1;for(const dd of[-12,-4,4,12]){const ii=nz(a+dd),o=s*(bwS(ii,s)+13),p=T.at(ii,o);if(inTun(ii)||!free(p.x,p.z,hw+14))continue;fbA.push({x:p.x,y:surf(ii,o),z:p.z,r:-T.h[ii]+(s>0?0:Math.PI),c:FC2[Math.abs(ii)%FC2.length]})}}
    if(fbA.length){inst(flG.FlagPole,sm(0x323844,.35,.78),fbA);inst(flG.FlagCloth,new THREE.MeshLambertMaterial({color:0xffffff,map:TX.flag,side:THREE.DoubleSide}),fbA)}
   }}
{/* ---- selective apex / exit kerbs + start grid ---- */
   const kc=[],ord=[];for(let i=0;i<N;i++){const v=T.vl[i];if(v>=(isSG?440:400))continue;let mn=true;for(let q=-6;q<=6;q++)if(T.vl[(i+q+N)%N]<v){mn=false;break}if(mn)ord.push(i)}
   ord.sort((a,b)=>T.vl[a]-T.vl[b]);for(const i of ord){if(kc.length>=(isSG?22:18))break;if(kc.every(a=>{const d=Math.abs(a-i);return Math.min(d,N-d)>(isSG?20:34)}))kc.push(i)}
   for(const a of kc){const si=Math.sign(T.ks[a])||1,len=T.vl[a]<220?11:8;
    const kOut=(i,s)=>s*Math.min(hw+7.5,bwS(i,s)-1.5),bOut=(i,s)=>s*Math.min(hw+11.5,bwS(i,s)-.8);
    L(T.strip(si*hw,.2,i=>kOut(i,si),.36,i=>sa(i)?K[0]:K[1],(a-len+N)%N,len*2+1),mK,0);
    L(T.strip(-si*hw,.2,i=>kOut(i,-si),.36,i=>sa(i)?K2[0]:K2[1],(a+3)%N,len+12),mK,0);
    if(cfg.kerbBorder!=null){L(T.strip(i=>kOut(i,si),.22,i=>bOut(i,si),.22,cfg.kerbBorder,(a-len+N)%N,len*2+1),lam,0);L(T.strip(i=>kOut(i,-si),.22,i=>bOut(i,-si),.22,cfg.kerbBorder,(a+3)%N,len+12),lam,0)}}
   const pf=new THREE.PlaneGeometry(1,1);pf.rotateX(-Math.PI/2);const G2=[];
   for(let k=0;k<TEAMS.length;k++){const si=(N-4-k*6+N)%N,p=T.at(si,k%2?hw*.4:-hw*.4),h=-T.h[si],fx=T.tx[si],fy=T.ty[si],nx=-T.ty[si],nz=T.tx[si];
    G2.push({x:p.x+fx*7,y:p.y+.16,z:p.z+fy*7,sx:1.4,sz:12,r:h});for(const o of[-6,6])G2.push({x:p.x+nx*o-fx*0,y:p.y+.16,z:p.z+nz*o-fy*0,sx:14,sz:1.1,r:h})}
   inst(pf,new THREE.MeshBasicMaterial({color:0xffffff,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2}),G2)}
  this.sun.position.set(300,500,200);
  {/* ---- per-circuit atmosphere ---- */
   const flat=q=>{q=q.toNonIndexed();q.computeVertexNormals();return q},
   pines=(P,cols)=>{
    const pnG=window.ASSETS&&ASSETS.envParts('pine');
    if(pnG&&pnG.Bark&&pnG.Foliage){
     const A=P.map(p=>{const h=rnd(38,58),w=h*rnd(.68,.88);return{x:p.x,y:p.y,z:p.z,sx:w,sy:h,sz:w,r:rnd(0,TAU),c:cols[Math.random()*cols.length|0]}});
     inst(pnG.Bark,mat(0x3d2a18),A);inst(pnG.Foliage,matW,A);return;
    }
    inst(new THREE.CylinderGeometry(1.2,1.8,10,5),mat(0x3d2a18),P.map(p=>({x:p.x,y:p.y+5,z:p.z})));inst(flat(new THREE.ConeGeometry(11,24,6)),matW,P.map(p=>({x:p.x,y:p.y+18,z:p.z,sx:rnd(.8,1.3),sz:rnd(.8,1.3),sy:rnd(.9,1.5),c:cols[Math.random()*cols.length|0]})));inst(flat(new THREE.ConeGeometry(8.5,20,6)),matW,P.map(p=>({x:p.x,y:p.y+30,z:p.z,sy:rnd(.9,1.4),c:cols[Math.random()*cols.length|0]})));inst(flat(new THREE.ConeGeometry(5.5,16,6)),matW,P.map(p=>({x:p.x,y:p.y+42,z:p.z,sy:rnd(.9,1.4),c:cols[Math.random()*cols.length|0]})))},
    broad=(P,cols)=>{
     const luG=window.ASSETS&&ASSETS.envParts('tree_lush');
     if(luG&&luG.Bark&&luG.Foliage){
      const A=P.map(p=>{const h=rnd(34,48),w=h*rnd(.75,.95);return{x:p.x,y:p.y,z:p.z,sx:w,sy:h,sz:w,r:rnd(0,TAU),c:cols[Math.random()*cols.length|0]}});
      inst(luG.Bark,mat(0x4a3220),A);inst(luG.Foliage,matW,A);return;
     }
     inst(new THREE.CylinderGeometry(1.3,2,12,5),mat(0x4a3220),P.map(p=>({x:p.x,y:p.y+6,z:p.z})));inst(flat(new THREE.IcosahedronGeometry(1,0)),matW,P.map(p=>({x:p.x,y:p.y+22,z:p.z,sx:rnd(11,17),sy:rnd(9,14),sz:rnd(11,17),c:cols[Math.random()*cols.length|0]})));inst(flat(new THREE.IcosahedronGeometry(1,0)),matW,P.map(p=>({x:p.x+rnd(-5,5),y:p.y+30,z:p.z+rnd(-5,5),sx:rnd(7,11),sy:rnd(6,9),sz:rnd(7,11),c:cols[Math.random()*cols.length|0]})))},
    palms=P=>{
     const pmG=window.ASSETS&&ASSETS.envParts('palm');
     if(pmG&&pmG.Bark&&pmG.Foliage){
      const PC=[0x1f7e32,0x2b943c,0x37a644,0x246e2b],A=P.map(p=>{const h=rnd(34,48);return{x:p.x,y:p.y,z:p.z,sx:h*.95,sy:h,sz:h*.95,r:rnd(0,TAU),c:PC[Math.random()*4|0]}});
      inst(pmG.Bark,mat(0x6e5236),A);inst(pmG.Foliage,matW,A);return;
     }
     const hA=P.map(p=>({x:p.x,y:p.y,z:p.z,h:rnd(30,44),ln:rnd(-.1,.1)}));
     inst(new THREE.CylinderGeometry(.9,1.9,1,6),mat(0x6e5236),hA.map(p=>({x:p.x,y:p.y+p.h*.5,z:p.z,sy:p.h,rz:p.ln})));
     const fg=new THREE.ConeGeometry(3.2,24,4);fg.rotateZ(-Math.PI/2);fg.scale(1,.18,1);fg.translate(11,0,0);
     const A=[],PC=[0x1f7e32,0x2b943c,0x37a644,0x246e2b];
     hA.forEach(p=>{const tx=p.x-Math.sin(p.ln)*p.h*.5,ty=p.y+p.h;for(let k=0;k<8;k++)A.push({x:tx,y:ty,z:p.z,r:k*TAU/8+rnd(-.2,.2),rz:-rnd(.18,.52),sx:rnd(.85,1.15),c:PC[k%4]});for(let k=0;k<4;k++)A.push({x:tx,y:ty+1.2,z:p.z,r:k*TAU/4+rnd(0,.6),rz:rnd(.1,.3),sx:.72,c:0x3eb44c})});
     inst(fg,matW,A)},
    hills=(n,a,b,hc,hmn,hmx)=>{const A=[];for(let k=0;k<n;k++){const p=rp(a,b,a*.8);if(p){const r=rnd(hmx*1.4,hmx*2.6);A.push({x:p.x,y:gy-10,z:p.z,sx:r,sy:rnd(hmn,hmx),sz:r,c:hc[Math.random()*hc.length|0]})}}inst(new THREE.SphereGeometry(1,12,8),matW,A)},
    outerRidge=(c1,c2,h1,h2)=>{let cx=0,cz=0,maxR=0;for(let i=0;i<N;i++){cx+=T.x[i];cz+=T.y[i]}cx/=N;cz/=N;for(let i=0;i<N;i++)maxR=Math.max(maxR,Math.hypot(T.x[i]-cx,T.y[i]-cz));
     const mtGeo=flat(mkMountainGeo()),mtMat=new THREE.MeshLambertMaterial({color:0xffffff,map:TX.mt}),A1=[],A2=[];
     for(let k=0;k<36;k++){const a=k/36*TAU+rnd(-.07,.07),w=rnd(420,760),r=maxR+w*.65+rnd(680,1300),h=rnd(h1[0],h1[1]),mx=cx+Math.cos(a)*r,mz=cz+Math.sin(a)*r;if(free(mx,mz,w*.7+bw+300))A1.push({x:mx,y:gy+h*.40,z:mz,sx:w,sy:h,sz:w*rnd(.8,1.2),r:rnd(0,TAU),c:c1[k%c1.length]})}
     for(let k=0;k<30;k++){const a=k/30*TAU+rnd(-.08,.08),w=rnd(520,880),r=maxR+w*.75+rnd(1850,2950),h=rnd(h2[0],h2[1]),mx=cx+Math.cos(a)*r,mz=cz+Math.sin(a)*r;if(free(mx,mz,w*.7+bw+400))A2.push({x:mx,y:gy+h*.40,z:mz,sx:w,sy:h,sz:w*rnd(.8,1.2),r:rnd(0,TAU),c:c2[k%c2.length]})}
     inst(mtGeo,mtMat,A1);inst(mtGeo,mtMat,A2)},
    bush=(n,a,b,cols)=>inst(new THREE.SphereGeometry(1,6,5),matW,many(n,a,b,8,p=>({x:p.x,y:p.y+2,z:p.z,sx:rnd(5,9),sy:rnd(3,6),sz:rnd(5,9),c:cols[Math.random()*cols.length|0]})));
   if(sc==='spa'){this.scene.fog.near=900;this.scene.fog.far=6500;outerRidge([0x24472e,0x2c5436,0x1d3b26],[0x4b635e,0x58726d,0x3f5753],[460,820],[720,1240]);const wallP=[];for(let i=0;i<N;i+=(hi?5:8))for(const s of[-1,1]){if(s===1&&(i<T.px+10||i>N-T.pe-10))continue;const p=T.at(i,s*(bw+26+rnd(0,22)));if(free(p.x,p.z,bw+8)){p.y=surf(i,s*(bw+26));wallP.push(p)}}pines([...wallP,...many(460,bw+36,bw+520,16,p=>p)],[0x143d22,0x1b4a2a,0x0f3320]);bush(240,bw+8,bw+200,[0x2c5a2a,0x3a6a2e,0x21501f])}
   if(sc==='imola'){outerRidge([0x3b6935,0x49783a,0x647d38],[0x68856d,0x76927c,0x5e7a64],[320,580],[520,880]);broad(many(220,bw+30,bw+560,18,p=>p),[0x2f7d32,0x3f8f3a,0x5a8a2a,0x8a8a2a]);bush(120,bw+8,bw+160,[0x3a7a30,0x4a8a3a])}
   if(sc==='monza'){outerRidge([0x356233,0x40703a,0x2d542d],[0x6a838c,0x7a939e,0x5e7782],[260,460],[540,940]);const wallO=[];for(let i=0;i<N;i+=(hi?6:9))for(const s of[-1,1]){if(s===1&&(i<T.px+10||i>N-T.pe-10))continue;const p=T.at(i,s*(bw+30+rnd(0,26)));if(free(p.x,p.z,bw+10)){p.y=surf(i,s*(bw+30));wallO.push(p)}}broad([...wallO,...many(380,bw+40,bw+780,20,p=>p)],[0x26642a,0x34742c,0x1f5226,0x4e7e28]);bush(140,bw+8,bw+160,[0x2c5a2a,0x3a6a2e])}
   if(sc==='sepang'){palms(many(150,bw+16,bw+420,14,p=>p));
    {const P=[],st2=hi?6:10;for(let i=-40;i<N;i+=st2)for(const s of[1,-1]){const o=s*(bw+190+rnd(-8,8)),ii=nz(i),p=T.at(ii,o);if(free(p.x,p.z,bw+8)){p.y=surf(ii,o);P.push(p)}}palms(P)}
    broad(many(55,bw+55,bw+560,20,p=>p),[0x2a6d33,0x357d3b,0x225a2b,0x3f843a]);
    bush(200,bw+8,bw+160,[0xd62858,0xf27036,0x2b7e38,0xe8bc34,0x246b30]);
    outerRidge([0x3b684b,0x457355,0x325c42],[0x5f827c,0x6d908b,0x557772],[75,130],[95,165]);
    const bf=[],bp=[],BC=[0xe0245e,0xffd23f,0x1fb5a6,0xff7a3d,0xffffff];for(let i=0;i<150;i+=3)for(const s of[1,-1]){const o=s*(bw+16),p=T.at(i,o);if(!free(p.x,p.z,bw+4))continue;const y=surf(i,o);bf.push({x:p.x,y:y+22,z:p.z,r:-T.h[i],sx:.4,sy:4,sz:5,c:BC[(i/3|0)%5]});if(i%6===0)bp.push({x:p.x,y:y+12,z:p.z})}
    inst(B1,matW,bf);inst(new THREE.CylinderGeometry(.5,.5,24,5),mat(0x666666),bp)}
   if(sc==='silver'){outerRidge([0x3b6338,0x456e40,0x335832],[0x6e857a,0x7c9288,0x627970],[140,260],[240,420]);const hg=[],hr=[],ht=[];for(let k=0;k<6;k++){const p=rp(420,900,240);if(p){const r=rnd(0,TAU),sx=rnd(200,290),sz=rnd(78,108);hg.push({x:p.x,y:p.y+18,z:p.z,sx,sy:36,sz,r,c:0xd4dae2});hr.push({x:p.x,y:p.y+36,z:p.z,sx:sz*.52,sy:sx,sz:22,rx:0,r:r,rz:Math.PI/2,c:0x2a323e});ht.push({x:p.x,y:p.y+35,z:p.z,sx:sx+3,sy:3,sz:sz+3,r,c:0xe10600})}}inst(B1,new THREE.MeshLambertMaterial({color:0xffffff,map:TX.b}),hg);inst(new THREE.CylinderGeometry(1,1,1,12,1,false,0,Math.PI),matW,hr);inst(B1,matW,ht);
    for(const s of[1,-1]){L(T.strip(i=>s*Math.min(hw+8,bwS(i,s)-2),-.10,i=>s*Math.min(92,bwS(i,s)-2),-.10,0x5b5f69,0,N),lam,0);L(T.strip(i=>s*Math.min(90.5,bwS(i,s)-3.5),-.08,i=>s*Math.min(92,bwS(i,s)-2),-.08,0xffffff,0,N),lam,0)}}
   if(sc==='bahrain'){outerRidge([0x8f744c,0x7e6440,0x9a7e54],[0x4c3f34,0x3f342d,0x56483b],[180,340],[300,520]);palms(many(40,bw+20,bw+240,14,p=>p))}
   if(sc==='jeddah')palms(many(50,bw+30,bw+300,14,p=>p));
   if(sc==='monaco'){outerRidge([0x7c7b72,0x8b867a,0x6d6e68],[0x8a959c,0x98a2aa,0x7e8a92],[380,680],[620,1040]);const bt=[],ms=[],sl=[],pr=[];for(let k=0;k<(hi?60:30);k++){const p=rp(760,1900,700);if(!p)continue;const r=rnd(0,TAU),l=rnd(28,60);bt.push({x:p.x,y:gy+2,z:p.z,sx:l,sy:5,sz:l*.26,r,c:[0xffffff,0xf2f2f2,0x1d2a4a,0xfaf0dc][Math.random()*4|0]});ms.push({x:p.x,y:gy+22,z:p.z});if(k%3===0)sl.push({x:p.x,y:gy+30,z:p.z,r,c:0xffffff})}
    for(let k=0;k<5;k++){const p=rp(900,1600,760);if(p)pr.push({x:p.x,y:gy+3,z:p.z,sx:300,sy:6,sz:18,r:rnd(0,TAU),c:0xb8b2a4})}
    inst(B1,matW,bt);inst(B1,matW,pr);inst(new THREE.CylinderGeometry(.5,.5,40,5),mat(0xdddddd),ms);inst(new THREE.BoxGeometry(.5,34,15),matW,sl)}
  }
  const emitStand=(list,nm)=>{
   if(!list.length)return;
   const sg=window.ASSETS&&ASSETS.envParts(nm);if(!sg)return;
   if(sg.StandConcrete)inst(sg.StandConcrete,sm(0x9ca2ac,.85,.05),list);
   if(sg.StandSeats)inst(sg.StandSeats,matW,list);
   if(sg.StandGlass)inst(sg.StandGlass,sm(0x122a42,.12,.86,.85),list);
   if(sg.StandSteel)inst(sg.StandSteel,sm(0x28303e,.34,.74),list);
   if(sg.StandRoof)inst(sg.StandRoof,sm(0xf2f5f9,.34,.16),list);
  };
  emitStand(standBays,'grandstand');emitStand(standSepangBays,'grandstand_sepang');
  {/* ---- wide 2-lane pit complex: wall, wide fast travel lane, separated working bay, gantries, garages & crews ---- */
   const pe=T.pe,px=T.px,pu=u=>(u+N)%N,pwo=T.pitWallOut,dep=clamp(Math.max(bw,164+S)-(pwo+4),24,34),cy=ps*(pwo+dep/2),pa=(b,o,d)=>{const p=T.at(b,o);return{x:p.x+T.tx[b]*d,y:p.y,z:p.z+T.ty[b]*d}},gw=[],gr=[],gg=[],cB=[],cH=[],ty=[],ct=[],mo=[],mp=[],i0=pu(-pe+22),cnt=pe+px-44;
   L(T.strip(ps*(54+S),0,ps*(54+S),4.2,isSG?0x0b1c40:0xbfc3cb,i0,cnt),lam,0);L(T.strip(ps*(54+S),4.2,ps*(58+S),4.2,0x8d9199,i0,cnt),lam,0);L(T.strip(ps*(54.3+S),3.6,ps*(54.3+S),4.3,i=>sa(i)?(isSG?0xf0c454:0xd4141c):0xffffff,i0,cnt),mK,0);
   // Proper pit entry & exit guide lines + green/white chevron merge apron + PIT IN bollard
   L(T.strip(i=>ps*T.pitApron(i)[0],.16,i=>ps*(T.pitApron(i)[0]+1.6),.16,0xffffff,N-pe,pe+px),lam,0);L(T.strip(i=>ps*(T.pitApron(i)[1]-1.6),.16,i=>ps*T.pitApron(i)[1],.16,0xffffff,N-pe,pe+px),lam,0);
   L(T.strip(ps*(hw-1.5),.15,i=>ps*T.pitApron(i)[0],.15,i=>((i>>1)&1)?0x2a7d44:0xf4f4f4,N-pe+6,16),lam,0);
   L(T.strip(ps*(hw-1.5),.15,i=>ps*T.pitApron(i)[0],.15,0xf4f4f4,pu(px-22),18),lam,0);
   L(T.strip(ps*(57+S),.18,ps*pwo,.18,0xffd400,pu(-pe+24),1),lam,0);L(T.strip(ps*(57+S),.18,ps*pwo,.18,0x38e07b,pu(px-24),1),lam,0);
   {const pb=pu(-pe+21),pp=T.at(pb,ps*(55+S)),bol=new THREE.Mesh(new THREE.CylinderGeometry(1.4,1.8,6.5,10),mat(0xff6a00));bol.position.set(pp.x,pp.y+3.25,pp.z);R.add(bol);
    const pSign=new THREE.Mesh(new THREE.PlaneGeometry(14,7),new THREE.MeshBasicMaterial({map:tex2(160,80,2,(x,w,h)=>{x.fillStyle='#0a2a6a';x.fillRect(0,0,w,h);x.strokeStyle='#fff';x.lineWidth=4;x.strokeRect(3,3,w-6,h-6);x.fillStyle='#fff';x.font='900 32px Arial';x.textAlign='center';x.textBaseline='middle';x.fillText(ps<0?'‹ PIT IN':'PIT IN ›',w/2,h/2)}),side:THREE.DoubleSide}));
    pSign.position.set(pp.x,pp.y+10,pp.z);pSign.rotation.y=-T.h[pb]-Math.PI/2;R.add(pSign)}
   // Visual Active FIA Pit Entry Gate (red/closed at race start, lifts & turns green when pit lane opens on Lap 1+)
   {const gi=pu(-pe+12),gp0=T.at(gi,0),gOff=T.pitOff(gi)||ps*(60+S),gw2=28,gg2=new THREE.Group();gg2.position.set(gp0.x,gp0.y,gp0.z);gg2.rotation.y=-T.h[gi];
    const post=new THREE.Mesh(new THREE.CylinderGeometry(1.1,1.4,12,8),mat(0x282d36));post.position.set(0,6,gOff+ps*gw2*.5);gg2.add(post);
    const armPivot=new THREE.Group();armPivot.position.set(0,5.2,gOff+ps*gw2*.5);
    const armMat=new THREE.MeshBasicMaterial({color:0xff2a2a});
    const arm=new THREE.Mesh(new THREE.BoxGeometry(1.4,1.5,gw2),armMat);arm.position.set(0,0,-ps*gw2*.5);armPivot.add(arm);
    const stripe=new THREE.Mesh(new THREE.BoxGeometry(1.55,1.6,gw2*.45),new THREE.MeshBasicMaterial({color:0xffffff}));stripe.position.set(0,0,-ps*gw2*.5);armPivot.add(stripe);
    gg2.add(armPivot);
    const lampMat=new THREE.MeshBasicMaterial({color:0xff2a2a});
    const lamp=new THREE.Mesh(new THREE.SphereGeometry(2.0,10,8),lampMat);lamp.position.set(0,13,gOff+ps*gw2*.5);gg2.add(lamp);
    R.add(gg2);this.pitGate={armPivot,armMat,lampMat,k:0,ps}}
   const lt=tex2(128,128,2,(x,w,h)=>{x.clearRect(0,0,w,h);x.lineWidth=14;x.strokeStyle='#e31b23';x.beginPath();x.arc(64,64,54,0,TAU);x.stroke();x.fillStyle='#fff';x.font='bold 56px Arial';x.textAlign='center';x.fillText('80',64,84)}),lm=new THREE.MeshBasicMaterial({map:lt,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2});
   for(const u of[-pe+32,-6]){const b=pu(u),p=T.at(b,ps*T.pitFastOff),m=new THREE.Mesh(new THREE.PlaneGeometry(21,21),lm);m.rotation.order='YXZ';m.rotation.x=-Math.PI/2;m.rotation.y=-T.h[b]-Math.PI/2;m.position.set(p.x,p.y+.22,p.z);R.add(m)}
   const gt2=tex2(256,64,2,(x,w,h)=>{x.fillStyle='#05080f';x.fillRect(0,0,w,h);x.fillStyle='#ff3b30';x.font='bold 30px Arial';x.textAlign='center';x.fillText('PIT LANE  80',w/2,30);x.fillStyle='#39ff88';x.font='bold 22px Arial';x.textAlign='center';x.fillText('SPEED LIMIT',w/2,56)}),gm=new THREE.MeshBasicMaterial({map:gt2});
   for(const u of[-pe+36,28]){const b=pu(u),g=new THREE.Group(),p=T.at(b,0),gMid=(53+S+pwo+5)*.5,gSpan=(pwo+5)-(53+S);g.position.set(p.x,p.y,p.z);g.rotation.y=-T.h[b];
    const bm=new THREE.Mesh(new THREE.BoxGeometry(3,3,gSpan+2),mat(0x2b2e36));bm.position.set(0,31,ps*gMid);g.add(bm);
    for(const o of[53+S,pwo+5]){const pl=new THREE.Mesh(new THREE.BoxGeometry(3,31,3),mat(0x3a3d46));pl.position.set(0,15.5,ps*o);g.add(pl)}
    const s1=new THREE.Mesh(new THREE.PlaneGeometry(30,8),gm);s1.position.set(-1.8,31,ps*(T.pitFastOff+6));s1.rotation.y=-Math.PI/2;g.add(s1);const s2=new THREE.Mesh(new THREE.PlaneGeometry(30,8),gm);s2.position.set(1.8,31,ps*(T.pitFastOff+6));s2.rotation.y=Math.PI/2;g.add(s2);
    const lb=new THREE.Mesh(new THREE.BoxGeometry(.8,.8,gSpan-2),new THREE.MeshBasicMaterial({color:0xfff2c0}));lb.position.set(0,29.2,ps*gMid);g.add(lb);R.add(g)}
   const mon=tex2(128,72,2,(x,w,h)=>{x.fillStyle='#07101e';x.fillRect(0,0,w,h);for(let r=0;r<6;r++){x.fillStyle=r%2?'#39a0ff':'#9ad0ff';x.fillRect(6,8+r*11,22,6);x.fillStyle='#39ff88';x.fillRect(36,8+r*11,60+(r*13)%30,6)}}),mm2=new THREE.MeshBasicMaterial({map:mon});
   const sgDeck=[],pgA=[],crB=[];
   for(let t=0;t<TEAMS.length;t++){const b=pu(pitBox(t)),c=TEAMS[t].c,g=T.at(b,cy),r=-T.h[b];
    gw.push({x:g.x,y:g.y+7,z:g.z,sx:66,sy:14,sz:dep,r,c:0x2b2f38});gr.push({x:g.x,y:g.y+14.7,z:g.z,sx:70,sy:1.4,sz:dep+4,r,c:0x434956});
    if(isSG){sgDeck.push({x:g.x,y:g.y+23,z:g.z,sx:68,sy:15,sz:dep+2,r,c:0xeef3fb});gr.push({x:g.x,y:g.y+31.2,z:g.z,sx:72,sy:1.8,sz:dep+8,r,c:0xc8d2e2})}
    const f1=T.at(b,ps*(pwo+.3));gg.push({x:f1.x,y:f1.y+5.2,z:f1.z,sx:58,sy:8,sz:.5,r,c:0xfff1cf});
    // Blender overhead swinging pit-stop boom gantry positioned over each team's Working Bay pit box
    pgA.push({x:f1.x,y:f1.y,z:f1.z,r:r+(ps>0?Math.PI:0),c:TEAMS[t].d});
    const lum=((c>>16&255)*.3+(c>>8&255)*.6+(c&255)*.1)>150,sg2=new THREE.Mesh(new THREE.PlaneGeometry(58,5.4),new THREE.MeshBasicMaterial({map:tex2(256,24,2,(x,w,h)=>{x.fillStyle=hex(c);x.fillRect(0,0,w,h);x.fillStyle=lum?'#111':'#fff';x.font='bold 20px Arial';x.textAlign='center';x.fillText(TEAMS[t].n.toUpperCase()+'  #'+(t+1),w/2,19)}),side:THREE.DoubleSide})),sp=T.at(b,ps*(pwo+.8));sg2.position.set(sp.x,sp.y+12,sp.z);sg2.rotation.y=-T.h[b]+(ps>0?Math.PI:0);R.add(sg2);
    // Dedicated Team Pit Box painted strictly inside Working Bay directly in front of each team garage!
    const bi=pu(pitBox(t)-1),bIn=T.pitBoxOff-7,bOut=T.pitBoxOff+7;
    L(T.strip(ps*bIn,.16,ps*bOut,.16,c,bi,3),lam,0);L(T.strip(ps*bIn,.17,ps*(bIn+1),.17,0xffffff,bi,3),lam,0);L(T.strip(ps*(bOut-1),.17,ps*bOut,.17,0xffffff,bi,3),lam,0);L(T.strip(ps*bIn,.17,ps*bOut,.17,0xffffff,pu(pitBox(t)-1),1),lam,0);L(T.strip(ps*bIn,.17,ps*bOut,.17,0xffffff,pu(pitBox(t)+1),1),lam,0);
    // Entry guide line connecting fast/working divider into team service box
    L(T.strip(ps*(T.pitLaneSep+1.5),.165,ps*bIn,.165,c,pu(pitBox(t)-2),1),lam,0);
    [-24,-15,-6,3,12,21].forEach((d,k)=>{const q=pa(b,ps*(pwo-3.5),d);cB.push({x:q.x,y:q.y+3.2,z:q.z,c:k%3?c:0xffffff});cH.push({x:q.x,y:q.y+7.2,z:q.z,c:0xf2f2f2});crB.push({x:q.x,y:q.y,z:q.z,sx:4.8,sy:4.8,sz:4.8,r:r+(ps>0?0:Math.PI),c:k%3?c:0xf2f4f8})});
    for(const d of[-31,31]){const q=pa(b,ps*(pwo-3.5),d);for(let y=0;y<3;y++)ty.push({x:q.x,y:q.y+1.2+y*2.4,z:q.z,c:0x141416});ty.push({x:q.x,y:q.y+7.5,z:q.z,sx:.9,sy:.3,sz:.9,c:[0xff2a2a,0xffd400,0xf2f2f2][t%3]})}
    [-10,10].forEach(d=>{const q=pa(b,ps*(pwo-2.2),d);ct.push({x:q.x,y:q.y+2.4,z:q.z,sx:6,sy:4.8,sz:3.4,r,c:0x9aa0aa})});
    const w2=T.at(b,ps*(55.2+S));mo.push({x:w2.x,y:w2.y+8.5,z:w2.z,sx:12,sy:6.5,sz:.8,r,c:0xffffff});mp.push({x:w2.x,y:w2.y+3.5,z:w2.z})}
   inst(B1,matW,gw);inst(B1,matW,gr);if(sgDeck.length)inst(B1,new THREE.MeshBasicMaterial({color:0xffffff,map:TX.b}),sgDeck);inst(B1,new THREE.MeshBasicMaterial({color:0xffffff}),gg);
   const gtG=window.ASSETS&&ASSETS.envParts('gantry'),crG=window.ASSETS&&ASSETS.envParts('crew');
   if(gtG&&gtG.GantrySteel){
    inst(gtG.GantrySteel,sm(0x1f242e,.34,.78),pgA);
    if(gtG.GantryAccent)inst(gtG.GantryAccent,matW,pgA);
    if(gtG.GantryLamp)inst(gtG.GantryLamp,new THREE.MeshBasicMaterial({color:0x39ff88}),pgA);
   }
   if(crG&&crG.CrewSuit){
    inst(crG.CrewSuit,matW,crB);
    if(crG.CrewHelmet)inst(crG.CrewHelmet,sm(0xf2f4f8,.18,.25,.85),crB);
    if(crG.CrewDark)inst(crG.CrewDark,sm(0x12151c,.4,.25),crB);
   }else{inst(new THREE.CylinderGeometry(1.1,1.3,6.4,8),matW,cB);inst(new THREE.SphereGeometry(1.25,8,6),matW,cH)}
   inst(new THREE.CylinderGeometry(3.6,3.6,2.4,10),matW,ty);inst(B1,matW,ct);inst(B1,mm2,mo);inst(new THREE.CylinderGeometry(.5,.5,7,5),mat(0x444444),mp)}

 }
 spawnBG(){this.clearCars();const T=this.T;this.state='menu';this.cars=[];this._mcCar=null;this._mcCar2=null;this._mcRecent=[];
  // Shuffled multi-team grid packed into close wheel-to-wheel groups so menu highlight camera captures constant live overtakes
  const order=TEAMS.map((_,i)=>i).sort(()=>Math.random()-.5);
  for(let k=0;k<10;k++){const ti=order[k%order.length],dv=Math.random()<.5?0:1,c=new Car(ti,'SMH'[k%3],false,.935+Math.random()*.055,rnd(-16,16),dv);
   const grp=k<5?0:Math.floor(T.N*.48),i=(grp+k*11+14)%T.N,p=T.at(i,c.line);
   Object.assign(c,{x:p.x,y:p.z,a:T.h[i],px:p.x,py:p.z,pa:T.h[i],pey:p.y,idx:i,pidx:i,ey:p.y,_prevD:c.line,vx:Math.cos(T.h[i])*220,vy:Math.sin(T.h[i])*220});this.addCar(c)}
  this.mt=0}
 clearCars(){for(const c of this.cars)this.scene.remove(c.o.g);this.cars=[];if(this.crews){this.crews.forEach(r=>this.scene.remove(r.g));this.crews.clear()}}
 carName(c){if(c.isP&&this.career&&this.career.activeRace&&this.career.activeRace.customPlayer)return this.career.data.name||'ALEX';if(c.pname)return c.pname;const d=(DR[c.team]||[])[c.drv||0];return d?d[0]:TEAMS[c.team].n}
 shortName(c){if(c.isP&&this.career&&this.career.activeRace&&this.career.activeRace.customPlayer)return(this.career.data.name||'ALEX').toUpperCase().slice(0,11);if(c.pname)return c.pname.toUpperCase().slice(0,11);const d=(DR[c.team]||[])[c.drv||0];if(!d)return TEAMS[c.team].a;const parts=d[0].replace(/\sJr\.$/,'').split(' ');return parts[parts.length-1].toUpperCase().slice(0,11)}
 driverCode(c){if(c.isP&&this.career&&this.career.activeRace&&this.career.activeRace.customPlayer){const s=(this.career.data.name||'ALEX').replace(/[^a-zA-Z0-9]/g,'').toUpperCase();return(s.slice(0,3)||TEAMS[c.team].a).padEnd(3,'X')}if(c.pname){const s=c.pname.replace(/[^a-zA-Z0-9]/g,'').toUpperCase();return(s.slice(0,3)||TEAMS[c.team].a).padEnd(3,'X')}const d=(DR[c.team]||[])[c.drv||0];if(d&&d[3])return d[3];return this.shortName(c).slice(0,3)}
 addCar(c){if(!c.isP){const lbl=mkLabel(this.shortName(c),hex(TEAMS[c.team].c));c.o.g.add(lbl);c.o.lbl=lbl}this.scene.add(c.o.g);this.cars.push(c)}
 pitGateClosed(c){if(this.state!=='race'&&this.state!=='lights')return false;if(this.isPrac||(this.ser&&this.ser.sess==='quali'))return false;const T=this.T;if(!T||!c)return false;return c.lap<0||(c.lap===0&&c.prog<T.L*.45)}

 /* ---------- race flow ---------- */
 skid(ax,az,bx,bz,y){const dx=bx-ax,dz=bz-az,l=Math.hypot(dx,dz)||1,nx=-dz/l*.7,nz=dx/l*.7;this.skP.set([ax+nx,y+.25,az+nz,ax-nx,y+.25,az-nz,bx-nx,y+.25,bz-nz,bx+nx,y+.25,bz+nz],(this.skI++%1400)*12);this.skD=true}
 spawnDebris(x,y,z,vx,vy,vz,kind,col){
  const list=this._debris||(this._debris=[]);
  while(list.length>=24){const old=list.shift();this.scene.remove(old.m)}
  const geo=kind==='wheel'?(this._dWheelGeo||(this._dWheelGeo=new THREE.CylinderGeometry(2.8,2.8,2.1,12))):kind==='wing'?(this._dWingGeo||(this._dWingGeo=new THREE.BoxGeometry(3.2,.45,2.4))):(this._dShardGeo||(this._dShardGeo=new THREE.BoxGeometry(1.4,.35,1.2)));
  const mat=new THREE.MeshLambertMaterial({color:col||(kind==='wheel'?0x16181e:0x222630)});
  const m=new THREE.Mesh(geo,mat);if(kind==='wheel')m.rotation.x=Math.PI/2;
  m.position.set(x,y,z);this.scene.add(m);
  list.push({m,vx,vy,vz,rx:rnd(-8,8),ry:rnd(-8,8),rz:rnd(-8,8),r:kind==='wheel'?2.6:.5,ttl:6.0});
 }
 stepDebris(dt){
  const list=this._debris;if(!list||!list.length)return;
  const ey=this.T?this.T.gy:0;
  for(let k=list.length-1;k>=0;k--){
   const d=list[k];d.ttl-=dt;
   if(d.ttl<=0){this.scene.remove(d.m);d.m.material.dispose();list.splice(k,1);continue}
   d.vy-=95*dt;d.m.position.x+=d.vx*dt;d.m.position.y+=d.vy*dt;d.m.position.z+=d.vz*dt;
   d.m.rotation.x+=d.rx*dt;d.m.rotation.y+=d.ry*dt;d.m.rotation.z+=d.rz*dt;
   const ground=ey+d.r;
   if(d.m.position.y<ground){d.m.position.y=ground;d.vy=Math.abs(d.vy)*.42;d.vx*=.72;d.vz*=.72;d.rx*=.7;d.rz*=.7}
  }
 }
 repairCar(c){
  if(!c)return;
  c.dmg=0;c._fwOff=false;c._rwOff=false;c.spinRate=0;c.spinT=0;
  c.dmgParts={fw:0,rw:0,fl:0,fr:0,rl:0,rr:0,sideL:0,sideR:0,engine:0,floor:0};
  c.wheelsLost=[false,false,false,false];
  c.tyreTemp=[76,76,76,76];c.brakeTemp=[280,280,280,280];c.engineTemp=94;
  const o=c.o;
  if(o){
   if(o.fw){o.fw.visible=true;o.fw.rotation.set(0,0,0);o.fw.scale.set(1,1,1);o.fw.position.y=0}
   if(o.rw){o.rw.visible=true;o.rw.rotation.set(0,0,0);o.rw.scale.set(1,1,1)}
   if(o.nose){o.nose.scale.set(1,1,1);o.nose.rotation.set(0,0,0)}
   if(o.sidepodL){o.sidepodL.scale.set(1,1,1);o.sidepodL.rotation.set(0,0,0)}
   if(o.sidepodR){o.sidepodR.scale.set(1,1,1);o.sidepodR.rotation.set(0,0,0)}
   if(o.wheels)for(const w of o.wheels)if(w)w.visible=true;
  }
  this.flash(c);
 }
 hit(c,h,nx,ny){
  if(!c||c.dnf)return;
  const dm=(this.sel&&this.sel.dmg)||'reduced';
  const rawH=h;
  const floorY=c.ey+.15,SC=[0xfff6d6,0xffd040,0xff7a1a,0xff3808];
  // FIA Flag / VSC / SC trigger helper (respects Settings -> Safety Car & FIA Flags: Auto = Realistic or 15+ laps, On = Always, Off = Never)
  const checkFIA=(lostCnt)=>{
   if(this.state!=='race'||!this.fiaEnabled()||this.doneT>=0)return;
   if(c.dnf||lostCnt>=1||c._fwOff||c._rwOff||rawH>=.30)this.triggerFIAIncident(c,3);
   else if(rawH>=.14)this.triggerFIAIncident(c,2);
   else if(rawH>=.06)this.triggerFIAIncident(c,1);
  };
  if(dm==='off'){for(let i=0;i<6;i++)this.sparks.emit(c.x,c.ey+3,c.y,rnd(-90,90),rnd(15,85),rnd(-90,90),.45,SC[i%4],.85,floorY);checkFIA(0);return}
  // Keep Player damage forgiving in Reduced mode, while letting AI take visible realistic structural damage on impacts!
  if(dm==='reduced')h*=c.isP?.42:.82;
  else if(dm==='realistic'&&!c.isP)h*=1.18;
  if(c.isP)this.yel=Math.max(this.yel||0,6);
  const dp=c.dmgParts||(c.dmgParts={fw:0,rw:0,fl:0,fr:0,rl:0,rr:0,sideL:0,sideR:0,engine:0,floor:0});
  const wl=c.wheelsLost||(c.wheelsLost=[false,false,false,false]);
  const fx=Math.cos(c.a),fy=Math.sin(c.a),rx=-fy,ry=fx;
  const ix=nx!=null?-nx:fx,iy=ny!=null?-ny:fy;
  const fDot=ix*fx+iy*fy,sDot=ix*rx+iy*ry;
  const sc=clamp(h*1.15,.03,.85);
  if(fDot>.15){dp.fw=Math.min(1,dp.fw+sc*1.15);const wi=sDot>=0?'fr':'fl';dp[wi]=Math.min(1,dp[wi]+sc*.95)}
  else if(fDot<-.15){dp.rw=Math.min(1,dp.rw+sc*1.1);dp.engine=Math.min(1,dp.engine+sc*.75);const wi=sDot>=0?'rr':'rl';dp[wi]=Math.min(1,dp[wi]+sc*.9)}
  else{const sKey=sDot>=0?'sideR':'sideL',wf=sDot>=0?'fr':'fl',wr=sDot>=0?'rr':'rl';dp[sKey]=Math.min(1,dp[sKey]+sc);dp.floor=Math.min(1,dp.floor+sc*.65);dp[wf]=Math.min(1,dp[wf]+sc*.6);dp[wr]=Math.min(1,dp[wr]+sc*.6)}
  if(h>.18)dp.floor=Math.min(1,dp.floor+sc*.35);
  const hMax=Math.max(dp.fw,dp.rw,dp.fl,dp.fr,dp.rl,dp.rr,dp.sideL,dp.sideR,dp.engine);
  c.dmg=clamp(Math.max(c.dmg+h*.55,dp.fw*.55+dp.rw*.2+dp.engine*.3+dp.floor*.15,hMax*.85),0,1);
  if(h>=(dm==='realistic'?.14:.26)&&!c.inPit){const sDir=Math.abs(sDot)>.15?Math.sign(sDot):(Math.random()<.5?1:-1);c.spinRate+=sDir*clamp(h*(dm==='realistic'?5.2:3.1),.6,4.2)*(fDot<0?1.25:.85);c.spinT=Math.max(c.spinT||0,clamp(.35+h*1.2,.35,1.2))}
  const teamCol=(TEAMS[c.team]&&TEAMS[c.team].c)||0x222630;
  if(dp.fw>=.55&&!c._fwOff){c._fwOff=true;const wp=c._worldPt(18,1.5,0);this.spawnDebris(wp.x,wp.y,wp.z,c.vx*.4+rnd(-40,40),rnd(25,55),c.vy*.4+rnd(-40,40),'wing',teamCol);if(c.isP)this.msg('FRONT WING BROKEN! BOX FOR REPAIRS','warn');else if(this.P&&Math.hypot(c.x-this.P.x,c.y-this.P.y)<450)this.msg(this.shortName(c)+' FRONT WING BROKEN!','warn')}
  if(dp.rw>=.58&&!c._rwOff){c._rwOff=true;const wp=c._worldPt(-17,3.5,0);this.spawnDebris(wp.x,wp.y,wp.z,c.vx*.35+rnd(-35,35),rnd(28,60),c.vy*.35+rnd(-35,35),'wing',teamCol);if(c.isP)this.msg('REAR WING BROKEN! LOW DOWNFORCE','warn');else if(this.P&&Math.hypot(c.x-this.P.x,c.y-this.P.y)<450)this.msg(this.shortName(c)+' REAR WING BROKEN!','warn')}
  const wKeys=['fl','fr','rl','rr'],wThr=(dm==='realistic'?.62:.78);
  if(dm==='realistic'||!c.isP){
   for(let q=0;q<4;q++){if(dp[wKeys[q]]>=wThr&&!wl[q]){wl[q]=true;this.yel=8;const [lx,lz]=c._wheelXZ(q),wp=c._worldPt(lx,2.5,lz);this.spawnDebris(wp.x,wp.y,wp.z,c.vx*.5+rnd(-55,55),rnd(35,75),c.vy*.5+rnd(-55,55),'wheel',0x16181e);if(c.isP)this.msg('WHEEL DETACHED — BOX IMMEDIATELY!','warn');else if(this.P&&Math.hypot(c.x-this.P.x,c.y-this.P.y)<480)this.msg(this.shortName(c)+' LOST A WHEEL!','warn')}}
  }
  const lostCnt=(wl[0]?1:0)+(wl[1]?1:0)+(wl[2]?1:0)+(wl[3]?1:0);
  if((dm==='realistic'||(!c.isP&&lostCnt>=2))&&(lostCnt>=2||dp.engine>=.92)&&!c.dnf){c.dnf=true;c.towT=13+Math.random()*4;c.vx=c.vy=c.spd=0;if(c.isP){this.msg('DNF: SEVERE CRASH DAMAGE — RETIRED','warn');this.doneT=1.2}else if(this.P&&Math.hypot(c.x-this.P.x,c.y-this.P.y)<520)this.msg(this.shortName(c)+' RETIRED (CRASH)','warn')}
  checkFIA(lostCnt);
  for(let i=0;i<14;i++)this.sparks.emit(c.x,c.ey+3,c.y,rnd(-120,120),rnd(20,120),rnd(-120,120),.6,SC[i%4],rnd(.9,1.3),floorY);if(h>.08&&this.smoke)for(let i=0;i<6;i++)this.smoke.emit(c.x+rnd(-5,5),c.ey+2.6,c.y+rnd(-5,5),rnd(-35,35),rnd(15,45),rnd(-35,35),rnd(.6,1.0),0x2c3038,rnd(.9,1.4));if(h>.22&&this.fire)for(let i=0;i<8;i++)this.fire.emit(c.x+rnd(-4,4),c.ey+2.8,c.y+rnd(-4,4),rnd(-45,45),rnd(25,65),rnd(-45,45),rnd(.22,.42),i<3?0xffe066:0xff5510,rnd(1.0,1.4));if(c.isP&&c.dmg>.2&&!wl.some(Boolean))this.msg('DAMAGE '+Math.round(c.dmg*100)+'% · '+(dp.fw>.4?'FRONT WING':dp.rw>.4?'REAR WING':dp.engine>.4?'ENGINE':'CHASSIS'))
 }
 /* ---- FIA Race Control: Flags (Green/Yellow/VSC/SC/Blue/White/BW/Black), 3D AMG Safety Car & Realism Toggle ---- */
 fiaEnabled(){
  if(this.isPrac||!this.cars||this.cars.length<=1)return false;
  const m=(this.sel&&this.sel.scMode)||'auto',dm=(this.sel&&this.sel.dmg)||'reduced';
  if(m==='off')return false;
  if(m==='on')return true;
  // Auto: active in Realistic mode OR long races (>=15 laps) when damage != off; disabled for casual 3-5 lap Reduced/Off races
  return dm==='realistic'||(dm!=='off'&&this.laps>=15);
 }
 resetFIA(){
  this.removeSafetyCar();
  this.fia={mode:'green',sec:-1,t:0,minT:0,adv:null,advT:0,advTit:'',advSub:'',redStage:0,redT:0,scWarn:0,vscWarn:0,dsq:false,greenFlash:0,incList:[],nextAiInc:28+Math.random()*35,warnCd:0,scWantBox:false,scPitPopOpen:false,scPitLap:-99,restartCd:0,restartBeep:0};
  const el=$('fiaFlag');if(el){el.className='glass';el.dataset.k=''}
  if($('scAutoPill'))$('scAutoPill').classList.remove('on');
  if($('scPitPop'))$('scPitPop').classList.remove('on');
  if($('scCd'))$('scCd').classList.remove('on');
 }
 scPitDecision(wantBox){
  if(!this.fia)return;
  const P=this.P;
  this.fia.scWantBox=!!wantBox;
  this.fia.scPitPopOpen=false;
  this.fia.scPitLap=P?P.lap:0;
  if($('scPitPop'))$('scPitPop').classList.remove('on');
  this.msg(wantBox?'COPY: BOXING THIS LAP UNDER SAFETY CAR!':'COPY: STAYING OUT IN SAFETY CAR TRAIN','pit');
  this.syncFIAHud();
 }
 removeSafetyCar(){
  if(this.sc&&this.sc.o&&this.sc.o.g&&this.scene)this.scene.remove(this.sc.o.g);
  this.sc=null;
 }
 parkSafetyCar(){
  // Park 3D Mercedes-AMG GT R Safety Car visibly at Pit Exit on standby during race
  const T=this.T;if(!T||!this.scene||this.isPrac)return;
  this.removeSafetyCar();
  const si=((T.px-8)%T.N+T.N)%T.N,dOff=(T.ps||1)*(T.pitFastOff||72),p=T.at(si,dOff);
  const o=(window.ASSETS&&window.ASSETS.buildSafetyCar)?window.ASSETS.buildSafetyCar():null;
  if(o&&o.g){
   if(typeof mkLabel==='function'){const lbl=mkLabel('SAFETY CAR','#ff9f0a');o.g.add(lbl);o.lbl=lbl}
   o.g.position.set(p.x,p.y,p.z);o.g.rotation.y=-T.h[si];this.scene.add(o.g);
   if(o.amberL)o.amberL.color.setHex(0x3a2600);if(o.amberR)o.amberR.color.setHex(0x3a2600);if(o.green)o.green.color.setHex(0x102818);
  }
  this.sc={active:false,standby:true,inLap:false,idx:si,sub:0,x:p.x,y:p.z,a:T.h[si],ey:p.y,spd:0,d:dOff,o,flashT:0,ws:0,lap:0,prog:0};
 }
 deploySafetyCar(leader){
  const T=this.T,N=T.N;if(!T)return;
  // Spawn visibly right in front of the Race Leader pack (+10 segments ~180u ahead) so entire car pack bunches right behind it!
  const baseIdx=leader?leader.idx:0;
  const si=(baseIdx+10)%N,p=T.at(si,0);
  let o=this.sc&&this.sc.o;
  if(!o){
   o=(window.ASSETS&&window.ASSETS.buildSafetyCar)?window.ASSETS.buildSafetyCar():null;
   if(o&&o.g&&this.scene){
    if(typeof mkLabel==='function'){const lbl=mkLabel('SAFETY CAR','#ff9f0a');o.g.add(lbl);o.lbl=lbl}
    this.scene.add(o.g);
   }
  }
  if(o&&o.g){o.g.visible=true;o.g.position.set(p.x,p.y,p.z);o.g.rotation.y=-T.h[si]}
  this.sc={active:true,standby:false,inLap:false,idx:si,sub:0,x:p.x,y:p.z,a:T.h[si],ey:p.y,spd:170,d:0,o,flashT:0,ws:0,lap:leader?leader.lap:0,prog:(leader?leader.prog:0)+180};
 }
 triggerFIAIncident(car,sev){
  if(!this.fia)this.resetFIA();
  const f=this.fia,T=this.T;if(!T||!this.fiaEnabled())return;
  // Cap severity at 3 (Physical Safety Car) — Red Flag removed for smooth uninterrupted racing
  sev=Math.min(3,sev);
  const sec=car?Math.min(2,Math.floor(((car.idx%T.N)+T.N)%T.N/T.N*3)):0;
  const PRIO={green:0,yellow:1,vsc:2,sc:3};
  const curP=PRIO[f.mode]||0;
  if(sev===3&&curP<3){
   f.mode='sc';f.sec=sec;f.t=0;f.minT=11;
   const leader=(this.order&&this.order.find(c=>!c.dnf))||this.P;
   this.deploySafetyCar(leader);
   if(car&&!car.dnf&&!car.isP&&car.dmg>.65){car.dnf=true;car.towT=12+Math.random()*4}
   this.msg('SAFETY CAR DEPLOYED · FORM SINGLE-FILE TRAIN','warn');
   this.syncFIAHud();
   return;
  }
  if(sev===2&&curP<2){
   f.mode='vsc';f.sec=sec;f.t=0;f.minT=10;
   this.msg('VIRTUAL SAFETY CAR DEPLOYED · STAY UNDER 180 KM/H','warn');
   this.syncFIAHud();
   return;
  }
  if(sev===1&&curP<=1){
   f.mode='yellow';f.sec=sec;f.t=0;f.minT=7.5;
   this.syncFIAHud();
  }
 }
 redFlagRestart(){
  // Standing Grid Restart in exact CURRENT RACE ORDER (preserving current lap, lap times, pits & used tyre stints!)
  const T=this.T,f=this.fia;if(!T||!f)return;
  const curOrder=(this.order&&this.order.length?this.order:[...this.cars]).slice();
  const active=curOrder.filter(c=>!c.dnf);
  for(const c of this.cars){
   if(c.dnf){c.towed=true;c.towT=0;if(c.o&&c.o.g)c.o.g.visible=false;continue}
   this.repairCar(c);
   c.wear=0;c.warm=.5;c.pitS=0;c.inPit=false;c.hold=false;c.spinT=0;c.spinRate=0;c.evadeOff=0;
   if(c.isP){this.pit=null;this.pitAuto=0;this.closePitPop(false)}
  }
  // Place surviving cars on standing grid strictly in CURRENT RACE ORDER, keeping current lap count
  const leadLap=active.length?Math.max(0,active[0].lap):0;
  active.forEach((c,k)=>{
   const prevLap=c.lap,prevMax=c.maxLap;
   this.grid(c,k);
   c.lap=Math.max(0,prevLap);c.maxLap=Math.max(c.lap,prevMax);
   c.prog=c.lap*T.L+T.s[c.idx];
   if(c.lap<leadLap)c.lap=leadLap;
  });
  this.parkSafetyCar();
  f.mode='green';f.sec=-1;f.t=0;f.redStage=0;f.redT=0;f.greenFlash=4.5;
  this.state='lights';this.lt=0;this.lit=0;this.hold=1.1;
  if($('lights'))$('lights').style.display='flex';
  this.msg('RED FLAG CLEARED · STANDING GRID RESTART (RACE ORDER)','pit');
 }
 stepFIA(dt){
  if(!this.fia)this.resetFIA();
  const f=this.fia,T=this.T,N=T.N,P=this.P;
  if(!this.fiaEnabled()||this.doneT>=0)return;
  f.t+=dt;
  if(f.greenFlash>0)f.greenFlash=Math.max(0,f.greenFlash-dt);
  if(f.advT>0){f.advT=Math.max(0,f.advT-dt);if(f.advT<=0)f.adv=null}
  if(f.warnCd>0)f.warnCd=Math.max(0,f.warnCd-dt);

  // 1. Trackside Wreck Tow-Clearance & Stationary/Stopped Car Detector (mid-track or trackside -> Yellow / VSC / SC)
  let activeWrecks=0;
  for(const c of this.cars){
   if(c.towed)continue;
   if(c.dnf){
    if(c.towT<=0)c.towT=11;
    c.towT-=dt;
    // Smoothly pull wrecked car off the racing line toward the barrier/escape road while being recovered
    if(c.towT<4.5&&!c.isP){
     const sn=Math.sign(c.d)||1,targetD=sn*(T.bwAt(c.idx,sn)+6),p=T.at(c.idx,c.d+(targetD-c.d)*Math.min(1,dt*1.6));
     c.x=p.x;c.y=p.z;c.ey=p.y;c.d=T.side(c.x,c.y,c.idx);
    }
    if(c.towT<=0){
     c.towed=true;if(!c.isP&&c.o&&c.o.g)c.o.g.visible=false;
     this.msg(this.shortName(c)+' RECOVERED TO PIT LANE','pit');
    }else activeWrecks++;
    continue;
   }
   // Detect any non-DNF car (Player or AI) stopped in middle of track or parked beside track
   if(this.raceT>4&&!c.inPit&&!c.hold&&c.fin==null&&c.pitS===0&&c.spd<22){
    c.stopT=(c.stopT||0)+dt;
    const onTrack=Math.abs(c.d)<=T.hw+8;
    if(c.stopT>=3.0){
     activeWrecks++;
     if(onTrack&&f.mode!=='sc'&&f.mode!=='red'){
      this.triggerFIAIncident(c,3);
      this.msg((c.isP?'CAR':this.shortName(c))+' STOPPED ON TRACK — SAFETY CAR!','warn');
     }else if(!onTrack&&f.mode!=='vsc'&&f.mode!=='sc'&&f.mode!=='red'){
      this.triggerFIAIncident(c,2);
      this.msg((c.isP?'CAR':this.shortName(c))+' STOPPED TRACKSIDE — VSC DEPLOYED','warn');
     }else if(!onTrack&&c.stopT>=6.5&&f.mode==='vsc'){
      this.triggerFIAIncident(c,3);
      this.msg((c.isP?'CAR':this.shortName(c))+' STRANDED TRACKSIDE — SAFETY CAR!','warn');
     }
    }else if(c.stopT>=1.4&&f.mode==='green'){
     this.triggerFIAIncident(c,1);
    }
   }else if(c.spd>=32){c.stopT=0}
  }

  // 2. Occasional organic AI race incidents (spinout / mechanical failure) on races >= 3 laps when damage != off
  const dm=(this.sel&&this.sel.dmg)||'reduced';
  if(dm!=='off'&&f.mode==='green'&&this.laps>=3&&this.raceT>20){
   f.nextAiInc-=dt;
   if(f.nextAiInc<=0){
    f.nextAiInc=36+Math.random()*42;
    const pool=this.cars.filter(c=>!c.isP&&!c.dnf&&!c.inPit&&c.spd>140&&c.lap>=0&&c.lap<this.laps-1);
    if(pool.length){
     const victim=pool[Math.random()*pool.length|0];
     const roll=Math.random();
     if(roll<.42){
      victim.spinRate=(Math.random()<.5?1:-1)*3.6;victim.spinT=.9;victim.vx*=.48;victim.vy*=.48;
      this.triggerFIAIncident(victim,1);
      this.msg(this.shortName(victim)+' SPUN OFF TRACK — YELLOW FLAG','warn');
     }else if(roll<.78){
      this.hit(victim,.38,Math.cos(victim.a),Math.sin(victim.a));
     }else if(dm==='realistic'){
      victim.dnf=true;victim.towT=12+Math.random()*4;victim.vx*=.15;victim.vy*=.15;
      this.msg(this.shortName(victim)+' STOPPED ON TRACK — SAFETY CAR!','warn');
      this.triggerFIAIncident(victim,3);
     }
    }
   }
  }

  // 3. Red Flag sequence: neutralize -> return cars to pit -> Standing Grid Restart in current race order
  if(f.mode==='red'){
   f.redT-=dt;
   if(f.redStage===1&&f.redT<=0){f.redStage=2;this.redFlagRestart();return}
   return;
  }

  // 4. Physical 3D Mercedes-AMG GT R Safety Car controller (silky accumulated spline motion + pack bunching + pit-in outlap)
  if(f.mode==='sc'&&this.sc&&this.sc.active){
   const sc=this.sc;
   sc.flashT+=dt;
   const u=sc.idx>N/2?sc.idx-N:sc.idx;
   const leader=(this.order&&this.order.find(c=>!c.dnf&&!c.towed))||P;
   // Check if track is cleared of wrecks AND min duration elapsed -> call SC IN THIS LAP
   if(!sc.inLap&&activeWrecks===0&&f.t>=f.minT){
    sc.inLap=true;
    this.msg('SAFETY CAR IN THIS LAP — PREPARE FOR RESTART','pit');
    this.syncFIAHud();
   }
   // Adaptive pack-bunching pace: cruise slower (145 u/s) if leader is still catching up, then lead full bunched pack at 210 u/s!
   const leadGap=leader?((sc.idx-leader.idx+N)%N)*18:0;
   let tgtOff=0,tgtSpd=sc.inLap?245:(leadGap>110&&leadGap<N*9?145:210);
   // Respect corner limits so SC never flies unnaturally through tight hairpins
   const cornerCap=Math.max(125,(T.vl[(sc.idx+4)%N]||320)*.76);
   tgtSpd=Math.min(tgtSpd,cornerCap);
   if(sc.inLap&&u>=-T.pe-12&&u<=T.px){
    tgtOff=(T.ps||1)*(T.pitFastOff||72);tgtSpd=125;
    if(u>=-T.pe+10&&u<=16){
     // Safety car entered pit lane -> start 3-2-1 Green Flag Countdown so player is ready to resume manual control!
     this.parkSafetyCar();
     f.mode='sc_cd';f.restartCd=3.0;f.restartBeep=4;f.scPitPopOpen=false;f.scWantBox=false;
     if($('scPitPop'))$('scPitPop').classList.remove('on');
     this.msg('SAFETY CAR IN PIT — GET READY FOR GREEN FLAG!','pit');
     this.syncFIAHud();
     return;
    }
   }else if(sc.inLap&&f.t>f.minT+26){
    // Fallback safety timeout -> start 3-2-1 Green Flag Countdown cleanly
    this.parkSafetyCar();
    f.mode='sc_cd';f.restartCd=3.0;f.restartBeep=4;f.scPitPopOpen=false;f.scWantBox=false;
    if($('scPitPop'))$('scPitPop').classList.remove('on');
    this.msg('SAFETY CAR IN PIT — GET READY FOR GREEN FLAG!','pit');
    this.syncFIAHud();
    return;
   }
   // Prompt player with BOX THIS LAP vs STAY OUT choice when approaching Pit Entry under SC Auto-Drive!
   if(P&&!P.inPit&&!this.pitAuto&&!P.dnf&&!this.pitGateClosed(P)){
    const pu=this.pitU(P);
    if(pu>=-T.pe-98&&pu<-T.pe-6&&f.scPitLap!==P.lap&&!f.scPitPopOpen){
     f.scPitPopOpen=true;f.scWantBox=false;
     if($('scPitPop'))$('scPitPop').classList.add('on');
    }else if((pu>=-T.pe-2||pu<-T.pe-115)&&f.scPitPopOpen){
     f.scPitPopOpen=false;
     if($('scPitPop'))$('scPitPop').classList.remove('on');
    }
   }else if(f.scPitPopOpen){
    f.scPitPopOpen=false;if($('scPitPop'))$('scPitPop').classList.remove('on');
   }
   sc.d+=(tgtOff-sc.d)*Math.min(1,dt*3.5);
   sc.spd+=(tgtSpd-sc.spd)*Math.min(1,dt*3.2);
   // Proper persistent sub-segment distance accumulator (fixes 60Hz freeze!)
   sc.sub=(sc.sub||0)+sc.spd*dt;
   let guard=0;
   while(sc.sub>=(T.ds[sc.idx]||18)&&guard++<8){
    sc.sub-=(T.ds[sc.idx]||18);
    const oldI=sc.idx;sc.idx=(sc.idx+1)%N;
    if(oldI>N*.8&&sc.idx<N*.2)sc.lap++;
   }
   const frac=clamp(sc.sub/Math.max(1,T.ds[sc.idx]||18),0,1),nxI=(sc.idx+1)%N;
   const p0=T.at(sc.idx,sc.d),p1=T.at(nxI,sc.d);
   sc.x=p0.x+(p1.x-p0.x)*frac;sc.y=p0.z+(p1.z-p0.z)*frac;sc.ey=p0.y+(p1.y-p0.y)*frac;
   sc.a=T.h[sc.idx]+angd(T.h[nxI],T.h[sc.idx])*frac;
   sc.prog=sc.lap*T.L+T.s[sc.idx]+sc.sub;sc.ws+=sc.spd*dt*.18;
   if(sc.o&&sc.o.g){
    sc.o.g.position.set(sc.x,sc.ey,sc.y);sc.o.g.rotation.y=-sc.a;
    if(sc.o.wheels)for(const w of sc.o.wheels)w.rotation.z=-sc.ws;
    const alt=((sc.flashT*5.5)|0)%2;
    if(sc.inLap){
     if(sc.o.amberL)sc.o.amberL.color.setHex(0x2a2008);
     if(sc.o.amberR)sc.o.amberR.color.setHex(0x2a2008);
     if(sc.o.green)sc.o.green.color.setHex(alt?0x22ff66:0x0c4a20);
    }else{
     if(sc.o.amberL)sc.o.amberL.color.setHex(alt?0xffc400:0x3a2600);
     if(sc.o.amberR)sc.o.amberR.color.setHex(alt?0x3a2600:0xffc400);
     if(sc.o.green)sc.o.green.color.setHex(0x102818);
    }
   }
   // Safety Car active: clear any old SC/VSC warning flags (auto-drive train + speed limiter handle compliance cleanly)
  }

  // 4b. 3-2-1 Green Flag Countdown after Safety Car exits (keeps SC Auto-Drive steady while alerting player to hold gas!)
  if(f.mode==='sc_cd'){
   f.restartCd=Math.max(0,(f.restartCd||0)-dt);
   const n=Math.ceil(f.restartCd);
   if(n>0&&n<f.restartBeep){f.restartBeep=n;if(this.sfx&&this.sfx.beep)this.sfx.beep(780,.14,.75)}
   if(f.restartCd<=0){
    f.mode='green';f.sec=-1;f.t=0;f.greenFlash=4.0;f.scWantBox=false;f.scPitPopOpen=false;
    if(this.sfx&&this.sfx.beep)this.sfx.beep(1250,.45,.9);
    this.msg('GREEN FLAG · FULL MANUAL CONTROL — GO GO GO!','pit');
    this.syncFIAHud();
   }
  }

  // 5. VSC expiration (180 km/h automatic VSC speed limiter enforced in Car.update)
  if(f.mode==='vsc'){
   if(activeWrecks===0&&f.t>=f.minT){
    f.mode='green';f.sec=-1;f.t=0;f.greenFlash=3.5;
    this.msg('VSC ENDING — GREEN FLAG!','pit');
    this.syncFIAHud();
   }
  }

  // 6. Local Yellow Sector expiration
  if(f.mode==='yellow'&&activeWrecks===0&&f.t>=f.minT){
   f.mode='green';f.sec=-1;f.t=0;f.greenFlash=2.5;
  }

  // 7. Advisory Flags during Green (Blue Flag / White Flag)
  if(P&&!P.dnf&&f.mode==='green'&&f.advT<=0){
   let blueCar=null,whiteCar=null;
   for(const o of this.cars){
    if(o===P||o.towed||o.inPit)continue;
    const dFwd=((o.idx-P.idx+N)%N),dBack=((P.idx-o.idx+N)%N);
    // Blue Flag: car at least ~0.7 lap ahead catching right behind player
    if(o.prog-P.prog>T.L*.65&&dBack>0&&dBack<18&&Math.hypot(o.x-P.x,o.y-P.y)<180){blueCar=o;break}
    // White Flag: slow/damaged/wrecked car ahead on track
    if((o.dnf||o.spd<105)&&dFwd>0&&dFwd<26&&Math.hypot(o.x-P.x,o.y-P.y)<290)whiteCar=o;
   }
   if(blueCar){f.adv='blue';f.advT=.6;f.advTit='BLUE FLAG';f.advSub='FASTER LAPPING CAR BEHIND ('+this.shortName(blueCar)+')'}
   else if(whiteCar){f.adv='white';f.advT=.6;f.advTit='WHITE FLAG';f.advSub='SLOW / DAMAGED VEHICLE AHEAD'}
   else if(P.lap===this.laps-1&&this.laps>=2&&P.idx<Math.floor(N*.18)){f.adv='white';f.advT=.6;f.advTit='WHITE FLAG';f.advSub='FINAL LAP OF THE GRAND PRIX'}
  }
 }
 syncFIAHud(){
  const el=$('fiaFlag'),tit=$('ffTit'),sub=$('ffSub'),pill=$('scAutoPill'),pTxt=$('scAutoTxt'),cd=$('scCd'),cdN=$('scCdNum');
  if(!el||!tit||!sub)return;
  const f=this.fia,P=this.P;
  if(!f||this.state==='menu'||!this.fiaEnabled()){
   if(el.dataset.k){el.className='glass';el.dataset.k=''}
   if(pill)pill.classList.remove('on');if(cd)cd.classList.remove('on');if($('scPitPop'))$('scPitPop').classList.remove('on');
   return;
  }
  const scAutoOn=!!(P&&!P.inPit&&!this.pitAuto&&!P.dnf&&(f.mode==='sc'||f.mode==='sc_cd'));
  if(pill){
   pill.classList.toggle('on',scAutoOn);
   if(scAutoOn&&pTxt)pTxt.textContent=f.mode==='sc_cd'?'AUTO-DRIVE ENDING · HOLD GAS (W / ↑) TO LAUNCH!':f.scWantBox?'AUTO-DRIVE ACTIVE · BOXING THIS LAP':'AUTO-DRIVE ACTIVE · FOLLOWING SAFETY CAR';
  }
  if(cd){
   const cdOn=f.mode==='sc_cd'&&f.restartCd>0;
   cd.classList.toggle('on',cdOn);
   if(cdOn&&cdN)cdN.textContent=Math.max(1,Math.ceil(f.restartCd));
  }
  let cls='',t='',s='';
  if(f.dsq){cls='f-black';t='BLACK FLAG';s='DISQUALIFIED — FIA STEWARDS'}
  else if(f.mode==='sc_cd'){cls='f-green';t='GREEN FLAG IN '+Math.max(1,Math.ceil(f.restartCd))+'…';s='GET READY · HOLD GAS FOR MANUAL CONTROL!'}
  else if(f.mode==='sc'){const scIn=this.sc&&this.sc.inLap;cls=scIn?'f-green':'f-sc';t=scIn?'SAFETY CAR IN THIS LAP':'SAFETY CAR · AUTO-DRIVE';s=scIn?'GET READY · COUNTDOWN SOON':'AMG GT R LEADING · NO OVERTAKING'}
  else if(f.mode==='vsc'){cls='f-vsc';t='VIRTUAL SAFETY CAR';s='SPEED LIMITER 180 KM/H · NO OVERTAKING'}
  else if(f.mode==='yellow'){cls='f-yellow';t='YELLOW FLAG · SECTOR '+(f.sec+1);s='SLOW DOWN · NO OVERTAKING IN SECTOR '+(f.sec+1)}
  else if(f.adv==='bw'){cls='f-bw';t=f.advTit||'BLACK & WHITE FLAG';s=f.advSub||'STEWARDS WARNING'}
  else if(f.adv==='blue'){cls='f-blue';t=f.advTit||'BLUE FLAG';s=f.advSub||'YIELD TO LAPPING CAR'}
  else if(f.adv==='white'){cls='f-white';t=f.advTit||'WHITE FLAG';s=f.advSub||'SLOW CAR AHEAD'}
  else if(f.greenFlash>0){cls='f-green';t='GREEN FLAG';s='TRACK CLEAR · FULL RACING SPEED'}
  const key=cls+'|'+t+'|'+s;
  if(el.dataset.k===key)return;
  el.dataset.k=key;
  if(!cls){el.className='glass';return}
  el.className='glass on '+cls;tit.textContent=t;sub.textContent=s;
 }
 startSeries(){this.cleanRun();this.sfx.init();const q=(this.flow&&this.flow.queue&&this.flow.queue.length)?this.flow.queue:[this.sel.track];const full=this.sel.sess==='full',initSess=full?'practice':this.sel.sess;this.ser={q,i:0,pts:{},sess:initSess,base:initSess,fullEvent:full,laps:this.sel.laps};this.gridPos=7;this.runNext()}
 runNext(){this.fade(()=>this.runNow())}
 runNow(){this.cleanRun();const s=this.ser,ix=s.q[s.i];this.sel.track=ix;if(this.curTrack!==ix)this.loadTrack(ix);this.clearCars();$('res').style.display='none';this.mp=false;s.sess==='race'?this.raceSP():this.soloSP()}
 diffMul(df){return({easy:.86,normal:.97,hard:1.04}[df||this.sel.diff])||.97}
 raceSP(){const sel=this.sel,dm=this.diffMul(),ar=this.career&&this.career.activeRace,ai=TEAMS.map((t,i)=>i).filter(i=>i!=sel.team).sort((a,b)=>TEAMS[b].s-TEAMS[a].s);ai.splice(Math.min(this.gridPos,TEAMS.length-1),0,sel.team);
  const L=this.ser.laps,pool=L<=5?'SSSMM':L<=15?'SMMHH':'MMHHS';
  const entries=ai.map(ti=>({ti,p:ti===sel.team,drv:ti===sel.team?sel.drv:0,mate:false}));
  if(ar&&ar.teammate){const mSlot=Math.max(0,entries.findIndex(x=>x.p)-1);entries.splice(mSlot,0,{ti:sel.team,p:false,drv:1-sel.drv,mate:true})}
  entries.forEach((e,k)=>{const p=e.p,c=new Car(e.ti,p?sel.tire:pool[k%pool.length],p,(TEAMS[e.ti].s+(Math.random()-.5)*.015)*dm,rnd(-15,15),e.drv,p?this.playerTeamObj(e.ti):null,p?this.playerNum(e.ti,e.drv):null);if(e.mate)c.isTeammate=true;if(p&&ar&&ar.customPlayer)c.pname=this.career.data.name||'ALEX';this.grid(c,k);if(p)this.P=c;this.addCar(c)});this.begin(this.ser.laps,.8+Math.random()*1.6)}
 soloSP(){const sel=this.sel,c=new Car(sel.team,sel.tire,true,1,0,sel.drv,this.playerTeamObj(sel.team),this.playerNum(sel.team,sel.drv));this.grid(c,0);this.P=c;this.addCar(c);this.begin(this.ser.laps,0,true)}
 grid(c,k){const T=this.T,si=(T.N-4-k*6+T.N)%T.N,lat=k%2?T.hw*.4:-T.hw*.4,p=T.at(si,lat);Object.assign(c,{x:p.x,y:p.z,a:T.h[si],px:p.x,py:p.z,pa:T.h[si],pey:p.y,idx:si,pidx:si,ey:p.y,d:lat,_prevD:lat,vx:0,vy:0})}
 begin(laps,h,solo){this.laps=laps;this.isPrac=!!(solo&&this.ser&&this.ser.sess==='practice');const rl=RACE_LENGTHS.find(r=>r.v===laps)||RACE_LENGTHS[0];this.pracLim=rl.pracSec||600;this._hs={};this._hudT=1;this.lastGear=null;this.acc=0;this._pgWarn=0;this.resetFIA();if(!solo&&this.fiaEnabled())this.parkSafetyCar();this.clearFade();if(this.camera){this.camera.clearViewOffset();this.camera.fov=this.set.fov;this._lastFov=this.set.fov;this.camera.updateProjectionMatrix()}this.resize();if(this.P)this.cam.a=this.P.a;if(this.plat&&this.plat.onRaceStart)this.plat.onRaceStart();else if(this.isMob&&screen.orientation&&screen.orientation.lock){screen.orientation.lock('landscape').catch(()=>{})}this.sfx.silenceRace();this.sfx.playTheme('off');this.sfx.mode='v8';Object.assign(this,{state:solo?'race':'lights',lt:0,lit:0,hold:h,raceT:0,pen:0,jump:false,pit:null,nextTire:this.P.tire,doneT:-1,outro:null,tip:8,order:null,wn:0,fwT:0});
  this.go(null);$('hud').style.display='block';$('lights').style.display=solo?'none':'flex';if($('skipPrac')){$('skipPrac').style.display=this.isPrac?'':'none';$('skipPrac').textContent=(this.ser&&this.ser.fullEvent)?'⏭ Skip to Qualifying':'⏭ Skip to Race'}if($('tower'))$('tower').style.visibility=solo?'hidden':'visible';this.tw=0;
  $('tower').innerHTML=this.cars.map(()=>'<div class="tr"><b></b><img class="lg" alt=""><span></span><i class="ty"></i><em></em></div>').join('');this.msg(this.isPrac?`PRACTICE · ${Math.round(this.pracLim/60)} MIN (PAUSE TO END)`:solo?'QUALIFYING · CROSS LINE TO START':'FORMATION COMPLETE',this.isPrac?'pit':'');$('hint').style.opacity=1;this.hintT=9;this.qbar();this.frame(0,1)}
  cross(c){if(this.state==='menu')return;if(c.lap===0){c.lapStart=this.raceT;return}
  if(c.lap>=1){const lt=this.raceT-c.lapStart;c.secTimes[2]=this.raceT-(c.secStart||c.lapStart||0);c.prevLap=lt;c.curSec=0;c.secStart=this.raceT;c.lapStart=this.raceT;c.laps.push(lt);if(lt<c.best){c.best=lt;if(c.isP)this.msg('PERSONAL BEST '+fmt(lt))}}
  if(this.isPrac)return;
  if(c.lap>=this.laps&&c.fin==null){c.fin=this.raceT+(c.isP?this.pen:0);if(c.isP){this.msg('CHEQUERED FLAG!');this.doneT=0}}}
 ctrlP(c,dt){
  // 2-Lane Pit Autopilot: cruises Fast Travel Lane at 80 km/h with queue spacing, peels diagonally into Team Pit Box, services & safe-releases cleanly!
  if(this.pitAuto&&this.state==='race'){
   const T=this.T,N=T.N,u=this.pitU(c),bx=pitBox(c.team),la=clamp(Math.floor(2+c.spd/32),2,5),ti=(c.idx+la)%N,tu=ti>N/2?ti-N:ti;
   const phase=this.pitAuto===3?'out':'in';
   const off=this.pitTargetOff(c,u,tu,phase);
   const tx=T.x[ti]-T.ty[ti]*off,ty=T.y[ti]+T.tx[ti]*off,err=angd(Math.atan2(ty-c.y,tx-c.x),c.a);
   c.steer+=(clamp(err*2.5,-1,1)-c.steer)*Math.min(1,dt*11);c.sAdd=0;c.bAs=0;c.ersOn=false;c.eAs=false;
   let vt=105;
   if(this.pitAuto===1){
    const sameBusy=this.pitBoxBusy(c,bx)&&(c.pitStackT||0)<5;
    const stopU=sameBusy?bx-3.4:bx,dd=Math.max(0,(stopU-u)*18);
    vt=Math.min(105,(sameBusy&&dd<10?0:14)+Math.sqrt(260*dd));
   }
   vt=this.pitQueueSpeed(c,u,Math.abs(off),vt);
   if(vt<=1){c.thr=0;c.brk=c.spd>2?1:0}
   else if(c.spd<vt-2){c.thr=.85;c.brk=0}else if(c.spd>vt+4){c.thr=0;c.brk=clamp((c.spd-vt)/22,0,1)}else{c.thr=.25;c.brk=0}
   return;
  }
  // Safety Car Auto-Drive Single-File Train (active during SC and 3-2-1 Green Flag Countdown; supports Box/Stay-Out strategy choice!)
  if(this.state==='race'&&this.fia&&(this.fia.mode==='sc'||this.fia.mode==='sc_cd')&&!this.pit&&!c.inPit&&!c.dnf){
   const T=this.T,N=T.N,spd=c.spd,u=this.pitU(c),k=this.keys,stIn=(k.right?1:0)-(k.left?1:0),ps=T.ps||1;
   // Auto-steer smoothly into Pit Entry if player chose BOX THIS LAP (button/B) or steers toward Pit Entry!
   const wantPit=!this.pitGateClosed(c)&&((this.fia.scWantBox&&u>=-T.pe-28&&u<=-T.pe+18)||(u>=-T.pe-24&&u<=-T.pe+14&&stIn!==0&&Math.sign(stIn)===ps));
   const kMax=Math.max(Math.abs(T.ks[c.idx]),Math.abs(T.ks[(c.idx+4)%N]),Math.abs(T.ks[(c.idx+8)%N]));
   const la=clamp(Math.floor(4+spd/(kMax>.005?36:22)),4,kMax>.006?6:14),ti=(c.idx+la)%N;
   const pitEntryOff=T.pitOff(ti)!=null?T.pitOff(ti):ps*(T.pitFastOff||72);
   let baseOff=wantPit?pitEntryOff:clamp(T.lo[ti],-T.hw*.65,T.hw*.65),targetEvade=0,yieldSpd=1e9;
   // Scan ahead for stopped wrecks (steer cleanly around) AND nearest car in the SC train (strict single-file spacing)
   let hazard=null,bestHD=440,aheadTrain=null,bestAheadD=165;
   for(const o of this.cars){
    if(o===c||o.towed||o.inPit)continue;
    const dIdx=((o.idx-c.idx+N)%N),fwdDist=dIdx*18;
    const isHazard=!!(o.dnf||o.spinT>.08||(o.spd<22&&o.lap>=0));
    if(isHazard&&dIdx>0&&fwdDist<440){const dist=Math.hypot(o.x-c.x,o.y-c.y);if(dist<bestHD){bestHD=dist;hazard={o,dist}}}
    else if(!o.dnf&&dIdx>0&&fwdDist<bestAheadD){const dist=Math.hypot(o.x-c.x,o.y-c.y);if(dist<bestAheadD){bestAheadD=dist;aheadTrain={o,dist}}}
   }
   if(hazard&&!wantPit){
    const o=hazard.o,lim=T.hw-9,roomL=Math.max(0,o.d-(-lim)),roomR=Math.max(0,lim-o.d);
    const side=roomL>roomR?-1:1;
    targetEvade=clamp(o.d+side*Math.max(30,Math.min(roomL,roomR)+24),-lim,lim)-baseOff;
    if(hazard.dist<130&&Math.abs(c.d-o.d)<24)yieldSpd=Math.min(yieldSpd,Math.max(45,o.spd+25));
   }
   if(aheadTrain&&!wantPit){
    const gD=aheadTrain.dist,aSpd=aheadTrain.o.spd;
    if(gD<38)yieldSpd=Math.min(yieldSpd,Math.max(0,aSpd*.45));
    else if(gD<58)yieldSpd=Math.min(yieldSpd,Math.max(25,aSpd*.78));
    else if(gD<86)yieldSpd=Math.min(yieldSpd,aSpd*.97);
    else if(gD<125)yieldSpd=Math.min(yieldSpd,aSpd*1.06);
   }
   c.evadeOff=(c.evadeOff||0)+(targetEvade-(c.evadeOff||0))*Math.min(1,dt*(hazard?6.5:4.5));
   const off=wantPit?baseOff:clamp(baseOff+c.evadeOff,-T.hw+9,T.hw-9);
   const tx=T.x[ti]-T.ty[ti]*off,ty=T.y[ti]+T.tx[ti]*off,err=angd(Math.atan2(ty-c.y,tx-c.x),c.a);
   c.steer+=(clamp(err*2.4,-1,1)-c.steer)*Math.min(1,dt*10);c.sAdd=0;c.bAs=0;c.ersOn=false;c.eAs=false;
   const sc=this.sc,dSc=(sc&&sc.active)?((sc.idx-c.idx+N)%N)*18:999;
   let scCap=wantPit?110:(this.fia.mode==='sc_cd'?235:(dSc>0&&dSc<320?(dSc<58?Math.max(35,sc.spd*.68):dSc<100?sc.spd*.95:dSc<180?sc.spd*1.10:sc.spd*1.24):285));
   const vt=Math.min(T.vl[(c.idx+Math.floor(4+spd/45))%N]*.92,yieldSpd,scCap);
   if(vt<=1){c.thr=0;c.brk=spd>2?1:0}else if(spd<vt-2){c.thr=.9;c.brk=0}else if(spd>vt+3){c.thr=0;c.brk=clamp((spd-vt)/24,0,1)}else{c.thr=.32;c.brk=0}
   return;
  }
  const k=this.keys,st=(k.right?1:0)-(k.left?1:0);c.steer+=(st-c.steer)*Math.min(1,dt*(st?6:10)*this.set.steer);c.thr+=((k.up?1:0)-c.thr)*Math.min(1,dt*9);c.brk=k.down?1:0;if(c.brk)c.thr=0;c.ersOn=!!k.ers;
  c.sAdd=0;c.bAs=0;c.eAs=false;if(this.sel.ea==='on'&&!c.ersOn&&this.state==='race'&&!c.inPit&&c.ers>30&&c.thr>.9&&!c.brk&&Math.abs(c.steer)<.25&&this.T.vl[(c.idx+14)%this.T.N]>380){c.ersOn=true;c.eAs=true}const AL={off:0,low:1,high:2},sa=AL[this.sel.sa]||0,ba=AL[this.sel.ba]||0;
  if((sa||ba)&&this.state==='race'&&!c.inPit&&!this.pit){const T=this.T,N=T.N,vf=c.vx*Math.cos(c.a)+c.vy*Math.sin(c.a);
   if(vf>35){
    if(sa){const kk=[0,.38,.78][sa],vl=-c.vx*Math.sin(c.a)+c.vy*Math.cos(c.a);let add=clamp(vl/Math.max(vf,75)*1.8,-.48,.48)*kk;
     if(Math.abs(c.d)<T.bwAt(c.idx,c.d)){const ti=(c.idx+Math.floor(6+c.spd/24))%N,off=T.lo[ti],tx=T.x[ti]-T.ty[ti]*off,ty=T.y[ti]+T.tx[ti]*off,err=angd(Math.atan2(ty-c.y,tx-c.x),c.a);add+=clamp(err*1.4,-.5,.5)*kk*.5*(1-clamp(Math.abs(st)*2.5,0,1))}
     // Sign-guard: assist must NEVER invert or fight active Left/Right player steering input
     if(st!==0&&Math.sign(add)!==Math.sign(st))add=0;
     c.sAdd=clamp(add,-.48,.48)}
    if(ba){const v=c.spd,n=Math.ceil(v*1.7/18)+3;let need=0,dist=0;for(let q=1;q<=n;q++){const j=(c.idx+q)%N;dist+=T.ds[(c.idx+q-1)%N];const vt=T.vl[j]*(ba===1?1.04:.95);if(vt<340&&v>vt){const a=(v*v-vt*vt)/(2*Math.max(dist,24));if(a>need)need=a}}
     const b=clamp((need-115)/165,0,1)*(ba===1?.45:.85);if(b>c.brk){c.brk=b;c.thr*=1-b*.85;c.bAs=b}}}}}
 ctrlAI(c,dt){const T=this.T,N=T.N,spd=c.spd,kMax=Math.max(Math.abs(T.ks[c.idx]),Math.abs(T.ks[(c.idx+4)%N]),Math.abs(T.ks[(c.idx+8)%N])),la=clamp(Math.floor(4+spd/(kMax>.005?36:22)),4,kMax>.006?6:16),ti=(c.idx+la)%N,u=c.idx>N/2?c.idx-N:c.idx,tu=ti>N/2?ti-N:ti;
  if(this.state==='race'&&!c.remote)this.aiPit(c,dt,u);
  if(c.pitS===3||c.dnf){c.thr=0;c.brk=c.dnf&&spd>4?1:0;if(c.pitS===3){c.vx=c.vy=0}c.ersOn=false;return}
  const ps=c.pitS;
  const laPit=(ps===2||ps===4)?clamp(Math.floor(2+spd/32),2,5):la,tiP=(c.idx+laPit)%N,tuP=tiP>N/2?tiP-N:tiP;
  const fia=this.fia,mySec=Math.min(2,Math.floor(c.idx/N*3));
  const noPass=!!(fia&&this.state==='race'&&(fia.mode==='sc'||fia.mode==='sc_cd'||fia.mode==='vsc'||(fia.mode==='yellow'&&mySec===fia.sec)));
  // Under SC / VSC / Yellow, align single-file on clean racing line instead of spreading side-by-side!
  let baseOff=noPass?clamp(T.lo[ti],-T.hw*.65,T.hw*.65):clamp(T.lo[ti]+c.line*.35,-T.hw*.74,T.hw*.74),targetEvade=0,yieldSpd=1e9,urgentAvoid=false;
  if(!ps){
   // Smart Long-Range Hazard & Wreck Avoidance (up to 440u) + Single-File Train Spacing / Predictive Racecraft
   let threat=null,bestT=99,hazard=null,bestHD=440,leftBlk=false,rightBlk=false,aheadTrain=null,bestAheadD=160;
   for(const o of this.cars){if(o===c||o.towed||o.inPit)continue;
    const dp=o.prog-c.prog;
    const isHazard=!!(o.dnf||o.spinT>.08||(o.spd<75&&o.lap>=0&&!noPass)||(o.spd<22&&o.lap>=0));
    // Track-wrapped forward distance handles lap boundary & stationary wrecks reliably
    const dIdx=((o.idx-c.idx+N)%N),fwdDist=dIdx*18;
    if(isHazard&&dIdx>0&&fwdDist<440){
     const dist=Math.hypot(o.x-c.x,o.y-c.y);
     if(dist<bestHD){bestHD=dist;hazard={o,dist,fwdDist}}
    }
    // Single-file train spacing detector during SC / VSC / Yellow
    if(noPass&&!o.dnf&&dIdx>0&&fwdDist<bestAheadD){
     const dist=Math.hypot(o.x-c.x,o.y-c.y);
     if(dist<bestAheadD){bestAheadD=dist;aheadTrain={o,dist,fwdDist}}
    }
    if(noPass||dp<-30||dp>280)continue;
    if(Math.abs(dp)<34){if(o.d<c.d-6)leftBlk=true;if(o.d>c.d+6)rightBlk=true}
    for(const t of[.35,.75,1.25]){
     const dx=(o.x+o.vx*t)-(c.x+c.vx*t),dy=(o.y+o.vy*t)-(c.y+c.vy*t),dist=Math.hypot(dx,dy);
     if(dist<28&&t<bestT){bestT=t;threat={o,dp,t,dist}}
    }
   }
   if(hazard){
    // Active wreck avoidance: pick widest open corridor around crashed/spun car and brake smoothly if tight
    const o=hazard.o,lim=T.hw-9,roomL=Math.max(0,o.d-(-lim)),roomR=Math.max(0,lim-o.d);
    const side=roomL>roomR?-1:1;
    const safeLane=clamp(o.d+side*Math.max(30,Math.min(roomL,roomR)+24),-lim,lim);
    targetEvade=safeLane-baseOff;urgentAvoid=true;
    const latClear=Math.abs(c.d-o.d);
    if(hazard.dist<130&&latClear<24)yieldSpd=Math.min(yieldSpd,Math.max(45,o.spd+25));
    else if(hazard.dist<260&&latClear<20)yieldSpd=Math.min(yieldSpd,195);
   }else if(threat){
    const o=threat.o,lim=T.hw-12,roomL=Math.abs(-lim-o.d),roomR=Math.abs(lim-o.d);
    const pref=(!leftBlk&&(rightBlk||roomL>roomR))?-1:(!rightBlk?1:0);
    if(pref)targetEvade=clamp(o.d+pref*28,-lim,lim)-baseOff;
    const tight=T.vl[ti]<260;
    if(!pref||(tight&&threat.dp>0&&threat.dp<70)||threat.dist<20)yieldSpd=Math.min(yieldSpd,o.spd*(tight?.88:.94));
   }
   if(noPass&&aheadTrain){
    // Always maintain crisp single-file F1 train spacing (~58-72u gap behind car directly ahead, even when steering around distant wrecks)
    const gD=aheadTrain.dist,aSpd=aheadTrain.o.spd;
    if(gD<36)yieldSpd=Math.min(yieldSpd,Math.max(0,aSpd*.45));
    else if(gD<56)yieldSpd=Math.min(yieldSpd,Math.max(25,aSpd*.78));
    else if(gD<82)yieldSpd=Math.min(yieldSpd,aSpd*.98);
    else if(gD<120)yieldSpd=Math.min(yieldSpd,aSpd*1.08);
   }
   const rate=urgentAvoid?6.8:(noPass?4.5:(Math.abs(targetEvade)>.5?3.8:1.8));
   c.evadeOff+=(targetEvade-c.evadeOff)*Math.min(1,dt*rate);
  }else c.evadeOff=0;
  let off=clamp(baseOff+c.evadeOff,-T.hw+9,T.hw-9),tiUse=ti;
  if(ps===1||ps===2){off=this.pitTargetOff(c,u,tuP,'in');tiUse=tiP}
  else if(ps===4){off=this.pitTargetOff(c,u,tuP,'out');tiUse=tiP}
  const tx=T.x[tiUse]-T.ty[tiUse]*off,ty=T.y[tiUse]+T.tx[tiUse]*off,err=angd(Math.atan2(ty-c.y,tx-c.x),c.a);c.steer+=(clamp(err*(ps?2.5:urgentAvoid?2.8:2.2),-1,1)-c.steer)*Math.min(1,dt*(ps?11:urgentAvoid?12:8));
  const w=c.wear,wMul=w<.6?1-.08*(w/.6):w<.8?.92-.16*((w-.6)/.2):.76-.34*((w-.8)/.2),gripK=Math.sqrt(clamp(wMul*TIRES[c.tire].g,.45,1.05));
  let vt=Math.min(T.vl[(c.idx+Math.floor(4+spd/45))%N]*c.skill*gripK,yieldSpd);
  // FIA Flag & Safety Car pace discipline for AI (single-file train behind AMG Safety Car)
  if(fia&&this.state==='race'&&!ps){
   if(fia.mode==='vsc'){vt=Math.min(vt,242)}
   else if(fia.mode==='yellow'&&mySec===fia.sec){vt=Math.min(vt,Math.max(150,T.vl[ti]*.78))}
   else if(fia.mode==='sc_cd'){vt=Math.min(vt,235)}
   else if(fia.mode==='sc'&&this.sc&&this.sc.active){
    const sc=this.sc,dSc=((sc.idx-c.idx+N)%N)*18;
    // Queue in clean single-file train behind the Safety Car (never overtake SC)
    if(dSc>0&&dSc<320)vt=Math.min(vt,dSc<58?Math.max(35,sc.spd*.68):dSc<100?sc.spd*.95:dSc<180?sc.spd*1.10:sc.spd*1.24);
    else vt=Math.min(vt,290);
   }
  }
  if(ps){
   vt=Math.min(vt,105);
   if(ps===1){const dd=Math.max(0,(-T.pe+6-u)*18);vt=Math.min(vt,Math.sqrt(105*105+300*dd))}
   if(ps===2){
    const bx=pitBox(c.team),sameBusy=this.pitBoxBusy(c,bx)&&(c.pitStackT||0)<5;
    const stopU=sameBusy?bx-3.4:bx,dd=Math.max(0,(stopU-u)*18);
    vt=Math.min(vt,(sameBusy&&dd<10?0:14)+Math.sqrt(260*dd));
   }
   vt=this.pitQueueSpeed(c,u,Math.abs(off),vt);
  }
  if(vt<=1){c.thr=0;c.brk=spd>2?1:0}else if(spd<vt){c.thr=1;c.brk=0}else if(spd>vt*1.03){c.thr=0;c.brk=clamp((spd-vt)/25,0,1)}else{c.thr=.35;c.brk=0}c.ersOn=!ps&&(!fia||fia.mode==='green')&&c.ers>35&&c.thr==1&&T.vl[ti]>400}
 update(dt){
  const S=this.state,T=this.T;if(this.msgT>0&&(this.msgT-=dt)<=0){$('msg').textContent='';$('msg').className=''}if(this.hintT>0&&(this.hintT-=dt)<=0)$('hint').style.opacity=0;
  if(this.flagM){
   this.yel=Math.max(0,(this.yel||0)-dt);
   const fm=this.fia&&this.fia.mode,blink=(performance.now()/280|0)%2;
   const fc=fm==='red'?(blink?0xff2233:0x880810):(fm==='sc'||fm==='vsc'||fm==='yellow'||this.yel>0)?(blink?0xffe030:0xff9800):(this.fia&&this.fia.adv==='blue')?0x2596ff:0x39d353;
   this.flagM.color.setHex(fc);
  }
  if(S==='menu'){for(const c of this.cars){c.prog=c.lap*T.L+T.s[c.idx];c.update(dt,this)}for(const c of this.cars)c.sync(this,dt);return}
  if(S==='paused')return;
  if(this.mp&&(S==='lights'||S==='race'))this.sendS(dt);
  if(S==='lights'){this.lt+=dt;const lit=Math.min(5,Math.floor(this.lt/.9));if(lit>this.lit){this.lit=lit;this.sfx.beep(660,.15,.7)}
   [...$('lights').children].forEach((e,i)=>e.classList.toggle('o',i<lit));
   if(this.gantryBulbs)this.gantryBulbs.forEach((m,i)=>m.color.setHex(i<lit?0xff1a1a:0x2a0808));
   if(this.keys.up&&!this.jump&&this.lit>0){this.jump=true;this.pen=5;this.msg('JUMP START: +5s PENALTY')}
   if(this.lt>4.5+this.hold){this.state='race';$('lights').style.display='none';if(this.gantryBulbs)this.gantryBulbs.forEach(m=>m.color.setHex(0x2a0808));this.sfx.beep(1200,.5,.9);this.msg('LIGHTS OUT: GO GO GO!')}
   this.cars.forEach(c=>{c.prog=c.lap*T.L+T.s[c.idx];c.sync(this,dt)});this.sfx.engine(.3+(this.keys.up?.3:0),this.keys.up?1:0,.6);return}
  if(S==='done2'){
   // Live celebratory cooldown outlap + rotating 3D golden trophy + sky fireworks alongside split-screen results
   for(const c of this.cars){if(c.dnf||c.remote)continue;c.wear=Math.min(c.wear,.4);c.pitS=0;c.update(dt,this)}
   for(const c of this.cars)c.sync(this,dt);
   if(this.outro){this.outro.t+=dt;const w=this.outro.win;
    if(w&&this.trophy){this.trophy.position.set(w.x,w.ey+16+Math.sin(this.outro.t*3)*1.2,w.y);this.trophy.rotation.y+=dt*2.4}
    if(w&&Math.random()<.45)this.sparks.emit(w.x+rnd(-9,9),w.ey+rnd(8,18),w.y+rnd(-9,9),rnd(-35,35),rnd(35,95),rnd(-35,35),.75);
    this.fwT=(this.fwT||0)-dt;
    if(w&&this.fireworks&&this.fwT<=0){
     this.fwT=rnd(.42,.82);
     const FC=[0xffd43b,0xff2d3d,0x38d8ff,0x38ff8c,0xff55e8,0xffffff,TEAMS[w.team].c];
     const ang=w.a+rnd(-1.4,1.4),dist=rnd(55,155);
     this.fireworks.burst(w.x+Math.cos(ang)*dist,w.ey+rnd(48,108),w.y+Math.sin(ang)*dist,FC[Math.random()*FC.length|0],this.isMob?40:64);
     this.sfx.firework();
    }}
   return;
  }
  if(S!=='race'&&S!=='done')return;
  this.raceT+=dt;const P=this.P;
  if(this.isPrac&&this.raceT>=this.pracLim&&this.doneT<0){this.msg('PRACTICE SESSION COMPLETE — TIME EXPIRED','pit');this.doneT=0}
  const pu=this.pitU(P),bx=pitBox(P.team);
  if(P.inPit&&!P.pitDone&&!this.pitAuto&&!this.pit){this.pitAuto=1;P.pitStackT=0;P.pitWait=0;this.openPitPop();this.msg('PIT AUTOPILOT: 80 KM/H TO '+TEAMS[P.team].n.toUpperCase()+' BOX','pit')}
  if(this.pitPop)this.stepPitPop(dt);
  if(this.pitAuto===1&&P.inPit){
   const pBusy=this.pitBoxBusy(P,bx),inBay=P.d*(T.ps||1)>T.pitLaneSep+2;
   if(pBusy&&(P.pitStackT||0)<5){P.pitStackT=(P.pitStackT||0)+dt;if(!P._stkMsg){P._stkMsg=1;this.msg('DOUBLE STACK · WAITING FOR TEAM BOX','pit')}}
   else if((Math.abs(pu-bx)<=1.5&&(inBay||Math.abs(pu-bx)<=.7)&&P.spd<38)||pu>=bx+.6){if(this.pitPop)this.closePitPop(true);this.pit={t:0,wait:0};this.pitAuto=2;P.pitStackT=0;P._stkMsg=0;P.vx=P.vy=0;this.msg('PIT STOP: SERVICING CAR ('+TIRES[this.nextTire].n+')','pit')}
  }
  this.pitAid(P,pu,dt);
  if(!P.inPit){if(this.pitPop)this.closePitPop(false);if(this.pitAuto===3){this.pitAuto=0;this.msg('PIT EXIT CLEAR — FULL CONTROL!','pit')}P.pitDone=false;P.pitStackT=0;P._stkMsg=0}
  if(this.pit){const q=this.pit;q.t+=dt;
   if(!q.g1&&q.t>=.45){q.g1=1;this.sfx.gun()}if(!q.g2&&q.t>=1.1){q.g2=1;this.sfx.gun()}
   if(!q.sw&&q.t>=1.5){q.sw=1;this.sfx.gun();if(!P.usedTires)P.usedTires=new Set([P.tire]);P.usedTires.add(this.nextTire);Object.assign(P,{wear:0,tire:this.nextTire,warm:.3});this.msg(TIRES[P.tire].n+' TYRES FITTED')}
   if(!q.wf&&q.t>=1.95){q.wf=1;if(P.dmg>0||P.wheelsLost.some(Boolean)){this.repairCar(P);this.msg('CAR & WINGS REPAIRED')}}
   if(q.t>=3){
    if(!this.pitSafeReleaseClear(P,bx)&&q.wait<2.2){q.wait+=dt;if(!q.wMsg){q.wMsg=1;this.msg('SAFE RELEASE · HOLDING FOR PIT TRAFFIC','pit')}}
    else{this.repairCar(P);P.pitDone=true;P.pits++;this.pit=null;this.pitAuto=3;this.rel(P);this.msg('RELEASE! MERGING TO FAST LANE')}
   }}
  P.hold=!!this.pit;this.wasPit=P.inPit;P.box=P.wear>.75;if(P.wear>.8&&this.wn<2){this.wn=2;this.msg('TYRES CRITICAL (>80%): SHARP GRIP DROP — BOX THIS LAP!')}else if(P.wear>.6&&!this.wn){this.wn=1;this.msg('TYRE WEAR >60%: PROGRESSIVE GRIP LOSS')}if(P.wear<.1)this.wn=0;
  // Off-track / stuck auto-recovery (5s) unless severe crash (dmg>=0.95) or tyre puncture (wear>=0.99)
  if(!P.inPit&&!this.pitAuto&&!this.pit&&this.doneT<0){
   const stuck=Math.abs(P.d)>T.hw+8&&P.spd<65;
   if(stuck){
    P.offT=(P.offT||0)+dt;
    if(P.dmg>=.95||P.wear>=.99){
     if(!P.dnf){P.dnf=true;P.vx=P.vy=P.spd=0;this.msg(P.wear>=.99?'DNF: TYRE PUNCTURE — RETIRED':'DNF: SEVERE CRASH DAMAGE — RETIRED');this.doneT=0.5}
    }else if(P.offT>=5){
     const i=P.idx;P.x=T.x[i];P.y=T.y[i];P.a=T.h[i];P.vx=Math.cos(P.a)*55;P.vy=Math.sin(P.a)*55;P.offT=0;P.offW=0;this.msg('RECOVERED TO TRACK — GO!')
    }else if(P.offT>=1.8){
     const rem=Math.ceil(5-P.offT);if(P.offW!==rem){P.offW=rem;this.msg('OFF TRACK — AUTO RECOVERY IN '+rem+'s')}
    }
   }else{P.offT=0;P.offW=0}
  }
  for(const c of this.cars){if(c.remote){this.rem(c,dt);continue}if(c.towed){c.vx=c.vy=c.spd=0;continue}if(c===P&&(this.pit||P.dnf)){P.vx=P.vy=P.spd=P.slip=0;P.thr=0;P.rpm=.28;if(this.pit)this.snapBox(P,dt);continue}if(c.dnf){c.vx*=Math.exp(-dt*4);c.vy*=Math.exp(-dt*4);c.spd=Math.hypot(c.vx,c.vy);continue}if(c.pitS===3&&c.hold)this.snapBox(c,dt);
   if(!c.isP&&!c.inPit&&!c.dnf&&Math.abs(c.d)>T.hw+10&&c.spd<40){c.offT=(c.offT||0)+dt;if(c.offT>=6){const i=c.idx;c.x=T.x[i];c.y=T.y[i];c.a=T.h[i];c.vx=Math.cos(c.a)*60;c.vy=Math.sin(c.a)*60;c.offT=0}}else if(!c.isP)c.offT=0;
   c.update(dt,this)}
  const nc=this.cars.length;for(let i=0;i<nc;i++)for(let j=i+1;j<nc;j++){const a=this.cars[i],b=this.cars[j];if(a.towed||b.towed)continue;const dx=b.x-a.x,dy=b.y-a.y,dd=Math.hypot(dx,dy);
   const aPit=!!(a.inPit||a.pitS>0||(a.isP&&this.pitAuto>0)),bPit=!!(b.inPit||b.pitS>0||(b.isP&&this.pitAuto>0)),inPitPair=aPit||bPit;
   const aHold=!!(a.hold||a.pitS===3||(a.isP&&this.pit)),bHold=!!(b.hold||b.pitS===3||(b.isP&&this.pit));
   // Wide pit lane non-blocking rule: servicing cars in Working Bay OR cars in separate pit lanes never collide/block exiting traffic!
   if(inPitPair&&(aHold||bHold||Math.abs(a.d-b.d)>=13))continue;
   const limD=inPitPair?20:24;
   if(dd<limD&&dd>.01){const nx=dx/dd,ny=dy/dd,ov=limD-dd;
    if(aHold&&!bHold){b.x+=nx*ov;b.y+=ny*ov}else if(bHold&&!aHold){a.x-=nx*ov;a.y-=ny*ov}else if(!aHold&&!bHold){const hOv=ov*.5;a.x-=nx*hOv;a.y-=ny*hOv;b.x+=nx*hOv;b.y+=ny*hOv}
    const rv=(b.vx-a.vx)*nx+(b.vy-a.vy)*ny;
    if(rv<0){const q=-rv*(inPitPair?.35:.6);if(!aHold){a.vx-=nx*q;a.vy-=ny*q}if(!bHold){b.vx+=nx*q;b.vy+=ny*q}
     const dm=(this.sel&&this.sel.dmg)||'reduced',rvThr=dm==='realistic'?20:28;
     if(!inPitPair&&-rv>rvThr){const h=clamp(.08+(-rv-rvThr)/(dm==='realistic'?300:380),.08,.75);this.hit(a,h,nx,ny);this.hit(b,h,-nx,-ny);if(a.isP||b.isP)this.sfx.crash(clamp(-rv/180,.2,1),h)}}}}
  if(this._pgWarn>0)this._pgWarn-=dt;
  if(this.pitGate){const closed=!!(this.P&&this.pitGateClosed(this.P));const tgt=closed?0:1;this.pitGate.k+=(tgt-this.pitGate.k)*Math.min(1,dt*6);this.pitGate.armPivot.rotation.x=(this.pitGate.ps||1)*this.pitGate.k*1.38;const col=closed?0xff2a2a:0x38e07b;this.pitGate.armMat.color.setHex(col);this.pitGate.lampMat.color.setHex(col)}
  this.cars.forEach(c=>c.prog=c.lap*T.L+T.s[c.idx]);
  const ob=this._orderBuf;ob.length=this.cars.length;for(let k=0;k<this.cars.length;k++)ob[k]=this.cars[k];
  const o=this.order=ob.sort((a,b)=>(b.fin!=null?1e9-b.fin:b.prog)-(a.fin!=null?1e9-a.fin:a.prog));
  const drsAllowed=!this.fia||this.fia.mode==='green';
  o.forEach((c,i)=>{c.pos=i+1;const a=o[i-1];c.gap=a?(a.prog-c.prog)/Math.max(c.spd,100):0;c.drsAv=drsAllowed&&T.inDrs(c.idx)&&c.lap>=1&&!!a&&c.gap<1&&a.prog-c.prog<T.L/2;
   if(c.remote)return;if(!drsAllowed||!T.inDrs(c.idx)||c.brk>.3)c.drs=false;else if(c.drsAv)c.drs=true});
  this.stepFIA(dt);
  for(const c of this.cars)c.sync(this,dt);this.crewUpd(dt);
  if(this.doneT<0){
   if(this.sfx.update)this.sfx.update(P,dt);
   else{
    this.sfx.engine(P.rpm,P.thr,1,P.ersOn&&P.ers>0,dt);
    if(this.lastGear!=null&&P.gear!==this.lastGear&&P.spd>35)this.sfx.shift(P.gear>this.lastGear);
    this.sfx.brake(P.brk>.25&&P.spd>60?P.brk*Math.min(1,P.spd/240):0);
    this.sfx.screech(clamp((P.slip-46)/95,0,1));
   }
   this.lastGear=P.gear;
   if(this.sfx.updatePassing)this.sfx.updatePassing(P,this.cars,T,dt);
  }
  if(this.doneT>=0){
   if(!this.outro){const win=(this.order&&this.order[0])||this.P;this.outro={t:0,win,fan:1};this.sfx.silenceRace();this.sfx.fanfare();this.sfx.playTheme('outro');this.msg('CHEQUERED FLAG! WINNER: '+this.shortName(win));
    if(win&&this.fireworks){
     const FC=[0xffd43b,0xff2d3d,0x38d8ff,0x38ff8c];
     for(let b=0;b<3;b++)this.fireworks.burst(win.x+rnd(-85,85),win.ey+rnd(55,95),win.y+rnd(-85,85),FC[b%FC.length],this.isMob?42:68);
     this.sfx.firework();
    }
    if(!this.trophy){const tg=new THREE.Group(),gold=sm(0xffcc22,.16,.95,.9),base=sm(0x181c26,.4,.3);
     const pd=new THREE.Mesh(new THREE.CylinderGeometry(2.6,3.2,1.6,14),base);pd.position.y=.8;tg.add(pd);
     const stem=new THREE.Mesh(new THREE.CylinderGeometry(.6,1.2,3.2,12),gold);stem.position.y=3.2;tg.add(stem);
     const cup=new THREE.Mesh(new THREE.CylinderGeometry(2.4,1.0,3.4,14),gold);cup.position.y=6.2;tg.add(cup);
     this.trophy=tg;this.scene.add(tg)}}
   this.outro.t+=dt;
   const w=this.outro.win;
   if(w&&this.trophy){this.trophy.position.set(w.x,w.ey+16+Math.sin(this.outro.t*3)*1.2,w.y);this.trophy.rotation.y+=dt*2.4}
   if(w&&Math.random()<.45)this.sparks.emit(w.x+rnd(-9,9),w.ey+rnd(8,18),w.y+rnd(-9,9),rnd(-35,35),rnd(35,95),rnd(-35,35),.75);
   if(this.outro.t>=1.2){this.results()}
  }
 }
 results(){this.state='done2';this.sfx.silenceRace();this.sfx.playTheme('outro');$('hud').style.display='none';const P=this.P,s=this.ser||{q:[],i:0,pts:{},sess:'race'},T=this.T,tn=TRACKS[this.sel.track].n,PTS=[25,18,15,12,10,8,6,4,2,1];
  const tr=(a,b,c,d,me)=>`<tr${me?' style="font-weight:700;background:rgba(255,59,48,.22)"':''}><td>${a}</td><td>${b}</td><td>${c}</td><td>${d}</td></tr>`,sw=c=>`<img class="lg" src="${logo(c.team)}"> ${TEAMS[c.team].n}${c.isTeammate?' · '+(DR[c.team][c.drv][0])+' (2nd)':c.pname?' · '+c.pname:c.drv!=null?' · '+DR[c.team][c.drv][0]:''}`;
  let h,nxt='',winCar=this.P,cInfo=null;const solo=this.cars.length===1&&!this.mp,rd=s.q.length>1?`Round ${s.i+1}/${s.q.length} · `:'';
  if(!solo){const o=[...this.cars].sort((a,b)=>(a.fin!=null?a.fin:1e8-a.prog)-(b.fin!=null?b.fin:1e8-b.prog));winCar=o[0]||this.P;if(!this.mp)o.forEach((c,i)=>{s.pts[c.team]=(s.pts[c.team]||0)+(PTS[i]||0)});
   if(this.career&&this.career.activeRace&&!this.mp)cInfo=this.career.onRaceFinish(this,o);
   h=`<h2>${rd}${tn} · ${cInfo?(cInfo.mode==='career_story'?'Career Ch.'+cInfo.ch.ch:'Career GP R'+(cInfo.roundIdx+1)+'/9'):'Race'}</h2><p>You finished <b>P${o.indexOf(P)+1}</b>${this.pen?' (+5s jump start)':''} · best ${fmt(P.best)} · top ${Math.round(P.topV)} km/h · pits ${P.pits}</p><table><tr><th>Pos</th><th>Driver / Team</th><th>Time</th><th>Pts</th></tr>${o.map((c,i)=>tr(i+1,sw(c),c.fin!=null?(i?'+'+(c.fin-o[0].fin).toFixed(3):fmt(c.fin)):'—',this.mp?'':PTS[i]||0,c.isP)).join('')}</table>`}
  else{const dm=this.diffMul(),L=TEAMS.map((m,i)=>({i,t:i==this.sel.team?P.best:T.R*(.975/(m.s*dm))+Math.random()*.5})).sort((a,b)=>a.t-b.t),pos=L.findIndex(q=>q.i==this.sel.team)+1;this.gridPos=pos-1;
   const dc=this.dailyActive;
   if(dc){
    const beat=P.best<1e8&&P.best<=dc.targetSec;
    if(beat){try{localStorage.setItem('apexgp3d.daily.'+dc.key,'1')}catch(e){}}
    this.syncDailyUI();
    h=`<h2>⚡ Daily Challenge · ${dc.trackName}</h2><div class="cr-res-banner">${beat?`🏆 CHALLENGE BEATEN! Best ${fmt(P.best)} ≤ Target ${fmt(dc.targetSec)} · +${dc.pts} PTS EARNED!`:`Target: ${fmt(dc.targetSec)} · Your best: ${P.best<1e8?fmt(P.best):'NO TIME'} — Try again!`}</div><p>Top speed ${Math.round(P.topV)} km/h · ${P.laps.length?'Laps: '+P.laps.map(fmt).join(' | '):'No timed laps completed'}</p>`;
   }else{
    h=`<h2>${rd}${tn} · ${s.sess==='quali'?'Qualifying':'Practice'}</h2><p>Best lap <b>${fmt(P.best)}</b> · top ${Math.round(P.topV)} km/h${s.sess==='quali'?` · grid slot <b>P${pos}</b>`:''}</p><table><tr><th>#</th><th>Team</th><th>Best</th><th>Gap</th></tr>${L.map((q,k)=>tr(k+1,sw({team:q.i,drv:q.i==this.sel.team?this.sel.drv:null}),fmt(q.t),q.t<1e8?(k?'+'+(q.t-L[0].t).toFixed(3):''):'NO TIME',q.i==this.sel.team)).join('')}</table><p>${P.laps.length?'Laps: '+P.laps.map(fmt).join(' | '):'No timed laps completed'}</p>`;
    if(s.sess==='practice')nxt=s.fullEvent?'<button class="btn big go" id="rQ">Next: Qualifying ›</button><button class="btn big" id="rR2">Skip to Race</button>':'<button class="btn big go" id="rR2">Start Race</button>';
    else if(s.sess==='quali')nxt=`<button class="btn big go" id="rR">Start Race (P${pos})</button>`;
   }}
  if(!this.outro)this.outro={t:0,win:winCar,fan:1};else this.outro.win=winCar;
  if(cInfo){
   if(cInfo.mode==='career_story'){
    h+=`<div class="cr-res-banner">${cInfo.hit?`✓ Target Met (P${cInfo.pos} ≤ Top ${cInfo.ch.targetPos})! Watch post-race team story.`:`Target: ${cInfo.ch.targetTxt} (finished P${cInfo.pos}). Watch debrief or Race Again.`}</div>`;
    nxt='<button class="btn big go" id="rStory">🎬 Post-Race Story ›</button><button class="btn big" id="rCareer">Career Hub</button>';
   }else if(cInfo.mode==='career_gp'){
    h+=`<div class="cr-res-banner">+${cInfo.ptsScored} pts · Teammate ${cInfo.mateName}: P${cInfo.matePos||'—'} · WDC <b>P${cInfo.wdcRank}</b> · WCC <b>P${cInfo.wccRank}</b></div>`;
    nxt=cInfo.gpDone?'<button class="btn big go" id="rStory">🏆 Season Finale Story ›</button><button class="btn big" id="rCareer">Standings</button>':`<button class="btn big go" id="rNextGP">Next Round (R${cInfo.roundIdx+2}/9) ›</button><button class="btn big" id="rCareer">Career Hub</button>`;
   }
  }
  const more=!cInfo&&!this.mp&&s.i<s.q.length-1;
  if(!cInfo&&!this.mp&&s.q.length>1&&s.sess==='race'){const e=Object.entries(s.pts).sort((a,b)=>b[1]-a[1]);h+=`<h3>Championship${more?' (R'+(s.i+1)+')':''}</h3><table>${e.map((x,k)=>tr(k+1,sw({team:+x[0]}),x[1]+' pts','',+x[0]==this.sel.team)).join('')}</table>`}
  const again=!this.mp?'<button class="btn big" id="rAg">Race Again</button>':'';
  $('resin').innerHTML=h+'<div class="rbtns">'+nxt+(more?`<button class="btn big${s.sess==='race'?' go':''}" id="rn2">${s.sess==='race'?'Next Circuit ›':'Skip Circuit ›'}</button>`:'')+again+'<button class="btn big" id="rFb">💬 Feedback</button><button class="btn big" id="rm">Main Menu</button></div>';
  $('res').classList.add('split');$('res').style.display='flex';
  this.syncModalStack();
  if($('winBadge')){$('wbName').textContent='🏆 WINNER · '+this.shortName(winCar)+' ('+TEAMS[winCar.team].n+')';$('wbSub').textContent='CELEBRATION OUTLAP · LIVE BROADCAST';$('winBadge').style.display='flex'}
  if($('rStory'))$('rStory').onclick=()=>this.career.playPostRaceStory(this,cInfo);
  if($('rCareer'))$('rCareer').onclick=()=>{this.career.tab=cInfo&&cInfo.mode==='career_gp'?'standings':'story';this.quitToCareer()};
  if($('rNextGP'))$('rNextGP').onclick=()=>{if(!this.fading)this.career.startGPRound(this,cInfo.roundIdx+1)};
  $('rm').onclick=()=>this.quit();if($('rFb'))$('rFb').onclick=()=>this.openFeedback(true);if($('rAg'))$('rAg').onclick=()=>{if(this.fading)return;this.runNext()};if($('rn2'))$('rn2').onclick=()=>{if(this.fading)return;s.i++;s.sess=s.base||'race';this.runNext()};if($('rR'))$('rR').onclick=()=>{if(this.fading)return;s.sess='race';this.runNext()};if($('rQ'))$('rQ').onclick=()=>{if(this.fading)return;s.sess='quali';this.runNext()};if($('rR2'))$('rR2').onclick=()=>{if(this.fading)return;s.sess='race';this.runNext()}}

 nextCam(){this.view=(this.view+1)%5;const nm=['WIDE CHASE','CLOSE 3RD-PERSON','T-CAM ONBOARD','HALO COCKPIT','EAGLE EYE'][this.view];this.msg('CAMERA: '+nm);const cb=$('camb');if(cb)cb.textContent='Cam: '+['Chase','Close 3P','T-Cam','Halo','Eagle'][this.view]+' (C)'}
  /* ---------- camera + HUD ---------- */
 frame(dt,alpha){
  const a=alpha!=null?clamp(alpha,0,1):1;
  // Sub-frame visual interpolation: eliminates 60Hz fixed-step micro-stutter on 60/90/120/144/240Hz+ screens
  for(const c of this.cars){
   if(c.px==null){c.px=c.x;c.py=c.y;c.pa=c.a;c.pey=c.ey}
   const rx=c.px+(c.x-c.px)*a,ry=c.py+(c.y-c.py)*a,ra=c.pa+angd(c.a,c.pa)*a,rey=c.pey+(c.ey-c.pey)*a;
   c.rx=rx;c.ry=ry;c.ra=ra;c.rey=rey;
   if(c.o&&c.o.g){c.o.g.position.set(rx,rey+c.pitL,ry);c.o.g.rotation.y=-ra}
  }
  const cam=this.camera,T=this.T,P=this.P,race=P&&this.state!=='menu';let fx,fy,fz;
  if(!race){this.mc(dt);fx=cam.position.x;fy=cam.position.y;fz=cam.position.z}
  else if(this.outro){
   const w=this.outro.win,ot=this.outro.t,shot=Math.floor(ot/4.5)%3,wx=w.rx!=null?w.rx:w.x,wy=w.ry!=null?w.ry:w.y,wey=w.rey!=null?w.rey:w.ey,wa=w.ra!=null?w.ra:w.a,ca=Math.cos(wa),sa=Math.sin(wa);
   const vw=Math.max(1,(window.visualViewport&&window.visualViewport.width)||innerWidth),vh=Math.max(1,(window.visualViewport&&window.visualViewport.height)||innerHeight);
   if(this.state==='done2')cam.setViewOffset(vw,vh,-vw*.22,0,vw,vh);else cam.clearViewOffset();
   if(shot===0){
    // Heroic low front-3/4 broadcast tracking shot during winning outlap
    const side=Math.sin(ot*.35)>=0?1:-1;
    cam.position.set(wx+ca*54-sa*side*26,wey+12,wy+sa*54+ca*side*26);
    cam.lookAt(wx,wey+4,wy);
   }else if(shot===1){
    // Sweeping low side-profile chase highlighting livery & spinning wheels
    const ang=wa+Math.PI*.72+Math.sin(ot*.6)*.22;
    cam.position.set(wx+Math.cos(ang)*52,wey+14,wy+Math.sin(ang)*52);
    cam.lookAt(wx+ca*10,wey+4,wy+sa*10);
   }else{
    // Elevated helicopter celebration orbit
    const ang=wa+Math.PI+ot*.55;
    cam.position.set(wx+Math.cos(ang)*78,wey+34,wy+Math.sin(ang)*78);
    cam.lookAt(wx,wey+5,wy);
   }
   cam.fov+=(56-cam.fov)*Math.min(1,dt*4);cam.updateProjectionMatrix();
   if(P.o&&P.o.helm)P.o.helm.visible=true;fx=wx;fy=wey;fz=wy;
  }
  else{const px=P.rx!=null?P.rx:P.x,py=P.ry!=null?P.ry:P.y,pey=P.rey!=null?P.rey:P.ey,pa=P.ra!=null?P.ra:P.a;
   const f=Math.min(1,P.spd/470),o=P.o.g;this.cam.a+=angd(pa,this.cam.a)*(1-Math.exp(-dt*7.5));let fov=this.set.fov;
   if(this.view===0){const ca=Math.cos(this.cam.a),sa=Math.sin(this.cam.a),sh=f*f*.45+(P.ersOn&&P.ers>0?.28:0);fov+=20*f+(P.ersOn?4:0);
    cam.position.set(px-ca*68+rnd(-sh,sh),pey+21+rnd(-sh,sh),py-sa*68+rnd(-sh,sh));cam.lookAt(px+ca*36,pey+5,py+sa*36)}
   else if(this.view===1){const ca=Math.cos(this.cam.a),sa=Math.sin(this.cam.a),sh=f*f*.32+(P.ersOn&&P.ers>0?.22:0);fov+=16*f+(P.ersOn?4:0);
    // Close Third-Person Cam: tight behind rear wing for visceral F1 speed feel
    cam.position.set(px-ca*40+rnd(-sh,sh),pey+13.2+rnd(-sh,sh),py-sa*40+rnd(-sh,sh));cam.lookAt(px+ca*48,pey+4.5,py+sa*48)}
   else if(this.view===2){fov=this.set.fov+10+12*f+(P.ersOn?3:0);o.updateMatrixWorld(true);const lat=clamp(P.steer*-.45,-.45,.45),sh=f*.09;
    const e=o.localToWorld(this._v1.set(-2.6,7.65,-.75+lat)),t=o.localToWorld(this._v2.set(92,4.4,lat*2));cam.position.set(e.x+rnd(-sh,sh),e.y+rnd(-sh,sh),e.z);cam.lookAt(t)}
   else if(this.view===3){fov=this.set.fov+14+10*f;o.updateMatrixWorld(true);const sh=f*.11;
    const e=o.localToWorld(this._v1.set(-.6,5.35,0)),t=o.localToWorld(this._v2.set(92,4.6,0));cam.position.set(e.x+rnd(-sh,sh),e.y+rnd(-sh,sh),e.z);cam.lookAt(t)}
   else{const ca=Math.cos(this.cam.a),sa=Math.sin(this.cam.a);cam.position.set(px-ca*145,pey+290,py-sa*145);cam.lookAt(px+ca*48,pey,py+sa*48);fov=this.set.fov-10}
   cam.fov+=(fov-cam.fov)*Math.min(1,dt*6);if(Math.abs(cam.fov-(this._lastFov||0))>.008){this._lastFov=cam.fov;cam.updateProjectionMatrix()}if(P.o&&P.o.helm)P.o.helm.visible=this.view!==3;fx=px;fy=pey;fz=py}
  // In-race sightline visibility: hide 3D driver name tags on cars behind the player (show only cars ahead or beside)
  if(race&&!this.outro&&P){
   const px=P.rx!=null?P.rx:P.x,py=P.ry!=null?P.ry:P.y,pa=P.ra!=null?P.ra:P.a,pCa=Math.cos(pa),pSa=Math.sin(pa);
   for(let k=0;k<this.cars.length;k++){
    const c=this.cars[k];if(c===P||!c.o||!c.o.lbl)continue;
    const dx=(c.rx!=null?c.rx:c.x)-px,dy=(c.ry!=null?c.ry:c.y)-py,d2=dx*dx+dy*dy,fwd=dx*pCa+dy*pSa;
    c.o.lbl.visible=fwd>=-18&&d2<422500;
   }
  }else{
   for(let k=0;k<this.cars.length;k++){const c=this.cars[k];if(c.o&&c.o.lbl)c.o.lbl.visible=true}
  }
  // Dynamic tunnel darkening & interior lighting when inside enclosed tunnel (e.g. Monaco)
  {const inTun=!!(race&&T.tun&&((P.idx-T.tun[0]+T.N)%T.N)<T.tun[1]);
   this.tunK+=((inTun?1:0)-this.tunK)*Math.min(1,dt*5);
   if(this.baseSun!=null){this.sun.intensity=this.baseSun*(1-.82*this.tunK);this.hemi.intensity=this.baseHemi*(1-.62*this.tunK);this.pl.intensity=this.basePl+1.65*this.tunK}}
  this.dome.position.copy(cam.position);
  // Snap shadow frustum to 4-unit grid to eliminate shadow shimmer & stabilize shadow map texels
  const sfx=Math.round(fx*.25)*4,sfz=Math.round(fz*.25)*4;
  this.sun.target.position.set(sfx,fy,sfz);this.sun.position.set(sfx+300,fy+520,sfz+200);this.pl.position.set(fx,fy+150,fz);
  // Dynamic speed-reactive racing line: recompute colors on physics steps (saves GPU buffer uploads at 120 FPS)
  {const rl=this.rl;if(rl){const m=this.sel.ln,on=!!(race&&this.state!=='done2'&&m!=='off'),f=on&&m==='full',c=on&&m==='corner';rl.core.visible=rl.halo.visible=f;rl.coreC.visible=rl.haloC.visible=c;
   if(on&&this._rlDirty){this._rlDirty=false;const N=T.N,s0=(P.idx+1)%N,cnt=rl.n,v=P.spd,gm=f?rl.core:rl.coreC,hm=f?rl.halo:rl.haloC,ca=gm.geometry.attributes.color,ha=hm.geometry.attributes.color;
    let dist=0;
    for(let q=0;q<cnt;q++){const k=s0+q,j=k%N;dist+=T.ds[(j+N-1)%N];
     const vt=T.vl[j];let h=0;
     if(v>vt*.95){const req=(v*v-vt*vt)/(2*Math.max(dist,22));h=clamp(req/145,0,1);if(v>vt*1.12&&q<14)h=Math.max(h,clamp((v-vt)/(vt*.35),0,1))}
     let r,g,b;
     if(h<.5){const u=h*2;r=.18+u*.82;g=1.0-u*.24;b=.48*(1-u)+.12*u}
     else{const u=(h-.5)*2;r=1.0;g=.76*(1-u)+.17*u;b=.12*(1-u)+.17*u}
     const base=k*12;
     for(let vv=0;vv<4;vv++){const o=base+vv*3;ca.array[o]=r;ca.array[o+1]=g;ca.array[o+2]=b;ha.array[o]=r*.5;ha.array[o+1]=g*.5;ha.array[o+2]=b*.5}}
    ca.needsUpdate=true;ha.needsUpdate=true;
    gm.geometry.setDrawRange(s0*6,cnt*6);hm.geometry.setDrawRange(s0*6,cnt*6)}}}
  this.sparks.step(dt,300);this.ersP.step(dt,-20);if(this.smoke)this.smoke.step(dt,-16);if(this.fire)this.fire.step(dt,-35);if(this.fireworks)this.fireworks.step(dt);this.stepDebris(dt);if(this.flyer)this.flyer.rotation.z+=dt*.08;if(this.skD){this.skM.geometry.attributes.position.needsUpdate=true;this.skD=false}
  if(this.prof.crowdWave&&this.crowdWaves&&this.crowdWaves.length){const tt=performance.now()*.0065;for(const w of this.crowdWaves){w.g.position.y=Math.abs(Math.sin(tt+w.ph))*(w.flag?1.6:1.25)}}
 }
 mc(dt){const T=this.T,cam=this.camera,cs=this.cars;if(!cs.length)return;
  // Dynamic Multi-Car Broadcast Director: hunts close wheel-to-wheel overtake battles & cycles randomly across cars (never locked on 1 driver!)
  this.mt-=dt;
  if(this.mt<=0||!this._mcCar||!cs.includes(this._mcCar)){
   this.mt=rnd(4.8,7.4);
   // Detect closest wheel-to-wheel overtake battle pair on track
   let bestPair=null,bestGap=95;
   for(let i=0;i<cs.length;i++)for(let j=i+1;j<cs.length;j++){
    const a=cs[i],b=cs[j],dd=Math.hypot(a.x-b.x,a.y-b.y);
    if(dd<bestGap&&(a!==this._mcCar||b!==this._mcCar2)){bestGap=dd;bestPair=[a,b]}
   }
   if(bestPair&&Math.random()<.68){this._mcCar=bestPair[0];this._mcCar2=bestPair[1]}
   else{
    const pool=cs.filter(c=>!this._mcRecent.includes(c));
    const pick=(pool.length?pool:cs)[Math.random()*(pool.length?pool.length:cs.length)|0];
    this._mcCar=pick;this._mcCar2=null;
   }
   this._mcRecent.push(this._mcCar);if(this._mcRecent.length>3)this._mcRecent.shift();
   this.mCam=Math.random()*4|0;
   const L0=this._mcCar,i=(L0.idx+44+(Math.random()*36|0))%T.N;
   this.mCamPos=T.at(i,(Math.random()<.5?-1:1)*rnd(36,52));this.ang=rnd(0,TAU);
  }
  const L=this._mcCar,B=this._mcCar2;
  const lx=L.rx!=null?L.rx:L.x,ly=L.ry!=null?L.ry:L.y,ley=L.rey!=null?L.rey:L.ey,la=L.ra!=null?L.ra:L.a;
  const tx=B?(lx+(B.rx!=null?B.rx:B.x))*.5:lx,ty=B?(ly+(B.ry!=null?B.ry:B.y))*.5:ly,tey=B?(ley+(B.rey!=null?B.rey:B.ey))*.5:ley;
  this._mcTgt.lerp(this._v2.set(tx,tey+4.5,ty),Math.min(1,dt*8));
  const ca=Math.cos(la),sa=Math.sin(la);let fov=58;
  if(this.mCam===0&&this.mCamPos){cam.position.set(this.mCamPos.x,this.mCamPos.y+18,this.mCamPos.z);cam.lookAt(this._mcTgt);fov=B?38:34}
  else if(this.mCam===1){const p=this._v1.set(tx-ca*82-sa*34,tey+15,ty-sa*82+ca*34);cam.position.lerp(p,Math.min(1,dt*5));cam.lookAt(tx+ca*36,tey+4.5,ty+sa*36);fov=68}
  else if(this.mCam===2){const p=this._v1.set(tx+ca*72+sa*28,tey+11,ty+sa*72-ca*28);cam.position.lerp(p,Math.min(1,dt*5));cam.lookAt(this._mcTgt);fov=50}
  else{this.ang+=dt*.36;cam.position.set(tx+Math.cos(this.ang)*215,tey+82,ty+Math.sin(this.ang)*215);cam.lookAt(this._mcTgt);fov=54}
  cam.fov+=(fov-cam.fov)*Math.min(1,dt*3);if(Math.abs(cam.fov-(this._lastFov||0))>.008){this._lastFov=cam.fov;cam.updateProjectionMatrix()}}
 hud(dt){
  const P=this.P;if(!P||this.state==='menu'||this.state==='done2')return;
  const H=this._h||(this._h={spd:$('spd'),gear:$('gear'),rev:[...$('rev').children],ers:$('ers'),ersPct:$('ersPct'),gripVal:$('gripVal'),rpmVal:$('rpmVal'),drs:$('drs'),thrb:$('thrb'),brkb:$('brkb'),tyb:$('tyb'),tinfo:$('tinfo'),lapi:$('lapi'),fx:$('fx'),pitLim:$('pitLim'),svc:$('svc'),svb:$('svb'),svt:$('svt'),svd:[0,1,2,3].map(j=>$('sv'+j)),tower:$('tower'),tmPos:$('tmPos'),tmCur:$('tmCur'),tmBest:$('tmBest'),tmPrev:$('tmPrev'),tmSec:[1,2,3].map(n=>$('tmS'+n)),engTemp:$('engTemp'),mfdWarn:$('mfdWarn'),mfdC:['fl','fr','rl','rr'].map(k=>$('mfd_'+k)),mp:{fw:$('mp_fw'),rw:$('mp_rw'),flr:$('mp_flr'),sl:$('mp_sl'),sr:$('mp_sr'),eng:$('mp_eng'),t0:$('mp_t0'),t1:$('mp_t1'),t2:$('mp_t2'),t3:$('mp_t3')}});
  const hs=this._hs,mob=this.isMob||document.body.classList.contains('touch');
  this.tw+=dt;if(this.lnS!==this.sel.ln){this.lnS=this.sel.ln;this.lnTxt()}
  this.mmT=(this.mmT||0)+dt;if(this.mmT>=this.prof.mmMs/1000){this.mmT=0;this.mmDraw()}
  if(this.syncFIAHud)this.syncFIAHud();
  // Throttle non-critical HUD DOM writes to avoid layout thrashing (12.5Hz mobile / 30Hz desktop)
  this._hudT+=dt;if(this._hudT<this.prof.hudMs/1000)return;this._hudT=0;
  const spd=Math.round(P.spd*.72);if(hs.spd!==spd){hs.spd=spd;H.spd.textContent=spd}
  const gr=(P.vx*Math.cos(P.a)+P.vy*Math.sin(P.a))<-3?'R':P.spd<3?'N':P.gear;if(hs.gr!==gr){hs.gr=gr;H.gear.textContent=gr}
  const revN=Math.max(0,Math.min(15,Math.floor((P.rpm+.02)*15)));
  if(hs.revN!==revN){hs.revN=revN;for(let i=0;i<15;i++)H.rev[i].style.background=i<revN?(i<5?'#2de05a':i<10?'#ff2a2a':'#3aa0ff'):'rgba(255,255,255,.18)';
   const arc=H.rpmArc||(H.rpmArc=$('rpmArc'));if(arc){const pct=clamp(Math.round(P.rpm*100),4,100);arc.style.strokeDashoffset=100-pct;arc.style.stroke=pct>84?'#ff2d3d':pct>56?'#f5b800':'#22e066'}
  }
  const ersW=Math.round(P.ers);if(hs.ersW!==ersW){hs.ersW=ersW;H.ers.style.width=ersW+'%';if(H.ersPct)H.ersPct.textContent=ersW+'%'}
  if(H.rpmVal){const rV=Math.round(3200+P.rpm*9800);if(hs.rV!==rV){hs.rV=rV;H.rpmVal.textContent=rV}}
  if(H.gripVal){const gP=P.gripPct||100;if(hs.gP!==gP){hs.gP=gP;H.gripVal.textContent='GRIP '+gP+'%';H.gripVal.style.color=gP<55?'#ff2d3d':gP<80?'#f5b800':'#38bdf8'}}
  const drsS=P.drs?2:P.drsAv?1:0;if(hs.drsS!==drsS){hs.drsS=drsS;H.drs.className=P.drs?'o':'';H.drs.textContent=P.drs?'DRS OPEN':P.drsAv?'DRS READY':'AUTO-DRS'}
  if(!mob){
   const tw=Math.round(P.thr*100),bw=Math.round(P.brk*100);
   if(H.thrb&&hs.tw!==tw){hs.tw=tw;H.thrb.style.width=tw+'%'}
   if(H.brkb&&hs.bw!==bw){hs.bw=bw;H.brkb.style.width=bw+'%'}
  }
  if(hs.tire!==P.tire){hs.tire=P.tire;H.tyb.textContent=P.tire;H.tyb.style.background=hex(TIRES[P.tire].c)}
  if(this.pit){const p=Math.min(1,this.pit.t/3),nc=hex(TIRES[P.tire].c);H.svc.style.display='block';H.svd.forEach((e,i)=>{const on=p>=.5+i*.05;e.style.background=on?nc:p>.12?'#e8a317':'#555'});H.svt.textContent=this.pit.wait>0?'HOLD · TRAFFIC':p<.12?'JACKS UP':p<.5?'TYRES OFF':p<.65?'NEW TYRES ON':p<.9?(this.pit.wf?'WING CHECKED':'WING'):'RELEASE';H.svb.style.width=Math.min(100,p*100)+'%'}else if(H.svc.style.display!=='none')H.svc.style.display='none';
  if(!mob){
   const ti=`${TIRES[P.tire].n} · wear ${Math.round(P.wear*100)}% · wing ${Math.round((1-P.dmg)*100)}%${P.inPit?' · PIT LIMITER 80':''}${this.pit?' · PIT '+(3-this.pit.t).toFixed(1)+'s':''}${P.bAs>.05?' · AUTO-BRAKE':''}${P.eAs?' · ERS AUTO':''} · ${Math.round(this.fps||0)} fps`;
   if(hs.ti!==ti){hs.ti=ti;H.tinfo.textContent=ti}
  }
  if(H.pitLim){const plOn=!!(P.inPit||this.pitAuto);if(hs.plOn!==plOn){hs.plOn=plOn;H.pitLim.classList.toggle('on',plOn)}}
  let lapTxt;
  if(this.isPrac){
   const rem=Math.max(0,this.pracLim-this.raceT),mm=Math.floor(rem/60),ss=String(Math.floor(rem%60)).padStart(2,'0');
   lapTxt=`PRACTICE · LAP ${Math.max(P.lap+1,1)} · ${mm}:${ss} LEFT${!mob&&P.best<1e8?' · BEST '+fmt(P.best):''}`;
  }else{
   lapTxt=`LAP ${Math.min(Math.max(P.lap+1,1),this.laps)}/${this.laps} · P${P.pos||1} · ${this.state==='race'?fmt(this.raceT-P.lapStart):'0:00.000'}${!mob&&P.best<1e8?' · BEST '+fmt(P.best):''}`;
  }
  if(hs.lapTxt!==lapTxt){hs.lapTxt=lapTxt;H.lapi.textContent=lapTxt}
  if(H.tmPos){const tpTxt='P'+(P.pos||1)+'/'+(this.cars.length||11),tcTxt=this.state==='race'?fmt(this.raceT-P.lapStart):'0:00.000',tbTxt=P.best<1e8?fmt(P.best):'—',tvTxt=P.prevLap?fmt(P.prevLap):'—';if(hs.tpTxt!==tpTxt){hs.tpTxt=tpTxt;H.tmPos.textContent=tpTxt}if(hs.tcTxt!==tcTxt){hs.tcTxt=tcTxt;H.tmCur.textContent=tcTxt}if(hs.tbTxt!==tbTxt){hs.tbTxt=tbTxt;H.tmBest.textContent=tbTxt}if(hs.tvTxt!==tvTxt){hs.tvTxt=tvTxt;H.tmPrev.textContent=tvTxt}
   if(H.tmSec&&P.secTimes){for(let s=0;s<3;s++){const el=H.tmSec[s];if(!el)continue;const stv=P.secTimes[s];const cls=stv>0?(s===P.curSec?'y':'g'):'';if(el.className!==cls)el.className=cls}}
  }
  if(H.engTemp){
   const eT=Math.round(P.engineTemp||98);if(hs.eT!==eT){hs.eT=eT;H.engTemp.textContent=eT+'°C';H.engTemp.style.color=eT>122?'#ff2d3d':eT>110?'#f5b800':'#38bdf8'}
   const dp=P.dmgParts||{},wl=P.wheelsLost||[],dC=v=>v>=.72?'#ff2a2a':v>=.42?'#ff6b1a':v>=.16?'#f5b800':'#22e066';
   const mp=H.mp;
   if(mp.fw)mp.fw.setAttribute('fill',P._fwOff?'#334155':dC(dp.fw||0));
   if(mp.rw)mp.rw.setAttribute('fill',P._rwOff?'#334155':dC(dp.rw||0));
   if(mp.flr)mp.flr.setAttribute('fill',dC(dp.floor||0));
   if(mp.sl)mp.sl.setAttribute('fill',dC(dp.sideL||0));
   if(mp.sr)mp.sr.setAttribute('fill',dC(dp.sideR||0));
   if(mp.eng)mp.eng.setAttribute('fill',dC(dp.engine||0));
   const wP=[dp.fl||0,dp.fr||0,dp.rl||0,dp.rr||0],tWear=Math.round(P.wear*100);
   for(let q=0;q<4;q++){
    const tEl=mp['t'+q],tt=Math.round((P.tyreTemp&&P.tyreTemp[q])||78),bt=Math.round((P.brakeTemp&&P.brakeTemp[q])||310);
    const tCol=wl[q]?'#ff2a2a':tt>116?'#ff2d3d':tt>106?'#f5b800':tt<74?'#38bdf8':'#22e066';
    if(tEl){tEl.setAttribute('fill',wl[q]?'#1e293b':wP[q]>.35?dC(wP[q]):tCol);tEl.setAttribute('opacity',wl[q]?'0.25':'1')}
    const mc=H.mfdC&&H.mfdC[q];
    if(mc){const mk=tt+'|'+tWear+'|'+bt+'|'+(wl[q]?1:0);if(mc.dataset.k!==mk){mc.dataset.k=mk;mc.children[0].textContent=wl[q]?'OUT':tt+'°';mc.children[0].style.color=tCol;mc.children[1].textContent='W'+tWear+'%';mc.children[2].textContent=bt+'°';mc.children[2].style.color=bt>720?'#ff2d3d':bt>520?'#f59e0b':'#94a3b8'}}
   }
   if(H.mfdWarn){const bad=P.dmg>.28||wl.some(Boolean)||eT>122;H.mfdWarn.className=bad?'mfd-warn':'mfd-ok';H.mfdWarn.textContent=wl.some(Boolean)?'BOX!':bad?'DMG':'OK'}
  }
  if(this.prof.fxVignette&&H.fx){H.fx.classList.toggle('ers',!!(P.ersOn&&P.ers>0&&P.spd>100));H.fx.classList.toggle('fast',!(P.ersOn&&P.ers>0)&&P.spd*0.72>270)}
  if(this.pylon&&this.order){this.pylon.t+=dt;if(this.pylon.t>.35){this.pylon.t=0;const x=this.pylon.cv.getContext('2d');x.fillStyle='#0b0f18';x.fillRect(0,0,128,256);x.fillStyle='#ff2d3d';x.fillRect(0,0,128,32);x.fillStyle='#fff';x.font='900 18px Arial';x.textAlign='center';x.fillText('APEX GP',64,22);
   this.order.slice(0,5).forEach((c,i)=>{const y=42+i*42;x.fillStyle=hex(TEAMS[c.team].c);x.fillRect(6,y,8,30);x.fillStyle='#fff';x.font='800 20px Arial';x.textAlign='left';x.fillText((i+1)+' '+TEAMS[c.team].a,20,y+22)});this.pylon.tx.needsUpdate=true}}
  if(this.tw>(mob?.22:.12)&&this.order){this.tw=0;const rows=H.tower.children,o=this.order;for(let i=0;i<o.length;i++){const c=o[i],r=rows[i];if(!r)continue;r.className='tr'+(c.isP?' me':'')+(mob&&i>=5&&!c.isP?' mhid':'');r.children[0].textContent=i+1;const lg=r.children[1];if(lg.dataset.t!=c.team){lg.dataset.t=c.team;lg.src=logo(c.team)}r.children[2].textContent=this.driverCode(c);const ty=r.children[3];if(ty.dataset.ty!==c.tire){ty.dataset.ty=c.tire;ty.textContent=c.tire;ty.className='ty '+c.tire}r.children[4].textContent=c.dnf?'DNF':c.fin!=null?'FIN':(c.pitS>0||(c.isP&&c.inPit))?'PIT':i?'+'+((o[0].prog-c.prog)/330).toFixed(1):'LEADER'}}
 }
 loop(t){requestAnimationFrame(this._loop);
  // 120 FPS native support + optional battery/thermal cap (60/90 FPS) with zero per-frame closure allocations
  const cap=this.set.fpsCap||120;
  if(cap<120&&this._lastRender&&(t-this._lastRender)<(1000/cap-1.2))return;
  this._lastRender=t;
  const raw=(t-this.last)/1000||.0083;this.last=t;this.fps=(this.fps||60)*.92+Math.min(360,1/Math.max(raw,.001))*.08;
  // Decoupled 60Hz fixed-timestep physics + 60Hz rAF jitter snap (eliminates Chrome/Edge/Safari 0-step/2-step micro-stutter)
  const dt=Math.abs(raw-NET_CFG.fixedDt)<.0022?NET_CFG.fixedDt:Math.min(.1,raw);
  this.acc=Math.min(this.acc+dt,NET_CFG.fixedDt*NET_CFG.maxSubSteps);
  if(this.acc<NET_CFG.fixedDt&&NET_CFG.fixedDt-this.acc<.0012)this.acc=NET_CFG.fixedDt;
  try{
   let stepped=false;
   while(this.acc>=NET_CFG.fixedDt){
    for(let k=0;k<this.cars.length;k++){const c=this.cars[k];c.px=c.x;c.py=c.y;c.pa=c.a;c.pey=c.ey}
    this.update(NET_CFG.fixedDt);this.acc-=NET_CFG.fixedDt;stepped=true;
   }
   if(stepped){this._rlDirty=true;this._shTick=(this._shTick||0)+1;if(this.set.shadows&&(this._shTick&1)===0)this.r.shadowMap.needsUpdate=true}
  }catch(e){this.err(e)}
  const alpha=this.state==='paused'?1:clamp(this.acc/NET_CFG.fixedDt,0,1);
  try{this.frame(dt,alpha)}catch(e){this.err(e)}
  try{this.hud(dt)}catch(e){this.err(e)}
  if(this.set.dbg&&$('netDbg')){this._dbgT=(this._dbgT||0)+dt;if(this._dbgT>=.25){this._dbgT=0;$('netDbg').textContent=`${(this.isMob?'MOB':'PC')} · ${Math.round(this.fps)} FPS (${(this.set.gfx||'balanced').toUpperCase()}/${cap>=120?'120+':cap})${this.mp?` · ${this.netHz} Hz · ${Math.round(this.rtt)} ms`:' · OFFLINE'}`}}
  try{if(!this.ctxLost){if(this.showMode&&this.show){this.showStep(dt);this.r.render(this.show.sc,this.show.cam)}else this.r.render(this.scene,this.camera)}}catch(e){this.err(e)}
  try{this.perf(raw)}catch(e){this.err(e)}}
 err(e){console.error(e);const m=String(e&&e.message||e),n=(this.errN=(this.errN||0)+1);if(n<=3||m!==this.errM){this.errM=m;try{const b=$('err');b.textContent='ERROR: '+m;b.style.display='block'}catch(x){}}}
 perf(raw){if(this.state!=='race'&&this.state!=='lights'){this.slowT=0;return}this.slowT=raw>.028?(this.slowT||0)+raw:Math.max(0,(this.slowT||0)-raw*2);
  if(this.slowT>2.0&&(this.pfl||0)<4){this.slowT=0;const L=this.pfl=(this.pfl||0)+1,R=this.r;
   if(L===1&&this.set.shadows){this.set.shq='off';this.set.shadows=false;this.applyVis(false);this.msg('AUTO-PERF: SHADOWS OFF FOR SMOOTHER FPS')}
   else if(L===2&&this.set.rt){this.set.rt=false;this.applyVis(false);this.msg('AUTO-PERF: REFLECTIONS OPTIMIZED')}
   else if(L===3){this.set.res=Math.min(this.set.res||1,.8);R.setPixelRatio(.78);this.resize();this.msg('AUTO-PERF: RESOLUTION SCALED FOR 60 FPS')}
   else{this.camera.far=3400;this.camera.updateProjectionMatrix();this.scene.fog.far=2800;this.msg('AUTO-PERF: VIEW DISTANCE OPTIMIZED')}}}

 /* ---------- online (PeerJS · STUN + TURN Relay) ---------- */
 netOk(){if(typeof Peer==='undefined'){$('mps').textContent='PeerJS did not load. Check internet connection and reload.';return false}return true}
 netClose(){if(this._mpT){clearTimeout(this._mpT);this._mpT=null}try{this.peer&&this.peer.destroy()}catch(e){}this.peer=this.hc=null;this.conns=[];this.mp=false;this.roster=null}
 host(){if(!this.netOk())return;this.netClose();const ch='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';let code='';for(let i=0;i<4;i++)code+=ch[Math.random()*ch.length|0];
  $('mps').textContent='Connecting to signaling server...';const p=this.peer=new Peer('apexgp-'+code,NET_CFG.peerOpts);this.isHost=true;this.myId=0;this.nid=0;this.code=code;
  this._mpT=setTimeout(()=>{if(this.peer===p&&!p.open){$('mps').textContent='Signaling server timed out. Check internet or try again.';this.netClose()}},12000);
  p.on('open',()=>{if(this._mpT){clearTimeout(this._mpT);this._mpT=null}$('mps').textContent='';this.roster=[];this.mpf='host';this.go('driver')});
  p.on('disconnected',()=>{if(this.peer===p&&!p.destroyed)try{p.reconnect()}catch(e){}});
  p.on('error',e=>{if(this._mpT){clearTimeout(this._mpT);this._mpT=null}$('mps').textContent=e.type==='unavailable-id'?'Code taken — press Host room again':e.type==='network'||e.type==='server-error'?'Signaling server unreachable — retry in a moment':'Network error: '+e.type});
  p.on('connection',c=>{if(this.conns.length>=7||this.state!=='menu'){const sendFull=()=>{try{c.send({t:'full'})}catch(e){}setTimeout(()=>{try{c.close()}catch(e){}},300)};if(c.open)sendFull();else c.on('open',sendFull);return}
   c.pid=++this.nid;this.conns.push(c);
   const drop=()=>{this.conns=this.conns.filter(x=>x!==c);if(this.roster){this.roster=this.roster.filter(r=>r.id!==c.pid);this.lobby(true)}};
   c.on('data',d=>this.rx(c,d));c.on('close',drop);c.on('error',drop);
   const hi=()=>{try{c.send({t:'welcome',id:c.pid})}catch(e){}};if(c.open)hi();else c.on('open',hi)})}
 join(code){if(!this.netOk())return;code=(code||'').toUpperCase().replace(/[^A-Z0-9]/g,'').trim();if(code.length!=4){$('mps').textContent='Enter the 4-character room code';return}
  this.netClose();this.isHost=false;this.code=code;$('mps').textContent='Connecting to signaling server...';const p=this.peer=new Peer(NET_CFG.peerOpts);
  let done=false;const fail=(msg)=>{if(done)return;done=true;if(this._mpT){clearTimeout(this._mpT);this._mpT=null}$('mps').textContent=msg;this.netClose()};
  this._mpT=setTimeout(()=>fail('Connection timed out (NAT/firewall). Ask host to re-open or try same Wi-Fi/4G.'),15000);
  p.on('disconnected',()=>{if(this.peer===p&&!p.destroyed&&!done)try{p.reconnect()}catch(e){}});
  p.on('error',e=>fail(e.type==='peer-unavailable'?'Room '+code+' not found — check code or host lobby':e.type==='network'||e.type==='server-error'?'Signaling server unreachable — retry':'Network error: '+e.type));
  p.on('open',()=>{if(done)return;$('mps').textContent='Room '+code+' found — handshaking P2P / Relay...';
   const c=this.hc=p.connect('apexgp-'+code,{serialization:'json',reliable:true});
   const onOpen=()=>{if(done)return;done=true;if(this._mpT){clearTimeout(this._mpT);this._mpT=null}$('mps').textContent='';this.mpf='guest';this.go('driver')};
   if(c.open)onOpen();else c.on('open',onOpen);
   c.on('data',d=>this.rx(c,d));
   c.on('error',e=>fail('P2P connection error: '+(e&&e.message||e&&e.type||'blocked')));
   c.on('close',()=>{if(!done)fail('Host closed connection');else if(this.state==='menu'&&this.scr==='lobby')$('linfo').textContent='Disconnected from host'});
   try{if(c.peerConnection)c.peerConnection.oniceconnectionstatechange=()=>{const st=c.peerConnection&&c.peerConnection.iceConnectionState;if(!done&&st==='checking')$('mps').textContent='Negotiating NAT / TURN relay...';else if(!done&&st==='failed')fail('ICE/NAT blocked — try switching Wi-Fi or mobile data')}}catch(e){}})}
 sendHello(){const nm=(this.sel.pname||'').trim()||DR[this.sel.team][this.sel.drv][0];if(this.hc&&this.hc.open)this.hc.send({t:'hello',team:this.sel.team,tire:this.sel.tire,drv:this.sel.drv,name:nm})}
 rx(c,d){switch(d.t){
  case'welcome':this.myId=d.id;break;
  case'hello':if(this.roster){this.roster.push({id:c.pid,team:d.team,tire:d.tire,drv:d.drv,name:(d.name||'').slice(0,14)});this.lobby(true)}break;
  case'lobby':this.roster=d.r;this.lobby();break;
  case'full':$('mps').textContent='Room is full (max 8 players) or already racing';break;
  case'start':this.startMP(d.r,d.h,d.tr,d.l,d.df);break;
  case'p':if(c&&c.open)c.send({t:'q',ts:d.ts});break;
  case'q':this.rtt=this.rtt?this.rtt*.75+(performance.now()-d.ts)*.25:(performance.now()-d.ts);break;
  case'b':{const now=performance.now();this._netCnt++;
   for(const q of d.a){const k=this.cars.find(x=>x.id===q[0]);if(!k||k===this.P)continue;
    const snap={ts:now,x:q[1],y:q[2],a:q[3],vx:q[4],vy:q[5],lap:q[6],flg:q[7],st:q[8],dm:q[9],ti:q[10],fin:q[11]};
    if(!k.snaps)k.snaps=[];k.snaps.push(snap);if(k.snaps.length>4)k.snaps.shift();k.net=snap}
   if(this.isHost){for(const x of this.conns)if(x!==c&&x.open)x.send(d)}break}
  case's':{const now=performance.now(),k=this.cars.find(x=>x.id===d.id);if(k&&k!==this.P){d.s.ts=now;if(!k.snaps)k.snaps=[];k.snaps.push(d.s);if(k.snaps.length>4)k.snaps.shift();k.net=d.s}if(this.isHost)for(const x of this.conns)if(x!==c&&x.open)x.send(d)}}}
 lobby(bc){const r=this.roster||[],aiOn=this.sel.mpai==='on';$('lcode').textContent=this.isHost?'Room code: '+this.code+' · up to 8 players ('+r.length+'/8 joined)':'Joined room '+this.code;
  if($('cpLink'))$('cpLink').style.display=this.isHost?'':'none';
  $('lob').innerHTML=r.map((q,i)=>`<div style="border-left:8px solid ${hex(TEAMS[q.team].c)};padding:4px 10px;margin:4px 0;background:rgba(0,0,0,.25);border-radius:10px">${q.id===0?'Host':'Player '+(i+1)}: <b>${(q.name||(DR[q.team][q.drv||0]||[])[0]||'Driver').replace(/</g,'&lt;')}</b> · ${TEAMS[q.team].n}${q.id===this.myId?' (you)':''}</div>`).join('');
  const canStart=this.isHost&&(r.length>1||aiOn);$('gomp').style.display=canStart?'':'none';
  const aiTxt=aiOn?` · AI Fill: ON (${Math.max(0,TEAMS.length-r.length)} AI, ${(this.sel.diff||'normal').toUpperCase()})`:' · AI Fill: OFF';
  $('linfo').textContent=this.isHost?(canStart?'Ready to start'+aiTxt:'Waiting for friends to join...'+aiTxt):'Waiting for the host to start...';if(bc&&this.isHost)this.conns.forEach(c=>c.open&&c.send({t:'lobby',r}))}
 hostStart(){const h=.8+Math.random()*1.6,df=this.sel.diff||'normal',full=[...this.roster];
  if(this.sel.mpai==='on'&&full.length<TEAMS.length){const used=new Set(full.map(p=>p.team)),pool=TEAMS.map((_,i)=>i).filter(i=>!used.has(i));let aiId=100;
   while(full.length<TEAMS.length){const ti=pool.length?pool.shift():(aiId%TEAMS.length),dv=used.has(ti)?1:0;full.push({id:aiId++,team:ti,tire:'SMMHM'[Math.random()*5|0],drv:dv,name:(DR[ti][dv]||[])[0]||TEAMS[ti].n,ai:1})}}
  this.conns.forEach(c=>c.open&&c.send({t:'start',r:full,h,tr:this.sel.track,l:this.sel.laps,df}));this.startMP(full,h,this.sel.track,this.sel.laps,df)}
 sendS(dt){
  // Track live network tick rate & send lightweight RTT ping every 1.5s
  this._netSec+=dt;if(this._netSec>=1){this.netHz=this._netCnt;this._netCnt=0;this._netSec=0}
  this._pingT+=dt;if(this._pingT>=NET_CFG.pingMs/1000){this._pingT=0;const pm={t:'p',ts:performance.now()};if(this.isHost)this.conns.forEach(x=>x.open&&x.send(pm));else if(this.hc&&this.hc.open)this.hc.send(pm)}
  this.nt=(this.nt||0)+dt;if(this.nt<1/NET_CFG.sendHz||!this.P)return;this.nt=0;
  // Compact quantized array per car: [id, x, y, a, vx, vy, lap, bitflags, steer, dmg, tyreIdx, fin]
  const r1=v=>Math.round(v*10)/10,r2=v=>Math.round(v*100)/100,tIdx=t=>t==='S'?0:t==='H'?2:1;
  const pack=c=>[c.id,r1(c.x),r1(c.y),r2(c.a),r1(c.vx),r1(c.vy),c.lap,(c.drs?1:0)|(c.ersOn&&c.ers>0?2:0)|(c.thr>.1?4:0)|(c.brk>.1?8:0)|(c.inPit?16:0)|(c.hold?32:0),r2(c.steer),r2(c.dmg),tIdx(c.tire),c.fin!=null?r2(c.fin):null];
  if(this.isHost){
   // Batch all host + AI cars into ONE single packet per tick (11x fewer WebRTC frames!)
   const a=[];for(const c of this.cars)if(c===this.P||c.isAI)a.push(pack(c));
   if(a.length){const msg={t:'b',a};for(const x of this.conns)if(x.open)x.send(msg);this._netCnt++}
  }else if(this.hc&&this.hc.open){this.hc.send({t:'b',a:[pack(this.P)]});this._netCnt++}
 }
 startMP(r,h,tr,laps,df){if(!r||!r.some(p=>p.id===this.myId))return;this.fade(()=>this.startMPNow(r,h,tr,laps,df))}
 startMPNow(r,h,tr,laps,df){this.cleanRun();this.sfx.init();this.sel.track=tr;this.loadTrack(tr);this.clearCars();this.mp=true;this.ser=null;const dm=this.diffMul(df);
  r.forEach((p,k)=>{const me=p.id===this.myId&&!p.ai,localAI=!!p.ai&&this.isHost,sk=localAI?(TEAMS[p.team].s+(Math.random()-.5)*.015)*dm:1;
   const c=new Car(p.team,p.tire,me,sk,localAI?rnd(-15,15):0,p.drv||0);this.grid(c,k);c.id=p.id;c.pname=p.name||'';c.isAI=localAI;c.remote=!me&&!localAI;if(me)this.P=c;this.addCar(c)});
  const hc=r.filter(p=>!p.ai).length,ac=r.length-hc;this.begin(laps,h);this.msg('ONLINE RACE: '+hc+' PLAYERS'+(ac?' + '+ac+' AI ('+(df||'normal').toUpperCase()+')':''))}
 rem(c,dt){
  // Phase 3: Snapshot buffer interpolation + bounded velocity extrapolation (smooth PC <-> Mobile cross-play)
  const snaps=c.snaps;if(!snaps||!snaps.length){c.sync(this,dt);return}
  const T=this.T,now=performance.now(),delay=clamp(NET_CFG.interpMs+(this.rtt||0)*.35,80,160),rt=now-delay;
  let tx,ty,ta,vx,vy,src=snaps[snaps.length-1];
  if(snaps.length>=2&&rt<=src.ts){
   let a=snaps[0],b=snaps[1];
   for(let i=snaps.length-1;i>0;i--)if(snaps[i-1].ts<=rt){a=snaps[i-1];b=snaps[i];break}
   const span=Math.max(1,b.ts-a.ts),u=clamp((rt-a.ts)/span,0,1);
   tx=a.x+(b.x-a.x)*u;ty=a.y+(b.y-a.y)*u;ta=a.a+angd(b.a,a.a)*u;vx=a.vx+(b.vx-a.vx)*u;vy=a.vy+(b.vy-a.vy)*u;src=b;
  }else{
   const ex=clamp((now-src.ts)/1000,0,NET_CFG.maxExtrapMs/1000);
   tx=src.x+src.vx*ex;ty=src.y+src.vy*ex;ta=src.a;vx=src.vx;vy=src.vy;
  }
  const err=Math.hypot(tx-c.x,ty-c.y);
  if(err>NET_CFG.snapDist){c.x=tx;c.y=ty;c.a=ta}else{const k=1-Math.exp(-dt*16);c.x+=(tx-c.x)*k;c.y+=(ty-c.y)*k;c.a+=angd(ta,c.a)*k}
  c.vx=vx;c.vy=vy;c.spd=Math.hypot(vx,vy);c.idx=T.near(c.x,c.y,c.idx);c.d=T.side(c.x,c.y,c.idx);
  c.lap=src.lap;const f=src.flg!=null?src.flg:0;
  c.drs=src.flg!=null?!!(f&1):!!src.drs;c.ersOn=src.flg!=null?!!(f&2):!!src.ers;c.thr=src.flg!=null?(f&4?1:0):src.thr;c.brk=src.flg!=null?(f&8?1:0):src.brk;c.inPit=src.flg!=null?!!(f&16):false;c.hold=src.flg!=null?!!(f&32):false;
  c.fin=src.fin;c.steer=src.st;c.dmg=src.dm;if(src.ti!=null)c.tire=['S','M','H'][src.ti]||c.tire;
  c.rpm=.3+.7*Math.min(1,c.spd/450);c.ersActive=!!c.ersOn;c.drsOpen+=((c.drs?1:0)-c.drsOpen)*Math.min(1,dt*10);c.boostOpen+=((c.ersActive?1:0)-c.boostOpen)*Math.min(1,dt*10);
  if(c.ersOn){const ep=c._exhaustPt();this.ersP.emit(ep.x,ep.y,ep.z,-Math.cos(c.a)*100,rnd(0,10),-Math.sin(c.a)*100,.5,0x38b6ff)}}
}
window.G=new Game();
addEventListener('error',e=>{try{G.err(e.error||e.message)}catch(x){}});
// Shared PC & Mobile first-gesture audio unlock (intro theme on menu, outro theme on results)
{const unlock=()=>{try{G.sfx.init();if(G.state==='menu')G.sfx.playTheme('intro');else if(G.state==='done2')G.sfx.playTheme('outro')}catch(e){}};
 addEventListener('pointerdown',()=>{try{window.focus();document.body.focus()}catch(e){}unlock()});
 addEventListener('touchstart',unlock,{passive:true});
 addEventListener('touchend',unlock,{passive:true});
 addEventListener('click',unlock);
 addEventListener('keydown',unlock)}
// Unified unmistakable button/option press highlight (PC mouse/keyboard & Mobile touch, 90ms min tap flash)
{const SEL='.btn,.mi,.qbtn,.mcard,.tcard,.dcard,.tb';
 document.addEventListener('pointerdown',e=>{const b=e.target&&e.target.closest&&e.target.closest(SEL);if(!b||b.disabled)return;b.classList.add('is-pressed');b._pt=performance.now()},true);
 const clr=e=>{document.querySelectorAll('.is-pressed').forEach(b=>{const rem=Math.max(0,90-(performance.now()-(b._pt||0)));setTimeout(()=>b.classList.remove('is-pressed'),rem)})};
 document.addEventListener('pointerup',clr,true);document.addEventListener('pointercancel',clr,true);addEventListener('blur',clr)}
{const st=document.body.style,cv=$('gl');st.userSelect=st.webkitUserSelect='none';st.webkitTouchCallout='none';st.touchAction='none';st.webkitTapHighlightColor='transparent';if(cv)cv.style.touchAction='none';
 for(const t of['contextmenu','selectstart','dragstart'])document.addEventListener(t,e=>{if(!e.target||(e.target.tagName!=='INPUT'&&e.target.tagName!=='TEXTAREA'))e.preventDefault()});
 for(const t of['gesturestart','gesturechange','gestureend'])document.addEventListener(t,e=>e.preventDefault());
 document.addEventListener('touchmove',e=>{if(e.target.closest&&!e.target.closest('.scr,.modal,#set,#lob,.pg,#fbModal,#newsModal,#storyModal,#s_career,.upd-scroll,#crBody'))e.preventDefault()},{passive:false});
 addEventListener('pagehide',()=>{try{G.saveP();G.sfx.silenceRace();G.sfx.playTheme('off')}catch(e){}});document.addEventListener('visibilitychange',()=>{if(document.hidden){try{G.saveP();G.sfx.silenceRace();if(G.sfx.bgm)G.sfx.bgm.pause();for(const k in G.keys)G.keys[k]=false}catch(e){}}else{try{if(G.state==='menu')G.sfx.playTheme('intro');else if(G.state==='done2')G.sfx.playTheme('outro')}catch(e){}}});
 ['fullscreenchange','webkitfullscreenchange','mozfullscreenchange','MSFullscreenChange'].forEach(ev=>document.addEventListener(ev,()=>{try{const on=!!(document.fullscreenElement||document.webkitFullscreenElement||document.mozFullScreenElement||document.msFullscreenElement);if($('qF')){$('qF').textContent=on?'⤢':'⛶';$('qF').classList.toggle('on',on)}G.resize()}catch(e){}}))}
document.body.tabIndex=0;try{document.body.focus()}catch(e){}
addEventListener('blur',()=>{for(const k in G.keys)G.keys[k]=false});
// Delegate platform-specific controls & viewport listeners to src/pc/pc.js or src/mobile/mobile.js
if(window.APEX_PLATFORM&&window.APEX_PLATFORM.bind)window.APEX_PLATFORM.bind(G);

