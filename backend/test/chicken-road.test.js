const test=require('node:test');const assert=require('node:assert/strict');const crypto=require('node:crypto');const {makeEngine,multiplier}=require('../chicken-road');
function makeStore(){const data=new Map([['players/u',{freeGameUnlocked:true}],['matkaSimulation/u',{coins:665}]]);let tail=Promise.resolve();return {data,tx(fn){const job=tail.then(async()=>{const next=new Map(data);const r=await fn({get:async p=>structuredClone(next.get(p)),set:(p,v)=>next.set(p,structuredClone(v))});data.clear();for(const [k,v]of next)data.set(k,v);return r});tail=job.catch(()=>{});return job}}}
const start=(id=crypto.randomUUID())=>({action:'start',id,seq:0,amount:100,mode:'Easy'});
test('shared practice balance and idempotent entry, go, finish',async()=>{const s=makeStore(),e=makeEngine(s,{random:()=>99,cashMode:()=>false}),b=start();let r=await e.act('u',b);assert.equal(r.balance,565);assert.equal(r.round.multiplier,1.03);assert.equal((await e.act('u',b)).balance,565);const g={action:'go',id:b.id,seq:1};r=await e.act('u',g);assert.equal(r.round.step,2);assert.equal((await e.act('u',g)).round.step,2);const f={action:'finish',id:b.id,seq:2};r=await e.act('u',f);assert.equal(r.balance,672);assert.equal((await e.act('u',f)).balance,672);assert.equal((await e.state('u')).round.status,'won');assert.equal(s.data.get('matkaSimulation/u').coins,672)});
test('collision ends round with no credit',async()=>{const e=makeEngine(makeStore(),{random:()=>0,cashMode:()=>false}),b=start();const r=await e.act('u',b);assert.equal(r.round.status,'lost');assert.equal(r.balance,565);assert.equal((await e.act('u',{action:'finish',id:b.id,seq:1})).balance,565)});
test('cash mode blocked',async()=>{const e=makeEngine(makeStore(),{cashMode:()=>true});await assert.rejects(e.state('u'),/cash mode/);await assert.rejects(e.act('u',start()),/cash mode/)});
test('invalid amount and user restrictions',async()=>{const s=makeStore(),e=makeEngine(s,{cashMode:()=>false});await assert.rejects(e.act('u',{...start(),amount:1000}),/Invalid amount/);s.data.set('players/u',{freeGameUnlocked:false});await assert.rejects(e.act('u',start()),/unlocked/)});
test('concurrent start and finish only once',async()=>{const e=makeEngine(makeStore(),{cashMode:()=>false,random:()=>99});const b=start();const a=await Promise.allSettled([e.act('u',b),e.act('u',start())]);assert.equal(a.filter(x=>x.status==='fulfilled').length,1);const r=await Promise.all([e.act('u',{action:'finish',id:b.id,seq:1}),e.act('u',{action:'finish',id:b.id,seq:1})]);assert.equal(r[0].balance,668);assert.equal(r[1].balance,668)});
test('admin maintenance prevents starts; active rounds can finish',async()=>{const s=makeStore(),e=makeEngine(s,{cashMode:()=>false,random:()=>99}),b=start();await e.act('u',b);s.data.set('settings/chickenRoad',{maintenance:true});await e.act('u',{action:'finish',id:b.id,seq:1});await assert.rejects(e.act('u',start()),/paused/)});
test('round state restored with new engine',async()=>{const s=makeStore(),b=start();await makeEngine(s,{random:()=>99,cashMode:()=>false}).act('u',b);assert.equal((await makeEngine(s,{cashMode:()=>false}).state('u')).round.id,b.id)});
test('15 easy multipliers match reference',()=>assert.deepEqual(Array.from({length:15},(_,i)=>multiplier('Easy',i+1)),[103,107,112,117,123,129,136,144,153,163,175,188,204,222,245]));
test('actual persisted shared wallet endpoint, restart, and cash isolation', async t=>{
 const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
 const {localStore}=require('../local-store'),{gameWalletRoutes}=require('../game-wallet');
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'chicken-integrated-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));
 const file=path.join(dir,'db.json'),store=await localStore(file);
 await store.set('players/u',{id:'u',freeGameUnlocked:true});await store.set('matkaSimulation/u',{coins:665});await store.set('cashWallets/u',{cashPaise:12345});
 const routes={};gameWalletRoutes({app:{get:(p,...f)=>routes[p]=f,post:(p,...f)=>routes[p]=f},store,wrap:f=>f,auth:(_q,_r,n)=>n(),rate:()=> (_q,_r,n)=>n(),enabled:true});
 const lobby=async()=>{let result;await routes['/api/game-wallet'].at(-1)({player:{id:'u'}},{json:r=>result=r});return result.coins;};
 const e=makeEngine(store,{random:()=>99,cashMode:()=>false}),b=start();await e.act('u',b);assert.equal(await lobby(),565);
 await e.act('u',{action:'finish',id:b.id,seq:1});assert.equal(await lobby(),668);
 const reopened=await localStore(file);assert.equal((await reopened.get('matkaSimulation/u')).coins,668);assert.equal((await reopened.get('cashWallets/u')).cashPaise,12345);
});
test('admin management uses role checks, saves settings and audit log',async t=>{
 const {install}=require('../chicken-road');const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');const {localStore}=require('../local-store');
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'chicken-admin-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));const store=await localStore(path.join(dir,'db.json'));const routes={};const middleware=(_q,_r,n)=>n();
 install({app:{get:(p,...f)=>routes['GET '+p]=f,post:(p,...f)=>routes['POST '+p]=f},store,wrap:f=>f,auth:middleware,rate:()=>middleware,isAdmin:p=>p.role==='admin'||p.role==='superadmin',isSuperAdmin:p=>p.role==='superadmin'});
 async function call(method,role,body){let result;const req={player:{id:role,role},body};const f=routes[method+' /api/admin/chicken-road'];const run=async i=>{if(i<f.length)await f[i](req,{json:r=>result=r},()=>run(i+1));};await run(0);return result;}
 const cfg={enabled:true,maintenance:true,min:50,max:500,modes:['Easy','Hard']};await assert.rejects(call('GET','player'),{status:403});await assert.rejects(call('POST','admin',cfg),{status:403});assert.deepEqual(await call('POST','superadmin',cfg),cfg);const data=await call('GET','admin');assert.deepEqual(data.config,cfg);assert.equal(data.totals.rounds,0);assert.equal((await store.list('adminAudit')).length,1);
});
test('session hint cannot authorize revoked, expired, wrong-player or version-changed sessions',async()=>{
 const s=makeStore(),e=makeEngine(s,{random:()=>99,cashMode:()=>false}),b=start(),key='sessions/test';
 s.data.set('players/u',{freeGameUnlocked:true,version:4,password:'hash'});
 const good={id:'u',version:4,expires:Date.now()+60000};s.data.set(key,good);
 await e.act('u',b,key);const go={action:'go',id:b.id,seq:1};
 for(const bad of [undefined,{...good,expires:0},{...good,id:'other'},{...good,version:3}]){
  if(bad)s.data.set(key,bad);else s.data.delete(key);await assert.rejects(e.act('u',go,key),{status:401});
 }
 s.data.set(key,good);assert.equal((await e.act('u',go,key)).round.step,2);
});
test('warm action route combines all session and round reads in one batched transaction',async()=>{
 const data=new Map([['players/u',{freeGameUnlocked:true,version:1,password:'hash'}],['matkaSimulation/u',{coins:665}],['sessions/test',{id:'u',version:1,expires:Date.now()+60000}]]);let reads=0,individual=0;
 const store={tx:async fn=>fn({getMany:async ps=>{reads++;return ps.map(p=>data.get(p));},get:async p=>{individual++;return data.get(p);},set:(p,v)=>data.set(p,v)})};
 const e=makeEngine(store,{random:()=>99,cashMode:()=>false}),b=start();await e.act('u',b,'sessions/test');reads=individual=0;
 const r=await e.act('u',{action:'go',id:b.id,seq:1},'sessions/test');assert.equal(r.round.step,2);assert.equal(reads,1);assert.equal(individual,0);
});
