import React, { useEffect, useState } from 'react';
import LudoBoard from './LudoBoard';
import PlayerPanel from './PlayerPanel';
import './Ludo.css';

const COLORS = ['red', 'green', 'blue', 'yellow'];

export default function LudoScreen({
  players = [], pawns = [], turn = 'blue', rollingColor = null,
  canRoll = false, canRollColor = null, onRoll, onPawnClick, movableIds = [],
  movingPawnId = null, winner = null, onExit, winAmount = null, balance = null,
  status = '', modeLabel = 'Practice',
}) {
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

  const renderPanel = color => byColor[color] ? (
    <div className="ludo-panel-holder" key={color}>
      <PlayerPanel
        color={color} name={byColor[color].name}
        value={rollingColor === color ? (faces[color] || 1) : (byColor[color].diceValue || 1)}
        rolling={rollingColor === color}
        active={turn === color && !winner}
        canRoll={turn === color && canRoll && canRollColor === color && !winner}
        onRoll={() => onRoll?.(color)}
      />
    </div>
  ) : <span key={color} className="ludo-panel-holder is-empty" />;

  return (
    <main className="ludo-screen">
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
            pawns={pawns} names={names} turn={turn} winner={winner}
            movingPawnId={movingPawnId} movableIds={movableIds} onPawnClick={onPawnClick}
          />
        </div>
        <div className="ludo-panel-row bottom-row">{COLORS.slice(2).map(renderPanel)}</div>
        <div className="ludo-status" role="status" aria-live="polite">{status}</div>
      </div>
    </main>
  );
}
