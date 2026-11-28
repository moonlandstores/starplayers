const {test}=require('node:test');const assert=require('node:assert/strict');const {createStaffSessions}=require('../staff-sessions');
test('independent staff session checks delegated role, version, expiry and logout',async()=>{
 let time=1000;let u={id:'1234567',password:'hash',version:1,staffRole:'admin'};
 const store={get:async p=>p==='players/1234567'?u:null};const sessions=createStaffSessions({store,now:()=>time,lifetime:100});
 assert.equal(await sessions.resolve(''),null);assert.throws(()=>sessions.issue({...u,staffRole:'player'}),{status:403});
 const token=sessions.issue(u);assert.match(token,/^[A-Za-z0-9_-]{43}$/);assert.equal((await sessions.resolve(token)).id,u.id);
 assert.equal(await sessions.resolve('A'.repeat(43)),null);u={...u,staffRole:'player'};assert.equal(await sessions.resolve(token),null);
 u={...u,staffRole:'admin'};let next=sessions.issue(u);u={...u,version:2};assert.equal(await sessions.resolve(next),null);
 next=sessions.issue(u);u={...u,suspended:true};assert.equal(await sessions.resolve(next),null);u={...u,suspended:false};
 next=sessions.issue(u);u={...u,archived:true};assert.equal(await sessions.resolve(next),null);u={...u,archived:false};
 next=sessions.issue(u);time+=101;assert.equal(await sessions.resolve(next),null);next=sessions.issue(u);sessions.revoke(next);assert.equal(await sessions.resolve(next),null);
});
