'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const {randomUUID}=require('node:crypto');
const {localStore}=require('../local-store');
const {makeCashService}=require('../board-live/service');
async function fixture(t,stake,ids=['a','b']){
 const dir=await fs.mkdtemp('/tmp/ludo-ram-');t.after(()=>fs.rm(dir,{recursive:true,force:true}));
 const raw=await localStore(dir+'/db'); let reads=0;
 const store={...raw,get:async p=>{reads++;return raw.get(p);}};
 const svc=await makeCashService(store,{playOnly:true});
 for(const id of ids){await raw.set('players/'+id,{name:id,password:'test',accessGrant:true});await raw.set('matkaSimulation/'+id,{coins:500});}
 const cmd=(id,action,fields={})=>svc.command({id,name:id},{game:'ludo',action,requestId:randomUUID(),...fields});
 let r;for(const id of ids)r=await cmd(id,'searchOnline',{count:ids.length,stakePaise:stake});
 for(const id of ids)r=await cmd(id,'confirmOnline',{code:r.code});
 return {raw,store,svc,cmd,r,reads:()=>reads};
}
for(const stake of [0,5000])test('committed state serves from RAM for stake '+stake,async t=>{
 const {svc,r,reads}=await fixture(t,stake);const before=reads();
 const a=await svc.state('a'),b=await svc.state('b');assert.equal(a.revision,r.revision);assert.equal(b.code,r.code);assert.equal(reads(),before);
 a.pawns[0].pos=99;assert.notEqual((await svc.state('a')).pawns[0].pos,99);
});
test('virtual amount roll remains durable and restart recovers exact committed revision',async t=>{
 const {svc,store,raw,cmd,r}=await fixture(t,5000);const id=r.players.find(p=>p.color===r.turn).id;
 const next=await cmd(id,'roll',{code:r.code,revision:r.revision});
 const persisted=await raw.get('playBoardRooms/'+r.code);assert.deepEqual(next,persisted);
 const restarted=await makeCashService(store,{playOnly:true});assert.deepEqual(await restarted.state(id),next);
 assert.equal((await raw.get('matkaSimulation/a')).coins,450);
});
test('departed seat cannot read cached room; remaining players get new state',async t=>{
 const {svc,cmd,r}=await fixture(t,5000,['a','b','c']);const next=await cmd('b','forfeitOnline',{code:r.code});
 assert.equal(await svc.state('b'),null);assert.equal((await svc.state('a')).revision,next.revision);assert.equal((await svc.state('a')).players.length,2);
});
test('cache expires and rechecks persistent membership',async t=>{
 const {svc,raw}=await fixture(t,5000);await raw.delete('playBoardMembers/a');await new Promise(r=>setTimeout(r,850));assert.equal(await svc.state('a'),null);
});
test('terminal settlement invalidates cache and duplicate exit does not pay twice',async t=>{
 const {svc,cmd,r,raw}=await fixture(t,5000);const end=await cmd('a','forfeitOnline',{code:r.code});assert.equal((await svc.state('b')).stage,'finished');
 await cmd('a','forfeitOnline',{code:r.code});assert.equal((await raw.get('matkaSimulation/b')).coins,535);assert.equal(end.settlement.prizePaise,8500);
});
