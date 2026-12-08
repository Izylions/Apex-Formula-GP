/* Apex Formula GP · src/core/assets.js — Blender 5.3 GLB Loader, 2026 PBR Material Mapper & Instanced Prop Cache */
(function(){
 const VER='1.4.5';
 const RWSIGNTEX={};
 function rwSignTex(tm){
  if(RWSIGNTEX[tm.a])return RWSIGNTEX[tm.a];
  const c=document.createElement('canvas');c.width=1024;c.height=64;const x=c.getContext('2d');
  const bg=tm.rw!=null?tm.rw:tm.c;
  x.fillStyle=hex(bg);x.fillRect(0,0,1024,64);
  const lum=((bg>>16&255)*.3+(bg>>8&255)*.6+(bg&255)*.1)>155;
  x.fillStyle=hex(tm.apx?tm.c:tm.d);x.fillRect(0,0,1024,5);x.fillRect(0,59,1024,5);
  const txt=(tm.b||tm.n).toUpperCase();
  let fs=42;
  x.font='900 '+fs+'px "Segoe UI",Arial,sans-serif';
  if(x.measureText)while(fs>16&&x.measureText(txt).width>920){fs-=2;x.font='900 '+fs+'px "Segoe UI",Arial,sans-serif'}
  x.fillStyle=lum?'#11151d':'#f4f6fa';x.textAlign='center';x.textBaseline='middle';
  x.fillText(txt,512,33);
  const t=new THREE.CanvasTexture(c);t.anisotropy=4;return RWSIGNTEX[tm.a]=t;
 }
 const ENV_FILES={
  pine:'assets/models/env_tree_pine.glb',
  palm:'assets/models/env_tree_palm.glb',
  tree_lush:'assets/models/env_tree_lush.glb',
  crew:'assets/models/env_pit_crew.glb',
  gantry:'assets/models/env_pit_gantry.glb',
  paddock:'assets/models/env_paddock_hq.glb',
  tower:'assets/models/env_city_tower.glb',
  flag:'assets/models/env_flag_banner.glb',
  grandstand:'assets/models/env_grandstand.glb',
  grandstand_sepang:'assets/models/env_grandstand_sepang.glb'
 };

 const A={
  ver:VER,
  ready:{car:false,driver:false,env:false,safetyCar:false},
  scenes:{car:null,driver:null,safetyCar:null},
  env:{},
  tracks:{},
  _trackWait:{},
  _cbs:[],
  _fired:false,
  _loader:null,

  onReady(fn){
   if(typeof fn!=='function')return;
   if(this._fired)fn();
   else this._cbs.push(fn);
  },

  _checkReady(){
   if(this._fired)return;
   if(this.ready.car&&this.ready.driver&&this.ready.env){
    this._fired=true;
    const cbs=this._cbs.slice();this._cbs.length=0;
    cbs.forEach(fn=>{try{fn()}catch(e){console.warn('ASSETS onReady err:',e)}});
   }
  },

  init(){
   if(this._loader||typeof THREE==='undefined'||typeof THREE.GLTFLoader!=='function')return;
   const L=this._loader=new THREE.GLTFLoader();
   const q='?v='+VER;

   // 1. Hero 2026 F1 Car (Blender 5.3 Subsurf GLB)
   L.load('assets/models/f1_car_v15.glb'+q,g=>{
    g.scene.traverse(o=>{if(o.isMesh){o.userData.sharedGeo=true;o.frustumCulled=true}});
    this.scenes.car=g.scene;
    this.ready.car=true;
    this._checkReady();
   },undefined,err=>console.warn('Car GLB fallback:',err));

   // 2. Articulated 3D F1 Driver (Blender 5.3 GLB)
   L.load('assets/models/f1_driver_v15.glb'+q,g=>{
    g.scene.traverse(o=>{if(o.isMesh){o.userData.sharedGeo=true;o.frustumCulled=true}});
    this.scenes.driver=g.scene;
    this.ready.driver=true;
    this._checkReady();
   },undefined,err=>console.warn('Driver GLB fallback:',err));

   // 2b. Mercedes-AMG GT R F1 Safety Car (Blender 5.3 GLB, non-blocking)
   L.load('assets/models/safety_car_v15.glb'+q,g=>{
    g.scene.traverse(o=>{if(o.isMesh){o.userData.sharedGeo=true;o.frustumCulled=true}});
    this.scenes.safetyCar=g.scene;
    this.ready.safetyCar=true;
   },undefined,err=>console.warn('SafetyCar GLB fallback:',err));

   // 3. 7-Model Instanced Environment Pack (Blender 5.3 GLB -> baked BufferGeometries by material)
   const keys=Object.keys(ENV_FILES);
   let done=0;
   const finishEnv=()=>{done++;if(done>=keys.length){this.ready.env=true;this._checkReady()}};
   keys.forEach(k=>{
    L.load(ENV_FILES[k]+q,g=>{
     g.scene.updateMatrixWorld(true);
     const parts={};
     g.scene.traverse(o=>{
      if(!o.isMesh||!o.geometry)return;
      const geo=o.geometry.clone();
      geo.applyMatrix4(o.matrixWorld);
      geo.userData=geo.userData||{};
      geo.userData.sharedGeo=true;
      const mn=(o.material&&o.material.name)||o.name||'Mesh';
      parts[mn]=geo;
     });
     this.env[k]=parts;
     finishEnv();
    },undefined,err=>{console.warn('Env GLB fallback ('+k+'):',err);finishEnv()});
   });
  },

  // Helper: fetch cached Blender environment geometry parts for InstancedMesh
  envParts(name){
   return this.env[name]||null;
  },

  // On-demand Blender 3D circuit track loader (8-chunk frustum-culled kerbs, wall caps, Armco & FIA catch-fence)
  loadTrack(id,def,cfg,isUlt,isMob,cb){
   if(!this._loader){this.init();if(!this._loader)return}
   const build=(tpl)=>{
    const root=tpl.clone(true);
    const isSt=def.gv>1e8;
    const isSG=def.id==='marina';
    const showFence=!isMob&&isSt&&(!cfg||cfg.catchFence!==false);
    const useNorm=!isMob&&isUlt;
    const mKerbA=new THREE.MeshStandardMaterial({color:def.k[0],map:TX.n||null,roughness:.52,metalness:.06,side:THREE.FrontSide});
    const mKerbB=new THREE.MeshStandardMaterial({color:def.k[1],map:TX.n||null,roughness:.52,metalness:.06,side:THREE.FrontSide});
    const mRail=new THREE.MeshStandardMaterial({
     color:isSt?0x9ea6b4:0xc8d0dc,
     roughness:isSt?.58:.32,
     metalness:isSt?.28:.82,
     ...(useNorm&&TX.wN?{normalMap:TX.wN,normalScale:new THREE.Vector2(.45,.45)}:{}),
     side:THREE.DoubleSide
    });
    const mCap=new THREE.MeshStandardMaterial({
     color:isSG?0xdce2ec:0xcfd4dc,
     map:TX.w||null,
     roughness:.54,
     metalness:.18,
     ...(useNorm&&TX.wN?{normalMap:TX.wN,normalScale:new THREE.Vector2(.5,.5)}:{}),
     side:THREE.FrontSide
    });
    const mPost=showFence?new THREE.MeshStandardMaterial({color:isSG?0x5c6674:0x4a525e,roughness:.40,metalness:.76,side:THREE.FrontSide}):null;
    const mRunoff=new THREE.MeshStandardMaterial({color:def.k2&&def.k2[0]?def.k2[0]:(isSt?0x184282:0x246b44),map:TX.n||null,roughness:.84,metalness:.05,side:THREE.FrontSide});
    const mFence=showFence?new THREE.MeshStandardMaterial({color:0xd8e0ec,map:TX.fence||null,alphaTest:.24,transparent:false,roughness:.45,metalness:.55,side:THREE.DoubleSide}):null;
    const mMap={Trk_KerbA:mKerbA,Trk_KerbB:mKerbB,Trk_Guardrail:mRail,Trk_WallCap:mCap,Trk_Runoff:mRunoff};
    if(mPost)mMap.Trk_FencePost=mPost;
    if(mFence)mMap.Trk_FenceMesh=mFence;

    root.traverse(o=>{
     const isFence=o.name.startsWith('FenceCable_')||o.name.startsWith('FenceMesh_')||o.name==='FIA_CatchFence_Posts';
     if(isFence&&!showFence){o.visible=false;return;}
     if(!o.isMesh)return;
     o.userData.sharedGeo=true;
     const mn=(o.material&&o.material.name)||'';
     if(mMap[mn])o.material=mMap[mn];
     o.castShadow=false;
     o.receiveShadow=isUlt&&(mn==='Trk_KerbA'||mn==='Trk_KerbB'||mn==='Trk_Runoff');
    });
    return root;
   };

   if(this.tracks[id]){
    cb(build(this.tracks[id]));
    return;
   }
   if(this._trackWait[id]){
    this._trackWait[id].push({def,cfg,isUlt,isMob,cb});
    return;
   }
   this._trackWait[id]=[{def,cfg,isUlt,isMob,cb}];
   this._loader.load('assets/models/tracks/'+id+'.glb?v='+VER,g=>{
    g.scene.traverse(o=>{if(o.isMesh){o.userData.sharedGeo=true;o.frustumCulled=true}});
    this.tracks[id]=g.scene;
    const q=this._trackWait[id]||[];
    delete this._trackWait[id];
    q.forEach(item=>{try{item.cb(build(g.scene))}catch(e){console.warn('Track GLB mount err:',e)}});
   },undefined,err=>{
    delete this._trackWait[id];
    console.warn('Track GLB fallback ('+id+'):',err);
   });
  },

  // Build 2026 F1 Car from Blender 5.3 GLB with official team PBR livery, wheel covers, AO & animated nodes
  buildCar(tm,tire,drvNum){
   if(!this.scenes.car)return null;
   mkTX();
   const g=new THREE.Group();
   const root=this.scenes.car.clone(true);
   g.add(root);

   const tcm=new THREE.MeshBasicMaterial({color:TIRES[tire].c,side:THREE.DoubleSide});
   const rl=new THREE.MeshBasicMaterial({color:0x660000});
   const c=tm.c,d=tm.d,c3=tm.c3!=null?tm.c3:d;
   const isMatte=tm.a==='RBR'||tm.a==='MER'||tm.a==='CAD'||tm.a==='HAA';
   const body=sm(c,isMatte?.30:.14,isMatte?.28:.40,isMatte?.45:1.0);
   const acc=sm(d,.16,.26,.92);
   const acc3=sm(c3,.20,.30,.82);
   const noseMat=tm.n2!=null?sm(tm.n2,.18,.68,.92):tm.a==='RBR'?acc:tm.a==='ALP'?acc:body;
   const engMat=tm.mcl||tm.a==='AUD'?sm(0x14161c,.46,.22,.25):tm.a==='FER'?sm(0xf4f5f7,.22,.14,.75):body;
   const airMat=tm.a==='MER'?acc3:tm.a==='RBR'?acc:tm.a==='WIL'?sm(0xc87d32,.26,.78,.7):tm.a==='HAA'?acc:body;
   const haloMat=tm.a==='MER'||tm.a==='MCL'||tm.a==='FER'||tm.a==='AUD'?sm(0x16181e,.42,.24,.35):tm.a==='ALP'?acc:body;
   const cf=new THREE.MeshStandardMaterial({
    color:0xffffff,map:TX.cf,roughness:.52,metalness:.24,
    ...(TX.cfN?{normalMap:TX.cfN,normalScale:new THREE.Vector2(.35,.35)}:{})
   });
   const tyre=sm(0x14161b,.62,.06);
   const rimBase=sm(tm.wc||0x1e222b,.34,.58,.4);
   const metal=sm(0xa8b0bc,.18,.94);
   const helmMat=tm.helm!=null?sm(tm.helm,.16,.22,.90):(tm.a==='RBR'?acc:tm.a==='MCL'?sm(0xd8ff00,.18,.22,.85):sm(0xf2f4f8,.16,.24,.90));
   const visorMat=sm(0x070a12,.06,.94,1.0);

   const bd=[];
   const matByName={
    F1_Body:body,
    F1_Nose:noseMat,
    F1_Engine:engMat,
    F1_Airbox:airMat,
    F1_Accent:acc,
    F1_Accent3:acc3,
    F1_Halo:haloMat,
    F1_Carbon:cf,
    F1_Metal:metal,
    F1_Tyre:tyre,
    F1_TyreRing:tcm,
    F1_Rim:rimBase,
    F1_RainLight:rl,
    F1_Helmet:helmMat,
    F1_Visor:visorMat
   };

   const castMats=new Set(['F1_Body','F1_Nose','F1_Engine','F1_Airbox','F1_Halo','F1_Accent','F1_Carbon']);
   root.traverse(o=>{
    if(!o.isMesh)return;
    o.userData.sharedGeo=true;
    const mn=(o.material&&o.material.name)||'';
    if(mn==='F1_BrakeGlow'){
     const bdm=new THREE.MeshBasicMaterial({color:0x221008,side:THREE.DoubleSide});
     o.material=bdm;
     bd.push(bdm);
    }else if(matByName[mn]){
     o.material=matByName[mn];
    }
    o.castShadow=castMats.has(mn)&&!o.name.startsWith('OverWheel');
    o.receiveShadow=false;
   });

   // Grounded AO contact shadow beneath monocoque + 4 wheel contact patches (aligned 1:1 to true F1 wheelbases)
   const sh=new THREE.Mesh(new THREE.PlaneGeometry(50,20),new THREE.MeshBasicMaterial({map:aoTex(),transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1}));
   sh.rotation.x=-Math.PI/2;sh.position.set(1.0,.14,0);g.add(sh);
   const waoMat=new THREE.MeshBasicMaterial({map:wheelAoTex(),transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2});
   for(const [wx,wz,wl,ww] of [[14.6,6.25,8.6,4.8],[14.6,-6.25,8.6,4.8],[-14.8,5.95,9.2,5.8],[-14.8,-5.95,9.2,5.8]]){
    const wp=new THREE.Mesh(new THREE.PlaneGeometry(wl,ww),waoMat);wp.rotation.x=-Math.PI/2;wp.position.set(wx,.13,wz);g.add(wp);
   }

   // Bind exact Blender animated & damageable hierarchy nodes
   const fw=root.getObjectByName('FrontWing')||new THREE.Group();
   const fwFlaps=['FW_Flap_2','FW_Flap_3'].map(n=>root.getObjectByName(n)).filter(Boolean);
   const flap=root.getObjectByName('DRS_Flap')||new THREE.Group();
   const rw=root.getObjectByName('RearWing')||new THREE.Group();
   const nose=root.getObjectByName('Nose')||root.getObjectByName('Chassis_Nose')||new THREE.Group();
   const spL=root.getObjectByName('Sidepod_L'),spR=root.getObjectByName('Sidepod_R');
   const sidepodL=spL||new THREE.Group();
   const sidepodR=spR||new THREE.Group();
   const sw=root.getObjectByName('SteeringWheel')||null;
   const helm=root.getObjectByName('DriverHelmet')||new THREE.Group();
   const ex=root.getObjectByName('Exhaust_Pipe')||null;

   // Upright driver number on shark-fin + upright team sidepod graphics (parented to Sidepod_L / Sidepod_R)
   const fMat=new THREE.MeshStandardMaterial({map:finTex(drvNum||1,tm),roughness:.32,metalness:.08});
   for(const s of[-1,1]){
    const fp=new THREE.Mesh(new THREE.PlaneGeometry(6.8,1.95),fMat);
    fp.position.set(-10.5,4.75,s*.18);if(s<0)fp.rotation.y=Math.PI;g.add(fp);
   }
   const spDecalMat=new THREE.MeshBasicMaterial({map:sidepodTex(tm),transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2});
   for(const s of[-1,1]){
    const spDec=new THREE.Mesh(new THREE.PlaneGeometry(12.6,1.85),spDecalMat);
    spDec.position.set(-1.0,2.58,s*5.69);if(s<0)spDec.rotation.y=Math.PI;
    (s>0?(spL||g):(spR||g)).add(spDec);
   }

   const sp=[];
   const fwL=[];
   const wheels=[];
   const susp=['Susp_FL','Susp_FR','Susp_RL','Susp_RR'].map(n=>root.getObjectByName(n)||new THREE.Group());
   const wcMat=new THREE.MeshStandardMaterial({map:wheelCoverTex(tm),roughness:.32,metalness:.46});
   for(const [stName,spName,isF,r,hw,sd] of [
    ['Wheel_FL','Spin_FL',true,2.85,1.55,1],
    ['Wheel_FR','Spin_FR',true,2.85,1.55,-1],
    ['Wheel_RL','Spin_RL',false,2.95,1.975,1],
    ['Wheel_RR','Spin_RR',false,2.95,1.975,-1]
   ]){
    const stObj=root.getObjectByName(stName);
    const spObj=root.getObjectByName(spName);
    wheels.push(stObj||new THREE.Group());
    if(stObj&&isF)fwL.push(stObj);
    if(spObj){
     sp.push(spObj);
     // Flush recessed aero wheel cover disc (displays McLaren Chrome rainbow ring + silver rim inside tyre lip)
     const cov=new THREE.Mesh(new THREE.CircleGeometry(r*.67,20),wcMat);
     cov.position.set(0,0,sd*(hw*.92+.02));
     if(sd<0)cov.rotation.y=Math.PI;
     spObj.add(cov);
    }
   }

   // Rear wing team sponsor wordmark mounted on animated DRS flap (TE pivot post-export vs LE pivot pre-export)
   const hasNewRW=!!root.getObjectByName('RearWing');
   const rwMat=new THREE.MeshStandardMaterial({map:rwSignTex(tm),roughness:.28,metalness:.22,side:THREE.DoubleSide});
   const rwSign=new THREE.Mesh(new THREE.PlaneGeometry(9.6,0.64),rwMat);
   rwSign.rotation.y=-Math.PI/2;
   rwSign.position.set(hasNewRW?-0.08:-2.10,hasNewRW?-0.34:0.25,0);
   flap.add(rwSign);

   g.rotation.order='YZX';
   return {g,root:g,sp,fwL,bd,tcm,rl,fw,fwFlaps,flap,rw,nose,sidepodL,sidepodR,wheels,susp,sw,helm,ex,isBlender:true};
  },

  // Build Articulated 3D F1 Driver from Blender 5.3 GLB with team race suit & 4-pose showcase animation
  buildDriver(tm,drv,slotIdx){
   if(!this.scenes.driver)return null;
   const g=new THREE.Group();
   const c=tm.c,d=tm.d,c3=tm.c3!=null?tm.c3:d,pose=(drv&&drv[4]!=null)?drv[4]:(slotIdx||0)%4;
   const suit=sm(c,.54,.08,.12),acc=sm(d,.40,.16,.38),acc3=sm(c3,.40,.18,.32),dark=sm(0x13161e,.52,.22);
   const helm=sm(tm.helm!=null?tm.helm:(slotIdx?d:0xf0f3f8),.14,.26,.92),vis=sm(0x060a14,.05,.94,1.0),gold=sm(0xf2c938,.26,.72,.6);
   const mMap={Drv_Suit:suit,Drv_Accent:acc,Drv_Accent3:acc3,Drv_Dark:dark,Drv_Helmet:helm,Drv_Visor:vis,Drv_Gold:gold};

   const ao=new THREE.Mesh(new THREE.CircleGeometry(3.8,20),new THREE.MeshBasicMaterial({map:wheelAoTex(),transparent:true,depthWrite:false}));
   ao.rotation.x=-Math.PI/2;ao.position.y=.12;g.add(ao);

   const body=this.scenes.driver.clone(true);
   body.scale.setScalar(8.1);
   body.traverse(o=>{
    if(!o.isMesh)return;
    o.userData.sharedGeo=true;
    const mn=(o.material&&o.material.name)||'';
    if(mMap[mn])o.material=mMap[mn];
    o.castShadow=true;
   });
   g.add(body);

   const upper=body.getObjectByName('UpperBody');
   const head=body.getObjectByName('Head');
   const lSh=body.getObjectByName('Arm_L'),lEl=body.getObjectByName('Forearm_L');
   const rSh=body.getObjectByName('Arm_R'),rEl=body.getObjectByName('Forearm_R');

   const step=t=>{
    if(!upper||!head||!lSh||!lEl||!rSh||!rEl)return;
    const br=Math.sin(t*2.1),sw=Math.sin(t*1.05);
    upper.position.y=1.01+br*.007;
    if(pose===0){
     upper.rotation.set(br*.015,sw*.07,0);
     head.rotation.set(Math.sin(t*1.3)*.04,Math.sin(t*.85)*.22,0);
     lSh.rotation.set(-.58,.15,-.34);lEl.rotation.set(-1.38,-.35,-.92);
     rSh.rotation.set(-.64,-.15,.34);rEl.rotation.set(-1.46,.35,.92);
    }else if(pose===1){
     const check=.5+.5*Math.sin(t*1.6);
     upper.rotation.set(-.03+br*.015,-.10+sw*.06,.02);
     head.rotation.set(-.04+check*.06,.16-check*.14,.03);
     lSh.rotation.set(.08,.1,-.46);lEl.rotation.set(-.35,0,.95);
     rSh.rotation.set(-1.25-check*.22,-.25,.28);rEl.rotation.set(-1.68-check*.18,.2,.42);
    }else if(pose===2){
     const pump=Math.max(0,Math.sin(t*2.4));
     upper.rotation.set(.03+br*.02,.14+sw*.08,-.05);
     head.rotation.set(-.05+pump*.05,-.12+sw*.16,-.04);
     lSh.rotation.set(-.18,.08,-.22);lEl.rotation.set(-.45,0,.22);
     rSh.rotation.set(-1.05-pump*.38,-.15,.34);rEl.rotation.set(-1.15-pump*.32,0,.18);
    }else{
     const tug=Math.sin(t*2.8)*.08;
     upper.rotation.set(.05+br*.015,sw*.05,0);
     head.rotation.set(.10-Math.sin(t*1.1)*.09,sw*.14,0);
     lSh.rotation.set(-.52+tug,.28,-.22);lEl.rotation.set(-1.12,-.25,-.58);
     rSh.rotation.set(-.52-tug,-.28,.22);rEl.rotation.set(-1.12,.25,.58);
    }
   };
   step(0);
   return {g,step,pose,isBlender:true};
  },

  // Clone Mercedes-AMG GT R Safety Car with flashing roof lightbar materials & wheel refs
  buildSafetyCar(){
   const amberL=new THREE.MeshBasicMaterial({color:0xffb800});
   const amberR=new THREE.MeshBasicMaterial({color:0xffb800});
   const green=new THREE.MeshBasicMaterial({color:0x143820});
   if(this.scenes.safetyCar){
    const g=this.scenes.safetyCar.clone(true);
    const wheels=[];
    g.traverse(o=>{
     if(!o.isMesh)return;
     const n=o.name||'';
     if(n==='SC_BarAmberL')o.material=amberL;
     else if(n==='SC_BarAmberR')o.material=amberR;
     else if(n==='SC_BarGreen')o.material=green;
     else if(n.startsWith('SC_Wheel_'))wheels.push(o);
    });
    return {g,wheels,amberL,amberR,green,isBlender:true};
   }
   // Clean procedural fallback if GLB is still streaming
   const g=new THREE.Group();
   const bodyMat=new THREE.MeshStandardMaterial({color:0xb8101c,roughness:.18,metalness:.68});
   const darkMat=new THREE.MeshStandardMaterial({color:0x151820,roughness:.45,metalness:.35});
   const body=new THREE.Mesh(new THREE.BoxGeometry(28,5.2,12.5),bodyMat);body.position.y=3.8;g.add(body);
   const cabin=new THREE.Mesh(new THREE.BoxGeometry(13,3.8,9.8),darkMat);cabin.position.set(-2,7.6,0);g.add(cabin);
   const wing=new THREE.Mesh(new THREE.BoxGeometry(2.8,.6,12.6),darkMat);wing.position.set(-13.2,8.4,0);g.add(wing);
   const lA=new THREE.Mesh(new THREE.BoxGeometry(1.4,1.2,2.6),amberL);lA.position.set(-1.5,10.2,2.8);g.add(lA);
   const rA=new THREE.Mesh(new THREE.BoxGeometry(1.4,1.2,2.6),amberR);rA.position.set(-1.5,10.2,-2.8);g.add(rA);
   const cG=new THREE.Mesh(new THREE.BoxGeometry(1.4,1.2,2.4),green);cG.position.set(-1.5,10.2,0);g.add(cG);
   const wheels=[],wGeo=new THREE.CylinderGeometry(2.6,2.6,2.1,12);wGeo.rotateX(Math.PI/2);
   [[9.2,2.6,6.4],[9.2,2.6,-6.4],[-9.0,2.6,6.4],[-9.0,2.6,-6.4]].forEach(p=>{const w=new THREE.Mesh(wGeo,darkMat);w.position.set(p[0],p[1],p[2]);g.add(w);wheels.push(w)});
   return {g,wheels,amberL,amberR,green,isBlender:false};
  }
 };

 window.ASSETS=A;
 A.init();
})();
