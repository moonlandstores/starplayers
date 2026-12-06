import {chooseBotPawn,chooseProgressiveBotPawn} from '../ludoEngine.js';
export function isBotTurn(game){return game.mode==='bots' && game.turnColor!=='blue';}
export function botWait(phase,deadline,now){return Math.max(0,deadline-(phase==='roll'?13000:10000)-now);}
export function chooseBotMove(game,options){return options.length===1?options[0]:game.entryFee===0?chooseProgressiveBotPawn(game.pawns,game.turnColor,game.pendingRoll,game.completedMoves||0):chooseBotPawn(game.pawns,game.turnColor,game.pendingRoll);}
export function botSeat(color,colors,name){return {color,id:color,name:color==='blue'?name||'You':`Player ${colors.filter(c=>c!=='blue').indexOf(color)+2}`,computer:color!=='blue',diceValue:1};}
