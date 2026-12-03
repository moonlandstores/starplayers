const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const {randomUUID} = require('node:crypto');
const {localStore} = require('../local-store');
const {adminRoutes} = require('../practice-admin');
const {cashWalletPath} = require('../game-wallet');

test('claim, send and reject settle only once, with private account details', async t => {
  const dir = await fs.mkdtemp('/tmp/withdraw-review-');
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  const store = await localStore(dir+'/db.json');
  const routes = {};
  const next = (_,__,n)=>n();
  const app = {get:(p,...f)=>routes['GET '+p]=f, post:(p,...f)=>routes['POST '+p]=f};
  adminRoutes({app,store,wrap:f=>f,auth:next,rate:()=>next,cashEnabled:true});
  const customer={id:'1234567',password:'test'};
  const admin={id:'1234568',password:'test',staffRole:'admin'};
  const other={...admin,id:'1234569'};
  async function call(path,actor,body,params={}) {
    const handlers=routes[(body?'POST ':'GET ')+path];
    const req={player:actor,body,params};
    let result;
    const res={json:v=>{result=v},set:()=>{}};
    async function run(i){if(handlers[i])await handlers[i](req,res,()=>run(i+1));}
    await run(0); return result;
  }
  const wp=cashWalletPath(customer.id);
  await store.set(wp,{cashPaise:60000,heldPaise:0,bonusPaise:12000});
  const bank={accountHolder:'Test Holder',ifsc:'TEST0000123',accountNumber:'01234567890',amount:300};
  const path='/api/cash/withdrawals', adminPath='/api/admin/cash-withdrawal';
  for(const decision of ['rejected','approved']){
    const id=randomUUID();
    const request={...bank,requestId:id};
    await call(path,customer,request); await call(path,customer,request);
    assert.equal((await store.get(wp)).heldPaise,30000);
    assert.equal((await call(path,customer))[0].accountNumber,undefined);
    assert.deepEqual(await call(path,other),[]);
    await assert.rejects(call(adminPath,customer,{id,decision:'processing'}),{status:403});
    await call(adminPath,admin,{id,decision:'processing'});
    const detail='/api/admin/cash-withdrawal-bank/:id';
    await assert.rejects(call(detail,other,undefined,{id}),{status:403});
    assert.equal((await call(detail,admin,undefined,{id})).accountNumber,bank.accountNumber);
    await assert.rejects(call(adminPath,other,{id,decision:'processing'}),{status:409});
    await assert.rejects(call(adminPath,admin,{id,decision}),{status:400});
    const review={id,decision,reason:'Account mismatch',reference:'TESTREF123'};
    await call(adminPath,admin,review); await call(adminPath,admin,review);
    assert.equal((await store.get(wp)).heldPaise,0);
    assert.equal((await store.get(wp)).cashPaise,decision==='approved'?30000:60000);
    assert.equal((await store.get(wp)).bonusPaise,12000);
  }
});
