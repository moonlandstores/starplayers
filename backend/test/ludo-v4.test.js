const test=require('node:test');
const assert=require('node:assert/strict');
const {makeService}=require('../board-live/service');
const engine=import('../../frontend/src/games/ludo/ludoEngine.js');
const user={id:'1234567',name:'Azar Shaikh'};
test('fixed human and bot pacing: actual deadlines, single move and bot roll/select delay',async()=>{
 const e=await engine;
 assert.equal(e.ludoActionDelay('roll',false),15000);
 assert.equal(e.ludoActionDelay('select',false),15000);
 assert.equal(e.ludoActionDelay('select',false,true),500);
 assert.equal(e.ludoActionDelay('roll',true),2000);
 assert.equal(e.ludoActionDelay('select',true,true),3000);
 const s=await makeService();let r=s.create(user,{game:'ludo',count:2,mode:'online'});
 s.tick(r.deadline+1);r=s.active(user.id);
 assert.equal(r.turnDeadline-r.updatedAt,15000);
 // Force a deterministic human move, resulting in a bot turn.
 const human=r.players.find(p=>!p.computer),bot=r.players.find(p=>p.computer);
 r.turn=human.color;r.phase='select';r.dice=1;
 const pawn=r.pawns.find(p=>p.color===human.color);pawn.pos=1;
 r=s.act(user,{code:r.code,revision:r.revision,action:'move',pawnId:pawn.id});
 assert.equal(r.turn,bot.color);assert.equal(r.completedMoves,1);
 assert.equal(r.nextAt-r.updatedAt,2300);assert.equal(r.turnDeadline-r.nextAt,13000);
 const rev=r.revision;s.tick(r.nextAt-1);assert.equal(s.active(user.id).revision,rev);
 s.tick(r.nextAt);assert.equal(s.active(user.id).revision,rev+1);
});
test('free progressive bot uses only legal moves and switches at the same public threshold',async()=>{
 const e=await engine;const pawns=e.createPawns(['green','blue']);
 pawns[0].pos=11;pawns[1].pos=20;pawns[4].pos=40;
 const original=JSON.stringify(pawns);assert.equal(e.LUDO_OPENING_MOVES,8);
 for(let i=0;i<16;i++){
   const picked=e.chooseProgressiveBotPawn(pawns,'green',3,i);
   assert.ok(e.legalPawns(pawns,'green',3).some(p=>p.id===picked.id));
   if(i>=8)assert.equal(picked.id,e.chooseHardBotPawn(pawns,'green',3).id);
 }
 assert.equal(JSON.stringify(pawns),original);
});
