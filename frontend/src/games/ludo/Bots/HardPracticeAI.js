import { COLOR_ORDER, FINISH_POSITION, getGlobalPos, SAFE_SQUARES, legalPawns, projectedMove, completeMove, isWinner } from '../ludoEngine.js';

// Local practice only. Search hypothetical dice, never the real RNG.
const SAFE = new Set(SAFE_SQUARES);
const F = FINISH_POSITION;
const pawnValue = p => p.pos < 0 ? 0 : p.pos === F ? 145 : 19 + p.pos * 1.3 + (p.pos >= 51 ? 17 : 0);
const distance = (a,b) => (b-a+52)%52;
const canHit = (p, target) => {
  if (p.g == null || target == null || SAFE.has(target)) return false;
  const d=distance(p.g,target);
  return d>=1 && d<=6 && p.pos+d<=50;
};

// Position evaluation: progress, safe squares, attack lanes and reserve pieces.
// A reserve only counts if it can actually legally recapture on the common track.
function evaluate(board, colors) {
  const pieces=board.map(p=>({...p,g:getGlobalPos(p.color,p.pos),v:pawnValue(p)}));
  const scores=colors.map(color=>{
    const own=pieces.filter(p=>p.color===color), enemies=pieces.filter(p=>p.color!==color);
    if (own.every(p=>p.pos===F)) return 100000;
    let score=own.reduce((s,p)=>s+p.v+(p.g!=null&&SAFE.has(p.g)?7:0),0);
    const active=own.filter(p=>p.pos>=0&&p.pos<F).length;
    score+=active>=2?8:0;
    for(const p of own){
      if(p.g==null)continue;
      if(!SAFE.has(p.g)){
        const threats=enemies.filter(e=>canHit(e,p.g));
        const faces=new Set(threats.map(e=>distance(e.g,p.g))).size;
        if(faces){
          const backups=own.filter(q=>q.id!==p.id&&canHit(q,p.g));
          const backupFaces=new Set(backups.map(q=>distance(q.g,p.g))).size;
          // Coverage mitigates risk, but never makes sacrificing a pawn free.
          score-=(22+p.v*0.65)*Math.min(1,faces/6)*(1-Math.min(.38,backupFaces/6));
          score+=Math.min(6,backupFaces*2);
        }
      }
      for(const e of enemies){
        if(e.g==null)continue;
        if(canHit(p,e.g))score+=2.5+e.v*.025;
        // Predict enemy landing squares, not an exact future roll. Position a
        // reserve within legal capture range of those squares, including wraparound.
        let covered=0;
        for(let r=1;r<=6 && e.pos+r<=50;r++){
          const landing=(e.g+r)%52;
          if(canHit(p,landing))covered++;
        }
        score+=covered*.65;
      }
    }
    return score;
  });
  // Max-N style: each hypothetical player seeks their own advantage, not ours.
  return scores.map((s,i)=>s-(Math.max(...scores.filter((_,j)=>j!==i))||0)*.72);
}

function makeSearch(colors){
  const index=c=>colors.indexOf(c);
  const next=c=>colors[(index(c)+1)%colors.length];
  const cache=new Map();
  const stateKey=(b,c,s,d)=>`${c}/${s}/${d}/${b.map(p=>p.pos).join(',')}`;
  function afterMove(b,c,dice,p,sixes){
    const m=projectedMove(b,p.id,dice), board=completeMove(b,m);
    const bonus=dice===6||m.reachedHome||m.capturedIds.length>0;
    return {board,color:bonus?c:next(c),sixes:bonus?sixes:0};
  }
  function chance(board,color,sixes,depth){
    if(depth===0||colors.some(c=>isWinner(board,c)))return evaluate(board,colors);
    const key=stateKey(board,color,sixes,depth), cached=cache.get(key);
    if(cached)return cached;
    const sum=colors.map(()=>0), ci=index(color);
    for(let dice=1;dice<=6;dice++){
      const consecutive=dice===6?sixes+1:0;
      const moves=consecutive>=3?[]:legalPawns(board,color,dice);
      let chosen;
      if(!moves.length)chosen=chance(board,next(color),0,depth-1);
      else {
        for(const p of moves){
          const a=afterMove(board,color,dice,p,consecutive);
          const candidate=chance(a.board,a.color,a.sixes,depth-1);
          if(!chosen||candidate[ci]>chosen[ci])chosen=candidate;
        }
      }
      for(let i=0;i<sum.length;i++)sum[i]+=chosen[i]/6;
    }
    cache.set(key,sum);
    return sum;
  }
  return {chance,afterMove,index};
}

function rankMoves(pawns,color,dice,{colors:order,sixCount=0}={}){
  const present=new Set(pawns.map(p=>p.color));
  const colors=(order||COLOR_ORDER).filter(c=>present.has(c));
  if(!colors.includes(color)||colors.length<2)return [];
  const search=makeSearch(colors), ci=search.index(color);
  return legalPawns(pawns,color,dice).map(p=>{
    const a=search.afterMove(pawns,color,dice,p,dice===6?Math.max(1,sixCount):0);
    if(isWinner(a.board,color))return {p,score:1e9};
    const immediate=evaluate(a.board,colors)[ci];
    // Two future rolls, including actual turn order and any bonus turns.
    // In 3/4-player matches, longer range backup coverage is also scored above.
    const future=search.chance(a.board,a.color,a.sixes,2)[ci];
    return {p,score:.22*immediate+.78*future};
  }).sort((a,b)=>b.score-a.score||a.p.index-b.p.index);
}
export function scorePracticeMove(pawns,color,dice,pawn,context){
  return rankMoves(pawns,color,dice,context).find(x=>x.p.id===pawn?.id)?.score??-Infinity;
}
export function choosePracticeHardPawn(pawns,color,dice,context){
  const options=legalPawns(pawns,color,dice);
  if(options.length<=1)return options[0]||null;
  return rankMoves(pawns,color,dice,context)[0]?.p||options[0];
}
