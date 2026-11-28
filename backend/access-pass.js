'use strict';
const crypto = require('node:crypto');
const {balancePath,balanceOf}=require('./game-wallet');
const fail = (status, message) => Object.assign(Error(message), {status});

function hasAccess(user, local) {
  if (user?.accessPolicy === 2) return Boolean(user.accessGrant);
  return Boolean(user?.accessGrant || (local ? user?.freeGameUnlocked : user?.activated));
}

async function gateway(path, body) {
  const key = process.env.RAZORPAY_KEY_ID;
  const secret = process.env.RAZORPAY_KEY_SECRET;
  if (!key || !secret || (process.env.NODE_ENV === 'production' && !key.startsWith('rzp_live_'))) throw fail(503, 'Payment setup is pending. Please try later.');
  const res = await fetch('https://api.razorpay.com/v1/orders' + path, {
    method: body ? 'POST' : 'GET',
    headers: {Authorization:'Basic ' + Buffer.from(key + ':' + secret).toString('base64'), 'Content-Type':'application/json'},
    body: body && JSON.stringify(body), signal:AbortSignal.timeout(12000)
  });
  if (!res.ok) throw fail(503, 'Could not reach payment service. Please retry.');
  return res.json();
}

function accessRoutes({app,store,auth,wrap,rate,local,provider=gateway}) {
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
      const order=await provider('',{amount,currency:'INR',receipt:crypto.randomUUID(),notes:{player_id:user.id}});
      if (!/^order_[a-zA-Z0-9]+$/.test(order.id)) throw fail(503,'Invalid payment order.');
      checkout=await store.tx(async t=>{
        const u=await t.get(path);
        if (!u || u.archived || u.suspended) throw fail(403,'Account unavailable.');
        if (u.accessOrder && !u.accessPaidAt) return currentOrder(u);
        t.set(path,{...u,accessOrder:order.id,orderAmount:amount,accessPaidAt:null});
        return {orderId:order.id,amount};
      });
    }
    if (checkout.amount!==amount) throw fail(409,'Complete your pending ₹'+checkout.amount/100+' deposit first.');
    return {...checkout,key:process.env.RAZORPAY_KEY_ID,currency:'INR'};
  });
  route('verify',async(user,path,body)=>{
    const id=body.orderId || user.accessOrder;
    if (!id || !/^order_[a-zA-Z0-9]+$/.test(id)) throw fail(409,'Start a deposit first.');
    const receiptPath='gameDeposits/'+id;
    const prior=await store.get(receiptPath);
    if (prior?.playerId===user.id) return {unlocked:true,duplicate:true};
    if(id!==user.accessOrder) throw fail(409,'This order does not belong to this checkout.');
    const order=await provider('/'+id);
    const amount=user.orderAmount || 20000;
    if(order.id!==id || order.notes?.player_id!==user.id || order.currency!=='INR' ||
       order.amount!==amount || order.amount_paid!==amount || order.amount_due!==0 || order.status!=='paid')
      throw fail(409,'Deposit is awaiting payment confirmation.');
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
