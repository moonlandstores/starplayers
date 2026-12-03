const test=require('node:test');
const assert=require('node:assert/strict');
const {mkdtemp,rm}=require('node:fs/promises');
const {localStore}=require('../local-store');
const {adminRoutes}=require('../practice-admin');
const {cashDepositRoutes,hasAccess,accessRoutes}=require('../access-pass');
const {ownerPrincipal}=require('../owner-auth');
for(const cashEnabled of [false,true]) test('UTR approval unlocks and credits exactly once; cash='+cashEnabled,async t=>{
  const dir=await mkdtemp('/tmp/sp-utr-');t.after(()=>rm(dir,{recursive:true,force:true}));
  const store=await localStore(dir+'/db.json'), routes={};
  const app={post:(k,...h)=>routes['POST '+k]=h,get:(k,...h)=>routes['GET '+k]=h};
  const next=(_,__,n)=>n();
  const ctx={app,store,wrap:f=>f,auth:next,rate:()=>next,cashEnabled};
  adminRoutes(ctx);accessRoutes(ctx);if(cashEnabled)cashDepositRoutes(ctx);
  async function call(path,player,body){
    let result;const req={player,body};const handlers=routes[(body?'POST ':'GET ')+path];
    const run=i=>handlers[i]?.(req,{json:v=>result=v,set(){}},()=>run(i+1));
    await run(0);return result;
  }
  const collection=cashEnabled?'cashDeposits':'testDeposits',owner=ownerPrincipal();
  for(const [i,amount] of [200,450,110000].entries()){
    const id=String(1000001+i),player={id,password:'fixture',accessPolicy:2};
    await store.set('players/'+id,player);
    const make=(n,utr)=>call(cashEnabled?'/api/cash/deposits':'/api/practice/deposits',player,{amount:n,utr,reference:utr,method:'phonepe-test'});
    const decide=(id,decision)=>call(cashEnabled?'/api/admin/cash-deposit':'/api/admin/deposit',owner,{id,decision,reason:'Verification'});
    await assert.rejects(call('/api/access/verify',player,{}),{status:410});
    const utr=String(100000000000+i);
    await assert.rejects(make(199,utr),{status:400});
    const rejected=await make(amount,String(900000000000+i));await decide(rejected.id,'rejected');
    const d=await make(amount,utr);assert.equal(d.state,'pending');
    assert.ok((await call('/api/admin/dashboard',owner)).deposits.some(row=>row.id===d.id));
    assert.equal(hasAccess(await store.get('players/'+id),false),false);
    await decide(d.id,'approved');await decide(d.id,'approved');
    assert.equal(hasAccess(await store.get('players/'+id),false),true);
    const balance=cashEnabled?(await store.get('cashWallets/'+id)).cashPaise/100:(await store.get('matkaSimulation/'+id)).coins;
    assert.equal(balance,amount);assert.equal((await store.get(collection+'/'+d.id)).state,'approved');
  }
});
