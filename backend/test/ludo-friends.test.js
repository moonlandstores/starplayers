const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs/promises');const os=require('node:os');const path=require('node:path');const {localStore}=require('../local-store');const {friendRoutes,start,change,checkRoom}=require('../ludo-friends');
const E=import('../../frontend/src/games/ludo/ludoEngine.js');
test('private room routes: authorization, capacity, join/rejoin, stale requests, cancellation, admin pause and persistence',async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'sp-friends-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));const store=await localStore(path.join(dir,'db.json'));const routes={};const app={get:(p,...f)=>routes[p]=f,post:(p,...f)=>routes[p]=f};friendRoutes({app,store,wrap:f=>f,auth:(req,res,next)=>next(),rate:()=> (req,res,next)=>next()});
 for(const id of ['A','B','C','D','E'])await store.set('players/'+id,{id,name:id,password:'verified',activated:id!=='E'});
 async function call(p,id,body={}){const req={body,query:body,player:await store.get('players/'+id)};let result;const res={json:v=>{result=v;}};const f=routes['/api/ludo/friends/'+p];async function run(i){if(i<f.length)await f[i](req,res,()=>run(i+1));}await run(0);return result;}
 await assert.rejects(call('create','E',{count:2}),{status:403});await assert.rejects(call('create','A',{count:5}),{status:400});
 const a=await call('create','A',{count:3});const code=a.code;assert.equal(a.stage,'waiting');assert.equal(a.isHost,true);assert.equal(a.players[0].id,undefined);await assert.rejects(call('state','D',{code}),{status:403});
 const b=await call('join','B',{code});assert.equal(b.stage,'waiting');assert.equal((await call('join','B',{code})).revision,b.revision);
 const c=await call('join','C',{code});assert.equal(c.stage,'playing');assert.equal(c.pawns.length,12);await assert.rejects(call('join','D',{code}),{status:409});
 await assert.rejects(call('action','B',{code,action:'roll',revision:c.revision}),{status:409});await assert.rejects(call('action','A',{code,action:'roll',revision:0}),{status:409});
 const rolls=await Promise.allSettled([call('action','A',{code,action:'roll',revision:c.revision}),call('action','A',{code,action:'roll',revision:c.revision})]);assert.equal(rolls.filter(x=>x.status==='fulfilled').length,1);
 const latest=await call('state','A',{code});assert.equal(latest.revision,c.revision+1);assert.equal((await call('join','A',{code})).revision,latest.revision);
 const reopened=await localStore(path.join(dir,'db.json'));assert.equal((await reopened.get('ludoRooms/'+code)).revision,latest.revision);
 await store.set('settings/practice',{games:{ludo:false}});await assert.rejects(call('state','A',{code}),{status:403});await store.set('settings/practice',{games:{ludo:true}});
 const cancelled=await call('action','B',{code,action:'leave',revision:latest.revision});assert.equal(cancelled.stage,'cancelled');assert.equal((await call('state','C',{code})).stage,'cancelled');assert.throws(()=>checkRoom({expiresAt:1},2),{status:404});
});
test('deterministic game rules: six entry, turn, exact finish, winner, host rematch',async()=>{
 const e=await E;let r=start({count:2,host:'A',revision:0,players:[{id:'A',name:'A',color:'green'},{id:'B',name:'B',color:'blue'}]},e);const step=(id,action,extra={},dice=6)=>{r={...change(r,id,{revision:r.revision,action,...extra},e,()=>dice),revision:r.revision+1};};
 step('A','roll',{},2);assert.equal(r.turn,'blue');step('B','roll');assert.equal(r.phase,'select');assert.throws(()=>step('B','move',{pawnId:'green_0'}),{status:400});step('B','move',{pawnId:'blue_0'});assert.equal(r.pawns.find(p=>p.id==='blue_0').pos,0);assert.equal(r.turn,'blue');step('B','roll');step('B','move',{pawnId:'blue_0'});step('B','roll');assert.equal(r.turn,'green');
 r={...r,pawns:r.pawns.map(p=>p.color==='green'?{...p,pos:p.index===0?55:56}:p)};step('A','roll',{},1);step('A','move',{pawnId:'green_0'});assert.equal(r.winner,'green');assert.equal(r.stage,'finished');assert.throws(()=>step('B','rematch'),{status:403});step('A','rematch');assert.equal(r.stage,'playing');assert.equal(r.pawns.every(p=>p.pos===-1),true);
});
