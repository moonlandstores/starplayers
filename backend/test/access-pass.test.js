const {test}=require('node:test');
const assert=require('node:assert/strict');
const {accessRoutes,hasAccess}=require('../access-pass');
test('paid access uses the authenticated player and a fully paid matching INR order; retries credit a deposit only once',async()=>{
  const user={id:'1234567',password:'hash',accessPolicy:2,activated:true};
  assert.equal(hasAccess(user,false),false);
  const rows=new Map([['players/1234567',user]]);
  const store={get:p=>rows.get(p),set:(p,v)=>rows.set(p,v),tx:fn=>fn(store)};
  const routes={};
  const app={post:(path,...handlers)=>{routes[path]=handlers.at(-1);}};
  const order={id:'order_abc',notes:{player_id:user.id},currency:'INR',amount:20000,amount_paid:20000,amount_due:0,status:'paid'};
  let response={...order};
  accessRoutes({app,store,auth:()=>{},wrap:f=>f,rate:()=>()=>{},local:false,provider:async path=>path?response:order});
  const call=name=>routes['/api/access/'+name]({player:user,body:{paid:true}},{json:v=>v});
  await assert.rejects(call('verify'),{status:409});
  assert.equal((await call('order')).orderId,order.id);
  assert.equal((await call('order')).orderId,order.id);
  for(const mismatch of [{status:'created'},{amount_paid:100},{currency:'USD'},{notes:{player_id:'other'}},{id:'order_other'}]){
    response={...order,...mismatch};
    await assert.rejects(call('verify'),{status:409});
    assert.equal(hasAccess(await store.get('players/1234567'),false),false);
  }
  response=order;await call('verify');await call('verify');
  assert.equal(hasAccess(await store.get('players/1234567'),false),true);
  assert.equal(rows.get('matkaSimulation/1234567').coins,200);
  assert.equal(rows.get('gameDeposits/order_abc').referralPlayOnlyCoins,0);
});
test('referred first deposit credits both bonuses once; later deposits add only their own value',async t=>{
  const {localStore}=require('../local-store');
  const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'deposit-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  const store=await localStore(path.join(dir,'store.json'));
  const user={id:'1234567',password:'hash',accessPolicy:2,referrerId:'7654321'};
  const ref={id:'7654321',password:'hash',accessPolicy:2};
  for(const u of [user,ref])await store.set('players/'+u.id,u);
  const routes={},orders=new Map();
  const app={post:(p,...handlers)=>routes[p]=handlers.at(-1)};
  const provider=async(path,body)=>{
    if(path)return orders.get(path.slice(1));
    const id='order_'+(orders.size+1);
    orders.set(id,{...body,id,amount_paid:body.amount,amount_due:0,status:'paid'});
    return {id};
  };
  accessRoutes({app,store,auth:()=>{},wrap:f=>f,rate:()=>()=>{},local:false,provider});
  const call=(name,body={})=>routes['/api/access/'+name]({player:user,body},{json:v=>v});
  await assert.rejects(call('order',{amount:199}),{status:400});
  const first=await call('order',{amount:250});
  await Promise.all([call('verify'),call('verify')]);
  assert.equal((await store.get('matkaSimulation/1234567')).coins,400);
  assert.equal((await store.get('matkaSimulation/7654321')).coins,150);
  assert.equal(hasAccess(await store.get('players/7654321'),false),false);
  await call('order',{amount:500});
  await call('verify',{orderId:first.orderId});
  await call('verify');
  assert.equal((await store.get('matkaSimulation/1234567')).coins,900);
  assert.equal((await store.get('matkaSimulation/7654321')).coins,150);
  assert.equal((await store.list('gameDeposits')).length,2);
});
