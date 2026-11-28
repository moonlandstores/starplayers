'use strict';
const crypto = require('node:crypto');
const {balancePath,balanceOf}=require('./game-wallet');
const fail = (status, message) => Object.assign(Error(message), {status});

function hasAccess(user, local) {
  if (user?.accessPolicy === 2) return Boolean(user.accessGrant);
  return Boolean(user?.accessGrant || (local ? user?.freeGameUnlocked : user?.activated));
}

function accessRoutes({app,store,auth,wrap,rate,local}) {
  const route = (name,fn) => app.post('/api/access/' + name,wrap(auth),rate(30,60000),wrap(async(req,res)=>{
    const path = 'players/' + req.player.id;
    const user = await store.get(path);
    if (!user?.password || user.archived || user.suspended) throw fail(403,'Account unavailable.');
    return res.json(await fn(user,path,req.body || {}));
  }));
  route('order',async(user,path,body)=>{
    const rupees = body.amount ?? 200;
    if (!Number.isSafeInteger(rupees) || rupees<200 || rupees>100000)
      throw fail(400,'Choose a whole-rupee amount between ₹200 and ₹1,00,000.');
    const amount = rupees * 100;
    const currentOrder = u => ({orderId:u.accessOrder,amount:u.orderAmount || 20000});
    let checkout;
    if (user.accessOrder && !user.accessPaidAt) checkout=currentOrder(user);
    else {
      const orderId='order_' + crypto.randomBytes(10).toString('hex');
      checkout=await store.tx(async t=>{
        const u=await t.get(path);
        if (!u || u.archived || u.suspended) throw fail(403,'Account unavailable.');
        if (u.accessOrder && !u.accessPaidAt) return currentOrder(u);
        t.set(path,{...u,accessOrder:orderId,orderAmount:amount,accessPaidAt:null});
        return {orderId,amount};
      });
    }
    if (checkout.amount!==amount) throw fail(409,'Complete your pending ₹'+checkout.amount/100+' deposit first.');
    return {...checkout,currency:'INR'};
  });
  route('verify',async(user,path,body)=>{
    const id=body.orderId || user.accessOrder;
    if (!id || !/^order_[a-zA-Z0-9]+$/.test(id)) throw fail(409,'Start a deposit first.');
    const receiptPath='gameDeposits/'+id;
    const prior=await store.get(receiptPath);
    if (prior?.playerId===user.id) return {unlocked:true,duplicate:true};
    if(id!==user.accessOrder) throw fail(409,'This order does not belong to this checkout.');
    const amount=user.orderAmount || 20000;
    return store.tx(async t=>{
      const [u,previous,balance,settings]=await Promise.all([
        t.get(path),t.get(receiptPath),t.get(balancePath(user.id)),t.get('settings/practice')]);
      if(previous?.playerId===user.id) return {unlocked:true,duplicate:true};
      if(previous || u.accessOrder!==id || u.suspended || u.archived) throw fail(409,'Account changed.');
      const first=!u.firstGameDeposit && !u.freeWelcomeAt;
      const refId=first && settings?.referrals!==false && u.referrerId!==u.id && u.referrerId;
      const ref=refId && await t.get('players/'+refId);
      const bonus=ref?.password && !ref.archived && !ref.suspended ? 150 : 0;
      const refWallet=bonus && await t.get(balancePath(refId));
      const at=Date.now(),coins=amount/100;
      t.set(receiptPath,{playerId:u.id,orderId:id,amountPaise:amount,depositCoins:coins,
        referralPlayOnlyCoins:bonus,referrerId:bonus?refId:null,at});
      t.set(balancePath(u.id),{...balance,coins:balanceOf(balance)+coins+bonus});
      t.set(path,{...u,accessGrant:'deposit',accessPaidAt:at,firstGameDeposit:u.firstGameDeposit||id,
        freeGameUnlocked:true,freeInviteBonus:(u.freeInviteBonus||0)+bonus});
      if(bonus){
        t.set(balancePath(refId),{...refWallet,coins:balanceOf(refWallet)+bonus});
        t.set('players/'+refId,{...ref,freeReferralsEarned:(ref.freeReferralsEarned||0)+1,
          freeReferralCoins:(ref.freeReferralCoins||0)+bonus});
      }
      return {unlocked:true,depositCoins:coins,bonus};
    });
  });
}
module.exports = {hasAccess,accessRoutes};