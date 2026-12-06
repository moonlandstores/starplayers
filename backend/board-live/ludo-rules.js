'use strict';
const {start,change}=require('../ludo-friends');
const engine=import('../../frontend/src/games/ludo/ludoEngine.js');
async function rules(){const e=await engine;return {
 colors:n=>e.COLORS_BY_COUNT[n],
 start:r=>({...start(r,e),status:'Free online Ludo — roll the dice.'}),
 turn:r=>r.players.find(p=>p.color===r.turn),
 action:(r,p,b)=>change(r,p.id,{...b,revision:r.revision},e),
 single:r=>r.phase==='select'&&e.legalPawns(r.pawns,r.turn,r.dice).length===1,
 timeout:r=>change(r,r.players.find(p=>p.color===r.turn).id,{revision:r.revision,action:r.phase==='roll'?'roll':'move',pawnId:r.phase==='select'?e.chooseBotPawn(r.pawns,r.turn,r.dice)?.id:undefined},e),
 bot:(r,p)=>change(r,p.id,{revision:r.revision,action:r.phase==='roll'?'roll':'move',pawnId:r.phase==='select'?(r.stakePaise?e.chooseBotPawn:e.chooseHardBotPawn)(r.pawns,p.color,r.dice)?.id:undefined},e),
 };}
module.exports=rules;
