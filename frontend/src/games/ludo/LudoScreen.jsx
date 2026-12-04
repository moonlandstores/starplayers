import React, { useEffect, useRef, useState } from 'react';
import {HOP_MS,ludoSound} from './ludoSound';
import LudoBoard from './LudoBoard';
import PlayerPanel from './PlayerPanel';
import './Ludo.css';

const COLORS = ['red', 'green', 'blue', 'yellow'];

export default function LudoScreen({
  players = [], pawns = [], turn = 'blue', rollingColor = null,
  canRoll = false, canRollColor = null, onRoll, onPawnClick, movableIds = [],
  movingPawnId = null, winner = null, onExit, winAmount = null, balance = null,
  animateMoves = false, status = '', modeLabel = 'Practice',
}) {
  const started = useRef(false);
  useEffect(() => {
    if (!winner && !started.current) {
      started.current = true;
      ludoSound.start();
    }
  }, [winner]);
  const byColor = Object.fromEntries(players.map(p => [p.color, p]));
  const names = Object.fromEntries(players.map(p => [p.color, p.name]));
  const [faces, setFaces] = useState({});
  useEffect(() => {
    if (!rollingColor) return;
    const timer = setInterval(() => setFaces(old => ({
      ...old, [rollingColor]: 1 + Math.floor(Math.random() * 6),
    })), 80);
    return () => clearInterval(timer);
  }, [rollingColor]);

  const [frame,setFrame]=useState(null);
  const shown=useRef(pawns);
  const targetKey=pawns.map(p=>p.id+'='+p.pos).join(',');
  useEffect(()=>{
    if(!animateMoves){shown.current=pawns;return;}
    const origin=shown.current;
    const changed=pawns.filter((p,i)=>origin[i]?.id===p.id&&p.pos>origin[i].pos);
    if(changed.length!==1||origin.length!==pawns.length){
      shown.current=pawns;setFrame(null);return;
    }
    const pawn=changed[0], start=origin.find(p=>p.id===pawn.id).pos;
    if(pawn.pos-start>6){shown.current=pawns;setFrame(null);return;}
    let pos=start,timer;
    function hop(){
      pos++;
      const pieces=origin.map(p=>p.id===pawn.id?{...p,pos}:p);
      shown.current=pieces;
      setFrame({pieces,id:pawn.id});
      ludoSound.step();
      if(pos<pawn.pos)timer=setTimeout(hop,HOP_MS);
      else timer=setTimeout(()=>{
        if(pawns.some((p,i)=>p.pos<origin[i].pos))ludoSound.kill();
        shown.current=pawns;setFrame(null);
      },HOP_MS);
    }
    hop();
    return ()=>clearTimeout(timer);
  },[animateMoves,targetKey]);
  const lastRoll=useRef('');
  useEffect(()=>{
    const signature=players.map(p=>p.color+':'+p.diceValue).join(',')+'|'+status;
    if(animateMoves && lastRoll.current && signature!==lastRoll.current && /rolled|roll.*no legal|three sixes/i.test(status)) ludoSound.dice();
    lastRoll.current=signature;
  },[animateMoves,players,status]);
  const renderPanel = color => byColor[color] ? (
    <div className="ludo-panel-holder" key={color}>
      <PlayerPanel
        color={color} name={byColor[color].name}
        value={rollingColor === color ? (faces[color] || 1) : (byColor[color].diceValue || 1)}
        rolling={rollingColor === color}
        active={turn === color && !winner}
        canRoll={!frame && turn === color && canRoll && canRollColor === color && !winner}
        onRoll={()=>{ludoSound.unlock();onRoll?.(color);}}
      />
    </div>
  ) : <span key={color} className="ludo-panel-holder is-empty" />;

  return (
    <main className="ludo-screen" style={{'--ludo-hop': HOP_MS + 'ms'}}>
      <div className="ludo-screen-stage">
        <div className="ludo-header-row">
          <button className="ludo-exit" type="button" onClick={onExit}>← Exit</button>
          <span className="ludo-header-pill">{modeLabel}</span>
          {winAmount != null && <span className="ludo-header-pill">🏆 ₹{winAmount}</span>}
          {balance != null && <span className="ludo-header-pill">₹{balance}</span>}
        </div>
        <div className="ludo-panel-row top-row">{COLORS.slice(0, 2).map(renderPanel)}</div>
        <div className="ludo-board-wrap">
          <LudoBoard
            pawns={frame?.pieces||pawns} names={names} turn={turn} winner={winner}
            movingPawnId={frame?.id||movingPawnId} movableIds={frame?[]:movableIds} onPawnClick={onPawnClick}
          />
        </div>
        <div className="ludo-panel-row bottom-row">{COLORS.slice(2).map(renderPanel)}</div>
        <div className="ludo-status" role="status" aria-live="polite">{status}</div>
      </div>
    </main>
  );
}
