'use strict';
const crypto=require('node:crypto');
async function rules(){const e=await import('../../frontend/src/games/Saanp-Seedhi/snakeEngine.js');
 function update(r,g){return {...r,game:{...g,moveEffect:null},stage:g.phase==='finished'?'finished':'playing',status:g.event};}
 function roll(r){let {game,steps,tripleSix}=e.beginDice(r.game,crypto.randomInt(1,7));if(!tripleSix){for(const tile of steps)game=e.stepTo(game,tile);game=e.resolveLanding(game);}if(game.phase!=='finished')game=e.nextTurn(game,Date.now(),{forfeit:tripleSix});return update(r,game);}
 return {colors:n=>e.SNAKE_COLORS.slice(0,n),start:r=>update(r,e.createSnakeGame({count:r.count,size:r.size,names:r.players.map(p=>p.name),turnSeconds:12,maxSeconds:180})),turn:r=>r.players.find(p=>p.color===e.currentPlayer(r.game).id),action:(r,p,b)=>{if(b.action==='roll')return roll(r);if(b.action==='card')return update(r,e.applyCard(r.game,p.color,b.card,b.target));throw Error('Invalid action');},timeout:r=>update(r,e.nextTurn(r.game,Date.now(),{forfeit:true})),bot:r=>roll(r),expire:r=>r.game.matchDeadline<=Date.now()?update(r,e.expireMatch(r.game)):r};}
module.exports=rules;
