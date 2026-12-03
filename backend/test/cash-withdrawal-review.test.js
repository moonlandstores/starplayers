const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const {randomUUID} = require('node:crypto');
const {localStore} = require('../local-store');
const {adminRoutes} = require('../practice-admin');
const {cashWalletPath} = require('../game-wallet');

for(const cashEnabled of [false,true]) test('submit-debit withdrawal, cash mode '+cashEnabled, async t => {
  const dir = await fs.mkdtemp('/tmp/withdraw-review-');
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  const store = await localStore(dir+'/db.json');
  const routes = {};
  const next = (_,__,n)=>n();
  const app = {get:(p,...f)=>routes['GET '+p]=f, post:(p,...f)=>routes['POST '+p]=f};
  adminRoutes({app,store,wrap:f=>f,auth:next,rate:()=>next,cashEnabled});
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
  const wp=cashEnabled?cashWalletPath(customer.id):'matkaSimulation/'+customer.id;
  await store.set(wp,{cashPaise:100000,heldPaise:0,bonusPaise:12000,coins:1000});
  const bank={accountHolder:'Test Holder',ifsc:'TEST0000123',accountNumber:'01234567890',confirmAccountNumber:'01234567890',amount:400};
  const path='/api/cash/withdrawals', adminPath='/api/admin/cash-withdrawal';
  for(const decision of ['rejected','approved']){
    const id=randomUUID();
    const request={...bank,requestId:id};
    await call(path,customer,request); await call(path,customer,request);
    assert.equal((await store.get(wp)).heldPaise,cashEnabled?40000:0);
    assert.equal(cashEnabled?(await store.get(wp)).cashPaise/100:(await store.get(wp)).coins,600);
    assert.equal((await call(path,customer))[0].accountNumber,undefined);
    assert.deepEqual(await call(path,other),[]);
    await assert.rejects(call(adminPath,customer,{id,decision:'processing'}),{status:403});
    await call(adminPath,admin,{id,decision:'processing'});
    const detail='/api/admin/cash-withdrawal-bank/:id';
    await assert.rejects(call(detail,other,undefined,{id}),{status:403});
    assert.equal((await call(detail,admin,undefined,{id})).accountNumber,bank.accountNumber);
    await assert.rejects(call(adminPath,other,{id,decision:'processing'}),{status:409});
    if(decision==='rejected')await assert.rejects(call(adminPath,admin,{id,decision}),{status:400});
    const review={id,decision,reason:'Account mismatch',reference:'TESTREF123'};
    await call(adminPath,admin,review); await call(adminPath,admin,review);
    assert.equal((await store.get(wp)).heldPaise,0);
    assert.equal(cashEnabled?(await store.get(wp)).cashPaise/100:(await store.get(wp)).coins,decision==='approved'?600:1000);
    assert.equal((await store.get(wp)).bonusPaise,12000);
  }
  const id=randomUUID();
  await assert.rejects(call(path,customer,{...bank,requestId:id,confirmAccountNumber:'123456789'}),{status:400});
  await assert.rejects(call(path,customer,{...bank,requestId:id,amount:700}),{status:409});
  const ids=[randomUUID(),randomUUID()];
  const results=await Promise.allSettled(ids.map(requestId=>call(path,customer,{...bank,requestId})));
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(cashEnabled?(await store.get(wp)).cashPaise/100:(await store.get(wp)).coins,200);
  // Exercise the index-free history path with several result pages.
  const collection=cashEnabled?'cashWithdrawals':'testWithdrawals';
  await store.tx(async tx=>{
    for(let i=0;i<300;i++){
      const id=randomUUID();
      tx.set(collection+'/'+id,{id,playerId:customer.id,amount:1,at:100+i,state:'pending'});
    }
  });
  const expected=await call(path,customer);
  store.list=async()=>{throw Object.assign(Error('Query requires an index'),{code:9});};
  const recovered=await call(path,customer);
  assert.equal(recovered.length,100);
  assert.deepEqual(recovered.map(r=>r.at),expected.map(r=>r.at));
  assert.deepEqual(await call(path,other),[]);

});
