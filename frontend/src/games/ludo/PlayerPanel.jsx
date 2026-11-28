import React from 'react';

const IMG = '/images/LudoImages';
const RIGHT_PIN = new Set(['green', 'yellow']);

/** Four original panel PNGs: never mirror. */
export default function PlayerPanel({
  color,
  name,
  value = 1,
  rolling = false,
  active = false,
  canRoll = false,
  onRoll,
}) {
  const dice = Math.min(6, Math.max(1, Number(value) || 1));
  const clickable = canRoll && !rolling;

  return (
    <div className={`ludo-player-panel player-${color} ${active ? 'is-active' : ''} ${clickable ? 'is-clickable' : ''}`}>
      <img
        src={`${IMG}/panel-${color}.png`}
        className="ludo-panel-background"
        draggable={false}
        alt=""
      />
      <button
        className="ludo-dice-button"
        style={{ left: RIGHT_PIN.has(color) ? '10%' : '54%' }}
        type="button"
        disabled={!clickable}
        aria-label={`${name || color}: ${clickable ? 'roll dice' : `dice ${dice}`}`}
        onClick={clickable ? onRoll : undefined}
      >
        <img
          src={`${IMG}/dice-${dice}.png`}
          className={rolling ? 'dice-rolling' : ''}
          alt=""
          draggable={false}
        />
      </button>
    </div>
  );
}