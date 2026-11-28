'use strict';
const {start,change}=require('../ludo-friends');
const engine=import('../../frontend/src/games/ludo/ludoEngine.js');
async function rules(){const e=await engine;return {
 colors:n=>e.COLORS_BY_COUNT[n],
 start:r=>({...start(r,e),status:'Free online Ludo — roll the dice.'}),
 turn:r=>r.players.find(p=>p.color===r.turn),
 action:(r,p,b)=>change(r,p.id,{...b,revision:r.revision},e),
 timeout:r=>({...r,turn:e.nextColor(r.players.map(p=>p.color),r.turn),phase:'roll',dice:null,sixes:0,status:'Turn timer expired.'}),
 bot:(r,p)=>change(r,p.id,{revision:r.revision,action:r.phase==='roll'?'roll':'move',pawnId:r.phase==='select'?e.chooseBotPawn(r.pawns,p.color,r.dice)?.id:undefined},e),
 };}
module.exports=rules;
