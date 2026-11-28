'use strict';
// Play-only balance. Withdrawals never debit this store.
const START_COINS=0;
const unlocked=u=>u?.freeGameUnlocked===true;
const balancePath=id=>`matkaSimulation/${id}`; // Preserve existing local Matka balances and refunds.
const balanceOf=v=>v?.coins??START_COINS;
const fail=(status,message)=>Object.assign(Error(message),{status});
function gameWalletRoutes({app,store,wrap,auth,rate,enabled}){

 const aut=wrap(auth);
 app.get('/api/game-wallet',aut,wrap(async(req,res)=>res.json({coins:balanceOf(await store.get(balancePath(req.player.id)))})));
 app.post('/api/game-wallet/change',aut,rate(240,60000),wrap(async(req,res)=>{
  const {delta,requestId,game='unknown'}=req.body||{};if(!['ludo','aviator','snake','unknown'].includes(game))throw fail(400,'Invalid game label');const id=req.player.id;
  if(!Number.isFinite(delta)||Math.abs(delta)>1000000||Math.abs(delta*100-Math.round(delta*100))>0.000001||typeof requestId!=='string'||! /^[a-f0-9-]{36}$/i.test(requestId))throw fail(400,'Invalid local coin adjustment');
  const coins=await store.tx(async t=>{
   const u=await t.get(`players/${id}`);if(!(unlocked(u)||(!enabled&&u.activated&&u.accessPolicy!==2))||u.suspended||u.archived)throw fail(403,'Complete activation to unlock games');
   const account=await t.get(balancePath(id)),op=`localGameOps/${id}_${requestId}`,old=await t.get(op);
   if(old){if(old.delta!==delta||(old.game||'unknown')!==game)throw fail(409,'Request ID already used');return balanceOf(account);}
   const next=Math.round((balanceOf(account)+delta)*100)/100;
   if(next<0||next>1e12)throw fail(409,'Insufficient playable balance or balance limit reached');
   t.set(balancePath(id),{coins:next});t.set(op,{playerId:id,game,delta,at:Date.now()});return next;
  });res.json({coins});
 }));
}
module.exports={gameWalletRoutes,balancePath,balanceOf,START_COINS,unlocked};
