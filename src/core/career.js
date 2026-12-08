/* Apex Formula GP · src/core/career.js — F2 -> F1 Story Mode, Animated Story Cutscenes & 9-Circuit GP Championship (WDC/WCC) */
(function(global){
'use strict';

const CAREER_KEY='apexgp3d.career.v1';
const CAREER_PTS=[25,18,15,12,10,8,6,4,2,1];

// Full 9-Circuit Grand Prix World Championship Calendar
const CAREER_GP_CALENDAR=[
 {round:1,track:2,name:'Bahrain GP',sub:'Sakhir · Season Opener (Night)'},
 {round:2,track:8,name:'Saudi Arabian GP',sub:'Jeddah Corniche · High-Speed Street'},
 {round:3,track:6,name:'Emilia Romagna GP',sub:'Imola · Elevation Chicanes'},
 {round:4,track:5,name:'Monaco GP',sub:'Monte Carlo · Harbour Precision'},
 {round:5,track:4,name:'British GP',sub:'Silverstone · High-Downforce Sweepers'},
 {round:6,track:3,name:'Belgian GP',sub:'Spa-Francorchamps · Eau Rouge'},
 {round:7,track:7,name:'Italian GP',sub:'Monza · Temple of Speed'},
 {round:8,track:1,name:'Singapore GP',sub:'Marina Bay · Floodlit 19 Corners'},
 {round:9,track:0,name:'Malaysian GP',sub:'Sepang · Championship Finale'}
];

// 6-Chapter F2 Academy -> F1 World Champion Story Campaign
const CAREER_STORY=[
 {id:0,ch:1,tier:'F2',track:0,laps:3,targetPos:5,title:'The Academy Contract',loc:'Sepang Paddock · F2 Debut',targetTxt:'Finish Top 5 (P5+)',
  pre:[
   {sc:'contract',sp:'principal',title:'Team HQ · Junior Programme',txt:'"Welcome to the paddock, {DRIVER}. Our scouts tracked your karting telemetry all season — we want you in our F2 Junior seat starting in Sepang."',act:'Sign F2 Contract'},
   {sc:'garage',sp:'driver',title:'{TEAM} Academy · Pit Box',txt:'"Thank you, Principal! Putting #{NUM} on the car has been my dream since day one. Let’s show everyone our raw pace on track."'},
   {sc:'briefing',sp:'principal',title:'Sepang Pit Wall · Pre-Race',txt:'"F2 Feature Race target is Top 5. Stay sharp into Turn 1, manage your Softs cleanly, and bring the car home in the points!"'}
  ],
  postWin:[
   {sc:'press',sp:'principal',title:'Parc Fermé · Team Radio',txt:'"MEGA drive, P{POS}! You fought through the pack cleanly and delivered P{POS} on debut. Next stop: Monaco."'},
   {sc:'press',sp:'driver',title:'F2 Post-Race Interview',txt:'"The car felt planted through the high-speed sweepers. Just warming up — Monaco is next!"'}
  ],
  postFail:[
   {sc:'garage',sp:'principal',title:'Sepang Engineering Debrief',txt:'"P{POS} today — pace was there, just outside our Top 5 goal. Study your braking markers and run Sepang again!"'}
  ]
 },
 {id:1,ch:2,tier:'F2',track:5,laps:3,targetPos:3,title:'Streets of Monte Carlo',loc:'Monaco · F2 Feature',targetTxt:'Finish Podium (P3+)',
  pre:[
   {sc:'briefing',sp:'principal',title:'Monte Carlo Harbour Briefing',txt:'"Monaco rewards millimeter precision. Put the car on the podium — P3 or better — and an F1 promotion seat opens up!"'},
   {sc:'garage',sp:'driver',title:'Cockpit Prep · Fairmount Hairpin',txt:'"Walls are inches away through the Swimming Pool chicane. Smooth steering, clean apexes, zero front wing mistakes."'}
  ],
  postWin:[
   {sc:'press',sp:'principal',title:'Monaco Harbour Radio',txt:'"P{POS} on the streets of Monte Carlo! Board just approved your Super License promotion. Meet me at F1 Team HQ!"'},
   {sc:'press',sp:'driver',title:'Podium Celebration',txt:'"Podium in Monaco! Next time I race here, it’s going to be in Formula 1."'}
  ],
  postFail:[
   {sc:'garage',sp:'principal',title:'Monaco Pit Wall Review',txt:'"Street circuits bite hard — P{POS} isn’t quite enough for the podium. Keep the barriers clean and retry Monte Carlo!"'}
  ]
 },
 {id:2,ch:3,tier:'F1',track:4,laps:3,targetPos:6,title:'Welcome to Formula 1',loc:'Silverstone · F1 Main Seat',targetTxt:'Finish Top 6 (P6+)',
  pre:[
   {sc:'contract',sp:'principal',title:'{TEAM} F1 Factory · Contract Signing',txt:'"Today makes it official, {DRIVER}. Sign the Formula 1 race contract alongside your 2nd driver teammate {MATE}!"',act:'Sign F1 Contract'},
   {sc:'briefing',sp:'teammate',title:'Teammate Introduction · Silverstone',txt:'"Welcome to the garage, {DRIVER}! Great having #{NUM} beside me — let’s work together through Maggotts and Becketts and grab double WCC points!"'},
   {sc:'briefing',sp:'principal',title:'British GP Grid Briefing',txt:'"Your F1 debut at Silverstone: target Top 6. Keep DRS open down Hangar Straight and protect your tyres!"'}
  ],
  postWin:[
   {sc:'press',sp:'principal',title:'Silverstone Garage Debrief',txt:'"P{POS} on your Formula 1 debut! You and {MATE} banked strong Constructor points — now we head to the night lights of Singapore!"'},
   {sc:'press',sp:'teammate',title:'Team Media Zone',txt:'"Serious speed on debut, teammate! This car can win under the Marina Bay floodlights."'}
  ],
  postFail:[
   {sc:'garage',sp:'principal',title:'Silverstone Data Review',txt:'"Tough debut at P{POS}. Use Auto-DRS down the straights and retry for a Top 6 finish!"'}
  ]
 },
 {id:3,ch:4,tier:'F1',track:1,laps:3,targetPos:1,title:'Under the Floodlights',loc:'Marina Bay · F1 Night GP',targetTxt:'Win P1 Victory',
  pre:[
   {sc:'briefing',sp:'principal',title:'Marina Bay Strategy Room',txt:'"19 corners, concrete street walls, zero margin for error. Both you and {MATE} start with fresh pace — go take our maiden F1 win tonight!"'},
   {sc:'garage',sp:'teammate',title:'Singapore Pit Lane',txt:'"Stay patient into Sheares Turn 1 and save your ERS battery for the Raffles & Waterfront straights. Let’s lock out the front!"'}
  ],
  postWin:[
   {sc:'victory',sp:'principal',title:'MARINA BAY WINNER!',txt:'"YES!! P1 UNDER THE FLOODLIGHTS! First F1 Grand Prix victory for {DRIVER} and {TEAM}!"'},
   {sc:'victory',sp:'driver',title:'Singapore Podium Radio',txt:'"What a night! Thank you team and {MATE} — the car was unstoppable through all 19 corners!"'}
  ],
  postFail:[
   {sc:'garage',sp:'principal',title:'Marina Bay Night Review',txt:'"Close fight at P{POS}, but Singapore demands P1 tonight. Watch Turn 10 hairpin braking and take another shot!"'}
  ]
 },
 {id:4,ch:5,tier:'F1',track:7,laps:3,targetPos:2,title:'Temple of Speed',loc:'Monza · Title Charge',targetTxt:'Finish P2 or Win',
  pre:[
   {sc:'briefing',sp:'teammate',title:'Monza Grid · Slipstream Plan',txt:'"We’re right in the WDC & WCC fight! Catch the tow down Rettifilo and Curva Grande, and finish P2 or higher so we lead into the finale!"'},
   {sc:'briefing',sp:'principal',title:'Monza Pit Wall',txt:'"Minimum drag, 350+ km/h down the straights, heavy braking into Variant Ascari. Bring home P2+ for the team!"'}
  ],
  postWin:[
   {sc:'press',sp:'principal',title:'Monza Podium Celebration',txt:'"P{POS} at the Temple of Speed! Everything now comes down to one last night race in Bahrain for both titles!"'}
  ],
  postFail:[
   {sc:'garage',sp:'principal',title:'Monza Telemetry Debrief',txt:'"We finished P{POS} — slipped a few crucial points. Attack the chicanes smoothly and retry Monza for P2+!"'}
  ]
 },
 {id:5,ch:6,tier:'F1',track:2,laps:3,targetPos:1,title:'World Title Decider',loc:'Bahrain · WDC & WCC Finale',targetTxt:'Win P1 World Title',
  pre:[
   {sc:'briefing',sp:'principal',title:'Bahrain Finale · Team Radio',txt:'"All 9 circuits, from F2 Academy rookie to F1 title contender. Everything on the line tonight: win P1 in Bahrain to crown our WDC & WCC titles!"'},
   {sc:'briefing',sp:'teammate',title:'Teammate Radio · Grid Slot',txt:'"No holding back tonight, {DRIVER}. Push flat out from Lights Out — let’s bring the trophies back to {TEAM} HQ together!"'}
  ],
  postWin:[
   {sc:'victory',sp:'principal',title:'WORLD CHAMPIONS · WDC & WCC!',txt:'"{DRIVER}, YOU ARE WORLD CHAMPION! And with {MATE} scoring beside you, {TEAM} lifts BOTH WDC & WCC trophies!"'},
   {sc:'victory',sp:'driver',title:'Bahrain Championship Fireworks',txt:'"F2 rookie to Formula 1 World Champion! Thank you everyone in the garage — we did it together!"'},
   {sc:'victory',sp:'teammate',title:'Constructors Celebration',txt:'"Double championship! Unbelievable season, {DRIVER} — now go dominate the full 9-Circuit GP Championship!"'}
  ],
  postFail:[
   {sc:'garage',sp:'principal',title:'Bahrain Finale Debrief',txt:'"So close — P{POS} tonight, but the title only goes to P1! Reset, charge your ERS, and win the Bahrain finale!"'}
  ]
 }
];

function drawPrincipal(c,tm){
 const x=c.getContext('2d'),w=c.width,h=c.height,cl=hex(tm.c),ac=hex(tm.d);
 x.clearRect(0,0,w,h);
 const bg=x.createLinearGradient(0,0,w,h);bg.addColorStop(0,'#090e1a');bg.addColorStop(.55,'#151d2e');bg.addColorStop(1,'#080c14');x.fillStyle=bg;x.fillRect(0,0,w,h);
 const glow=x.createRadialGradient(w*.2,h*.3,4,w*.2,h*.3,w*.85);glow.addColorStop(0,ac);glow.addColorStop(.5,'rgba(0,0,0,0)');x.globalAlpha=.32;x.fillStyle=glow;x.fillRect(0,0,w,h);x.globalAlpha=1;
 // Team principal tailored jacket & team polo
 const suit=x.createLinearGradient(w*.1,h*.55,w*.9,h);suit.addColorStop(0,'#1c2333');suit.addColorStop(1,'#0d121c');
 x.fillStyle=suit;x.beginPath();x.moveTo(w*.05,h+4);x.quadraticCurveTo(w*.1,h*.6,w*.32,h*.56);x.lineTo(w*.68,h*.56);x.quadraticCurveTo(w*.9,h*.6,w*.95,h+4);x.closePath();x.fill();
 // Team shirt V-collar & crest
 x.fillStyle=cl;x.beginPath();x.moveTo(w*.38,h*.56);x.lineTo(w*.62,h*.56);x.lineTo(w*.5,h*.84);x.closePath();x.fill();
 x.fillStyle=ac;x.fillRect(w*.64,h*.68,w*.18,4);
 x.fillStyle='#dce4f2';x.font='800 '+Math.max(8,Math.round(w*.07))+'px Arial';x.textAlign='center';x.fillText(tm.a,w*.73,h*.65);
 // Head & hair silhouette (stylized broadcast avatar matching driver portrait quality)
 const hx=w*.5,hy=h*.35,hr=h*.185;
 x.fillStyle='#c9936e';x.fillRect(hx-hr*.24,hy+hr*.6,hr*.48,hr*.55);
 x.fillStyle='#dfb08e';x.beginPath();x.ellipse(hx,hy,hr*.8,hr*.95,0,0,TAU);x.fill();
 x.fillStyle='#202634';x.beginPath();x.ellipse(hx,hy-hr*.48,hr*.84,hr*.54,0,Math.PI,TAU);x.fill();
 x.beginPath();x.arc(hx-hr*.74,hy-hr*.15,hr*.18,0,TAU);x.arc(hx+hr*.74,hy-hr*.15,hr*.18,0,TAU);x.fill();
 // Pit-wall glasses + comms headset & boom mic
 x.strokeStyle='#e8eef8';x.lineWidth=2;x.strokeRect(hx-hr*.55,hy-hr*.18,hr*.45,hr*.26);x.strokeRect(hx+hr*.1,hy-hr*.18,hr*.45,hr*.26);
 x.beginPath();x.moveTo(hx-hr*.1,hy-hr*.06);x.lineTo(hx+hr*.1,hy-hr*.06);x.stroke();
 x.strokeStyle='#151a24';x.lineWidth=4.5;x.beginPath();x.arc(hx,hy-hr*.08,hr*.9,Math.PI*1.08,Math.PI*1.92);x.stroke();
 x.fillStyle=ac;x.beginPath();x.roundRect(hx+hr*.76,hy-hr*.1,hr*.22,hr*.42,4);x.fill();
 x.strokeStyle='#e2e8f0';x.lineWidth=2;x.beginPath();x.moveTo(hx+hr*.8,hy+hr*.22);x.quadraticCurveTo(hx+hr*.5,hy+hr*.55,hx+hr*.14,hy+hr*.48);x.stroke();
 x.fillStyle='#111';x.beginPath();x.arc(hx+hr*.12,hy+hr*.48,3.2,0,TAU);x.fill();
 x.fillStyle=ac;x.fillRect(8,h-22,4,14);
 x.fillStyle='#fff';x.font='800 '+Math.max(9,Math.round(w*.075))+'px Arial';x.textAlign='left';x.fillText('PRINCIPAL',15,h-11);
}

class CareerManager{
 constructor(){
  this.tab='story';
  this.data=this.load();
  this.story=null;
  this.activeRace=null;
  this._pCache={};
 }
 fresh(){
  return{
   created:false,
   name:'ALEX',
   num:27,
   team:2,
   drv:0,
   diff:'normal',
   laps:3,
   storyIdx:0,
   storyDone:[false,false,false,false,false,false],
   signedF2:false,
   signedF1:false,
   gpRound:0,
   gpResults:[],
   wdc:{},
   wcc:{},
   wdcWon:0,
   wccWon:0
  };
 }
 load(){
  try{
   const key=(window.AUTH&&AUTH.careerKey)?AUTH.careerKey():CAREER_KEY;
   if(!key)return this.fresh();
   const raw=JSON.parse(localStorage.getItem(key)||'null');
   if(raw&&typeof raw==='object'){
    const d=Object.assign(this.fresh(),raw);
    d.team=clamp(+d.team||0,0,TEAMS.length-1);
    d.drv=d.drv?1:0;
    d.num=clamp(+d.num||27,2,99);
    d.laps=[3,5].includes(+d.laps)?+d.laps:3;
    d.storyIdx=clamp(+d.storyIdx||0,0,CAREER_STORY.length);
    if(!Array.isArray(d.storyDone)||d.storyDone.length!==CAREER_STORY.length)d.storyDone=CAREER_STORY.map((_,i)=>i<d.storyIdx);
    d.gpRound=clamp(+d.gpRound||0,0,CAREER_GP_CALENDAR.length);
    if(!Array.isArray(d.gpResults))d.gpResults=[];
    if(!d.wdc||typeof d.wdc!=='object')d.wdc={};
    if(!d.wcc||typeof d.wcc!=='object')d.wcc={};
    return d;
   }
  }catch(e){}
  return this.fresh();
 }
 save(){try{const key=(window.AUTH&&AUTH.careerKey)?AUTH.careerKey():CAREER_KEY;if(!key)return;localStorage.setItem(key,JSON.stringify(this.data))}catch(e){}}
 badgeText(){
  const d=this.data;
  if(!d.created)return'NEW';
  if(d.storyIdx<CAREER_STORY.length){const c=CAREER_STORY[d.storyIdx];return c.tier+' · CH.'+c.ch}
  if(d.gpRound<CAREER_GP_CALENDAR.length)return'GP R'+(d.gpRound+1)+'/9';
  return d.wdcWon?'🏆 CHAMP':'GP DONE';
 }
 driverTuple(isMate){
  const d=this.data,ti=d.team,rost=DR[ti]||[['Driver',1,'GBR','DRV',0],['Driver 2',2,'GBR','DR2',1]];
  if(isMate)return rost[1-d.drv]||['Teammate',77,'FIN','MAT',1];
  const nm=(d.name||'ALEX').trim()||'ALEX';
  const code=nm.replace(/[^a-zA-Z0-9]/g,'').toUpperCase().slice(0,3).padEnd(3,'X');
  return[nm,d.num,code,code,d.drv];
 }
 fmtTxt(s){
  const d=this.data,tm=TEAMS[d.team],mate=this.driverTuple(true),p=this.activeRace&&this.activeRace.lastPos||1;
  return String(s||'').replace(/\{DRIVER\}/g,d.name||'ALEX').replace(/\{NUM\}/g,String(d.num||27)).replace(/\{TEAM\}/g,tm.n).replace(/\{MATE\}/g,mate[0]).replace(/\{POS\}/g,String(p));
 }
 portraitCanvas(kind){
  const d=this.data,key=kind+'_'+d.team+'_'+d.drv+'_'+d.name+'_'+d.num;
  if(this._pCache[key])return this._pCache[key];
  const cv=document.createElement('canvas');cv.width=128;cv.height=154;
  if(kind==='principal')drawPrincipal(cv,TEAMS[d.team]);
  else if(kind==='teammate')drawDrv(cv,TEAMS[d.team],this.driverTuple(true),1-d.drv);
  else drawDrv(cv,TEAMS[d.team],this.driverTuple(false),d.drv);
  this._pCache[key]=cv;
  return cv;
 }
 newSeasonGP(){
  const d=this.data;d.gpRound=0;d.gpResults=[];d.wdc={};d.wcc={};this.save();
 }
 resetAll(){
  this.data=this.fresh();this._pCache={};this.save();
 }
 standingRows(){
  const d=this.data,wdcMap=Object.assign({},d.wdc),wccMap=Object.assign({},d.wcc);
  const pname=(d.name||'ALEX').trim()||'ALEX';
  if(!(pname in wdcMap))wdcMap[pname]=0;
  const mate=this.driverTuple(true)[0];
  if(!(mate in wdcMap))wdcMap[mate]=0;
  TEAMS.forEach((t,i)=>{if(!(t.n in wccMap))wccMap[t.n]=0;if(i!==d.team){const dn=(DR[i]&&DR[i][0]&&DR[i][0][0])||t.n;if(!(dn in wdcMap))wdcMap[dn]=0}});
  const wdc=Object.entries(wdcMap).sort((a,b)=>b[1]-a[1]).map(([name,pts],i)=>({rank:i+1,name,pts,me:name===pname,mate:name===mate}));
  const wcc=Object.entries(wccMap).sort((a,b)=>b[1]-a[1]).map(([name,pts],i)=>({rank:i+1,name,pts,me:name===TEAMS[d.team].n}));
  return{wdc,wcc};
 }
 renderHub(G){
  const box=$('crBody'),tabs=$('crTabs'),hdr=$('crMeta');
  if(!box||!tabs)return;
  const d=this.data,tm=TEAMS[d.team],mate=this.driverTuple(true);
  if(hdr){
   hdr.innerHTML=`<span class="cr-pill" style="border-color:${hex(tm.c)};background:${hex(tm.c)}33"><b>#${d.num} ${d.name}</b> · ${tm.n}</span><span class="cr-pill">2nd Driver: <b>${mate[0]}</b></span><span class="cr-pill">Titles: <b>${d.wdcWon} WDC · ${d.wccWon} WCC</b></span>`;
  }
  if(!d.created){
   tabs.innerHTML='<button type="button" class="btn sm on is-selected">Contract Setup</button>';
   box.innerHTML=`<div class="cr-setup">
    <div class="cr-sgrid">
     <div class="cr-scol">
      <label class="fb-lbl"><span>Driver Name</span></label>
      <input type="text" id="crNm" maxlength="12" value="${d.name}" placeholder="ALEX">
      <label class="fb-lbl"><span>Racing Number (2–99)</span></label>
      <input type="number" id="crNum" min="2" max="99" value="${d.num}">
      <label class="fb-lbl"><span>Race Distance</span></label>
      <div class="chips" id="crLaps"><button type="button" class="btn sm${d.laps===3?' on is-selected':''}" data-v="3">3 Laps (Fast)</button><button type="button" class="btn sm${d.laps===5?' on is-selected':''}" data-v="5">5 Laps (Standard)</button></div>
      <label class="fb-lbl"><span>AI Difficulty</span></label>
      <div class="chips" id="crDiff">${[['easy','Easy'],['normal','Normal'],['hard','Hard']].map(([v,lbl])=>`<button type="button" class="btn sm${d.diff===v?' on is-selected':''}" data-v="${v}">${lbl}</button>`).join('')}</div>
     </div>
     <div class="cr-scol">
      <label class="fb-lbl"><span>Choose Your Academy & F1 Team</span></label>
      <div class="tstrip cr-tstrip"><button type="button" class="btn sm tnav" id="crTPrev">‹</button><div class="tmeta"><div class="trow"><span style="display:inline-block;width:14px;height:14px;border-radius:4px;background:${hex(tm.c)};border:1px solid #fff"></span><b>${tm.n}</b><small>${d.team+1}/${TEAMS.length}</small></div><div class="trow2"><small>Partner: ${mate[0]} (#${mate[1]})</small></div></div><button type="button" class="btn sm tnav" id="crTNext">›</button></div>
      <div class="cr-preview-box">
       <p><b>Your Journey:</b> Start in <b>F2 Academy</b>, sign your contract with the Team Principal, earn promotion to <b>Formula 1</b> beside <b>${mate[0]}</b>, and chase both the <b>Drivers (WDC)</b> and <b>Constructors (WCC)</b> titles across all 9 circuits!</p>
      </div>
     </div>
    </div>
    <button type="button" class="btn big go" id="crBegin">✍ Sign &amp; Enter Career Paddock ›</button>
   </div>`;
   if($('crNm'))$('crNm').oninput=e=>{d.name=(e.target.value||'ALEX').toUpperCase().slice(0,12)};
   if($('crNum'))$('crNum').oninput=e=>{d.num=clamp(+e.target.value||27,2,99)};
   if($('crLaps'))[...$('crLaps').children].forEach(b=>b.onclick=()=>{d.laps=+b.dataset.v;this.renderHub(G)});
   if($('crDiff'))[...$('crDiff').children].forEach(b=>b.onclick=()=>{d.diff=b.dataset.v;this.renderHub(G)});
   if($('crTPrev'))$('crTPrev').onclick=()=>{d.team=(d.team+TEAMS.length-1)%TEAMS.length;this._pCache={};this.renderHub(G)};
   if($('crTNext'))$('crTNext').onclick=()=>{d.team=(d.team+1)%TEAMS.length;this._pCache={};this.renderHub(G)};
   if($('crBegin'))$('crBegin').onclick=()=>{
    d.name=(($('crNm')?$('crNm').value:'')||'ALEX').trim().toUpperCase().slice(0,12)||'ALEX';
    d.num=clamp(+($('crNum')?$('crNum').value:27)||27,2,99);
    d.created=true;this._pCache={};this.save();if(G.updateCareerBadge)G.updateCareerBadge();this.renderHub(G);
   };
   return;
  }

  const TABS=[['story','🎬 Story (F2 → F1)'],['gp','🏁 9-Circuit GP'],['standings','🏆 WDC / WCC'],['team','⚙ Contract']];
  tabs.innerHTML=TABS.map(([k,l])=>`<button type="button" class="btn sm${this.tab===k?' on is-selected':''}" data-ct="${k}">${l}</button>`).join('');
  [...tabs.children].forEach(b=>b.onclick=()=>{this.tab=b.dataset.ct;this.renderHub(G)});

  if(this.tab==='story'){
   const cur=clamp(d.storyIdx,0,CAREER_STORY.length-1);
   box.innerHTML=`<div class="cr-list">${CAREER_STORY.map((ch,i)=>{
    const done=!!d.storyDone[i],locked=i>d.storyIdx&&!done,isCur=i===cur&&!done;
    const trk=TRACKS[ch.track];
    return`<div class="cr-row${isCur?' cur':''}${done?' done':''}${locked?' lock':''}">
     <div class="cr-tier ${ch.tier.toLowerCase()}">${ch.tier}</div>
     <div class="cr-info"><b>Ch.${ch.ch} · ${ch.title}</b><small>${trk?trk.n:ch.loc} · Goal: ${ch.targetTxt}</small></div>
     <div class="cr-acts">${done?'<span class="cr-st ok">✓ DONE</span>':locked?'<span class="cr-st">🔒 LOCKED</span>':`<button type="button" class="btn sm go" data-play="${i}">${isCur?'▶ Play Chapter':'▶ Race'}</button>`}${done?`<button type="button" class="btn sm" data-play="${i}">Replay</button>`:''}</div>
    </div>`;
   }).join('')}</div>`;
   box.querySelectorAll('[data-play]').forEach(b=>b.onclick=()=>this.startStoryChapter(G,+b.dataset.play));
  }else if(this.tab==='gp'){
   const rndDone=d.gpRound>=CAREER_GP_CALENDAR.length;
   box.innerHTML=`<div class="cr-gp-top"><p class="sub" style="margin:0">Race all 9 Grand Prix circuits with teammate <b>${mate[0]}</b> for combined WDC &amp; WCC titles.</p>${rndDone?'<button type="button" class="btn sm go" id="crNewGP">↻ Start New GP Season</button>':''}</div>
   <div class="cr-gpgrid">${CAREER_GP_CALENDAR.map((g,i)=>{
    const trk=TRACKS[g.track],r=d.gpResults[i],cur=i===d.gpRound,locked=i>d.gpRound;
    return`<div class="cr-gpcard${cur?' cur':''}${r?' done':''}">
     <div class="cr-gph"><b>R${g.round} · ${g.name}</b><span class="cr-badge">${r?'P'+r.pos+' (+'+r.pts+')':cur?'NEXT':'—'}</span></div>
     <small>${trk.n}</small>
     ${cur?`<button type="button" class="btn sm go" data-gp="${i}">▶ Start Round ${g.round}</button>`:r?`<small class="cr-mate">Teammate ${mate[0]}: P${r.matePos||'—'}</small>`:`<small class="cr-lock">${locked?'Complete previous rounds':''}</small>`}
    </div>`;
   }).join('')}</div>`;
   if($('crNewGP'))$('crNewGP').onclick=()=>{this.newSeasonGP();if(G.updateCareerBadge)G.updateCareerBadge();this.renderHub(G)};
   box.querySelectorAll('[data-gp]').forEach(b=>b.onclick=()=>this.startGPRound(G,+b.dataset.gp));
  }else if(this.tab==='standings'){
   const {wdc,wcc}=this.standingRows();
   box.innerHTML=`<div class="cr-stgrid">
    <div class="cr-tblbox"><h4>WDC · Drivers Championship</h4><table><tr><th>#</th><th>Driver</th><th>Pts</th></tr>${wdc.slice(0,12).map(r=>`<tr class="${r.me?'me':r.mate?'mate':''}"><td>${r.rank}</td><td>${r.name}${r.me?' (You)':r.mate?' (2nd)':''}</td><td><b>${r.pts}</b></td></tr>`).join('')}</table></div>
    <div class="cr-tblbox"><h4>WCC · Constructors Championship</h4><table><tr><th>#</th><th>Constructor</th><th>Pts</th></tr>${wcc.map(r=>`<tr class="${r.me?'me':''}"><td>${r.rank}</td><td>${r.name}</td><td><b>${r.pts}</b></td></tr>`).join('')}</table></div>
   </div>`;
  }else{
   box.innerHTML=`<div class="cr-setup">
    <div class="cr-sgrid">
     <div class="cr-scol">
      <label class="fb-lbl"><span>Driver Tag</span></label>
      <input type="text" id="crNm2" maxlength="12" value="${d.name}">
      <label class="fb-lbl"><span>Car Number</span></label>
      <input type="number" id="crNum2" min="2" max="99" value="${d.num}">
      <label class="fb-lbl"><span>Race Length &amp; Difficulty</span></label>
      <div class="chips" id="crLaps2"><button type="button" class="btn sm${d.laps===3?' on is-selected':''}" data-v="3">3 Laps</button><button type="button" class="btn sm${d.laps===5?' on is-selected':''}" data-v="5">5 Laps</button></div>
      <div class="chips" id="crDiff2">${[['easy','Easy'],['normal','Normal'],['hard','Hard']].map(([v,lbl])=>`<button type="button" class="btn sm${d.diff===v?' on is-selected':''}" data-v="${v}">${lbl}</button>`).join('')}</div>
     </div>
     <div class="cr-scol">
      <label class="fb-lbl"><span>Switch Team / Teammate</span></label>
      <div class="tstrip cr-tstrip"><button type="button" class="btn sm tnav" id="crTPrev2">‹</button><div class="tmeta"><div class="trow"><span style="display:inline-block;width:14px;height:14px;border-radius:4px;background:${hex(tm.c)};border:1px solid #fff"></span><b>${tm.n}</b></div><div class="trow2"><small>2nd Driver: ${mate[0]}</small></div></div><button type="button" class="btn sm tnav" id="crTNext2">›</button></div>
      <div class="cr-acts" style="margin-top:8px;justify-content:flex-start"><button type="button" class="btn sm go" id="crSave2">Save Profile</button><button type="button" class="btn sm" id="crWipe">Reset Career</button></div>
     </div>
    </div>
   </div>`;
   if($('crLaps2'))[...$('crLaps2').children].forEach(b=>b.onclick=()=>{d.laps=+b.dataset.v;this.save();this.renderHub(G)});
   if($('crDiff2'))[...$('crDiff2').children].forEach(b=>b.onclick=()=>{d.diff=b.dataset.v;this.save();this.renderHub(G)});
   if($('crTPrev2'))$('crTPrev2').onclick=()=>{d.team=(d.team+TEAMS.length-1)%TEAMS.length;this._pCache={};this.save();this.renderHub(G)};
   if($('crTNext2'))$('crTNext2').onclick=()=>{d.team=(d.team+1)%TEAMS.length;this._pCache={};this.save();this.renderHub(G)};
   if($('crSave2'))$('crSave2').onclick=()=>{
    d.name=(($('crNm2')?$('crNm2').value:'')||d.name).trim().toUpperCase().slice(0,12)||'ALEX';
    d.num=clamp(+($('crNum2')?$('crNum2').value:d.num)||27,2,99);
    this._pCache={};this.save();if(G.updateCareerBadge)G.updateCareerBadge();this.renderHub(G);
   };
   if($('crWipe'))$('crWipe').onclick=()=>{this.resetAll();if(G.updateCareerBadge)G.updateCareerBadge();this.renderHub(G)};
  }
 }
 openStory(G,slides,onDone){
  const m=$('storyModal'),cv=$('storyCv');
  if(!m||!cv||!slides||!slides.length){if(onDone)onDone();return}
  if(G&&G.closePeerModals)G.closePeerModals('storyModal');
  m.style.display='flex';
  if(G&&G.syncModalStack)G.syncModalStack();
  const st={slides,idx:0,t:0,charIdx:0,signed:false,auto:true,autoWait:0,onDone,raf:0,conf:Array.from({length:36},(_,k)=>({x:Math.random()*960,y:Math.random()*420,vx:(Math.random()-.5)*70,vy:40+Math.random()*90,c:['#ffd43b','#ff3b30','#38bdf8','#34d399'][k%4]}))};
  this.story=st;
  const x=cv.getContext('2d'),tm=TEAMS[this.data.team],col=hex(tm.c),acc=hex(tm.d);
  const syncSlide=()=>{
   const sl=st.slides[st.idx];
   st.t=0;st.charIdx=0;st.signed=false;st.autoWait=0;
   const fullTxt=this.fmtTxt(sl.txt);
   st._fullTxt=fullTxt;
   if($('stTitle'))$('stTitle').textContent=this.fmtTxt(sl.title);
   if($('stStep'))$('stStep').textContent=`${st.idx+1} / ${st.slides.length}`;
   if($('stSpk'))$('stSpk').textContent=sl.sp==='principal'?tm.n.toUpperCase()+' TEAM PRINCIPAL':sl.sp==='teammate'?'2ND DRIVER · '+this.driverTuple(true)[0].toUpperCase():(this.data.name||'ALEX')+' · DRIVER';
   if($('stAct')){
    $('stAct').style.display=sl.act?'inline-flex':'none';
    $('stAct').textContent=sl.act?('✍ '+sl.act):'';
    $('stAct').disabled=false;
   }
   if($('stNext'))$('stNext').textContent=st.idx>=st.slides.length-1?'Continue ›':'Next ›';
   if($('stAuto'))$('stAuto').classList.toggle('on',st.auto);
   if(G&&G.sfx){try{G.sfx.beep(sl.sc==='victory'?980:660,.08,.3)}catch(e){}}
  };
  const close=()=>{
   cancelAnimationFrame(st.raf);
   m.style.display='none';
   this.story=null;
   if(G&&G.syncModalStack)G.syncModalStack();
   if(st.onDone)st.onDone();
  };
  const next=()=>{
   const sl=st.slides[st.idx];
   if(sl.act&&!st.signed){
    st.signed=true;st.charIdx=st._fullTxt.length;
    if($('stAct')){$('stAct').textContent='✓ Signed!';$('stAct').disabled=true}
    if(sl.act.includes('F2'))this.data.signedF2=true;
    if(sl.act.includes('F1'))this.data.signedF1=true;
    this.save();
    if(G&&G.sfx){try{G.sfx.fanfare()}catch(e){}}
    return;
   }
   if(st.idx<st.slides.length-1){st.idx++;syncSlide()}else close();
  };
  if($('stNext'))$('stNext').onclick=next;
  if($('stSkip'))$('stSkip').onclick=close;
  if($('stAct'))$('stAct').onclick=()=>{if(!st.signed)next()};
  if($('stAuto'))$('stAuto').onclick=()=>{st.auto=!st.auto;$('stAuto').classList.toggle('on',st.auto)};

  let lastT=performance.now();
  const draw=now=>{
   if(this.story!==st)return;
   const dt=Math.min(.05,(now-lastT)/1000);lastT=now;st.t+=dt;
   const sl=st.slides[st.idx];
   st.charIdx=Math.min(st._fullTxt.length,st.charIdx+dt*58);
   if($('stSub'))$('stSub').textContent=st._fullTxt.slice(0,Math.floor(st.charIdx));
   if(st.auto&&!sl.act&&st.charIdx>=st._fullTxt.length){
    st.autoWait+=dt;
    if(st.autoWait>2.2)next();
   }

   // Procedural 60fps story canvas rendering (HQ / Contract / Garage / Briefing / Victory)
   const w=cv.width,h=cv.height;
   const bg=x.createLinearGradient(0,0,0,h);
   bg.addColorStop(0,'#060a14');bg.addColorStop(.55,'#0e1729');bg.addColorStop(1,'#05080f');
   x.fillStyle=bg;x.fillRect(0,0,w,h);

   // Dynamic ambient sweep lighting
   const sx=w*(.5+.28*Math.sin(st.t*.7));
   const rg=x.createRadialGradient(sx,h*.28,12,sx,h*.28,w*.55);
   rg.addColorStop(0,sl.sc==='victory'?'rgba(255,212,59,.28)':col+'44');rg.addColorStop(1,'rgba(0,0,0,0)');
   x.fillStyle=rg;x.fillRect(0,0,w,h);

   // Grid / floor perspective
   x.strokeStyle='rgba(255,255,255,.06)';x.lineWidth=1;
   for(let gx=0;gx<=w;gx+=64){x.beginPath();x.moveTo(gx,h*.72);x.lineTo(w*.5+(gx-w*.5)*1.45,h);x.stroke()}
   x.fillStyle='rgba(255,255,255,.05)';x.fillRect(0,h*.72,w,2);

   // Scene-specific visual storytelling layer
   if(sl.sc==='contract'){
    // Glowing digital race contract parchment in center with animated golden pen signature
    const lumAcc=((tm.d>>16&255)*.3+(tm.d>>8&255)*.6+(tm.d&255)*.1);
    const hdrCol=lumAcc<95?'#f5c445':acc;
    x.fillStyle='rgba(15,23,40,.92)';x.strokeStyle=hdrCol;x.lineWidth=2;
    x.beginPath();x.roundRect(w*.30,h*.14,w*.40,h*.64,14);x.fill();x.stroke();
    x.fillStyle=hdrCol;x.font='900 18px "Chakra Petch",Arial';x.textAlign='center';
    x.fillText(tm.n.toUpperCase()+' · OFFICIAL SEAT CONTRACT',w*.5,h*.24);
    x.fillStyle='#cbd5e1';x.font='13px Arial';
    x.fillText(`DRIVER: ${this.data.name}  #${this.data.num}`,w*.5,h*.34);
    x.fillText(sl.act&&sl.act.includes('F1')?'SERIES: FORMULA 1 WORLD CHAMPIONSHIP':'SERIES: FORMULA 2 ACADEMY',w*.5,h*.41);
    x.fillStyle='rgba(255,255,255,.15)';x.fillRect(w*.35,h*.59,w*.30,2);
    if(st.signed){
     x.strokeStyle='#facc15';x.lineWidth=3.5;x.lineCap='round';
     x.beginPath();x.moveTo(w*.38,h*.55);x.quadraticCurveTo(w*.44,h*.46,w*.49,h*.55);x.quadraticCurveTo(w*.55,h*.60,w*.61,h*.49);x.stroke();
     x.fillStyle='#4ade80';x.font='900 15px Arial';x.fillText('✓ CONTRACT SIGNED',w*.5,h*.70);
    }else{
     x.fillStyle='#94a3b8';x.font='italic 13px Arial';x.fillText('Tap "Sign Contract" below to confirm seat...',w*.5,h*.55);
    }
   }else if(sl.sc==='victory'){
    // Trophy + floating celebration confetti
    for(const p of st.conf){
     p.y+=p.vy*dt;p.x+=Math.sin(st.t*3+p.y*.02)*40*dt;
     if(p.y>h){p.y=-10;p.x=Math.random()*w}
     x.fillStyle=p.c;x.fillRect(p.x,p.y,7,4);
    }
    x.fillStyle='#facc15';x.beginPath();x.moveTo(w*.45,h*.22);x.lineTo(w*.55,h*.22);x.lineTo(w*.52,h*.48);x.lineTo(w*.48,h*.48);x.closePath();x.fill();
    x.fillRect(w*.49,h*.48,w*.02,h*.14);x.fillRect(w*.45,h*.62,w*.10,h*.05);
    x.fillStyle='#fff';x.font='900 22px "Chakra Petch",Arial';x.textAlign='center';
    x.fillText('CHAMPIONSHIP VICTORY',w*.5,h*.16);
   }else{
    // Stylized aerodynamic F1 car silhouette + live telemetry pulse lines
    const cx=w*.5+Math.sin(st.t*1.2)*10,cy=h*.52;
    x.fillStyle=col;x.beginPath();x.moveTo(cx-135,cy+14);x.lineTo(cx-60,cy-12);x.lineTo(cx+75,cy-10);x.lineTo(cx+145,cy+10);x.lineTo(cx+120,cy+24);x.lineTo(cx-125,cy+24);x.closePath();x.fill();
    x.fillStyle=acc;x.fillRect(cx-70,cy-2,145,6);
    x.fillStyle='#0b0f18';x.beginPath();x.arc(cx-78,cy+22,22,0,TAU);x.arc(cx+82,cy+22,22,0,TAU);x.fill();
    x.strokeStyle='rgba(255,255,255,.3)';x.lineWidth=3;x.stroke();
    if(sl.sc==='press'){
     const flash=Math.max(0,Math.sin(st.t*7.5));
     if(flash>.85){x.fillStyle='rgba(255,255,255,.16)';x.fillRect(0,0,w,h)}
    }
   }

   // Character portraits side-by-side (Principal / Teammate on left, Driver on right; highlight speaker)
   const drawCard=(px,py,kind,active,label)=>{
    const pCv=this.portraitCanvas(kind);
    x.save();
    x.globalAlpha=active?1:.48;
    const pw=112,ph=134;
    x.fillStyle='#0b101c';x.strokeStyle=active?acc:'rgba(255,255,255,.2)';x.lineWidth=active?3:1.5;
    x.beginPath();x.roundRect(px,py,pw,ph,12);x.fill();x.stroke();
    x.beginPath();x.roundRect(px+2,py+2,pw-4,ph-4,10);x.clip();
    x.drawImage(pCv,px+2,py+2,pw-4,ph-4);
    x.restore();
    x.fillStyle=active?'#fff':'#94a3b8';x.font='800 11px Arial';x.textAlign='center';
    x.fillText(label,px+56,py+ph+16);
   };
   const leftKind=sl.sp==='teammate'?'teammate':'principal';
   drawCard(38,h-172,leftKind,sl.sp!=='driver',leftKind==='teammate'?this.driverTuple(true)[0]:'Team Principal');
   drawCard(w-150,h-172,'driver',sl.sp==='driver',this.data.name||'ALEX');

   st.raf=requestAnimationFrame(draw);
  };
  syncSlide();
  st.raf=requestAnimationFrame(draw);
 }
 launchRace(G,opts){
  const d=this.data;
  this.activeRace=opts;
  G.sel.team=d.team;
  G.sel.drv=d.drv;
  G.sel.diff=d.diff||'normal';
  G.sel.sess='race';
  G.sel.laps=d.laps||3;
  G.sel.track=opts.track;
  G.flow={mode:opts.mode,queue:[opts.track]};
  G.startSeries();
 }
 startStoryChapter(G,idx){
  const ch=CAREER_STORY[clamp(idx,0,CAREER_STORY.length-1)];
  if(!ch)return;
  this.openStory(G,ch.pre,()=>this.launchRace(G,{mode:'career_story',chIdx:ch.id,tier:ch.tier,track:ch.track,teammate:ch.tier==='F1',customPlayer:true}));
 }
 startGPRound(G,idx){
  const g=CAREER_GP_CALENDAR[clamp(idx,0,CAREER_GP_CALENDAR.length-1)];
  if(!g)return;
  const run=()=>this.launchRace(G,{mode:'career_gp',roundIdx:idx,tier:'F1',track:g.track,teammate:true,customPlayer:true});
  if(idx===0&&!this.data.gpResults.length){
   this.openStory(G,[
    {sc:'briefing',sp:'principal',title:'9-Circuit Grand Prix Championship',txt:'"Welcome to Round 1 in Bahrain! Across all 9 circuits, every finish scores WDC driver points and WCC constructor points with {MATE}."'}
   ],run);
  }else run();
 }
 onRaceFinish(G,order){
  const ar=this.activeRace;
  if(!ar)return null;
  const d=this.data,playerIdx=order.findIndex(c=>c.isP),pos=playerIdx>=0?playerIdx+1:order.length;
  ar.lastPos=pos;
  const mateCar=order.find(c=>c.isTeammate),matePos=mateCar?order.indexOf(mateCar)+1:null;
  const mateName=this.driverTuple(true)[0],pname=d.name||'ALEX';

  if(ar.mode==='career_story'){
   const ch=CAREER_STORY[ar.chIdx];
   const hit=pos<=ch.targetPos;
   if(hit){
    d.storyDone[ar.chIdx]=true;
    if(ar.chIdx>=d.storyIdx)d.storyIdx=Math.min(CAREER_STORY.length,ar.chIdx+1);
    if(ch.ch===6)d.wdcWon=(d.wdcWon||0)+1,d.wccWon=(d.wccWon||0)+1;
    this.save();
    if(G.updateCareerBadge)G.updateCareerBadge();
   }
   return{mode:'career_story',ch,hit,pos,matePos,mateName};
  }

  if(ar.mode==='career_gp'){
   const ptsScored=CAREER_PTS[playerIdx]||0;
   order.forEach((c,i)=>{
    const p=CAREER_PTS[i]||0;if(!p)return;
    const drvName=c.isP?pname:((DR[c.team]&&DR[c.team][c.drv||0]&&DR[c.team][c.drv||0][0])||TEAMS[c.team].n);
    d.wdc[drvName]=(d.wdc[drvName]||0)+p;
    d.wcc[TEAMS[c.team].n]=(d.wcc[TEAMS[c.team].n]||0)+p;
   });
   const rIdx=ar.roundIdx;
   d.gpResults[rIdx]={round:rIdx+1,pos,pts:ptsScored,matePos:matePos||'—'};
   if(rIdx+1>d.gpRound)d.gpRound=Math.min(CAREER_GP_CALENDAR.length,rIdx+1);
   const gpDone=d.gpRound>=CAREER_GP_CALENDAR.length;
   const st=this.standingRows();
   const wdcRank=(st.wdc.find(x=>x.me)||{}).rank||1,wccRank=(st.wcc.find(x=>x.me)||{}).rank||1;
   if(gpDone){
    if(wdcRank===1)d.wdcWon=(d.wdcWon||0)+1;
    if(wccRank===1)d.wccWon=(d.wccWon||0)+1;
   }
   this.save();
   if(G.updateCareerBadge)G.updateCareerBadge();
   return{mode:'career_gp',roundIdx:rIdx,pos,ptsScored,matePos,mateName,gpDone,wdcRank,wccRank};
  }
  return null;
 }
 playPostRaceStory(G,info){
  if(!info)return;
  if(info.mode==='career_story'){
   const slides=info.hit?info.ch.postWin:info.ch.postFail;
   this.openStory(G,slides,()=>{this.tab='story';G.quitToCareer()});
  }else if(info.mode==='career_gp'&&info.gpDone){
   const d=this.data,tm=TEAMS[d.team];
   const winTxt=info.wdcRank===1
    ?`"9 circuits complete — ${d.name} wins the WDC Championship (P${info.wdcRank}) and ${tm.n} finishes P${info.wccRank} in the Constructors!"`
    :`"Season complete! You finished P${info.wdcRank} in the Drivers' Championship and ${tm.n} placed P${info.wccRank} in WCC. Ready for another title run?"`;
   this.openStory(G,[
    {sc:info.wdcRank===1?'victory':'press',sp:'principal',title:'Season Finale Awards',txt:winTxt}
   ],()=>{this.tab='standings';G.quitToCareer()});
  }
 }
}

global.CAREER_GP_CALENDAR=CAREER_GP_CALENDAR;
global.CAREER_STORY=CAREER_STORY;
global.CareerManager=CareerManager;
})(window);
