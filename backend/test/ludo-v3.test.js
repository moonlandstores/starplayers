const test=require('node:test');
const assert=require('node:assert/strict');
const {makeService}=require('../board-live/service');
const user={id:'1234567',name:'Azar Shaikh'};
const engine=import('../../frontend/src/games/ludo/ludoEngine.js');
test('free private fallback is opt-in, waits 15s, preserves first name and bot labels for 2/3/4 seats',async()=>{
 for(const count of [2,3,4]){
  const s=await makeService();let r=s.create(user,{game:'ludo',mode:'friends',count,botFallback:true});
  assert.equal(r.players[0].name,'Azar');s.tick(r.deadline-1);assert.equal(s.active(user.id).stage,'waiting');
  s.tick(r.deadline+1);r=s.active(user.id);assert.equal(r.stage,'playing');assert.equal(r.players.length,count);
  for(const [i,p] of r.players.slice(1).entries()){assert.equal(p.name,'Player '+(i+2));assert.equal(p.computer,true);}
  assert.equal(r.turnDeadline-r.updatedAt,15000);
 }
});
test('single legal pawn auto-moves, including exact home finish',async()=>{
 const s=await makeService();const b={game:'ludo',count:2,mode:'friends'};s.create(user,b);let r=s.byCode({id:'2345678',name:'Other User'},s.active(user.id).code,'ludo');
 const pieces=r.pawns.filter(p=>p.color===r.turn);pieces[0].pos=10;r.phase='select';r.dice=3;
 s.tick(r.nextAt+1);r=s.active(user.id);assert.equal(r.pawns.find(p=>p.id===pieces[0].id).pos,13);
 r.turn=r.players[0].color;r.phase='select';r.dice=1;const mine=r.pawns.filter(p=>p.color===r.turn);mine.forEach(p=>p.pos=56);mine[0].pos=55;
 s.tick(r.nextAt+1);r=s.active(user.id);assert.equal(r.stage,'finished');assert.equal(r.winner,r.players[0].color);
});
test('inactive human gets a server action after 15 seconds',async()=>{
 const s=await makeService();s.create(user,{game:'ludo',mode:'friends',count:2});let r=s.byCode({id:'2345678',name:'Other User'},s.active(user.id).code,'ludo');
 const rev=r.revision;s.tick(r.turnDeadline-1);assert.equal(s.active(user.id).revision,rev);s.tick(r.turnDeadline+1);assert.equal(s.active(user.id).revision,rev+1);
});
test('hard practice AI chooses a legal capture and never alters board or dice',async()=>{
 const e=await engine;const pawns=e.createPawns(['green','blue']);pawns[0].pos=10;pawns[1].pos=20;pawns[4].pos=39; // green global 26 after +3 is safe, choose alternative capture scenario below
 pawns[0].pos=11;pawns[4].pos=40; // green target global 27, blue global 27
 const before=JSON.stringify(pawns);const choice=e.chooseHardBotPawn(pawns,'green',3);assert.equal(choice.id,pawns[0].id);assert.ok(e.legalPawns(pawns,'green',3).some(p=>p.id===choice.id));assert.equal(JSON.stringify(pawns),before);assert.equal(e.firstPlayerName('  Azar   Shaikh '),'Azar');
});
