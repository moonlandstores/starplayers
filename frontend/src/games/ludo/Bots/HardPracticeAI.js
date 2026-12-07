import { FINISH_POSITION, getGlobalPos, SAFE_SQUARES, legalPawns, projectedMove, completeMove, isWinner } from '../ludoEngine.js';

// Local practice only (free or non-redeemable practice credits). All future dice are hypothetical, uniformly weighted.
// Never samples, overrides or peeks at the actual dice generator.
const value = p => p.pos < 0 ? 0 : p.pos === FINISH_POSITION ? 115 : 14 + p.pos * 1.12 + (p.pos >= 51 ? 10 : 0);
const captureCost = p => 20 + value(p) * 0.8;
const safe = p => p.pos >= 0 && (p.pos >= 51 || SAFE_SQUARES.includes(getGlobalPos(p.color,p.pos)));

function captureRisk(board, color) {
  const mine = board.filter(p => p.color === color && p.pos >= 0 && p.pos < 51 && !safe(p));
  if (!mine.length) return 0;
  const enemyColors = [...new Set(board.filter(p => p.color !== color).map(p => p.color))];
  let total = 0;
  for (const enemy of enemyColors) {
    // A player can choose only one move for each possible roll.
    for (let roll=1; roll<=6; roll++) {
      let worst = 0;
      for (const p of legalPawns(board,enemy,roll)) {
        const move = projectedMove(board,p.id,roll);
        const cost = mine.filter(q=>move.capturedIds.includes(q.id)).reduce((n,q)=>n+captureCost(q),0);
        worst = Math.max(worst,cost);
      }
      total += worst/6;
    }
  }
  return total;
}

function futureOpportunity(board,color) {
  let expected=0;
  for(let roll=1;roll<=6;roll++) {
    let best=0;
    for(const p of legalPawns(board,color,roll)) {
      const m=projectedMove(board,p.id,roll);
      const victims=board.filter(q=>m.capturedIds.includes(q.id));
      const gain = (m.reachedHome?36:0) + victims.reduce((s,q)=>s+captureCost(q)*0.75,0)
        + (p.pos===-1?10:0) + (m.safe?4:0);
      best=Math.max(best,gain);
    }
    expected+=best/6;
  }
  return expected;
}

export function scorePracticeMove(pawns,color,dice,pawn) {
  const m=projectedMove(pawns,pawn.id,dice);
  if(!m||pawn.color!==color)return -Infinity;
  const after=completeMove(pawns,m);
  if(isWinner(after,color))return 1e6;
  const mine=after.filter(p=>p.color===color);
  const moved=mine.find(p=>p.id===pawn.id);
  const victims=pawns.filter(p=>m.capturedIds.includes(p.id));
  const progress=value(moved)-value(pawn);
  const capture=victims.reduce((n,p)=>n+captureCost(p)*1.25,0);
  const oldRisk=captureRisk(pawns,color), newRisk=captureRisk(after,color);
  const active=mine.filter(p=>p.pos>=0&&p.pos<FINISH_POSITION).length;
  const release=pawn.pos===-1?(active<=2?19:6):0;
  const bonusTurn=dice===6||victims.length||m.reachedHome;
  // Risks still matter with a bonus turn, but can be mitigated on that turn.
  return progress*1.25+capture+release+(m.reachedHome?85:0)
    +(safe(moved)&&!safe(pawn)?12:0)+(m.onHomeStretch&&pawn.pos<51?15:0)
    + oldRisk*0.35-newRisk*(bonusTurn?0.8:1.35)
    +futureOpportunity(after,color)*(bonusTurn?0.65:0.32);
}

export function choosePracticeHardPawn(pawns,color,dice) {
  const options=legalPawns(pawns,color,dice);
  if(options.length<=1)return options[0]||null;
  return options.map(p=>({p,score:scorePracticeMove(pawns,color,dice,p)}))
    .sort((a,b)=>b.score-a.score||a.p.index-b.p.index)[0].p;
}
