'use strict';
const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs/promises');const os=require('node:os');const path=require('node:path');const {randomUUID}=require('node:crypto');const {localStore}=require('../local-store');const {gameWalletRoutes}=require('../game-wallet');const {adminRoutes}=require('../practice-admin');
test('new accounts have no free claim and remain locked with or without a referral',async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'sp-welcome-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));const store=await localStore(path.join(dir,'db.json'));const routes={};const app={get:(p,...f)=>routes[p]=f,post:(p,...f)=>routes[p]=f};const next=(_,__,n)=>n();const opts={app,store,wrap:f=>f,auth:next,rate:()=>next};gameWalletRoutes({...opts,enabled:true});adminRoutes({...opts,localReset:true});
 for(const [id,extra] of [['1234567',{}],['2345678',{referrerId:'1234567'}],['3456789',{referrerId:'1234567',activated:true,topups:200}],['4567890',{referrerId:'4567890'}]])await store.set('players/'+id,{id,password:'verified',...extra});
 async function call(p,id,body={}){const req={body,player:await store.get('players/'+id)};let out;const f=routes[p];async function run(i){if(i<f.length)await f[i](req,{json:v=>out=v},()=>run(i+1));}await run(0);return out;}
 assert.equal(routes['/api/game-wallet/claim'],undefined);
 for(const id of ['1234567','2345678','3456789','4567890']){
   assert.equal((await call('/api/game-wallet',id)).coins,0);
   assert.equal((await call('/api/practice/status',id)).gameUnlocked,false);
   await assert.rejects(call('/api/game-wallet/change',id,{delta:100,requestId:randomUUID()}),{status:403});
 }
});
