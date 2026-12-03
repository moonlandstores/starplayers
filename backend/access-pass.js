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
// Submitted UTRs are pending until a staff member verifies the bank receipt.
const {cashWalletPath} = require('./game-wallet');
function cashAmount(account, key, delta) {
  const old = account?.[key] ?? 0;
  const value = old + delta;
  if (!Number.isSafeInteger(old) || old < 0 || !Number.isSafeInteger(value) || value < 0)
    throw fail(409, 'Insufficient funds or invalid wallet balance');
  return value;
}
function cashDepositRoutes({app, store, wrap, auth, rate}) {
  app.get('/api/cash/deposits',wrap(auth),wrap(async(req,res)=>{
    const [requests,payment]=await Promise.all([store.list('cashDeposits',{field:'playerId',value:req.player.id,sort:'at',limit:100}),store.get('settings/testPayment')]);
    res.set('Cache-Control','no-store');
    res.json({requests,payment:payment?{holder:payment.holder,alias:payment.alias,enabled:payment.enabled,scannerImage:payment.scannerImage||''}:null});
  }));
  app.post('/api/cash/deposits', wrap(auth), rate(20,60000), wrap(async (req,res) => {
    const {amount, utr} = req.body || {};
    if (!Number.isSafeInteger(amount) || amount < 200 || amount > 100000 ||
        typeof utr !== 'string' || !/^\d{12}$/.test(utr)) throw fail(400,'Enter amount and 12-digit UTR');
    const id = 'UPI-' + utr;
    const path = 'cashDeposits/' + id;
    const playerId = req.player.id;
    const row = await store.tx(async t => {
      const old = await t.get(path);
      if (old) {
        if (old.playerId !== playerId || old.amount !== amount) throw fail(409,'UTR already submitted');
        return old;
      }
      const payment = await t.get('settings/testPayment');
      if (payment?.enabled === false) throw fail(409,'Deposits paused');
      if(req.body.payee && req.body.payee!==payment?.alias)throw fail(409,'Payment destination changed. Contact admin with your reference.');
      const row = {id, playerId, amount, utr,holder:payment?.holder||'',alias:payment?.alias||'', state:'pending', at:Date.now()};
      t.set(path,row);
      return row;
    });
    res.json(row);
  }));
}
async function reviewDeposit(t, id, actor, decision, reason) {
  const path = 'cashDeposits/' + id;
  const d = await t.get(path);
  if (!d) throw fail(404,'Deposit not found');
  if (actor === d.playerId) throw fail(403,'Another admin must review');
  if (d.state === decision) return d;
  if (d.state !== 'pending') throw fail(409,'Decision already recorded');
  const row = {...d,state:decision,reviewedAt:Date.now(),reviewedBy:actor,reason};
  if (decision === 'approved') {
    const uid = d.playerId, wp = cashWalletPath(uid);
    const [u,wallet,settings] = await Promise.all([t.get('players/'+uid),t.get(wp),t.get('settings/practice')]);
    if (!u?.password || u.suspended || u.archived) throw fail(409,'Player unavailable');
    const refId = !u.firstCashDeposit && settings?.referrals !== false && u.referrerId !== uid && u.referrerId;
    const ref = refId && await t.get('players/'+refId);
    const bonus = ref?.password && !ref.archived && !ref.suspended ? 15000 : 0;
    const refWallet = bonus ? await t.get(cashWalletPath(refId)) : null;
    const amountPaise = d.amount * 100;
    const cashPaise = cashAmount(wallet,'cashPaise',amountPaise);
    t.set(wp,{...wallet,cashPaise,bonusPaise:cashAmount(wallet,'bonusPaise',bonus)});
    t.set(wp+'/ledger/deposit:'+id,{kind:'deposit',deltaPaise:amountPaise,balanceAfterPaise:cashPaise,at:row.reviewedAt});
    if (bonus) {
      const rp = cashWalletPath(refId);
      t.set(rp,{...refWallet,cashPaise:cashAmount(refWallet,'cashPaise',0),bonusPaise:cashAmount(refWallet,'bonusPaise',bonus)});
      for (const p of [wp,rp]) t.set(p+'/ledger/bonus:'+id,{kind:'referral',bonusDeltaPaise:bonus,at:row.reviewedAt});
    }
    t.set('players/'+uid,{...u,firstCashDeposit:u.firstCashDeposit || id, accessGrant:'deposit', activated:true,freeGameUnlocked:true});
    row.bonusPaise = bonus;
  }
  t.set(path,row);
  return row;
}
Object.assign(module.exports,{cashDepositRoutes,reviewDeposit,cashAmount});
