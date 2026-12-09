'use strict';
const crypto=require('node:crypto');
const balancePath=id=>`matkaSimulation/${id}`;
const MODES=Object.freeze({Easy:4,Medium:9,Hard:16,Hardcore:25});
const EASY=[103,107,112,117,123,129,136,144,153,163,175,188,204,222,245];
const defaults={enabled:true,maintenance:false,min:25,max:1000,modes:Object.keys(MODES)};
const configPath='settings/chickenRoad';
const fail=(status,message)=>Object.assign(Error(message),{status});
const round2=n=>Math.round(n*100)/100;
const multiplier=(mode,step)=>mode==='Easy'?EASY[step-1]:Math.round(100*Math.pow(1/(1-MODES[mode]/100),step));
const publicConfig=c=>({...defaults,...c});
const safeId=s=>typeof s==='string'&&/^[a-f0-9-]{36}$/i.test(s);
const roundPath=(uid,rid)=>`chickenPracticeRounds/${uid}_${rid}`;
const currentPath=uid=>`chickenPracticeCurrent/${uid}`;
function makeEngine(store,{random=()=>crypto.randomInt(100),cashMode=()=>process.env.CASH_WALLET_ENABLED==='true'}={}){
 function guard(){if(cashMode())throw fail(403,'Chicken Road is unavailable in cash mode.');}
 function balance(a){const b=a?.coins??0;if(!Number.isFinite(b)||b<0||b>1e12)throw fail(409,'Invalid practice balance');return b;}
 function snapshot(r,a,c){return {round:r||null,balance:balance(a),config:publicConfig(c),odds:MODES,multipliers:Object.fromEntries(Object.keys(MODES).map(m=>[m,Array.from({length:15},(_,i)=>multiplier(m,i+1)/100)]))};}
 async function state(uid){guard();return store.tx(async t=>{const ptr=await t.get(currentPath(uid));const [r,a,c]=await Promise.all([ptr? t.get(roundPath(uid,ptr.id)):null,t.get(balancePath(uid)),t.get(configPath)]);return snapshot(r,a,c);});}
 async function act(uid,body){guard();const {action,id,seq,amount,mode}=body||{};if(!safeId(id)||!['start','go','finish'].includes(action)||!Number.isSafeInteger(seq)||seq<0)throw fail(400,'Invalid round action');
 // Draw exactly once outside transaction retry; never controlled by the client.
 const draw=random();return store.tx(async t=>{const [user,a,cfg,ptr,r,availability]=await Promise.all([t.get(`players/${uid}`),t.get(balancePath(uid)),t.get(configPath),t.get(currentPath(uid)),t.get(roundPath(uid,id)),t.get('settings/practice')]);const c=publicConfig(cfg);let b=balance(a);if(!user||user.suspended||user.archived||user.freeGameUnlocked!==true)throw fail(403,'Practice games must be unlocked.');
 if(action==='start'){
  if(r){if(ptr?.id!==id)throw fail(409,'Round already used');return snapshot(r,a,c);}
  const previous=ptr?await t.get(roundPath(uid,ptr.id)):null;if(previous?.status==='active')throw fail(409,'Finish the active round first');
  if(!c.enabled||c.maintenance||availability?.games?.chicken===false)throw fail(503,'Game paused');
  if(seq!==0||!Number.isSafeInteger(amount)||amount<c.min||amount>c.max||!c.modes.includes(mode)||!Object.hasOwn(MODES,mode)||amount>b)throw fail(400,'Invalid amount, difficulty or insufficient practice balance');
  b=round2(b-amount);const lost=draw<MODES[mode];const next={id,uid,amount,mode,step:1,seq:1,status:lost?'lost':'active',multiplier:lost?0:multiplier(mode,1)/100,earned:0,updatedAt:Date.now()};
  t.set(balancePath(uid),{...a,coins:b});t.set(roundPath(uid,id),next);t.set(currentPath(uid),{id});return snapshot(next,{coins:b},c);
 }
 if(!r||ptr?.id!==id)throw fail(409,'Round no longer active');if(r.status!=='active'||seq<r.seq)return snapshot(r,a,c);if(seq!==r.seq)throw fail(409,'Round sequence changed');
 let next={...r,seq:r.seq+1,updatedAt:Date.now()};if(action==='go'){if(r.step>=15)throw fail(409,'Finish this round');next.step++;const lost=draw<MODES[r.mode];next.status=lost?'lost':'active';next.multiplier=lost?0:multiplier(r.mode,next.step)/100;}
 else {next.status='won';next.earned=round2(r.amount*r.multiplier);b=round2(b+next.earned);if(b>1e12)throw fail(409,'Practice balance limit');t.set(balancePath(uid),{...a,coins:b});}
 t.set(roundPath(uid,id),next);return snapshot(next,{coins:b},c);});}
 return {state,act};
}
function install({app,store,wrap,auth,rate,isAdmin,isSuperAdmin}){
 const engine=makeEngine(store),aut=wrap(auth);const admin=wrap((req,res,next)=>{if(!isAdmin(req.player))throw fail(403,'Admin required');next();});
 app.get('/api/chicken/state',aut,rate(120,60000),wrap(async(req,res)=>res.json(await engine.state(req.player.id))));
 app.post('/api/chicken/action',aut,rate(120,60000),wrap(async(req,res)=>res.json(await engine.act(req.player.id,req.body))));
 app.get('/api/chicken/history',aut,rate(30,60000),wrap(async(req,res)=>{const rows=await store.list('chickenPracticeRounds',{field:'uid',value:req.player.id,limit:100});res.json(rows.sort((a,b)=>b.updatedAt-a.updatedAt));}));
 app.get('/api/admin/chicken-road',admin,wrap(async(req,res)=>{const [config,rows]=await Promise.all([store.get(configPath),store.list('chickenPracticeRounds',{limit:100,sort:'updatedAt'})]);res.json({config:publicConfig(config),recent:rows});}));
 app.post('/api/admin/chicken-road',admin,rate(30,60000),wrap(async(req,res)=>{if(!isSuperAdmin(req.player))throw fail(403,'Super Admin required');const {enabled,maintenance,min,max,modes}=req.body||{};if(typeof enabled!=='boolean'||typeof maintenance!=='boolean'||!Number.isSafeInteger(min)||!Number.isSafeInteger(max)||min<1||max<min||max>1000||!Array.isArray(modes)||!modes.length||modes.some(m=>!Object.hasOwn(MODES,m)))throw fail(400,'Invalid practice settings');const next={enabled,maintenance,min,max,modes:[...new Set(modes)]};await store.tx(async t=>{t.set(configPath,next);t.set('adminAudit/'+crypto.randomUUID(),{actor:req.player.id,action:'chicken_practice_settings',settings:next,at:Date.now()});});res.json(next);}));
}
module.exports={makeEngine,install,MODES,multiplier};
