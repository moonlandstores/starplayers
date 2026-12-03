const test=require('node:test');
const assert=require('node:assert/strict');
const {mkdtemp,rm}=require('node:fs/promises');
const {localStore}=require('../local-store');
const {adminRoutes}=require('../practice-admin');
const {ownerPrincipal}=require('../owner-auth');
const {debitGameEntry,settleGameEntry}=require('../game-wallet');
const {reviewDeposit}=require('../access-pass');

async function setup(t){
  const dir=await mkdtemp('/tmp/sp-desk-');
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const store=await localStore(dir+'/db.json'), routes={};
  const next=(_,__,n)=>n();
  adminRoutes({store,app:{get:(p,...f)=>routes['GET '+p]=f,post:(p,...f)=>routes['POST '+p]=f},auth:next,wrap:f=>f,rate:()=>next,cashEnabled:true,verifyOwnerPassword:p=>p==='fixture'});
  async function call(method,path,player,params={},body={},query={}){
    const middleware=routes[method+' '+path],req={player,params,body,query};let result;
    const res={json:r=>{result=r;},set(){}};
    async function run(i){if(middleware[i])await middleware[i](req,res,()=>run(i+1));}
    await run(0);return result;
  }
  return {store,call,owner:ownerPrincipal(),admin:{id:'1000001',password:'fixture',staffRole:'admin'}};
}
test('all customers cross the old cap, credentials remain private and reset needs owner + exact phrase',async t=>{
  const {store,call,admin,owner}=await setup(t);
  await store.tx(async tx=>{for(let n=0;n<205;n++){const id=String(1000200+n);tx.set('players/'+id,{id,password:'secret',createdAt:n});}tx.set('cashWallets/1000200/ledger/example',{amount:7});});
  const url='/api/admin/directory/:kind';let cursor,all=[];
  do{const page=await call('GET',url,admin,{kind:'players'},{},{cursor});all.push(...page.rows);cursor=page.next;}while(cursor);
  assert.equal(new Set(all.map(u=>u.id)).size,205);assert.ok(all.every(u=>!('password' in u)));
  const wipe=(actor,confirmation,password)=>call('POST','/api/admin/factory-reset',actor,{},{confirmation,password});
  await assert.rejects(wipe(admin,'sudo delet','fixture'),{status:403});
  await assert.rejects(wipe(owner,'sudo delete','fixture'),{status:400});
  await assert.rejects(wipe(owner,'sudo delet','wrong'),{status:403});
  await wipe(owner,'sudo delet','fixture');assert.equal(await store.get('cashWallets/1000200/ledger/example'),undefined);assert.equal((await store.list('players')).length,0);
  await assert.rejects(store.set('players/x',{}),{status:503});
});
test('fee is applied once to profit, refunds and open bets are separate in player report',async t=>{
  const {store,call,admin,owner}=await setup(t), uid='1234567', path='cashWallets/'+uid;
  await store.set(path,{cashPaise:100000});
  const fee='/api/admin/flight-fee/:game';
  await call('POST',fee,owner,{game:'patang'},{previous:0,percent:15});
  await assert.rejects(call('POST',fee,owner,{game:'patang'},{previous:0,percent:25}),{status:409});
  for(const [betId,kind] of [['one','payout'],['two','refund'],['three','active']]){
    const e={game:'patang',playerId:uid,roundId:'10',betId,stakePaise:10000,feePercent:15};
    await store.tx(tx=>debitGameEntry(tx,e));
    if(kind==='active')continue;
    const settle=()=>store.tx(tx=>settleGameEntry(tx,{...e,kind,multiplierHundredths:200}));
    const receipt=await settle();assert.deepEqual(await settle(),receipt);
    assert.equal(receipt.deltaPaise,kind==='payout'?18500:10000);
  }
  const rows=await call('GET','/api/admin/customer-games/:id',admin,{id:uid});
  assert.equal(rows[0].net,85);assert.equal(rows[0].pending,100);
});
test('rejected UTR retains original destination and leaves balance unchanged',async t=>{
  const {store}=await setup(t), id='UPI-123456789012';
  await store.set('cashDeposits/'+id,{id,playerId:'1234567',state:'pending',amount:500,alias:'previous@test',holder:'First merchant'});
  await store.set('settings/testPayment',{alias:'next@test'});
  const r=await store.tx(tx=>reviewDeposit(tx,id,'1000001','rejected','Reference not found'));
  assert.equal(r.alias,'previous@test');assert.equal(r.reason,'Reference not found');
  assert.equal(await store.get('cashWallets/1234567'),undefined);
});
test('Firestore reset traverses app collections and fences previous instances',async()=>{
  const {adminStorage}=require('../admin-storage');
  let state;
  const control={parent:{id:'_starplayersControl'},get:async()=>({data:()=>state})};
  const removed=[];
  const db={doc:()=>control,listCollections:async()=>['players','cashWallets','_starplayersControl'].map(id=>({id})),
    recursiveDelete:async ref=>{removed.push(ref.id);},
    runTransaction:async fn=>fn({get:control.get,set:(_,v)=>{state=v;}})};
  const old=adminStorage(db);
  await old.factoryReset();
  assert.deepEqual(removed,['players','cashWallets']);
  await assert.rejects(old.guard({get:control.get}),{status:503});
  await adminStorage(db).guard({get:control.get});
});
