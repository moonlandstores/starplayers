const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const {randomUUID}=require('node:crypto');
const {localStore}=require('../local-store');
const {makeCashService}=require('../board-live/service');

for(const playOnly of [true,false]){
  test('Ludo funded seats, private consent and local settlement (playOnly='+playOnly+')',async t=>{
    const dir=await fs.mkdtemp('/tmp/ludo-entry-');
    t.after(()=>fs.rm(dir,{recursive:true,force:true}));
    const store=await localStore(dir+'/db');
    const service=await makeCashService(store,{playOnly});
    const prefix=playOnly?'playBoard':'cashBoard';
    const path=id=>(playOnly?'matkaSimulation/':'cashWallets/')+id;
    const funds=async id=>{const w=await store.get(path(id));return playOnly?w.coins:w.cashPaise/100;};
    const host={id:'player-a',name:'A'},other={id:'player-b',name:'B'};
    for(const u of [host,other]){
      await store.set('players/'+u.id,{password:'set',accessGrant:true,firstCashDeposit:true});
      await store.set(path(u.id),{coins:190,cashPaise:19000});
    }
    const cmd=(u,action,fields)=>service.command(u,{game:'ludo',action,requestId:randomUUID(),...fields});
    const entry={count:2,stakePaise:10000,feePercent:15};
    await assert.rejects(cmd(host,'create',{...entry,mode:'pass'}));
    assert.equal(await funds(host.id),190);
    let room=await cmd(host,'create',{...entry,mode:'friends'});
    await assert.rejects(cmd(other,'join',{...entry,code:room.code,stakePaise:5000}));
    assert.equal(await funds(other.id),190);
    await cmd(host,'leave',{code:room.code,revision:room.revision});
    assert.equal(await funds(host.id),190);
    room=await cmd(host,'create',{...entry,mode:'pass',stakePaise:5000});
    assert.equal(await funds(host.id),90);
    assert.equal(room.players.length,2);
    const guest=room.players[1];
    Object.assign(room,{phase:'select',dice:1,turn:guest.color,dueAt:Date.now()+30000});
    const pieces=room.pawns.filter(p=>p.color===guest.color);
    for(const p of pieces)p.pos=56;
    pieces[0].pos=55;
    await store.set(prefix+'Rooms/'+room.code,room);
    const move={game:'ludo',requestId:randomUUID(),action:'move',code:room.code,revision:room.revision,pawnId:pieces[0].id};
    const result=await service.command(host,move);
    assert.equal(result.stage,'finished');
    assert.equal(await funds(host.id),175);
    await service.command(host,move);
    assert.equal(await funds(host.id),175);
    room=await cmd(host,'create',{...entry,mode:'online'});
    const joined=await cmd(other,'create',{...entry,mode:'online'});
    assert.equal(joined.code,room.code);
    assert.equal(joined.stage,'playing');
    assert.equal(await funds(host.id),75);
    assert.equal(await funds(other.id),90);
  });
}
