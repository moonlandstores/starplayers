'use strict';
const {test}=require('node:test');const assert=require('node:assert/strict');
const {notificationCounts,scanCount}=require('../admin-notifications');
const {supportService}=require('../support');
const {localStore}=require('../local-store');const fs=require('node:fs/promises');const os=require('node:os');const path=require('node:path');
async function fixture(t){const dir=await fs.mkdtemp(path.join(os.tmpdir(),'sp-notify-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));return localStore(path.join(dir,'db.json'));}
test('pending reference, withdrawal review, unverified attempts and unread chats update from stored state',async t=>{
 const s=await fixture(t);const counts=async()=> (await notificationCounts(s)).pending;
 assert.deepEqual(await counts(),{deposits:0,withdrawals:0,'deposit attempts':0,support:0});
 await s.set('testDeposits/d',{state:'pending'});await s.set('testWithdrawals/w',{state:'pending'});await s.set('depositAttempts/a',{state:'awaiting_utr',mode:'practice'});
 await s.set('depositAttempts/b',{state:'awaiting_utr',mode:'cash'});
 const svc=supportService(s,()=>1000);await svc.send('1234567','user',{text:'Hello',requestId:'unique-message-0001'},{id:'1234567',name:'Example'});
 assert.deepEqual(await counts(),{deposits:1,withdrawals:1,'deposit attempts':1,support:1});
 await s.set('testDeposits/d',{state:'approved'});await s.set('testWithdrawals/w',{state:'processing'});await s.set('depositAttempts/a',{state:'submitted',mode:'practice'});await svc.seen('1234567','admin',2);
 assert.deepEqual(await counts(),{deposits:0,withdrawals:1,'deposit attempts':0,support:0});
 await s.set('testWithdrawals/w',{state:'approved'});assert.equal((await counts()).withdrawals,0);
});
test('cash mode reads its own queues and not practice requests',async t=>{const s=await fixture(t);await s.set('testDeposits/a',{state:'pending'});await s.set('cashDeposits/b',{state:'pending'});await s.set('cashWithdrawals/c',{state:'processing'});await s.set('depositAttempts/d',{state:'awaiting_utr',mode:'cash'});assert.deepEqual((await notificationCounts(s,true)).pending,{deposits:1,withdrawals:1,'deposit attempts':1,support:0});});
test('bounded scans report incomplete counts and failures do not masquerade as zero',async()=>{const s={page:async()=>({rows:[{latestUser:2,adminRead:1}],next:'more'}),count:async()=>0};assert.deepEqual(await scanCount(s,'supportThreads',r=>r.latestUser>r.adminRead),{count:10,partial:true});const result=await notificationCounts({...s,page:async()=>{throw Error('offline');}});assert.equal(result.pending.support,null);assert.equal(result.pending['deposit attempts'],null);assert.equal(result.pending.deposits,0);});
test('dashboard exposes live counters only to authorized admin',async t=>{
 const s=await fixture(t);const {adminRoutes}=require('../practice-admin');const routes={};const next=(_q,_r,n)=>n();const app={get:(p,...f)=>routes['GET '+p]=f,post:(p,...f)=>routes['POST '+p]=f};
 adminRoutes({app,store:s,wrap:f=>f,auth:next,rate:()=>next});
 await s.set('testDeposits/d',{state:'pending'});await s.set('supportThreads/a',{latestUser:2,adminRead:1});
 async function get(player){let value;const req={player};const res={json:d=>{value=d;}};const f=routes['GET /api/admin/dashboard'];const run=i=>i<f.length?f[i](req,res,()=>run(i+1)):undefined;await run(0);return value;}
 await assert.rejects(get({id:'1234567',password:'verified'}),{status:403});const data=await get({id:'2345678',password:'verified',staffRole:'admin'});assert.equal(data.pending.deposits,1);assert.equal(data.pending.support,1);
 await s.set('supportThreads/a',{latestUser:2,adminRead:2});assert.equal((await get({id:'2345678',password:'verified',staffRole:'admin'})).pending.support,0);
});
