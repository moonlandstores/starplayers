import React, { useCallback, useEffect, useRef, useState } from 'react';
import LudoScreen from './LudoScreen';
import FriendsLudo from './FriendsLudo';
import BoardLive from '../shared/BoardLive.jsx';
import {computerName} from '../shared/playWithBots.js';
import { ludoSound } from './ludoSound';
import {
  COLORS_BY_COUNT, createPawns, legalPawns, projectedMove, completeMove,
  nextColor, isWinner, chooseBotPawn, demoPayout, fairRoll,
} from './ludoEngine';
import './Ludo.css';
import {readPractice,writePractice} from '../../practice.js';
import {usePracticeFee} from '../../usePracticeFee.js';

const img = '/images/LudoImages';

function getStoredUser() {
  try {
    return JSON.parse(localStorage.getItem('user') || '{}');
  } catch {
    return {};
  }
}

function syncStoredCoins(coins) { writePractice(coins,'ludo'); }

const initialGame = {
  stage: 'lobby', mode: 'bots', playerCount: 2, entryFee: 100,
  wallet: getStoredUser().coins ?? 0, colors: [], players: [], pawns: [],
  turnColor: null, phase: 'roll', pendingRoll: null, sixCount: 0,
  movingPawnId: null, rollingColor: null, winnerColor: null,
  status: '', meColor: null, waitingCount: 0,
};

function getOnlineUrl() {
  if (typeof window === 'undefined') return '';
  if (window.LUDO_WS_URL) return window.LUDO_WS_URL;
  if (location.hostname === 'localhost' || location.hostname === '127.0.0.1')
    return `ws://${location.hostname}:5002`;
  return `${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/ludo-ws`;
}

function displayName(color, mode, playerName) {
  if (mode === 'bots') return color === 'blue' ? (playerName || 'You') : computerName(({red:2,green:3,yellow:4})[color]||2);
  return `Player ${color[0].toUpperCase() + color.slice(1)}`;
}

function safeSound(key) {
  try { ludoSound[key]?.(); } catch { /* Audio is optional on restricted browsers */ }
}

export default function LudoGame({ onExit }) {
  const storedUser = getStoredUser();
  const [mode, setMode] = useState('online');
  const [liveMode,setLiveMode]=useState(null);
  const [friends, setFriends] = useState(() => new URLSearchParams(location.search).has('room'));
  const [count, setCount] = useState(2);
  const [entryFee, setEntryFee] = useState(100);
  const feeConfig = usePracticeFee('ludo', count);
  const [starting, setStarting] = useState(false);
  const startGuard = useRef(false);
  const [name, setName] = useState(storedUser.username || 'Player');
  const [error, setError] = useState('');
  const [game, setGame] = useState(() => ({
    ...initialGame,
    wallet: storedUser.coins ?? 0,
  }));
  const gameRef = useRef(game);
  const timers = useRef(new Set());
  const websocket = useRef(null);
  const generation = useRef(0);
  const movingLock = useRef(false);

  /** Synchronous state snapshot prevents stale closures during dice/move timers. */
  const updateGame = useCallback(updater => {
    const value = typeof updater === 'function' ? updater(gameRef.current) : updater;
    gameRef.current = value;
    setGame(value);
    return value;
  }, []);

  const delay = useCallback((fn, ms) => {
    const id = setTimeout(() => {
      timers.current.delete(id);
      fn();
    }, ms);
    timers.current.add(id);
    return id;
  }, []);

  const clearActions = useCallback(() => {
    generation.current += 1;
    for (const t of timers.current) clearTimeout(t);
    timers.current.clear();
    movingLock.current = false;
    if (websocket.current) {
      const socket = websocket.current;
      websocket.current = null;
      socket.onclose = null;
      socket.onmessage = null;
      socket.onerror = null;
      socket.close();
    }
  }, []);

  // Backend se latest wallet balance sync karo
  useEffect(() => {
    const localCoins = getStoredUser().coins;
    if (typeof localCoins === 'number') updateGame(g => ({ ...g, wallet: localCoins }));
    const sync=()=>updateGame(g=>({...g,wallet:readPractice()}));
    window.addEventListener('wallet:updated',sync);return()=>window.removeEventListener('wallet:updated',sync);
  }, [updateGame]);

  useEffect(() => () => {
    generation.current += 1;
    for (const t of timers.current) clearTimeout(t);
    timers.current.clear();
    websocket.current?.close();
  }, []);

  const exitGame = useCallback(() => {
    clearActions();
    setError('');
    updateGame(g => ({ ...initialGame, wallet: g.wallet }));
    if (typeof onExit === 'function') onExit();
  }, [clearActions, onExit, updateGame]);

  async function startLocal() {
    if(startGuard.current)return;
    let feePercent=0;
    if(mode==='bots'&&entryFee>0){
      startGuard.current=true;setStarting(true);
      try{feePercent=await feeConfig.fresh();if(feePercent!==feeConfig.rate){setError('Fee updated. Review the new amount and start again.');return;}}catch(e){setError(e.message);return;}finally{startGuard.current=false;setStarting(false);}
    }
    safeSound('unlock');
    clearActions();
    movingLock.current = false;
    setError('');

    const currentWallet = readPractice();
    if (mode === 'bots' && currentWallet < entryFee) {
      setError('Your balance is too low. Check your wallet in the lobby.');
      return;
    }

    let nextWallet = currentWallet - (mode === 'bots' ? entryFee : 0);

    syncStoredCoins(nextWallet);

    const colors = COLORS_BY_COUNT[count];
    const players = colors.map(color => ({
      color,
      id: color,
      name: mode==='bots'&&color!=='blue'?computerName(colors.filter(c=>c!=='blue').indexOf(color)+2):displayName(color, mode, name),
      diceValue: 1,
    }));

    updateGame(g => ({
      ...initialGame,
      mode,
      stage: 'playing',
      playerCount: count,
      entryFee: mode === 'bots' ? entryFee : 0,
      feePercent,
      wallet: nextWallet,
      colors,
      players,
      pawns: createPawns(colors),
      turnColor: colors[0],
      meColor: mode === 'bots' ? 'blue' : null,
      status: `${players[0].name}’s turn`,
    }));
  }

  function receiveOnline(message) {
    if (message.type === 'waiting') {
      updateGame(g => ({ ...g, stage: 'matching', waitingCount: message.joined, status: 'Waiting for players to join…' }));
      return;
    }
    if (message.type === 'started' || message.type === 'state') {
      const data = message.game;
      const prev = gameRef.current;
      if (data.rollingColor && data.rollingColor !== prev.rollingColor)
        safeSound('dice');
      if (data.movingPawnId) {
        const now = data.pawns?.find(p => p.id === data.movingPawnId);
        const before = prev.pawns?.find(p => p.id === data.movingPawnId);
        if (now && before && now.pos !== before.pos) safeSound('step');
      }
      if (data.winnerColor && data.winnerColor !== prev.winnerColor)
        safeSound('win');
      updateGame(g => ({
        ...g, stage: data.winnerColor ? 'finished' : 'playing', mode: 'online',
        playerCount: data.playerCount, colors: data.colors,
        players: data.players, pawns: data.pawns,
        turnColor: data.turnColor, phase: data.phase,
        pendingRoll: data.pendingRoll,
        rollingColor: data.rollingColor || null,
        movingPawnId: data.movingPawnId || null,
        winnerColor: data.winnerColor || null,
        status: data.status,
        meColor: message.meColor || g.meColor,
      }));
      return;
    }
    if (message.type === 'error') {
      setError(message.message || 'We could not find a match. Try again.');
      if (gameRef.current.stage === 'matching')
        updateGame(g => ({ ...g, stage: 'lobby' }));
      return;
    }
    if (message.type === 'opponentLeft') {
      updateGame(g => ({ ...g, stage: 'finished', phase: 'finished',
        status: 'A player disconnected. The match ended without a prize or penalty.' }));
    }
  }

  function startOnline() {
    safeSound('unlock');
    clearActions();
    setError('');
    updateGame(g => ({ ...g, mode: 'online', stage: 'matching', playerCount: count,
      waitingCount: 1, winnerColor: null, status: 'Waiting for other players…' }));
    let ws;
    try { ws = new WebSocket(getOnlineUrl()); }
    catch { setError('Could not connect to the game server.'); return; }
    websocket.current = ws;
    ws.onopen = () => ws.send(JSON.stringify({ type: 'join', count, name: name.trim().slice(0, 20) || 'Player' }));
    ws.onmessage = event => {
      try { receiveOnline(JSON.parse(event.data)); } catch { /* Ignore invalid messages */ }
    };
    ws.onerror = () => {
      setError('Could not connect. Please try again.');
    };
    ws.onclose = () => {
      if (websocket.current === ws && gameRef.current.stage === 'matching') {
        updateGame(g => ({ ...g, stage: 'lobby' }));
        setError('Online play is unavailable. You can still play on this device.');
      }
    };
  }

  function advanceTurn(color, localStatus) {
    updateGame(g => ({
      ...g, turnColor: nextColor(g.colors, color),
      phase: 'roll', pendingRoll: null, sixCount: 0,
      rollingColor: null, movingPawnId: null,
      status: localStatus || `${displayName(nextColor(g.colors, color), g.mode, name)}’s turn`,
    }));
  }

  const rollDice = useCallback((color) => {
    const g = gameRef.current;
    if (g.stage !== 'playing' || g.turnColor !== color || g.phase !== 'roll') return;
    movingLock.current = false;
    if (g.mode === 'online') {
      if (g.meColor !== color) return;
      websocket.current?.send(JSON.stringify({ type: 'roll' }));
      return;
    }
    const run = generation.current;
    updateGame(old => ({ ...old, phase: 'rolling', rollingColor: color,
      status: `${displayName(color, old.mode, name)} is rolling the dice…` }));
    safeSound('dice');
    delay(() => {
      if (generation.current !== run) return;
      const dice = fairRoll();
      const current = gameRef.current;
      if (current.turnColor !== color || current.phase !== 'rolling') return;
      const consecutive = dice === 6 ? current.sixCount + 1 : 0;
      const triple = consecutive === 3;
      const legal = triple ? [] : legalPawns(current.pawns, color, dice);
      if (dice === 6 && !triple) safeSound('six');
      updateGame(old => ({
        ...old, players: old.players.map(p => p.color === color ? { ...p, diceValue: dice } : p),
        rollingColor: null, pendingRoll: legal.length ? dice : null,
        phase: legal.length ? 'select' : 'no-move',
        sixCount: triple ? 0 : consecutive,
        status: triple ? 'Three sixes in a row. This turn is over.' :
          legal.length ? `Rolled ${dice}. Choose a piece for ${displayName(color, old.mode, name)}.` :
          `Rolled ${dice}. No moves available.`,
      }));
      if (!legal.length) delay(() => {
        if (generation.current === run && gameRef.current.phase === 'no-move')
          advanceTurn(color);
      }, 650);
    }, 560);
  }, [delay, name, updateGame]);

  const movePawn = useCallback(async (pawn) => {
    const g = gameRef.current;
    if (!pawn || g.stage !== 'playing' || g.phase !== 'select' || movingLock.current ||
      g.turnColor !== pawn.color) return;
    if (g.mode === 'online') {
      if (g.meColor !== pawn.color || !legalPawns(g.pawns, pawn.color, g.pendingRoll).some(p => p.id === pawn.id)) return;
      websocket.current?.send(JSON.stringify({ type: 'move', pawnId: pawn.id }));
      return;
    }
    const move = projectedMove(g.pawns, pawn.id, g.pendingRoll);
    if (!move) return;
    movingLock.current = true;
    const run = generation.current;
    const usedDice = g.pendingRoll;

    try {
      updateGame(old => ({ ...old, phase: 'moving', pendingRoll: null,
        movingPawnId: pawn.id, status: `${displayName(pawn.color, old.mode, name)} is moving a piece…` }));
      const stepPositions = move.from === -1 ? [0] :
        Array.from({ length: move.to - move.from }, (_, i) => move.from + i + 1);
      for (const nextPos of stepPositions) {
        await new Promise(resolve => delay(resolve, 260));
        if (generation.current !== run) return;
        updateGame(old => ({ ...old,
          pawns: old.pawns.map(p => p.id === move.pawnId ? { ...p, pos: nextPos } : p),
          movingPawnId: move.pawnId,
        }));
        safeSound('step');
        if (move.safe && nextPos === move.to) safeSound('safe');
      }
      await new Promise(resolve => delay(resolve, 260));
      if (generation.current !== run) return;
      const current = gameRef.current;
      const updated = completeMove(current.pawns, move);
      if (move.capturedIds.length) safeSound('kill');
      const won = isWinner(updated, pawn.color);
      const keepTurn = usedDice === 6 || move.capturedIds.length > 0 || move.reachedHome;

      if (won) {
        safeSound('win');
        const winPrize = current.mode === 'bots' && pawn.color === 'blue'
          ? demoPayout(current.entryFee, current.playerCount, current.feePercent ?? 10).prize
          : 0;
        let updatedWallet = readPractice() + winPrize;

        if (winPrize > 0) {
          syncStoredCoins(updatedWallet);
        }

        updateGame(old => ({
          ...old, pawns: updated, movingPawnId: null,
          stage: 'finished', phase: 'finished', winnerColor: pawn.color,
          wallet: updatedWallet,
          status: `${displayName(pawn.color, old.mode, name)} wins!`,
        }));
      } else {
        updateGame(old => ({
          ...old, pawns: updated, movingPawnId: null,
          phase: 'roll', turnColor: keepTurn ? pawn.color : nextColor(old.colors, pawn.color),
          sixCount: keepTurn ? old.sixCount : 0,
          status: keepTurn ? `${displayName(pawn.color, old.mode, name)} gets another turn!` :
            `${displayName(nextColor(old.colors, pawn.color), old.mode, name)}’s turn`,
        }));
      }
    } finally {
      movingLock.current = false;
    }
  }, [delay, name, updateGame]);

  useEffect(() => {
    if (game.stage !== 'playing' || game.mode !== 'bots' || game.turnColor === 'blue') return;
    if (game.phase === 'roll') {
      const t = setTimeout(() => rollDice(game.turnColor), 600 + Math.floor(Math.random() * 550));
      return () => clearTimeout(t);
    }
    if (game.phase === 'select') {
      const selected = chooseBotPawn(game.pawns, game.turnColor, game.pendingRoll);
      if (!selected) return;
      const t = setTimeout(() => movePawn(selected), 500 + Math.floor(Math.random() * 420));
      return () => clearTimeout(t);
    }
  }, [game.stage, game.mode, game.turnColor, game.phase, game.pawns, game.pendingRoll,
    rollDice, movePawn]);

  if(liveMode)return <BoardLive game="ludo" count={count} mode={liveMode} onBack={()=>setLiveMode(null)}/>;
  if (friends) return <FriendsLudo count={count} onBack={()=>setFriends(false)}/>;
  const payout = demoPayout(entryFee, count, feeConfig.rate ?? 10);
  if (game.stage === 'lobby') {
    return (
      <div className="ludo-lobby">
        <section className="ludo-lobby-card">
          <h1 className="ludo-lobby-title">🎲 LUDO</h1>
          <div className="ludo-small">Play-only balance • Fair game rules</div>{feeConfig.error&&<p role="status">{feeConfig.error}</p>}
          <div className="ludo-group-label">Kitne players?</div>
          <div className="ludo-segmented">
            {[2, 3, 4].map(n => (
              <button key={n} className="ludo-option" aria-pressed={count === n}
                onClick={() => setCount(n)}>{n} Players</button>
            ))}
          </div>
          <div className="ludo-group-label">Choose how to play</div>
          <div className="ludo-mode-options">
            {[
              ['online', 'Play Online', '15s matchmaking · CPU fallback'],
              ['bots', 'Bots', 'Computer rivals'],
              ['pass', 'Local Friends', 'Share one device'],
              ['friends', 'Online Friends', 'Private room on separate devices'],
            ].map(([value, label, subtitle]) => (
              <button className="ludo-option" key={value} aria-pressed={mode === value}
                onClick={() => setMode(value)}>{label}<small>{subtitle}</small></button>
            ))}
          </div>
          {mode === 'online' && (
            <label className="ludo-group-label" style={{ display: 'block' }}>
              Your display name
              <input value={name} maxLength={20} onChange={e => setName(e.target.value)}
                style={{
                  display: 'block', width: '100%', padding: 10, marginTop: 7, borderRadius: 8,
                  border: '1px solid #7285ad', background: '#18233b', color: 'white'
                }} />
            </label>
          )}
          {mode === 'bots' && (
            <>
              <div className="ludo-group-label">Entry amount (₹)</div>
              <div className="ludo-fees">
                {[0, 10, 50, 100, 200, 500, 1000].map(n => (
                  <button key={n} className="ludo-option" aria-pressed={entryFee === n}
                    onClick={() => setEntryFee(n)}>{n===0?"FREE":`₹${n}`}</button>
                ))}
              </div>
              <div className="ludo-payout">
                <div>💰 Wallet balance: <strong>₹{game.wallet}</strong></div>
                <div>Total pot: ₹{payout.pot}</div>
                <div>Practice fee ({entryFee===0?0:feeConfig.rate??"…"}%): ₹{entryFee===0||feeConfig.rate!=null?payout.fee:"…"}</div>
                <div>Winner gets: <strong>₹{entryFee===0||feeConfig.rate!=null?payout.prize:"…"}</strong></div>
              </div>
            </>
          )}
          {mode !== 'bots' && <div className="ludo-payout">
            {mode === 'online'
              ? 'Play online for free. After 15 seconds, computer players fill empty seats.'
              : mode === 'friends' ? 'Share your room code to play Ludo with friends for free.' : 'Share one phone. Each player taps the dice on their turn.'}
          </div>}
          {error && <p className="ludo-lobby-error">{error}</p>}
          <button className="ludo-play-button" type="button"
            disabled={starting||(mode==='bots'&&entryFee>0&&feeConfig.rate==null)} onClick={['friends','online'].includes(mode) ? ()=>setLiveMode(mode) : startLocal}>
            {mode === 'friends' ? 'Create / Join Room' : mode === 'online' ? 'Open Online Lobby' : `Play ${count}-Player Ludo`}
          </button>
          {typeof onExit === 'function' && (
            <button className="ludo-back-button" type="button" onClick={exitGame} style={{ width: '100%' }}>
              ← Back to Lobby
            </button>
          )}
        </section>
      </div>
    );
  }

  if (game.stage === 'matching') {
    return <div className="ludo-lobby"><div className="ludo-lobby-card">
      <h2 style={{ color: '#ffe25f' }}>Finding Real Players...</h2>
      <p>{game.waitingCount} / {game.playerCount} players connected</p>
      <p className="ludo-small">Invite a friend to join from another browser profile or device. Only invited players take part.</p>
      <button className="ludo-back-button" onClick={exitGame}>Cancel</button>
      {error && <p className="ludo-lobby-error">{error}</p>}
    </div></div>;
  }

  const isOnline = game.mode === 'online';
  const manualTurnColor = isOnline ? game.meColor : game.mode === 'bots' ? 'blue' : game.turnColor;
  const canRoll = game.stage === 'playing' && game.phase === 'roll' &&
    manualTurnColor === game.turnColor;
  const movableIds = game.stage === 'playing' && game.phase === 'select' &&
    game.turnColor === manualTurnColor
    ? legalPawns(game.pawns, game.turnColor, game.pendingRoll).map(p => p.id) : [];
  const prize = game.mode === 'bots' ? demoPayout(game.entryFee, game.playerCount, game.feePercent ?? 10).prize : null;
  const winnerName = game.players.find(p => p.color === game.winnerColor)?.name;

  return (
    <>
      <LudoScreen
        players={game.players} pawns={game.pawns} turn={game.turnColor}
        rollingColor={game.rollingColor} canRoll={canRoll} canRollColor={manualTurnColor}
        onRoll={rollDice} onPawnClick={movePawn} movableIds={movableIds}
        movingPawnId={game.movingPawnId} winner={game.winnerColor}
        onExit={exitGame} winAmount={prize}
        balance={game.mode === 'bots' ? game.wallet : null}
        status={game.status}
        modeLabel={isOnline ? 'Real Online' : game.mode === 'pass' ? 'Local Friends' : 'vs Bots'}
      />
      {game.stage === 'finished' && <div className="ludo-end-modal" role="dialog" aria-modal="true" aria-label="Match result">
        {game.winnerColor && Array.from({ length: 24 }, (_, i) => (
          <span key={i} aria-hidden="true" className="ludo-confetti" style={{
            '--left': `${3 + ((i * 37) % 94)}%`,
            '--delay': `${(i % 9) * -.31}s`,
            '--dur': `${2.2 + (i % 4) * .36}s`,
            '--drift': `${(i % 2 ? -1 : 1) * (10 + i % 23)}vw`,
            '--color': ['#ffd347', '#28dc64', '#1aa3ff', '#ff4b4b'][i % 4],
          }} />
        ))}
        <section className="ludo-end-card">
          {game.winnerColor && <img className="ludo-victory-image"
            src={`${img}/winner-${game.winnerColor}.png`}
            alt={`${winnerName || game.winnerColor} winner crown`} draggable={false} />}
          <h2>{game.winnerColor ? '🏆 WINNER!' : 'Match Finished'}</h2>
          <p className="ludo-end-name">{winnerName || game.status}</p>
          {game.mode === 'bots' && game.winnerColor && (
            game.winnerColor === 'blue'
              ? <p className="ludo-prize-pill">💰 +₹{prize}</p>
              : <p className="ludo-end-sub">Your opponent won the prize. Play again!</p>
          )}
          {game.mode === 'online' && <p className="ludo-end-sub">Online match finished.</p>}
          {game.mode === 'pass' && <p className="ludo-end-sub">Match with friends finished.</p>}
          <button className="ludo-play-button" type="button" onClick={exitGame}>Play Again 🎲</button>
        </section>
      </div>}
    </>
  );
}