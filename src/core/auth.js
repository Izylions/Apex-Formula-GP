/* Apex Formula GP v1.5.0 · src/core/auth.js — Local Account Database & Guest Mode (Supabase-adapter ready) */
(function(){
 const DB_KEY='apexgp.accounts.v1';
 const hashPass=(u,p)=>{let h=2166136261>>>0,s=u.toLowerCase()+':'+p+':apexgp_v15';for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619)}return (h>>>0).toString(36)};
 const readDB=()=>{try{const d=JSON.parse(localStorage.getItem(DB_KEY)||'null');if(d&&typeof d==='object'&&d.users)return d}catch(e){}return{users:{},session:null}};
 const writeDB=d=>{try{localStorage.setItem(DB_KEY,JSON.stringify(d))}catch(e){}};

 window.AUTH={
  _db:readDB(),
  _reload(){this._db=readDB()},
  user(){
   this._reload();
   const k=this._db.session;
   return (k&&this._db.users[k])?this._db.users[k]:null;
  },
  isGuest(){return !this.user()},
  careerKey(){
   const u=this.user();
   return u?('apexgp.career.v1.'+u.id):null;
  },
  listUsers(){
   this._reload();
   return Object.values(this._db.users).map(u=>({id:u.id,username:u.username,displayName:u.displayName}));
  },
  register(username,password){
   const clean=String(username||'').trim().replace(/[^a-zA-Z0-9_\-. ]/g,'').slice(0,18);
   const pass=String(password||'');
   if(clean.length<3)return{ok:false,err:'Username must be at least 3 characters.'};
   if(pass.length<4)return{ok:false,err:'Password must be at least 4 characters.'};
   const key=clean.toLowerCase();
   this._reload();
   if(this._db.users[key])return{ok:false,err:'Username already exists. Please sign in instead.'};
   const id='u_'+key.replace(/[^a-z0-9]/g,'_')+'_'+Date.now().toString(36);
   const user={id,username:key,displayName:clean,passHash:hashPass(key,pass),createdAt:Date.now()};
   this._db.users[key]=user;
   this._db.session=key;
   writeDB(this._db);
   // Migrate any legacy unsaved Career data only if this is the first local account
   try{
    const legacy=localStorage.getItem('apexgp.career.v1');
    if(legacy&&Object.keys(this._db.users).length===1&&!localStorage.getItem('apexgp.career.v1.'+id)){
     localStorage.setItem('apexgp.career.v1.'+id,legacy);
    }
   }catch(e){}
   return{ok:true,user};
  },
  login(username,password){
   const key=String(username||'').trim().toLowerCase();
   const pass=String(password||'');
   if(!key||!pass)return{ok:false,err:'Enter both username and password.'};
   this._reload();
   const u=this._db.users[key];
   if(!u)return{ok:false,err:'Account not found. Create a new local account.'};
   if(u.passHash!==hashPass(key,pass))return{ok:false,err:'Incorrect password.'};
   this._db.session=key;
   writeDB(this._db);
   return{ok:true,user:u};
  },
  logout(){
   this._reload();
   this._db.session=null;
   writeDB(this._db);
  },
  exportSave(){
   const u=this.user();if(!u)return null;
   const cKey=this.careerKey();
   let career=null;try{career=JSON.parse(localStorage.getItem(cKey)||'null')}catch(e){}
   return JSON.stringify({app:'ApexGP',ver:'1.5.0',user:{username:u.username,displayName:u.displayName},career},null,2);
  },
  importSave(jsonStr){
   const u=this.user();if(!u)return{ok:false,err:'Login first before importing a Career save.'};
   try{
    const parsed=JSON.parse(jsonStr);
    if(!parsed||!parsed.career||typeof parsed.career!=='object')return{ok:false,err:'Invalid save file format.'};
    localStorage.setItem(this.careerKey(),JSON.stringify(parsed.career));
    return{ok:true};
   }catch(e){return{ok:false,err:'Could not parse JSON save file.'}}
  }
 };
})();
