const {hasAccess}=require('./access-pass');
'use strict';
// Local-only free simulation ledger; never linked to top-ups, withdrawals or real money.
const {randomUUID}=require('node:crypto');
const {settings}=require('./practice-admin');
const markets=['kalyan','mumbai'];
const types={OPEN:/^\d$/,CLOSE:/^\d$/,JODI:/^\d{2}$/,OPEN_PANNA:/^\d{3}$/,CLOSE_PANNA:/^\d{3}$/};
const fail=(status,message)=>Object.assign(new Error(message),{status});
const player=id=>`players/${id}`, current=m=>`matkaCurrent/${m}`, round=id=>`matkaRounds/${id}`;
const digit=s=>String([...s].reduce((a,b)=>a+Number(b),0)%10);
function results(open,close){if(typeof open!=='string'||typeof close!=='string'||!/^\d{3}$/.test(open)||!/^\d{3}$/.test(close))throw fail(400,'Enter exactly three digits for each sample panna.');return {OPEN:digit(open),CLOSE:digit(close),JODI:digit(open)+digit(close),OPEN_PANNA:open,CLOSE_PANNA:close};}
const {balancePath,balanceOf}=require('./game-wallet');
const scoreRules=Object.freeze({OPEN:9,CLOSE:9,JODI:90,SINGLE:150,DOUBLE:300,TRIPLE:600});
const multiplier=(type,number,rules=scoreRules)=>type.endsWith('PANNA')?rules[new Set(number).size===3?'SINGLE':new Set(number).size===2?'DOUBLE':'TRIPLE']:rules[type];
const asEntries=e=>Array.isArray(e)?e:e?[e]:[];
const view=(r,id)=>r?{id:r.id,market:r.market,state:r.state,createdAt:r.createdAt,lockedAt:r.lockedAt||null,publishedAt:r.publishedAt||null,result:r.result||null,prediction:asEntries(r.entries?.[id])[0]||null,predictions:asEntries(r.entries?.[id]),simulation:!!r.simulation,rules:r.rules||null,feePercent:r.feePercent||0,count:Object.values(r.entries||{}).reduce((n,e)=>n+asEntries(e).length,0)}:null;
function matkaRoutes({app,store,wrap,auth,adminAuth=auth,rate,isAdmin,localScoring=false,localAccess=localScoring}){
 const aut=wrap(auth),staffAuth=wrap(adminAuth),adm=wrap((req,res,next)=>{if(!isAdmin(req.player))throw fail(403,'Admin access required');return next();});
 const broadcast=()=>app.locals?.broadcastMatka?.();
 const marketOf=m=>{if(!markets.includes(m))throw fail(400,'Invalid practice market');return m;};
 const getCurrent=async(t,m)=>{const p=await t.get(current(m));return p?await t.get(round(p.id)):null;};
 const active=async(t,id)=>{const [u,c]=await Promise.all([t.get(player(id)),settings(t)]);if(!u?.password||u.suspended||!hasAccess(u,localAccess)||!c.games.matka)throw fail(403,'Practice game unavailable');return u;};
 app.get('/api/matka/status',aut,wrap(async(req,res)=>{const id=req.player.id;const [u,latest,history]=await Promise.all([store.get(player(id)),Promise.all(markets.map(m=>getCurrent(store,m))),store.list('matkaRounds',{limit:30,sort:'createdAt'})]);const sim=localScoring?await store.get(balancePath(id)):null;res.json({simulation:localScoring,coins:localScoring?balanceOf(sim):null,points:u.matkaPoints||0,rules:localScoring?scoreRules:null,markets:latest.map((r,i)=>({market:markets[i],round:view(r,id)})),history:history.filter(r=>r.entries?.[id]).map(r=>view(r,id))});}));
 app.get('/api/admin/matka',staffAuth,adm,wrap(async(req,res)=>res.json({markets:await Promise.all(markets.map(async m=>({market:m,round:view(await getCurrent(store,m),null)})))})));
 app.post('/api/admin/matka/create',staffAuth,adm,rate(30,60000),wrap(async(req,res)=>{const m=marketOf(req.body.market),id=randomUUID();await store.tx(async t=>{const r=await getCurrent(t,m);if(r&&r.state!=='published')throw fail(409,'Finish the current practice round first');const config=await t.get('settings/practice');const savedFee=config?.flightFees?.matka||0;const feePercent=localScoring&&Number.isInteger(savedFee)&&savedFee>=0&&savedFee<=30?savedFee:0;const next={id,market:m,state:'open',createdAt:Date.now(),entries:{},simulation:localScoring,feePercent,...(localScoring?{rules:scoreRules}:{})};t.set(round(id),next);t.set(current(m),{id});t.set(`adminAudit/${id}_create`,{at:Date.now(),actor:req.player.id,action:'matka_sample_created',target:id});});broadcast();res.json({id});}));
 app.post('/api/matka/predict',aut,rate(30,60000),wrap(async(req,res)=>{
   const {market,id,type,number,submissionId}=req.body;
   const m=marketOf(market),uid=req.player.id,batch=req.body.predictions??[{type,number}];
   if(submissionId!==undefined&&(typeof submissionId!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(submissionId)))
     throw fail(400,'Invalid confirmation ID');
   if(!Array.isArray(batch)||!batch.length||batch.length>20||batch.some(p=>!p||
      !Object.hasOwn(types,p.type)||typeof p.number!=='string'||!types[p.type].test(p.number)||
      (p.selectionCoins!==undefined&&(!Number.isInteger(p.selectionCoins)||p.selectionCoins<1||p.selectionCoins>10000))))
     throw fail(400,'Invalid predictions');
   await store.tx(async t=>{
     await active(t,uid);
     const r=await getCurrent(t,m);
     if(!r||r.id!==id)throw fail(409,'Round changed');
     const old=asEntries(r.entries[uid]);
     if(submissionId&&old.some(p=>p.submissionId===submissionId))return;
     if(r.state!=='open')throw fail(409,'Round is not accepting predictions');
     const entryKey=p=>p.type+':'+p.number;
     const seen=new Set(submissionId?[]:old.map(entryKey));
     const additions=[];
     const sim=localScoring&&r.simulation;
     let used=0;
     for(const p of batch){
       if(seen.has(entryKey(p)))continue;
       seen.add(entryKey(p));
       const coins=p.selectionCoins??10;
       used+=coins;
       additions.push({type:p.type,number:p.number,selectionCoins:coins,status:'pending',points:0,at:Date.now(),
         ...(submissionId?{submissionId}:{}),...(sim?{spentCoins:coins,multiplier:multiplier(p.type,p.number,r.rules),returnedCoins:0}:{})});
     }
     if(!additions.length)return;
     if(!submissionId&&seen.size>20)throw fail(409,'Maximum 20 unique free predictions per round');
     if(!r.entries[uid]&&Object.keys(r.entries).length>=100)throw fail(409,'Practice round is full');
     if(sim){
       const balance=balanceOf(await t.get(balancePath(uid)));
       if(used>balance)throw fail(409,'Insufficient playable balance.');
       t.set(balancePath(uid),{coins:Math.round((balance-used)*100)/100});
     }
     t.set(round(id),{...r,entries:{...r.entries,[uid]:[...old,...additions]}});
   });
   broadcast();
   res.json({ok:true});
 }));
 app.post('/api/admin/matka/lock',staffAuth,adm,rate(30,60000),wrap(async(req,res)=>{const m=marketOf(req.body.market);await store.tx(async t=>{const r=await getCurrent(t,m);if(!r||r.id!==req.body.id)throw fail(409,'Round changed');if(r.state==='locked')return;if(r.state!=='open')throw fail(409,'Round already published');t.set(round(r.id),{...r,state:'locked',lockedAt:Date.now()});t.set(`adminAudit/${r.id}_lock`,{at:Date.now(),actor:req.player.id,action:'matka_sample_locked',target:r.id});});broadcast();res.json({ok:true});}));
 app.post('/api/admin/matka/publish',staffAuth,adm,rate(30,60000),wrap(async(req,res)=>{const m=marketOf(req.body.market),result=results(req.body.open,req.body.close);const out=await store.tx(async t=>{const r=await getCurrent(t,m);if(!r||r.id!==req.body.id)throw fail(409,'Round changed');if(r.state==='published'){if(r.result.OPEN_PANNA===result.OPEN_PANNA&&r.result.CLOSE_PANNA===result.CLOSE_PANNA)return {duplicate:true};throw fail(409,'Published result is immutable');}if(r.state!=='locked')throw fail(409,'Lock predictions before publishing');const entries={...r.entries};const winners=Object.keys(entries).filter(uid=>asEntries(entries[uid]).some(p=>result[p.type]===p.number));const sim=localScoring&&r.simulation;const accounts=await Promise.all(winners.map(uid=>t.get(player(uid))));const balances=sim?await Promise.all(winners.map(uid=>t.get(balancePath(uid)))):[];for(const [uid,raw] of Object.entries(entries)){entries[uid]=asEntries(raw).map(p=>{const correct=result[p.type]===p.number;const gross=correct?(p.spentCoins||0)*(p.multiplier||1):0;const fee=sim&&correct?Math.round(Math.max(0,gross-(p.spentCoins||0))*(r.feePercent||0)/100*100)/100:0;const net=sim?Math.round((gross-fee)*100)/100:(correct?1:0);return {...p,status:correct?'correct':'incorrect',points:net,...(sim?{feeCoins:fee,returnedCoins:net}:{})};});}for(let i=0;i<winners.length;i++){const u=accounts[i];if(!u)throw fail(409,'Missing practice account');const earned=entries[winners[i]].reduce((a,p)=>a+p.points,0);if(sim){t.set(balancePath(winners[i]),{coins:Math.round((balanceOf(balances[i])+earned)*100)/100});}else t.set(player(winners[i]),{...u,matkaPoints:(u.matkaPoints||0)+earned});}t.set(round(r.id),{...r,entries,result,state:'published',publishedAt:Date.now()});t.set(`adminAudit/${r.id}_publish`,{at:Date.now(),actor:req.player.id,action:'matka_sample_published',target:r.id});return {duplicate:false};});if(!out.duplicate)broadcast();res.json(out);}));
}
module.exports={matkaRoutes,results};