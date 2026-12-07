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
const amountOf=p=>Number.isFinite(p?.spentCoins)?p.spentCoins:Number.isFinite(p?.selectionCoins)?p.selectionCoins:0;
const playerLabel=(u,id)=>u?.displayName||u?.name||u?.username||u?.email||u?.mobile||id;
const view=(r,id)=>r?{id:r.id,market:r.market,state:r.state,createdAt:r.createdAt,lockedAt:r.lockedAt||null,closeAvailableAt:r.closeAvailableAt||null,publishedAt:r.publishedAt||null,openPublishedAt:r.openPublishedAt||null,predictionsOpenAt:r.predictionsOpenAt||null,openCutoffAt:r.openCutoffAt||r.openJodiCutoffAt||null,closeCutoffAt:r.closeCutoffAt||null,openResultAt:r.openResultAt||null,closeResultAt:r.closeResultAt||null,result:r.result||null,prediction:asEntries(r.entries?.[id])[0]||null,predictions:asEntries(r.entries?.[id]),simulation:!!r.simulation,rules:r.rules||null,feePercent:r.feePercent||0,count:Object.values(r.entries||{}).reduce((n,e)=>n+asEntries(e).length,0)}:null;
async function adminAnalytics(t,r){
  if(!r)return null;
  const playerEntries=Object.entries(r.entries||{});
  const users=await Promise.all(playerEntries.map(([uid])=>t.get(player(uid))));
  const activeUsers=[];
  const riskMap=new Map();
  let totalCollected=0,totalBets=0,totalPotentialReturn=0,totalNetLiability=0;
  for(let i=0;i<playerEntries.length;i++){
    const [uid,raw]=playerEntries[i];
    const entries=asEntries(raw);
    const name=playerLabel(users[i],uid);
    let userStake=0,userPotential=0,lastAt=0;
    const bets=entries.map(p=>{
      const amount=amountOf(p);
      const mult=p.multiplier||multiplier(p.type,p.number,r.rules);
      const potentialReturn=amount*mult;
      const liability=Math.max(0,potentialReturn-amount);
      totalCollected+=amount; totalBets++; totalPotentialReturn+=potentialReturn; totalNetLiability+=liability;
      userStake+=amount; userPotential+=potentialReturn; lastAt=Math.max(lastAt,p.at||0);
      const rk=p.type+':'+p.number;
      const prev=riskMap.get(rk)||{key:rk,type:p.type,number:p.number,totalStake:0,totalPotentialReturn:0,totalLiability:0,count:0,players:new Set()};
      prev.totalStake+=amount; prev.totalPotentialReturn+=potentialReturn; prev.totalLiability+=liability; prev.count+=1; prev.players.add(name);
      riskMap.set(rk,prev);
      return {type:p.type,number:p.number,amount,status:p.status||'pending',potentialReturn,returnedCoins:p.returnedCoins||0,at:p.at||null};
    });
    activeUsers.push({id:uid,name,totalStake:userStake,totalPotentialReturn:userPotential,betsCount:bets.length,wins:bets.filter(b=>b.status==='correct').length,pending:bets.filter(b=>b.status==='pending').length,lastAt,bets});
  }
  activeUsers.sort((a,b)=>b.lastAt-a.lastAt||b.totalStake-a.totalStake);
  const risks=[...riskMap.values()].map(r=>({...r,players:[...r.players]}));
  risks.sort((a,b)=>b.totalLiability-a.totalLiability||b.totalStake-a.totalStake||a.key.localeCompare(b.key));
  const positive=risks.filter(r=>r.totalStake>0);
  return {
    activeUsersCount:activeUsers.length,
    totalCollected, totalBets, totalPotentialReturn, totalNetLiability,
    activeUsers:activeUsers.map(u=>({...u,bets:u.bets.sort((a,b)=>(b.at||0)-(a.at||0))})),
    topRisks:positive.slice(0,8),
    lowRisks:[...positive].sort((a,b)=>a.totalLiability-b.totalLiability||a.totalStake-b.totalStake||a.key.localeCompare(b.key)).slice(0,8),
  };
}
function matkaRoutes({app,store,wrap,auth,adminAuth=auth,rate,isAdmin,localScoring=false,localAccess=localScoring,clock=Date.now}){
 const aut=wrap(auth),staffAuth=wrap(adminAuth),adm=wrap((req,res,next)=>{if(!isAdmin(req.player))throw fail(403,'Admin access required');return next();});
 const broadcast=()=>app.locals?.broadcastMatka?.();
 const marketOf=m=>{if(!markets.includes(m))throw fail(400,'Invalid practice market');return m;};
 const getCurrent=async(t,m)=>{const p=await t.get(current(m));return p?await t.get(round(p.id)):null;};
 const active=async(t,id)=>{const [u,c]=await Promise.all([t.get(player(id)),settings(t)]);if(!u?.password||u.suspended||!hasAccess(u,localAccess)||!c.games.matka)throw fail(403,'Practice game unavailable');return u;};
 app.get('/api/matka/status',aut,wrap(async(req,res)=>{const id=req.player.id;const [u,latest,history]=await Promise.all([store.get(player(id)),Promise.all(markets.map(m=>getCurrent(store,m))),store.list('matkaRounds',{limit:30,sort:'createdAt'})]);const sim=localScoring?await store.get(balancePath(id)):null;res.json({simulation:localScoring,coins:localScoring?balanceOf(sim):null,points:u.matkaPoints||0,rules:localScoring?scoreRules:null,markets:latest.map((r,i)=>({market:markets[i],round:view(r,id)})),history:history.filter(r=>r.entries?.[id]).map(r=>view(r,id))});}));
 app.get('/api/admin/matka',staffAuth,adm,wrap(async(req,res)=>res.json({markets:await Promise.all(markets.map(async m=>{const currentRound=await getCurrent(store,m);return {market:m,round:view(currentRound,null),analytics:await adminAnalytics(store,currentRound)};}))})));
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
 // Settle only predictions whose result is known in this phase.
 async function settlePhase(t,r,result){
   const entries={};
   const awards=[];
   const sim=localScoring&&r.simulation;
   for(const [uid,raw] of Object.entries(r.entries)){
     let earned=0;
     entries[uid]=asEntries(raw).map(p=>{
       if((p.status&&p.status!=='pending')||!Object.hasOwn(result,p.type))return p;
       const correct=result[p.type]===p.number;
       const stake=p.spentCoins||0;
       const gross=correct?stake*(p.multiplier||1):0;
       const fee=sim&&correct?Math.round(Math.max(0,gross-stake)*(r.feePercent||0))/100:0;
       const net=sim?Math.round((gross-fee)*100)/100:Number(correct);
       earned+=net;
       return {...p,status:correct?'correct':'incorrect',points:net,...(sim?{feeCoins:fee,returnedCoins:net}:{})};
     });
     if(earned)awards.push({uid,earned});
   }
   const balances=await Promise.all(awards.map(a=>t.get(sim?balancePath(a.uid):player(a.uid))));
   awards.forEach(({uid,earned},i)=>{
     if(sim)t.set(balancePath(uid),{coins:Math.round((balanceOf(balances[i])+earned)*100)/100});
     else{
       if(!balances[i])throw fail(409,'Missing practice account');
       t.set(player(uid),{...balances[i],matkaPoints:(balances[i].matkaPoints||0)+earned});
     }
   });
   return entries;
 }
 app.post('/api/admin/matka/publish-open',staffAuth,adm,rate(30,60000),wrap(async(req,res)=>{
   const m=marketOf(req.body.market),open=req.body.open;
   if(typeof open!=='string'||!/^\d{3}$/.test(open))throw fail(400,'Enter three digits for Open panna.');
   const out=await store.tx(async t=>{
     const r=await getCurrent(t,m);
     if(!r||r.id!==req.body.id)throw fail(409,'Round changed');
     if(r.result?.OPEN_PANNA!=null){
       if(r.result.OPEN_PANNA===open)return {duplicate:true};
       throw fail(409,'Open panna is already published');
     }
     if(r.state!=='locked')throw fail(409,'Lock predictions before publishing');
     const at=clock();
     const result={OPEN_PANNA:open,OPEN:digit(open)};
     const entries=await settlePhase(t,r,result);
     t.set(round(r.id),{...r,result,entries,openPublishedAt:at,closeAvailableAt:at+2*60*60*1000});
     t.set(`adminAudit/${r.id}_open`,{at,actor:req.player.id,action:'matka_open_published',target:r.id});
     return {duplicate:false};
   });
   if(!out.duplicate)broadcast();
   res.json(out);
 }));
 app.post('/api/admin/matka/publish',staffAuth,adm,rate(30,60000),wrap(async(req,res)=>{const m=marketOf(req.body.market);const out=await store.tx(async t=>{const r=await getCurrent(t,m);if(!r||r.id!==req.body.id)throw fail(409,'Round changed');const open=r.result?.OPEN_PANNA;
   if(open==null)throw fail(409,'Publish Open panna first.');
   if(req.body.open!==undefined&&req.body.open!==open)throw fail(409,'Published Open panna cannot be changed.');
   const result=results(open,req.body.close);
   if(r.state==='published'){if(r.result.OPEN_PANNA===result.OPEN_PANNA&&r.result.CLOSE_PANNA===result.CLOSE_PANNA)return {duplicate:true};throw fail(409,'Published result is immutable');}if(r.state!=='locked')throw fail(409,'Lock predictions before publishing');if(!r.closeAvailableAt||clock()<r.closeAvailableAt)throw fail(409,'Close panna opens two hours after Open publication.');const entries=await settlePhase(t,r,result);t.set(round(r.id),{...r,entries,result,state:'published',publishedAt:Date.now()});t.set(`adminAudit/${r.id}_publish`,{at:Date.now(),actor:req.player.id,action:'matka_sample_published',target:r.id});return {duplicate:false};});if(!out.duplicate)broadcast();res.json(out);}));
}
module.exports={matkaRoutes,results};
