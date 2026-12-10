'use strict';
const {randomUUID,randomInt}=require('node:crypto');
const {balancePath,balanceOf}=require('./game-wallet');
const fail=(status,message)=>Object.assign(new Error(message),{status});
const validId=x=>typeof x==='string'&&/^(?:[1-9]\d{6}|PLY[A-F0-9]{16})$/.test(x);
const codeOf=x=>{const c=typeof x==='string'?x.trim().toUpperCase():'';if(!/^[A-Z0-9-]{6,32}$/.test(c))throw fail(400,'Enter a valid coupon code (6–32 letters, digits or hyphens).');return c;};
const amountOf=x=>{if(!Number.isSafeInteger(x)||x<1||x>10000)throw fail(400,'Enter 1–10,000 play points.');return x;};
const eligible=(u,isAdmin)=>!!u?.password&&!u.suspended&&!u.archived&&validId(u.id)&&!isAdmin(u);
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(x);
const summary=({id,code,amount,active,at,claims})=>({id,code,amount,active,at,claims});
function service({store,isAdmin=()=>false,local=false}){
 async function grant(t,u,b,amount,key,kind,actor){
  const shared=local||u.accessPolicy===2||!!u.firstGameDeposit||!!u.freeReferralCoins;
  const next=Math.round((balanceOf(b)+amount)*100)/100;
  const adjustments=(u.adjustments||0)+amount;
  if(!Number.isSafeInteger(adjustments)||!Number.isFinite(next)||next>1e12)throw fail(409,'Balance limit reached');
  // Match existing legacy/shared wallet synchronization; never write cashWallets or accessGrant.
  if(shared)t.set(balancePath(u.id),{...b,coins:next});
  t.set('players/'+u.id,{...u,adjustments});
  const row={playerId:u.id,type:kind,amount,at:Date.now(),actor,reference:key};
  t.set('rewardReceipts/'+key,row);t.set('practiceEvents/reward_'+key,row);return row;
 }
 async function create({code,amount},actor){code=codeOf(code);amount=amountOf(amount);return store.tx(async t=>{const p='rewardCoupons/'+code;if(await t.get(p))throw fail(409,'Code already exists. Choose a new code.');const row={id:code,code,amount,active:true,claims:0,at:Date.now(),actor};t.set(p,row);t.set('adminAudit/'+randomUUID(),{actor,action:'play_coupon_created',target:code,amount,at:Date.now()});return summary(row);});}
 async function claim(id,raw){if(!validId(id))throw fail(400,'Invalid account');const code=codeOf(raw),key='coupon_'+code+'_'+id;return store.tx(async t=>{const [u,c,old,b]=await Promise.all([t.get('players/'+id),t.get('rewardCoupons/'+code),t.get('rewardReceipts/'+key),t.get(balancePath(id))]);if(!eligible(u,isAdmin))throw fail(403,'Verified active player account required.');if(old)return {...old,alreadyClaimed:true};if(!c?.active)throw fail(404,'Coupon not available.');const row=await grant(t,u,b,c.amount,key,'coupon_reward','coupon');t.set('rewardCoupons/'+code,{...c,claims:(c.claims||0)+1});return row;});}
 async function disable(raw,actor){const code=codeOf(raw);return store.tx(async t=>{const p='rewardCoupons/'+code,c=await t.get(p);if(!c)throw fail(404,'Coupon not found');t.set(p,{...c,active:false});t.set('adminAudit/'+randomUUID(),{actor,action:'play_coupon_disabled',target:code,at:Date.now()});return {ok:true};});}
 async function directory(){let cursor=null,rows=[];do{const p=await store.page('players',cursor);rows.push(...p.rows.filter(u=>eligible(u,isAdmin)&&u.id===u.docId).map(u=>({id:u.id,name:String(u.name||u.id)})));if(rows.length>1000)throw fail(409,'More than 1,000 eligible accounts. Use a separately reviewed larger campaign.');cursor=p.next;}while(cursor);return rows;}
 async function start(body,actor){if(body.scope==='random')return startRandom(body,actor);const {requestId,scope,ids,expectedCount}=body;const amount=amountOf(body.amount);const reason=typeof body.reason==='string'?body.reason.trim().slice(0,160):'';if(!uuid(requestId)||!reason||!['all','selected'].includes(scope)||body.confirmation!=='GRANT POINTS')throw fail(400,'Confirm the grant and provide a reason.');const p='rewardCampaigns/'+requestId;const selectedKey=scope==='selected'&&Array.isArray(ids)?[...new Set(ids)].sort().join(','):'';const matches=c=>c.actor===actor&&c.amount===amount&&c.reason===reason&&c.scope===scope&&c.count===expectedCount&&c.selectedKey===selectedKey;const existing=await store.get(p);if(existing){if(!matches(existing))throw fail(409,'Request ID already used');return existing;}const all=await directory();const selected=new Set(Array.isArray(ids)?ids:[]);if(scope==='selected'&&(!selected.size||[...selected].some(id=>!validId(id))))throw fail(400,'Select players.');const recipients=all.filter(u=>scope==='all'||selected.has(u.id)).map(u=>u.id);if(!recipients.length||recipients.length!==expectedCount||(scope==='selected'&&recipients.length!==selected.size))throw fail(409,'Eligible player count changed; refresh and confirm again.');return store.tx(async t=>{const old=await t.get(p);if(old){if(!matches(old))throw fail(409,'Request ID already used');return old;}const row={id:requestId,actor,scope,amount,reason,selectedKey,recipients,count:recipients.length,cursor:0,sent:0,skipped:0,at:Date.now(),done:false};t.set(p,row);t.set('adminAudit/'+randomUUID(),{actor,action:'play_bonus_campaign',target:requestId,amount,count:row.count,at:row.at});return row;});}
 async function startRandom(body,actor){
  const {requestId,expectedCount,winnerCount}=body;const min=amountOf(body.min),max=amountOf(body.max);const reason=typeof body.reason==='string'?body.reason.trim().slice(0,160):'';
  if(!uuid(requestId)||!reason||body.confirmation!=='GRANT POINTS'||!Number.isSafeInteger(winnerCount)||winnerCount<1||!Number.isSafeInteger(expectedCount)||winnerCount>expectedCount||min>max)throw fail(400,'Check recipient count, bonus range and confirmation.');
  const p='rewardCampaigns/'+requestId;const matches=c=>c.actor===actor&&c.scope==='random'&&c.min===min&&c.max===max&&c.poolCount===expectedCount&&c.count===winnerCount&&c.reason===reason;
  const existing=await store.get(p);if(existing){if(!matches(existing))throw fail(409,'Request ID already used');return existing;}
  const all=await directory();if(all.length!==expectedCount)throw fail(409,'Eligible player count changed; refresh and confirm again.');
  const pool=all.map(u=>u.id);for(let i=0;i<winnerCount;i++){const j=randomInt(i,pool.length);[pool[i],pool[j]]=[pool[j],pool[i]];}
  const recipients=pool.slice(0,winnerCount),amounts=recipients.map(()=>randomInt(min,max+1));
  return store.tx(async t=>{const old=await t.get(p);if(old){if(!matches(old))throw fail(409,'Request ID already used');return old;}const row={id:requestId,actor,scope:'random',min,max,poolCount:expectedCount,reason,recipients,amounts,count:winnerCount,total:amounts.reduce((a,b)=>a+b,0),cursor:0,sent:0,skipped:0,at:Date.now(),done:false};t.set(p,row);t.set('adminAudit/'+randomUUID(),{actor,action:'random_play_bonus_campaign',target:requestId,min,max,poolCount:expectedCount,count:winnerCount,total:row.total,at:row.at});return row;});
 }
 async function advance(id){if(!uuid(id))throw fail(400,'Invalid campaign');return store.tx(async t=>{const p='rewardCampaigns/'+id,c=await t.get(p);if(!c)throw fail(404,'Campaign not found');if(c.done)return c;const ids=c.recipients.slice(c.cursor,c.cursor+25);const records=await Promise.all(ids.map(async (uid,index)=>{const key='bonus_'+id+'_'+uid;const [u,b,old]=await Promise.all([t.get('players/'+uid),t.get(balancePath(uid)),t.get('rewardReceipts/'+key)]);return {uid,u,b,old,key,amount:c.scope==='random'?c.amounts[c.cursor+index]:c.amount};}));let sent=c.sent,skipped=c.skipped;for(const r of records){if(r.old){sent++;continue;}if(!eligible(r.u,isAdmin)||r.u.id!==r.uid||balanceOf(r.b)+r.amount>1e12||!Number.isSafeInteger((r.u.adjustments||0)+r.amount)){skipped++;continue;}await grant(t,r.u,r.b,r.amount,r.key,'admin_bonus',c.actor);sent++;}const cursor=c.cursor+ids.length;const row={...c,cursor,sent,skipped,done:cursor===c.count};t.set(p,row);return row;});}
 return {create,claim,disable,directory,start,advance};
}
function rewardRoutes({app,store,wrap,auth,adminAuth,rate,isAdmin,isSuperAdmin,cashEnabled,local}){
 const available=(req,res,next)=>{if(cashEnabled)throw fail(403,'Play-point rewards unavailable in cash mode.');next();};const superOnly=(req,res,next)=>{if(!isSuperAdmin(req.player))throw fail(403,'Super Admin access required');next();};const s=service({store,isAdmin,local});const aut=[wrap(auth),wrap(available)],adm=[wrap(adminAuth),wrap(available),wrap(superOnly)];const post=(path,middleware,fn)=>app.post(path,...middleware,rate(15,60000),wrap(fn));const get=(path,middleware,fn)=>app.get(path,...middleware,wrap(fn));const hide=c=>{const {recipients,selectedKey,amounts,...safe}=c;return safe;};
 get('/api/rewards/history',aut,async(req,res)=>res.json(await store.list('rewardReceipts',{field:'playerId',value:req.player.id,sort:'at',limit:100})));
 post('/api/rewards/claim',aut,async(req,res)=>res.json(await s.claim(req.player.id,req.body?.code)));
 get('/api/admin/rewards',adm,async(req,res)=>{const [players,coupons,campaigns]=await Promise.all([s.directory(),store.list('rewardCoupons',{sort:'at',limit:100}),store.list('rewardCampaigns',{sort:'at',limit:50})]);res.json({players,coupons:coupons.map(summary),campaigns:campaigns.map(hide)});});
 post('/api/admin/rewards/coupon',adm,async(req,res)=>res.json(await s.create(req.body||{},req.player.id)));
 post('/api/admin/rewards/disable',adm,async(req,res)=>res.json(await s.disable(req.body?.code,req.player.id)));
 post('/api/admin/rewards/campaign',adm,async(req,res)=>res.json(hide(await s.start(req.body||{},req.player.id))));
 post('/api/admin/rewards/advance',adm,async(req,res)=>res.json(hide(await s.advance(req.body?.id))));
}
module.exports={service,rewardRoutes};
