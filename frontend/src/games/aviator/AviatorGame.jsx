import React, { useEffect, useReducer, useRef, useState } from 'react';
import { aviatorReducer, formatCredits, makeInitialState } from './aviatorEngine.js';
import useAviatorSound from './useAviatorSound.js';
import { getSocket } from '../../socket.js';
import planeUrl from './assets/images/plane-red.png';
import logoUrl from './assets/images/aviator-logo.png';
import burstUrl from './assets/images/crash-burst.png';
import './AviatorGame.css';

const DEMO_MULTIPLIERS = [5.96, 1.13, 13.40, 1.33, 16.82, 1.28, 2.47];
function multColor(v) {
  return v >= 10 ? 'purple' : v >= 2 ? 'pink' : 'blue';
}

function SoundIcon({ muted = false }) {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M11 5 6 9H3v6h3l5 4V5Z" />
      {muted ? (
        <path d="m16 9 5 6m0-6-5 6" />
      ) : (
        <>
          <path d="M15.5 8.5a5 5 0 0 1 0 7" />
          <path d="M18 5.5a9 9 0 0 1 0 13" />
        </>
      )}
    </svg>
  );
}

function FlightStage({ state, timeLeft, syncedNow }) {
  const flying = state.phase === 'flying';
  const crashed = state.phase === 'crashed';
  const elapsed = flying ? Math.max(0, (syncedNow - (state.phaseStarted || syncedNow)) / 1000) : 0;
  const multProgress = Math.min(1, Math.log10(Math.max(1, state.multiplier)) / 2);
  const x = flying ? Math.min(820, 87 + elapsed * 58) : 87;
  const y = flying ? Math.max(54, 348 - multProgress * 275 - Math.min(45, elapsed * 6)) : 356;
  const cp1x = 87 + (x - 87) * 0.45;
  const cp1y = 354;
  const cp2x = 87 + (x - 87) * 0.78;
  const cp2y = Math.min(345, y + (356 - y) * 0.25);
  const path = `M 86 357 C ${cp1x.toFixed(1)} ${cp1y}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${x.toFixed(1)} ${y.toFixed(1)}`;
  const area = `${path} L ${x.toFixed(1)} 358 L 86 358 Z`;

  return (
    <section className={`av-arena ${flying ? 'av-arena-flying' : ''}`} aria-label="Live animated flight chart">
      <div className="av-arena-heading">
        <span className="av-fun-badge">PRACTICE MODE</span>
        <span className="av-demo-chip">₹ BALANCE SYNCED</span>
      </div>
      <div className="av-plot">
        <svg viewBox="0 0 900 410" preserveAspectRatio="none" className="av-chart" aria-hidden="true">
          <defs>
            <linearGradient id="avTrailRed" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#ff1148" stopOpacity=".68" />
              <stop offset="1" stopColor="#ff1148" stopOpacity=".06" />
            </linearGradient>
          </defs>
          <line x1="72" y1="28" x2="72" y2="361" stroke="#315666" strokeWidth="2" opacity=".5" />
          <line x1="72" y1="361" x2="884" y2="361" stroke="#315666" strokeWidth="2" opacity=".55" />
          {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => (
            <circle key={`x-${i}`} cx={87 + i * 87} cy="382" r="4.4" fill="#f5f7f9" />
          ))}
          {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
            <circle key={`y-${i}`} cx="47" cy={345 - i * 43} r="4.4" fill="#27aaff" />
          ))}
          {flying && (
            <>
              <path d={area} fill="url(#avTrailRed)" />
              <path d={path} stroke="#fa1042" strokeWidth="12" opacity=".24" fill="none" />
              <path d={path} stroke="#ff144c" strokeWidth="6" fill="none" strokeLinecap="round" />
            </>
          )}
        </svg>
        {flying && (
          <img
            className="av-plane av-plane-flight"
            src={planeUrl}
            alt="Red airplane climbing as multiplier increases"
            style={{
              left: `${(x / 900) * 100}%`,
              top: `${(y / 410) * 100}%`,
              transform: 'translate3d(-50%, -50%, 0)',
              willChange: 'left, top',
            }}
          />
        )}
        {state.phase === 'waiting' && (
          <div className="av-center-state av-ready">
            <img src={planeUrl} alt="" className="av-plane-parked" />
            <div className="av-ready-title">WAITING FOR NEXT ROUND</div>
            <div className="av-ready-seconds">{Math.ceil(timeLeft)}<span>s</span></div>
            <div className="av-progress"><span style={{ width: `${Math.min(100, Math.max(0, (timeLeft / 5.9) * 100))}%` }} /></div>
          </div>
        )}
        {flying && (
          <div className="av-center-state av-multiplier">
            <span className="av-multiplier-label">LIVE MULTIPLIER</span>
            <strong>{state.multiplier.toFixed(2)}<span>x</span></strong>
          </div>
        )}
        {crashed && (
          <div className="av-center-state av-crashed">
            <img src={burstUrl} alt="" />
            <span>FLEW AWAY!</span>
            <strong>{state.multiplier.toFixed(2)}x</strong>
          </div>
        )}
        <div className="av-plot-footer">
          <span>● ROUND #{state.roundId}</span>
          <span>{flying ? '● FLIGHT ACTIVE' : crashed ? '● ROUND OVER' : '● BETTING OPEN'}</span>
        </div>
      </div>
    </section>
  );
}

function BetPanel({ panel, phase, multiplier, onAction, play, syncedNow }) {
  const [amountInput, setAmountInput] = useState(String(panel.amount));
  useEffect(() => {
    setAmountInput(String(panel.amount));
  }, [panel.amount]);

  const locked = panel.status === 'queued' || panel.status === 'active';
  const active = panel.status === 'active' && phase === 'flying';
  const queued = panel.status === 'queued';
  const cashed = panel.status === 'cashed';
  const lost = panel.status === 'lost';
  const actionLabel = queued
    ? 'CANCEL'
    : active
      ? 'CASH OUT'
      : cashed
        ? 'CASHED OUT'
        : lost && phase === 'crashed'
          ? 'LOST'
          : phase === 'flying' || phase === 'crashed'
            ? 'BET NEXT ROUND'
            : 'BET';
  const actionDetail = queued
    ? `Round #${panel.forRound}`
    : active
      ? `₹${formatCredits(panel.amount * multiplier)}`
      : cashed
        ? `₹${formatCredits(panel.paid)}`
        : lost && phase === 'crashed'
          ? 'Wait for next round'
          : `₹${formatCredits(panel.amount)}`;
  const disabled = cashed || (lost && phase === 'crashed');

  function clickAction() {
    if (disabled) return;
    onAction({ type: queued ? 'CANCEL' : active ? 'CASH_OUT' : 'PLACE', id: panel.id, now: syncedNow });
    if (!queued && !active) play('tap');
  }

  return (
    <section className={`av-bet-panel ${active ? 'av-active-bet' : ''}`} aria-label={`Bet panel ${panel.id + 1}`}>
      <div className="av-bet-top">
        <span className="av-bet-number">0{panel.id + 1}</span>
        <div className="av-bet-tabs">
          <button type="button" className={!panel.autoMode ? 'av-tab-selected' : ''} onClick={() => onAction({ type: 'SET_AUTO_MODE', id: panel.id, enabled: false })}>Bet</button>
          <button type="button" className={panel.autoMode ? 'av-tab-selected' : ''} onClick={() => onAction({ type: 'SET_AUTO_MODE', id: panel.id, enabled: true })}>Auto</button>
        </div>
        <span className="av-panel-id">PANEL {panel.id + 1}</span>
      </div>
      <div className="av-bet-controls">
        <div className="av-stake-area">
          <div className="av-stake-input">
            <button aria-label="Decrease bet" disabled={locked} onClick={() => onAction({ type: 'SET_AMOUNT', id: panel.id, amount: Math.max(1, panel.amount - 10) })}>−</button>
            <input
              aria-label={`Panel ${panel.id + 1} bet amount`}
              type="number"
              min="1"
              max="10000"
              step="1"
              inputMode="decimal"
              disabled={locked}
              value={amountInput}
              onChange={(e) => {
                setAmountInput(e.target.value);
                const v = Number(e.target.value);
                if (v >= 1 && v <= 10000) onAction({ type: 'SET_AMOUNT', id: panel.id, amount: v });
              }}
              onBlur={() => setAmountInput(String(panel.amount))}
            />
            <button aria-label="Increase bet" disabled={locked} onClick={() => onAction({ type: 'SET_AMOUNT', id: panel.id, amount: Math.min(10000, panel.amount + 10) })}>+</button>
          </div>
          <div className="av-quick-amounts">
            {[20, 50, 100, 500].map((n) => (
              <button key={n} type="button" disabled={locked} onClick={() => onAction({ type: 'SET_AMOUNT', id: panel.id, amount: n })}>
                {n.toLocaleString('en-IN')}
              </button>
            ))}
          </div>
        </div>
        <button
          type="button"
          className={`av-primary-bet ${active ? 'av-button-cash' : queued ? 'av-button-cancel' : cashed ? 'av-button-done' : lost && phase === 'crashed' ? 'av-button-lost' : 'av-button-bet'}`}
          disabled={disabled}
          onClick={clickAction}
        >
          <span>{actionLabel}</span>
          <small>{actionDetail}</small>
        </button>
      </div>
      {panel.autoMode && (
        <div className="av-auto-options">
          <label>
            Auto cash out{' '}
            <input
              aria-label={`Panel ${panel.id + 1} auto cashout multiplier`}
              type="number"
              min="1.01"
              max="100"
              step=".01"
              value={panel.autoTarget}
              onChange={(e) => onAction({ type: 'SET_AUTO_TARGET', id: panel.id, value: e.target.value })}
            />
            x
          </label>
          <label className="av-repeat">
            <input
              type="checkbox"
              checked={panel.autoRepeat}
              onChange={(e) => onAction({ type: 'SET_AUTO_REPEAT', id: panel.id, enabled: e.target.checked })}
            />{' '}
            Repeat next rounds
          </label>
        </div>
      )}
      <div className="av-bet-foot">
        <span className={`av-dot ${active ? 'green' : queued ? 'amber' : ''}`} />
        {active ? 'Flight active — cash out before crash' : queued ? 'Queued and refundable until flight starts' : cashed ? `Won at ${panel.exitMult?.toFixed(2)}x` : lost ? 'This round has ended' : 'Synced with lobby wallet'}
      </div>
    </section>
  );
}

function DemoBetList({ state }) {
  const [tab, setTab] = useState('all');
  const rows =
    tab === 'all'
      ? state.records.slice(0, 8)
      : tab === 'my'
        ? state.records
        : [...state.records].filter((r) => r.result === 'cashout').sort((a, b) => b.paid - a.paid).slice(0, 8);

  return (
    <section className="av-list-panel">
      <div className="av-list-header">
        <h3>YOUR PRACTICE BET HISTORY</h3>
        <span className="av-list-count">{state.records.length} personal records</span>
      </div>
      <div className="av-list-tabs">
        {[['all', 'Recent'], ['my', 'My Bets'], ['top', 'Top Wins']].map(([id, label]) => (
          <button key={id} type="button" onClick={() => setTab(id)} className={tab === id ? 'selected' : ''}>
            {label}
          </button>
        ))}
      </div>
      <div className="av-table-wrap">
        <table>
          <thead>
            <tr>
              <th>User</th>
              <th>Bet</th>
              <th>X</th>
              <th>Cash out</th>
            </tr>
          </thead>
          <tbody>
            {rows.length ? (
              rows.map((r, i) => (
                <tr key={r.id || i}>
                  <td>
                    <span className="av-avatar-dot">●</span>
                    You
                  </td>
                  <td>₹{formatCredits(r.amount)}</td>
                  <td className={r.multiplier && r.paid > 0 ? 'av-win-x' : ''}>
                    {r.paid > 0 && r.multiplier ? `${r.multiplier.toFixed(2)}x` : '—'}
                  </td>
                  <td className={r.paid > 0 ? 'av-win-x' : ''}>{r.paid > 0 ? '₹' + formatCredits(r.paid) : '—'}</td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan="4" className="av-no-records">No rounds yet.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="av-table-note">Only your own practice bets are shown here.</p>
    </section>
  );
}

export default function AviatorGame({ onExit, walletCoins, onWalletChange, initialDemoCredits = 1000 }) {
  const startingCoins = typeof walletCoins === 'number' ? walletCoins : initialDemoCredits;
  const [state, dispatch] = useReducer(aviatorReducer, startingCoins, (credits) => makeInitialState(credits));
  const [sharedConnected, setSharedConnected] = useState(false);
  const [sharedPlayers, setSharedPlayers] = useState(0);
  const { enabled, setEnabled, musicEnabled, setMusicEnabled, play, stop } = useAviatorSound();
  const [menuOpen, setMenuOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [histOpen, setHistOpen] = useState(false);
  const lastPhase = useRef(state.phase);
  const lastStatuses = useRef(state.bets.map((b) => b.status));
  const lastSyncedCredits = useRef(state.credits);
  const playedCountdown = useRef(-1);
  const serverOffsetRef = useRef(0);
  const sharedConnectedRef = useRef(false);
  const currentPhaseRef = useRef(state.phase);
  const currentRoundRef = useRef(state.roundId);
  const maxFlightMultRef = useRef(1);
  const [syncedNow, setSyncedNow] = useState(() => Date.now());
  const timeLeft = state.phase === 'waiting' ? Math.max(0, ((state.phaseEnds || syncedNow) - syncedNow) / 1000) : 0;

  useEffect(() => {
    sharedConnectedRef.current = sharedConnected;
  }, [sharedConnected]);

  useEffect(() => {
    currentPhaseRef.current = state.phase;
    currentRoundRef.current = state.roundId;
    if (state.phase !== 'flying') {
      maxFlightMultRef.current = 1;
    }
  }, [state.phase, state.roundId]);

  useEffect(() => {
    if (typeof walletCoins !== 'number') return;
    if (walletCoins !== lastSyncedCredits.current) {
      lastSyncedCredits.current = walletCoins;
      dispatch({ type: 'SET_CREDITS', credits: walletCoins });
    }
  }, [walletCoins]);

  useEffect(() => {
    if (state.credits === lastSyncedCredits.current) return;
    lastSyncedCredits.current = state.credits;
    if (typeof onWalletChange === 'function') {
      onWalletChange(state.credits);
    } else {
      try {
        const stored = JSON.parse(localStorage.getItem('user') || '{}');
        localStorage.setItem('user', JSON.stringify({ ...stored, coins: state.credits }));
        window.dispatchEvent(new Event('wallet:updated'));
      } catch {}
    }
  }, [state.credits, onWalletChange]);

  useEffect(() => {
    const socket = getSocket();
    if (!socket) return undefined;

    const watch = () => socket.emit('aviator:watch');
    const onConnect = () => watch();
    const onState = (round) => {
      if (!round || typeof round !== 'object') return;
      const serverTs = typeof round.serverNow === 'number' ? round.serverNow : round.serverTime;
      if (typeof serverTs === 'number') {
        serverOffsetRef.current = serverTs - Date.now();
      }
      const now = Date.now() + serverOffsetRef.current;
      setSyncedNow(now);
      setSharedConnected(true);
      setSharedPlayers(round.playersOnline || 0);

      if (currentPhaseRef.current === 'crashed' && round.roundId === currentRoundRef.current && round.phase === 'flying') {
        dispatch({ type: 'SYNC_SERVER', round });
        return;
      }

      let normalizedRound = round;
      if (round.phase === 'flying') {
        const elapsed = Math.max(0, (now - (round.phaseStarted || now)) / 1000);
        const clientMult = Math.round((Math.min(100, Math.exp(elapsed * 0.23)) + Number.EPSILON) * 100) / 100;
        const cap = typeof round.crashPoint === 'number' ? round.crashPoint : 100;
        const safeMult = Math.min(cap, Math.max(maxFlightMultRef.current, round.multiplier || 1, clientMult));
        maxFlightMultRef.current = safeMult;
        normalizedRound = { ...round, multiplier: safeMult };
      } else if (round.phase === 'crashed') {
        maxFlightMultRef.current = round.multiplier || maxFlightMultRef.current;
      }

      dispatch({ type: 'SYNC_SERVER', round: normalizedRound });
    };
    const onDisconnect = () => setSharedConnected(false);
    const onConnectError = () => setSharedConnected(false);

    if (!socket.connected) socket.connect();
    else watch();

    socket.on('connect', onConnect);
    socket.on('aviator:state', onState);
    socket.on('disconnect', onDisconnect);
    socket.on('connect_error', onConnectError);

    return () => {
      socket.off('connect', onConnect);
      socket.off('aviator:state', onState);
      socket.off('disconnect', onDisconnect);
      socket.off('connect_error', onConnectError);
    };
  }, []);

  useEffect(() => {
    let rafId = 0;
    let lastTick = 0;

    const loop = (perfNow) => {
      if (perfNow - lastTick >= 40) {
        lastTick = perfNow;
        const now = Date.now() + serverOffsetRef.current;
        setSyncedNow(now);
        dispatch({ type: 'TICK', now, serverManaged: sharedConnectedRef.current });
      }
      rafId = window.requestAnimationFrame(loop);
    };

    rafId = window.requestAnimationFrame(loop);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  useEffect(() => {
    if (lastPhase.current === state.phase) return;
    if (state.phase === 'flying') {
      play('takeoff');
      play('engine');
      stop('ambient');
    }
    if (state.phase === 'crashed') {
      stop('engine');
      play('crash');
      if (musicEnabled) play('ambient');
    }
    if (state.phase === 'waiting') {
      stop('engine');
      play('ready');
      if (musicEnabled) play('ambient');
    }
    lastPhase.current = state.phase;
  }, [state.phase, play, stop, musicEnabled]);

  useEffect(() => {
    const next = state.bets.map((b) => b.status);
    next.forEach((status, i) => {
      if (status === lastStatuses.current[i]) return;
      if (status === 'cashed') play('cashout');
      else if (status === 'queued') play('bet');
      else if (status === 'idle' && lastStatuses.current[i] === 'queued') play('cancel');
    });
    lastStatuses.current = next;
  }, [state.bets, play]);

  const secs = Math.ceil(timeLeft);
  useEffect(() => {
    if (state.phase !== 'waiting') {
      playedCountdown.current = -1;
      return;
    }
    if (secs > 0 && secs <= 3 && playedCountdown.current !== secs) {
      playedCountdown.current = secs;
      play('countdown');
    }
  }, [secs, state.phase, play]);

  function toggleSound() {
    setEnabled((v) => !v);
  }
  function exitGame() {
    if (onExit) {
      onExit();
      return;
    }
    if (window.history.length > 1) window.history.back();
    else window.location.assign('/');
  }

  const recent = state.history.length ? state.history.map((i) => i.mult) : sharedConnected ? [] : DEMO_MULTIPLIERS;

  return (
    <div className="av-root">
      <div className="av-app">
        <header className="av-header">
          <div className="av-brand">
            <img src={logoUrl} alt="Aviator" />
            <button type="button" className="av-help-btn" aria-label="How to play" onClick={() => { play('tap'); setHelpOpen(true); }}>?</button>
          </div>
          <div className="av-header-right">
            <div className="av-demo-balance">
              <span>₹{formatCredits(state.credits)}</span>
              <small>WALLET</small>
            </div>
            <button type="button" aria-label="Sound on or off" className="av-sound-button" onClick={toggleSound}>
              <SoundIcon muted={!enabled} />
            </button>
            <button type="button" className="av-menu-button" onClick={() => { play('tap'); setMenuOpen((v) => !v); }} aria-label="Open game menu">☰</button>
          </div>
          {menuOpen && (
            <div className="av-menu">
              <button onClick={() => { setMenuOpen(false); setHelpOpen(true); }}>ⓘ How to play</button>
              <button onClick={() => { setMenuOpen(false); setHistOpen(true); }}>◷ Round history</button>
              <button onClick={() => { setMusicEnabled((v) => !v); }}>{musicEnabled ? '♫ Music: ON' : '♫ Music: OFF'}</button>
              <button onClick={exitGame}>← Back to lobby</button>
            </div>
          )}
        </header>
        <div className="av-body">
          <div className="av-main">
            <div className="av-history">
              <div className="av-history-scroll">
                {recent.map((m, i) => (
                  <span key={`${i}-${m}`} className={`av-h-chip av-chip-${multColor(m)}`}>{m.toFixed(2)}x</span>
                ))}
              </div>
              <button type="button" className="av-history-toggle" onClick={() => setHistOpen(true)} aria-label="See round history">◴ <span>▼</span></button>
            </div>
            <FlightStage state={state} timeLeft={timeLeft} syncedNow={syncedNow} />
            <div className="av-bet-grid">
              {state.bets.map((panel) => (
                <BetPanel key={panel.id} panel={panel} phase={state.phase} multiplier={state.multiplier} onAction={dispatch} play={play} syncedNow={syncedNow} />
              ))}
            </div>
            <DemoBetList state={state} />
          </div>
          <aside className="av-side">
            <div className="av-aside-card">
              <div className="av-aside-heading"><span className="av-pulse" /> SHARED LIVE FLIGHT <small>{sharedConnected ? `${sharedPlayers} ONLINE` : 'CONNECTING'}</small></div>
              <div className="av-large-mult">{state.multiplier.toFixed(2)}<small>x</small></div>
              <p>{state.phase === 'flying' ? 'Plane is flying. Cash out before it flies away.' : state.phase === 'crashed' ? 'The plane has flown away.' : 'Place a bet before takeoff.'}</p>
            </div>
            <div className="av-aside-card av-stats">
              <div className="av-aside-heading">◷ RECENT ROUNDS</div>
              <div className="av-aside-chips">
                {recent.slice(0, 12).map((m, i) => (
                  <span key={i} className={`av-h-chip av-chip-${multColor(m)}`}>{m.toFixed(2)}x</span>
                ))}
              </div>
              <p>{state.history.length ? 'Recent shared round outcomes' : sharedConnected ? 'Waiting for the first shared result' : 'Example practice multipliers'}</p>
            </div>
            <div className="av-aside-card">
              <div className="av-aside-heading">✦ SESSION STATS</div>
              <div className="av-stat-row"><span>Completed rounds</span><b>{state.totalFlights}</b></div>
              <div className="av-stat-row"><span>Successful cash-outs</span><b>{state.totalWins}</b></div>
              <div className="av-stat-row"><span>Wallet balance</span><b>₹{formatCredits(state.credits)}</b></div>
              <button className="av-info-button" onClick={() => setHelpOpen(true)}>GAME RULES</button>
            </div>
          </aside>
        </div>
        <footer className="av-footer">
          <span>AZAR GAMES • AVIATOR</span>
          <span>Connected to wallet balance</span>
        </footer>
      </div>
      {state.notice.message && <div key={state.notice.id} className="av-toast" role="status">{state.notice.message}</div>}
      {helpOpen && (
        <div className="av-modal-cover" onMouseDown={(e) => { if (e.target === e.currentTarget) setHelpOpen(false); }}>
          <section className="av-modal" role="dialog" aria-modal="true" aria-label="How Aviator works">
            <button className="av-close" aria-label="Close" onClick={() => setHelpOpen(false)}>×</button>
            <h2>HOW TO PLAY</h2>
            <ol>
              <li>Choose an amount on either of the two independent panels.</li>
              <li>Tap <b>BET</b> while the next flight is waiting. You can cancel queued bets before takeoff.</li>
              <li>After takeoff, the multiplier increases. Tap <b>CASH OUT</b> before the plane flies away.</li>
              <li>Use <b>Auto</b> to set a cash-out multiplier and optionally repeat a bet on the next round.</li>
            </ol>
            <button className="av-info-button" onClick={() => setHelpOpen(false)}>LET'S PLAY</button>
          </section>
        </div>
      )}
      {histOpen && (
        <div className="av-modal-cover" onMouseDown={(e) => { if (e.target === e.currentTarget) setHistOpen(false); }}>
          <section className="av-modal" role="dialog" aria-modal="true" aria-label="Flight history">
            <button className="av-close" aria-label="Close" onClick={() => setHistOpen(false)}>×</button>
            <h2>ROUND HISTORY</h2>
            <div className="av-modal-chips">
              {recent.map((m, i) => (
                <span key={i} className={`av-h-chip av-chip-${multColor(m)}`}>{m.toFixed(2)}x</span>
              ))}
            </div>
            <button className="av-info-button" onClick={() => setHistOpen(false)}>CLOSE</button>
          </section>
        </div>
      )}
    </div>
  );
}