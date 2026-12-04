import React, { useMemo, useRef } from 'react';
import { getPawnCoord } from './ludoCoords';

const IMG = '/images/LudoImages';
const PIN_WIDTH = 14; // Enlarged tap target for reliable phone selection.
const PIN_HIT_HEIGHT = 14;
const PIN_DROP = 3.6; // Original bottom-of-pin alignment.
const BASES = {
  red: { left: 0, top: 0 },
  green: { left: 60, top: 0 },
  blue: { left: 0, top: 60 },
  yellow: { left: 60, top: 60 },
};
const LABELS = {
  red: { left: 20, top: 3.2 },
  green: { left: 80, top: 3.2 },
  blue: { left: 20, top: 96.7 },
  yellow: { left: 80, top: 96.7 },
};

const Pawn = React.memo(function Pawn({ pawn, x, y, isMovable, isMoving, onClick }) {
  const lastTouchAt = useRef(0);
  const handleSelect = (e) => {
    e.stopPropagation();
    if (isMovable) {
      onClick?.(pawn);
    }
  };
  const handlePointerDown = (e) => {
    if (e.pointerType !== 'mouse') {
      // iOS Safari can defer/drop click after a dice animation. Handle the
      // actual touch immediately and suppress its follow-up synthetic click.
      e.preventDefault();
      lastTouchAt.current = Date.now();
      handleSelect(e);
    }
  };
  const handleClick = (e) => {
    if (Date.now() - lastTouchAt.current < 700) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    handleSelect(e);
  };

  return (
    <button
      type="button"
      className={`ludo-pin ${isMovable ? 'is-movable' : ''} ${isMoving ? 'is-moving' : ''}`}
      disabled={!isMovable}
      onPointerDown={handlePointerDown}
      onClick={handleClick}
      aria-label={`${pawn.color} pin ${pawn.index + 1}${isMovable ? ', move' : ''}`}
      style={{
        left: `${x}%`,
        top: `${y + PIN_DROP}%`,
        width: `${PIN_WIDTH}%`,
        height: `${PIN_HIT_HEIGHT}%`,
        zIndex: isMoving ? 1200 : isMovable ? 999 : 12 + Math.round(y),
      }}
    >
      {isMovable && !isMoving && <span aria-hidden="true" className="ludo-movable-ring" />}
      <img
        key={isMoving ? pawn.pos : 'rest'}
        className="ludo-pin-art"
        src={`${IMG}/pin-${pawn.color}-${pawn.index + 1}.png`}
        alt=""
        decoding="async"
        draggable={false}
      />
    </button>
  );
});

function LudoBoard({
  pawns = [],
  names = {},
  movableIds = [],
  turn = 'blue',
  winner = null,
  movingPawnId = null,
  onPawnClick,
}) {
  const placed = useMemo(() => {
    const counts = new Map();
    const pieces = pawns.map(p => {
      const coord = getPawnCoord(p.color, p.pos, p.index);
      const key = coord.left + '/' + coord.top;
      const index = counts.get(key) || 0;
      counts.set(key, index + 1);
      return { p, coord, key, index };
    });
    return pieces.map(({ p, coord, key, index }) => {
      const count = counts.get(key);
      if (count === 1) return { p, ...coord };
      const angle = Math.PI + index * 2 * Math.PI / count;
      return { p, left: coord.left + 1.6 * Math.cos(angle),
        top: coord.top + 1.3 * Math.sin(angle) };
    });
  }, [pawns]);

  const activeMovable = useMemo(() => new Set(movableIds), [movableIds]);

  return (
    <div className="ludo-image-board" role="group" aria-label="Ludo game board">
      {/* The board is exactly the uploaded JPG: no regenerated grid/colors. */}
      <img
        src={`${IMG}/board.jpg`}
        className="ludo-board-background"
        alt=""
        decoding="async"
        draggable={false}
      />
      {turn && !winner && BASES[turn] && (
        <div
          aria-hidden="true"
          key={turn}
          className="ludo-turn-base"
          style={{ left: `${BASES[turn].left}%`, top: `${BASES[turn].top}%` }}
        />
      )}
      {Object.entries(names).map(([color, label]) =>
        LABELS[color] ? (
          <span
            key={color}
            className="ludo-base-name"
            style={{ left: `${LABELS[color].left}%`, top: `${LABELS[color].top}%` }}
          >
            {label}
          </span>
        ) : null
      )}
      {placed.map(({ p, left, top }) => (
        <Pawn
          key={p.id}
          pawn={p}
          x={left}
          y={top}
          isMovable={activeMovable.has(p.id) && p.color === turn && !winner && movingPawnId == null}
          isMoving={p.id === movingPawnId}
          onClick={onPawnClick}
        />
      ))}
      {winner && (
        <div className="ludo-winner-overlay">
          <img
            src={`${IMG}/winner-${winner}.png`}
            alt={`${winner} player wins`}
            decoding="async"
            draggable={false}
          />
        </div>
      )}
    </div>
  );
}

export default React.memo(LudoBoard);
