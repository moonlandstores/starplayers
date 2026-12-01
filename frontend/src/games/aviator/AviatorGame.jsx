import { api, readCashState } from '../../practice.js';
import React, { useCallback, useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react';
import { aviatorReducer, formatCredits, liveMultiplier, makeInitialState } from './aviatorEngine.js';
import useAviatorSound from './useAviatorSound.js';
import { getSocket } from '../../socket.js';
import spinnerUrl from './assets/images/round-spinner.png';
import planeUrl from './assets/images/plane-red.png';
import logoUrl from './assets/images/aviator-logo.png';
import './AviatorGame.css';

function multColor(v) {
  return v >= 10 ? 'purple' : v >= 2 ? 'pink' : 'blue';
}

function SoundIcon({ muted = false }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="22"
      height="22"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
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

const LOBBY_DISPLAY_BASE = 813;

const flightColors = ['#398eb8', '#8450c9', '#2888de', '#e23f59', '#28b879'];
function flightColorBand(multiplier) {
  if (multiplier >= 15) return 4;
  if (multiplier >= 10) return 3;
  if (multiplier >= 5) return 2;
  return multiplier >= 2 ? 1 : 0;
}

function desktopRayPath(seconds, speedFactor = 1) {
  const step = Math.PI / 10;
  const offset = seconds * (Math.PI / 15) * speedFactor;
  const edge = (angle) => {
    const x = 86 + 1000 * Math.cos(angle);
    const y = 357 + 1000 * Math.sin(angle);
    return `${x.toFixed(2)} ${y.toFixed(2)}`;
  };
  const wedges = [];
  for (let i = 0; i < 20; i++) {
    const start = offset + i * step;
    wedges.push(`M86 357 L${edge(start)} L${edge(start + step / 2)} Z`);
  }
  return wedges.join(' ');
}

function smoothStep(u) {
  const x = Math.min(1, Math.max(0, u));
  return x * x * (3 - 2 * x);
}

// Multiplier-driven wave:
// 1x -> 2x rises up, 2x -> 3x dips down, 3x -> 4x rises up, continuing every 1x step
// with increasing horizontal speed as the multiplier climbs.
function computeFlightPose(multiplier, maxTravel) {
  const m = Math.max(1, Number(multiplier) || 1);
  const speedBoost = 1 + 0.08 * Math.min(12, Math.max(0, m - 1));

  if (m <= 1) {
    return { x: 86, y: 348, dx: 0, pitch: 0, speedBoost };
  }

  const bandStart = Math.floor(m);
  const bandFrac = smoothStep(m - bandStart);
  // Odd bandStart (1->2, 3->4, 5->6...) climbs UP; even bandStart (2->3, 4->5...) dips DOWN.
  const climbing = bandStart % 2 === 1;

  // Base altitude steps up with each band, with a crisp wave excursion inside each 1x band.
  const baseClimb = Math.min(1, (bandStart - 1) / 8);
  const waveOffset = climbing ? bandFrac * 0.42 : (1 - bandFrac) * 0.42;
  const alt = Math.min(1.18, 0.22 + 0.56 * baseClimb + waveOffset);

  // Horizontal travel accelerates smoothly as multiplier and speedBoost increase.
  const spanProgress = Math.min(1, ((m - 1) / 7) * (0.78 + 0.22 * Math.min(1.6, speedBoost)));
  const dx = maxTravel * spanProgress;
  const x = 86 + dx;
  const y = 348 - 225 * alt;

  const slopeSign = climbing ? 1 : -1;
  const rawPitch = slopeSign * (10 + 7 * Math.sin(Math.PI * bandFrac)) * Math.min(1.35, speedBoost);
  const pitch = Math.max(-20, Math.min(18, -rawPitch));

  return { x, y, dx, pitch, speedBoost };
}

function drawFlight(multiplier, image, lines, fill, maxTravel) {
  const { x, y, dx, pitch } = computeFlightPose(multiplier, maxTravel);
  const path = `M86 348 Q${86 + dx * 0.5} ${348 - (348 - y) * 0.45} ${x} ${y}`;
  for (const line of lines) line.setAttribute('d', path);
  fill.setAttribute('d', `${path} L${x} 357 Z`);
  image.style.left = `${x / 9}%`;
  image.style.top = `${y / 4.1}%`;
  image.style.transform = `translate(-24%, -56%) rotate(${pitch}deg)`;
}

function flyAway(image, finish) {
  const startX = parseFloat(image.style.left) || 0;
  const distanceX = ((130 - startX) * image.parentElement.clientWidth) / 100;
  const distanceY = (-(130 - startX) * 0.45 * image.parentElement.clientHeight) / 100;
  const pose = image.style.transform;
  const origin = performance.now();
  let frame;
  function advance(now) {
    const progress = Math.min(1, Math.max(0, (now - origin) / 420));
    const distance = progress * (0.55 + 0.45 * progress);
    image.style.transform = `translate3d(${distanceX * distance}px, ${distanceY * distance}px, 0) ${pose}`;
    if (progress < 1) frame = requestAnimationFrame(advance);
    else finish();
  }
  advance(origin);
  return () => cancelAnimationFrame(frame);
}

const bladeMask = 'M128 8H146V31H131L128 25Z M133 42H146V66H133Z';

function FlightArtwork({ flying, crashed, phaseStarted, multiplier, crashPoint, clockRef }) {
  const plane = useRef(null);
  const wasFlying = useRef(false);
  const [departed, setDeparted] = useState(false);
  const trail = useRef(null);
  const fill = useRef(null);

  useLayoutEffect(() => {
    const image = plane.current;
    if (crashed) {
      if (wasFlying.current && image) return flyAway(image, () => setDeparted(true));
      setDeparted(true);
      return;
    }
    const lines = trail.current.children;
    const area = fill.current;
    let travel = 0;
    const measure = () => {
      if (!image || !image.parentElement) return;
      const width = image.parentElement.clientWidth || 1;
      const nose = (900 * image.offsetWidth * 0.76) / width;
      travel = Math.max(0, Math.min(667, (900 - 86 - nose - 12) / 1.075));
    };
    measure();
    const round = { phase: flying ? 'flying' : 'waiting', phaseStarted, multiplier, crashPoint };
    const drawAtNow = () => {
      const m = flying ? liveMultiplier(round, readClock(clockRef)) : 1;
      drawFlight(m, image, lines, area, travel);
    };
    wasFlying.current = flying;
    image.style.visibility = 'visible';
    if (!flying) {
      drawFlight(1, image, lines, area, travel);
      return;
    }
    let frame;
    function animate() {
      drawAtNow();
      frame = requestAnimationFrame(animate);
    }
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
    observer?.observe(image.parentElement);
    animate();
    return () => {
      observer?.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [flying, crashed, phaseStarted, multiplier, crashPoint, clockRef]);

  return (
    <>
      {!crashed && (
        <svg
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', zIndex: 1, pointerEvents: 'none' }}
          viewBox="0 0 900 410"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path ref={fill} fill="url(#avTrailRed)" />
          <g ref={trail} fill="none" strokeLinecap="round">
            <path stroke="#fa1042" strokeWidth="12" opacity=".24" />
            <path stroke="#ff144c" strokeWidth="6" />
          </g>
        </svg>
      )}
      {!(crashed && departed) && (
        <div
          ref={plane}
          className="av-plane"
          aria-hidden="true"
          style={{
            animation: 'none',
            transition: 'none',
            transformOrigin: '24% 56%',
            zIndex: 2,
            filter: 'none',
            willChange: 'transform',
            aspectRatio: '150 / 74',
          }}
        >
          <svg viewBox="0 0 150 74" style={{ width: '100%', height: '100%', display: 'block' }}>
            <defs>
              <clipPath id="av-propeller-blades">
                <path d={bladeMask} />
              </clipPath>
              <clipPath id="av-propeller-body">
                <path clipRule="evenodd" d={`M0 0H150V74H0Z ${bladeMask}`} />
              </clipPath>
            </defs>
            <image href={planeUrl} width="150" height="74" clipPath="url(#av-propeller-body)" />
            <g transform="translate(135 36.5) rotate(-9)">
              <g>
                {(flying || crashed) && (
                  <animateTransform
                    attributeName="transform"
                    type="scale"
                    dur="0.34s"
                    repeatCount="indefinite"
                    values="1 1;1 .707;1 0;1 -.707;1 -1;1 -.707;1 0;1 .707;1 1"
                  />
                )}
                <g transform="rotate(9) translate(-135 -36.5)">
                  <image href={planeUrl} width="150" height="74" clipPath="url(#av-propeller-blades)" />
                </g>
              </g>
            </g>
          </svg>
        </div>
      )}
    </>
  );
}

function RoundSpinner() {
  const icon = useRef(null);
  useLayoutEffect(() => {
    const image = icon.current;
    const start = performance.now();
    let frame;
    function spin(now) {
      const degrees = (((now - start) % 1400) * 360) / 1400;
      image.style.transform = `rotate(${degrees}deg)`;
      frame = requestAnimationFrame(spin);
    }
    spin(start);
    return () => cancelAnimationFrame(frame);
  }, []);
  return (
    <img
      ref={icon}
      className="av-wait-spinner"
      src={spinnerUrl}
      alt=""
      style={{ display: 'block', transformOrigin: '50% 50%', willChange: 'transform', transition: 'none' }}
    />
  );
}

function readClock(clockRef) {
  const anchor = clockRef?.current;
  return anchor ? anchor.server + Math.max(0, performance.now() - anchor.local) : Date.now();
}

function LiveMultiplier({ phase, phaseStarted, multiplier, crashPoint, clockRef, kind = 'mult', scale = 1 }) {
  const el = useRef(null);
  useLayoutEffect(() => {
    const node = el.current;
    if (!node) return undefined;
    const round = { phase, phaseStarted, multiplier, crashPoint };
    let last = '';
    const render = () => {
      const m = liveMultiplier(round, readClock(clockRef));
      const text = kind === 'money' ? formatCredits(scale * m) : m.toFixed(2);
      if (text !== last) {
        node.textContent = text;
        last = text;
      }
    };
    render();
    if (phase !== 'flying') return undefined;
    let frame;
    const loop = () => {
      render();
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [phase, phaseStarted, multiplier, crashPoint, clockRef, kind, scale]);
  return <span ref={el} />;
}

function FlightStage({ state, timeLeft, syncedNow, clockRef }) {
  const [desktop, setDesktop] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(min-width: 761px)').matches
  );
  useEffect(() => {
    const media = window.matchMedia('(min-width: 761px)');
    const update = () => setDesktop(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  const flying = state.phase === 'flying';
  const crashed = state.phase === 'crashed';
  const waitDuration = state.phaseEnds - state.phaseStarted;
  const waitFraction = waitDuration > 0 ? Math.min(1, Math.max(0, (timeLeft * 1000) / waitDuration)) : 0;
  const elapsed = flying ? Math.max(0, (syncedNow - (state.phaseStarted || syncedNow)) / 1000) : 0;
  const currentMult = flying ? liveMultiplier(state, syncedNow) : state.multiplier;
  const speedFactor = 1 + 0.08 * Math.min(12, Math.max(0, currentMult - 1));

  return (
    <section className={`av-arena ${flying ? 'av-arena-flying' : ''}`} aria-label="Live animated flight chart">
      <div className="av-arena-heading">
        <span className="av-fun-badge">LIVE MODE</span>
        <span className="av-demo-chip">₹ BALANCE SYNCED</span>
      </div>
      <div className="av-plot">
        <svg viewBox="0 0 900 410" preserveAspectRatio="none" className="av-chart" aria-hidden="true">
          <defs>
            <linearGradient id="avTrailRed" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#ff1148" stopOpacity=".68" />
              <stop offset="1" stopColor="#ff1148" stopOpacity=".06" />
            </linearGradient>
            {flightColors.map((color, index) => (
              <radialGradient key={color} id={`avFlightTint${index}`} cx="50%" cy="48%" r="55%">
                <stop offset="0" stopColor={color} stopOpacity=".74" />
                <stop offset=".45" stopColor={color} stopOpacity=".38" />
                <stop offset="1" stopColor={color} stopOpacity="0" />
              </radialGradient>
            ))}
          </defs>
          {desktop && flying && (
            <g className="av-takeoff-reveal" aria-hidden="true">
              <rect width="900" height="410" fill="#080e14" />
              <path d={desktopRayPath(elapsed, speedFactor)} fill="#142029" />
            </g>
          )}
          {flightColors.map((color, index) => (
            <rect
              key={color}
              width="900"
              height="410"
              fill={`url(#avFlightTint${index})`}
              style={{
                opacity: flying && index === flightColorBand(currentMult) ? 1 : 0,
                transition: 'opacity 1200ms ease-in-out',
              }}
            />
          ))}
          <line x1="72" y1="28" x2="72" y2="361" stroke="#315666" strokeWidth="2" opacity=".5" />
          <line x1="72" y1="361" x2="884" y2="361" stroke="#315666" strokeWidth="2" opacity=".55" />
          {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => (
            <circle key={`x-${i}`} cx={87 + i * 87} cy="382" r="4.4" fill="#f5f7f9" />
          ))}
          {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
            <circle key={`y-${i}`} cx="47" cy={345 - i * 43} r="4.4" fill="#27aaff" />
          ))}
        </svg>
        <FlightArtwork
          key={state.roundId}
          flying={flying}
          crashed={crashed}
          phaseStarted={state.phaseStarted}
          multiplier={state.multiplier}
          crashPoint={state.crashPoint}
          clockRef={clockRef}
        />
        {state.phase === 'waiting' && (
          <div className="av-center-state av-ready">
            <RoundSpinner />
            <div className="av-ready-title">WAITING FOR NEXT ROUND</div>
            <div
              className="av-progress"
              role="progressbar"
              aria-label="Time until takeoff"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(waitFraction * 100)}
              aria-valuetext={`${Math.ceil(timeLeft)} seconds remaining`}
              style={{ width: 'min(190px, 60%)', height: 6, background: '#344b75', border: 0 }}
            >
              <span
                style={{
                  width: '100%',
                  transformOrigin: 'left center',
                  transform: `scaleX(${waitFraction})`,
                  transition: 'transform 80ms linear',
                  background: '#ff3059',
                }}
              />
            </div>
          </div>
        )}
        {flying && (
          <div className="av-center-state av-multiplier av-takeoff-reveal">
            <strong>
              <LiveMultiplier
                phase={state.phase}
                phaseStarted={state.phaseStarted}
                multiplier={state.multiplier}
                crashPoint={state.crashPoint}
                clockRef={clockRef}
              />
              <span>x</span>
            </strong>
          </div>
        )}
        {crashed && (
          <div className="av-center-state av-crashed">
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

function parseAutoTarget(text) {
  const normalized = text.trim().replace(',', '.');
  if (!/^\d+(?:\.\d{0,2})?$/.test(normalized)) return null;
  const value = Number(normalized);
  return value >= 1.01 && value <= 100 ? value : null;
}

function BetPanel({ cashMode, connected, panel, phase, phaseStarted, multiplier, crashPoint, onAction, play, getNow, clockRef }) {
  const [targetDraft, setTargetDraft] = useState(null);
  const [showTargetError, setShowTargetError] = useState(false);
  const targetText = targetDraft ?? String(panel.autoTarget);
  const target = parseAutoTarget(targetText);

  function commitTarget() {
    if (targetDraft === null) return;
    if (target === null) {
      setShowTargetError(true);
      return;
    }
    onAction({ type: 'SET_AUTO_TARGET', id: panel.id, value: target });
    setTargetDraft(null);
    setShowTargetError(false);
  }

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
    ? cashMode
      ? 'BET ACCEPTED'
      : 'CANCEL'
    : active
      ? 'CASH OUT'
      : cashed
        ? 'CASHED OUT'
        : lost && phase === 'crashed'
          ? 'LOST'
          : phase === 'flying' || phase === 'crashed'
            ? cashMode
              ? 'WAIT FOR NEXT ROUND'
              : 'BET NEXT ROUND'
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
  const disabled =
    (cashMode && (queued || (!active && phase !== 'waiting'))) ||
    !connected ||
    cashed ||
    (lost && phase === 'crashed') ||
    (panel.autoMode && !queued && !active && target === null);

  function clickAction() {
    if (disabled) return;
    if (panel.autoMode && !queued && !active) commitTarget();
    onAction({
      type: queued ? (cashMode ? 'BET ACCEPTED' : 'CANCEL') : active ? 'CASH_OUT' : 'PLACE',
      id: panel.id,
      target,
      now: getNow(),
    });
    if (!queued && !active) play('tap');
  }

  return (
    <section className={`av-bet-panel ${active ? 'av-active-bet' : ''}`} aria-label={`Bet panel ${panel.id + 1}`}>
      <div className="av-bet-top">
        <span className="av-bet-number">0{panel.id + 1}</span>
        <div className="av-bet-tabs">
          <button
            type="button"
            disabled={cashMode && locked}
            className={!panel.autoMode ? 'av-tab-selected' : ''}
            onClick={() => onAction({ type: 'SET_AUTO_MODE', id: panel.id, enabled: false })}
          >
            Bet
          </button>
          <button
            type="button"
            disabled={cashMode && locked}
            className={panel.autoMode ? 'av-tab-selected' : ''}
            onClick={() => onAction({ type: 'SET_AUTO_MODE', id: panel.id, enabled: true })}
          >
            Auto
          </button>
        </div>
        <span className="av-panel-id">PANEL {panel.id + 1}</span>
      </div>
      <div className="av-bet-controls">
        <div className="av-stake-area">
          <div className="av-stake-input">
            <button
              aria-label="Decrease bet"
              disabled={locked}
              onClick={() => onAction({ type: 'SET_AMOUNT', id: panel.id, amount: Math.max(1, panel.amount - 10) })}
            >
              −
            </button>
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
            <button
              aria-label="Increase bet"
              disabled={locked}
              onClick={() =>
                onAction({ type: 'SET_AMOUNT', id: panel.id, amount: Math.min(10000, panel.amount + 10) })
              }
            >
              +
            </button>
          </div>
          <div className="av-quick-amounts">
            {[20, 50, 100, 500].map((n) => (
              <button
                key={n}
                type="button"
                disabled={locked}
                onClick={() => onAction({ type: 'SET_AMOUNT', id: panel.id, amount: n })}
              >
                {n.toLocaleString('en-IN')}
              </button>
            ))}
          </div>
        </div>
        <button
          type="button"
          className={`av-primary-bet ${
            active
              ? 'av-button-cash'
              : queued
                ? 'av-button-cancel'
                : cashed
                  ? 'av-button-done'
                  : lost && phase === 'crashed'
                    ? 'av-button-lost'
                    : 'av-button-bet'
          }`}
          disabled={disabled}
          onClick={clickAction}
        >
          <span>{connected ? actionLabel : 'SYNCING…'}</span>
          <small>
            {active && connected ? (
              <>
                ₹
                <LiveMultiplier
                  phase={phase}
                  phaseStarted={phaseStarted}
                  multiplier={multiplier}
                  crashPoint={crashPoint}
                  clockRef={clockRef}
                  kind="money"
                  scale={panel.amount}
                />
              </>
            ) : (
              actionDetail
            )}
          </small>
        </button>
      </div>
      {panel.autoMode && (
        <div className="av-auto-options">
          <label>
            Auto cash out{' '}
            <input
              aria-label={`Panel ${panel.id + 1} auto cashout multiplier`}
              type="text"
              inputMode="decimal"
              disabled={cashMode && locked}
              value={targetText}
              aria-invalid={showTargetError && target === null}
              onFocus={(e) => e.currentTarget.select()}
              onChange={(e) => {
                setTargetDraft(e.currentTarget.value);
                setShowTargetError(false);
              }}
              onBlur={commitTarget}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.currentTarget.blur();
              }}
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
          {showTargetError && target === null && (
            <small role="alert">Enter 1.01–100 with up to 2 decimal places.</small>
          )}
        </div>
      )}
      <div className="av-bet-foot">
        <span className={`av-dot ${active ? 'green' : queued ? 'amber' : ''}`} />
        {active
          ? 'Flight active — cash out before crash'
          : queued
            ? cashMode
              ? 'Entry confirmed'
              : 'Queued and refundable until flight starts'
            : cashed
              ? `Won at ${panel.exitMult?.toFixed(2)}x`
              : lost
                ? 'This round has ended'
                : 'Synced with lobby wallet'}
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
        <h3>YOUR BET HISTORY</h3>
        <span className="av-list-count">{state.records.length} personal records</span>
      </div>
      <div className="av-list-tabs">
        {[
          ['all', 'Recent'],
          ['my', 'My Bets'],
          ['top', 'Top Wins'],
        ].map(([id, label]) => (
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
                <td colSpan="4" className="av-no-records">
                  No rounds yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="av-table-note">
        {state.cashMode ? 'Your confirmed round results.' : 'Only your own bets are shown here.'}
      </p>
    </section>
  );
}

export default function AviatorGame({
  cashMode = false,
  onExit,
  walletCoins,
  onWalletChange,
  initialDemoCredits = 1000,
}) {
  const startingCoins = typeof walletCoins === 'number' ? walletCoins : initialDemoCredits;
  const [state, dispatch] = useReducer(aviatorReducer, startingCoins, (credits) => ({
    ...makeInitialState(cashMode ? 0 : credits),
    cashMode,
  }));
  const [sharedConnected, setSharedConnected] = useState(false);
  const [sharedPlayers, setSharedPlayers] = useState(0);
  const { enabled, setEnabled, musicEnabled, setMusicEnabled, play, stop } = useAviatorSound();
  const [menuOpen, setMenuOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [histOpen, setHistOpen] = useState(false);
  const lastPhase = useRef(state.phase);
  const flightHeard = useRef(null);
  const lastStatuses = useRef(state.bets.map((b) => b.status));
  const lastSyncedCredits = useRef(state.credits);
  const playedCountdown = useRef(-1);
  const clockAnchor = useRef(null);
  const [syncedNow, setSyncedNow] = useState(() => Date.now());
  const timeLeft =
    state.phase === 'waiting' ? Math.max(0, ((state.phaseEnds || syncedNow) - syncedNow) / 1000) : 0;
  const getNow = useCallback(() => readClock(clockAnchor), []);

  useEffect(() => {
    if (cashMode || typeof walletCoins !== 'number') return;
    if (walletCoins !== lastSyncedCredits.current) {
      lastSyncedCredits.current = walletCoins;
      dispatch({ type: 'SET_CREDITS', credits: walletCoins });
    }
  }, [cashMode, walletCoins]);

  useEffect(() => {
    if (cashMode || state.credits === lastSyncedCredits.current) return;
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
  }, [cashMode, state.credits, onWalletChange]);

  useEffect(() => {
    const socket = getSocket();
    if (!socket) return undefined;

    const watch = () => socket.emit('aviator:live:watch');
    const onDisconnect = () => setSharedConnected(false);
    const onState = (round) => {
      if (!round?.streamId || !Number.isFinite(round.serverNow)) return;
      const previous = clockAnchor.current;
      const local = performance.now();
      if (previous && previous.stream === round.streamId && round.serverNow < previous.packet) return;
      const predicted = previous ? previous.server + local - previous.local : round.serverNow;
      const sameStream = previous && previous.stream === round.streamId;
      const server =
        sameStream && predicted - round.serverNow < 250
          ? Math.max(predicted, round.serverNow)
          : round.serverNow;
      clockAnchor.current = { server, local, packet: round.serverNow, stream: round.streamId };
      setSyncedNow(server);
      dispatch({ type: 'SYNC_SERVER', round });
      setSharedPlayers(Math.max(0, Math.trunc(Number(round.playersOnline) || 0)));
      setSharedConnected(true);
    };
    socket.on('connect', watch);
    socket.on('aviator:live:state', onState);
    socket.on('disconnect', onDisconnect);
    socket.on('connect_error', onDisconnect);
    if (socket.connected) watch();
    else socket.connect();

    return () => {
      if (socket.connected) socket.emit('aviator:live:leave');
      socket.off('connect', watch);
      socket.off('aviator:live:state', onState);
      socket.off('disconnect', onDisconnect);
      socket.off('connect_error', onDisconnect);
    };
  }, []);

  useEffect(() => {
    let rafId = 0;
    let lastTick = 0;

    const loop = (perfNow) => {
      if (perfNow - lastTick >= 33) {
        lastTick = perfNow;
        const anchor = clockAnchor.current;
        if (anchor) setSyncedNow(anchor.server + Math.max(0, perfNow - anchor.local));
      }
      rafId = window.requestAnimationFrame(loop);
    };

    rafId = window.requestAnimationFrame(loop);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  useEffect(() => {
    const flightId = `${state.streamId}/${state.roundId}`;
    if (state.phase === 'flying') flightHeard.current = flightId;
    if (lastPhase.current === state.phase) return;
    if (state.phase === 'flying') {
      play('takeoff');
      play('engine');
      stop('ambient');
    }
    if (state.phase === 'crashed') {
      stop('engine');
      if (flightHeard.current === flightId && lastPhase.current === 'flying') play('crash');
      flightHeard.current = null;
      if (musicEnabled) play('ambient');
    }
    if (state.phase === 'waiting') {
      stop('engine');
      play('ready');
      if (musicEnabled) play('ambient');
    }
    lastPhase.current = state.phase;
  }, [state.phase, state.roundId, state.streamId, play, stop, musicEnabled]);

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

  const [cashReady, setCashReady] = useState(null);
  const [busy, setBusy] = useState([]);
  const pending = useRef(new Set());
  const requestSeq = useRef(0);
  const attempt = useRef(new Map());

  async function syncCash() {
    const seq = ++requestSeq.current;
    try {
      const data = await readCashState();
      if (seq !== requestSeq.current) return;
      dispatch({ type: 'SYNC_SERVER', round: data.round });
      dispatch({ type: 'CASH_ACCOUNT', snapshot: data });
      setCashReady(data.round.roundId);
    } catch {
      if (seq === requestSeq.current) setCashReady(null);
    }
  }

  useEffect(() => {
    if (!cashMode) return;
    let alive = true;
    let timer;
    async function poll() {
      await syncCash();
      if (alive) timer = setTimeout(poll, 1500);
    }
    poll();
    window.addEventListener('focus', syncCash);
    return () => {
      alive = false;
      requestSeq.current++;
      clearTimeout(timer);
      window.removeEventListener('focus', syncCash);
    };
  }, [cashMode, sharedConnected, state.roundId]);

  async function action(a) {
    if (!cashMode || !['PLACE', 'CASH_OUT', 'CANCEL'].includes(a.type)) {
      dispatch(a);
      return;
    }
    if (a.type === 'CANCEL' || pending.current.has(a.id) || cashReady !== state.roundId) return;
    const panel = state.bets[a.id];
    pending.current.add(a.id);
    setBusy([...pending.current]);
    const payload = { panel: a.id + 1, roundId: state.roundId };
    try {
      if (a.type === 'PLACE') {
        payload.stakePaise = Math.round(panel.amount * 100);
        payload.autoTargetHundredths = panel.autoMode ? Math.round((a.target ?? panel.autoTarget) * 100) : null;
        await api('/cash/aviator/bet', payload);
      } else {
        await api('/cash/aviator/cashout', payload);
      }
    } catch (e) {
      dispatch({ type: 'CASH_NOTICE', message: e.message });
    } finally {
      await syncCash();
      pending.current.delete(a.id);
      setBusy([...pending.current]);
    }
  }

  useEffect(() => {
    if (!cashMode || !sharedConnected || cashReady !== state.roundId || state.phase !== 'waiting') return;
    for (const b of state.bets) {
      if (!b.autoMode || !b.autoRepeat || b.status !== 'idle' || attempt.current.get(b.id) === state.roundId) {
        continue;
      }
      attempt.current.set(b.id, state.roundId);
      action({ type: 'PLACE', id: b.id });
    }
  }, [cashMode, sharedConnected, cashReady, state.roundId, state.phase, state.bets]);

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

  const recent = state.history.map((i) => i.mult);

  return (
    <div className="av-root">
      <div className="av-app">
        <header className="av-header">
          <div className="av-brand">
            <img src={logoUrl} alt="Aviator" />
          </div>
          <div className="av-header-right">
            <div className="av-demo-balance">
              <span>{formatCredits(state.credits)}</span>
              <small>INR</small>
            </div>
            <button
              type="button"
              className="av-menu-button"
              onClick={() => {
                play('tap');
                setMenuOpen((v) => !v);
              }}
              aria-label="Game menu"
              aria-expanded={menuOpen}
              aria-controls={menuOpen ? 'av-game-menu' : undefined}
            >
              ☰
            </button>
          </div>
          {menuOpen && (
            <div className="av-menu" id="av-game-menu">
              <button
                type="button"
                className="av-menu-sound"
                aria-label="Sound effects"
                aria-pressed={enabled}
                onClick={toggleSound}
              >
                <SoundIcon muted={!enabled} /> Sound {enabled ? 'ON' : 'OFF'}
              </button>
              <button
                onClick={() => {
                  setMenuOpen(false);
                  setHelpOpen(true);
                }}
              >
                ⓘ How to play
              </button>
              <button
                onClick={() => {
                  setMenuOpen(false);
                  setHistOpen(true);
                }}
              >
                ◷ Round history
              </button>
              <button onClick={() => setMusicEnabled((v) => !v)}>
                {musicEnabled ? '♫ Music: ON' : '♫ Music: OFF'}
              </button>
              <button onClick={exitGame}>← Back to lobby</button>
            </div>
          )}
        </header>
        <div className="av-body">
          <div className="av-main">
            <div className="av-history">
              <div className="av-history-scroll">
                {recent.map((m, i) => (
                  <span key={`${i}-${m}`} className={`av-h-chip av-chip-${multColor(m)}`}>
                    {m.toFixed(2)}x
                  </span>
                ))}
              </div>
              <button
                type="button"
                className="av-history-toggle"
                onClick={() => setHistOpen(true)}
                aria-label="See round history"
              >
                ◴ <span>▼</span>
              </button>
            </div>
            {sharedConnected ? (
              <FlightStage state={state} timeLeft={timeLeft} syncedNow={syncedNow} clockRef={clockAnchor} />
            ) : (
              <section className="av-arena av-plot">
                <div className="av-center-state av-ready-title" role="status">
                  Connecting to live round…
                </div>
              </section>
            )}
            <div className="av-bet-grid">
              {state.bets.map((panel) => (
                <BetPanel
                  cashMode={cashMode}
                  connected={sharedConnected && (!cashMode || (cashReady === state.roundId && !busy.includes(panel.id)))}
                  key={panel.id}
                  panel={panel}
                  phase={state.phase}
                  phaseStarted={state.phaseStarted}
                  multiplier={state.multiplier}
                  crashPoint={state.crashPoint}
                  onAction={action}
                  play={play}
                  getNow={getNow}
                  clockRef={clockAnchor}
                />
              ))}
            </div>
            <DemoBetList state={state} />
          </div>
          <aside className="av-side">
            <div className="av-aside-card">
              <div className="av-aside-heading">
                <span className="av-pulse" /> SHARED LIVE FLIGHT{' '}
                <small>{sharedConnected ? `${LOBBY_DISPLAY_BASE + sharedPlayers} TOTAL` : 'CONNECTING'}</small>
              </div>
              <div className="av-large-mult">
                <LiveMultiplier
                  phase={state.phase}
                  phaseStarted={state.phaseStarted}
                  multiplier={state.multiplier}
                  crashPoint={state.crashPoint}
                  clockRef={clockAnchor}
                />
                <small>x</small>
              </div>
              <p>
                {state.phase === 'flying'
                  ? 'Plane is flying. Cash out before it flies away.'
                  : state.phase === 'crashed'
                    ? 'The plane has flown away.'
                    : 'Place a bet before takeoff.'}
              </p>
            </div>
            <div className="av-aside-card av-stats">
              <div className="av-aside-heading">◷ RECENT ROUNDS</div>
              <div className="av-aside-chips">
                {recent.slice(0, 12).map((m, i) => (
                  <span key={i} className={`av-h-chip av-chip-${multColor(m)}`}>
                    {m.toFixed(2)}x
                  </span>
                ))}
              </div>
              <p>
                {state.history.length
                  ? 'Recent shared round outcomes'
                  : sharedConnected
                    ? 'Waiting for the first shared result'
                    : 'Connecting to shared rounds'}
              </p>
            </div>
            <div className="av-aside-card">
              <div className="av-aside-heading">✦ SESSION STATS</div>
              <div className="av-stat-row">
                <span>Completed rounds</span>
                <b>{state.totalFlights}</b>
              </div>
              {cashMode && state.lastPayout && (
                <div className="av-stat-row">
                  <span>Last payout</span>
                  <b>₹{formatCredits(state.lastPayout.deltaPaise / 100)}</b>
                </div>
              )}
              <div className="av-stat-row">
                <span>Successful cash-outs</span>
                <b>{state.totalWins}</b>
              </div>
              <div className="av-stat-row">
                <span>Wallet balance</span>
                <b>₹{formatCredits(state.credits)}</b>
              </div>
              <button className="av-info-button" onClick={() => setHelpOpen(true)}>
                GAME RULES
              </button>
            </div>
          </aside>
        </div>
        <footer className="av-footer">
          <span>StarPlayers Aviator</span>
          <span>Connected to wallet balance</span>
        </footer>
      </div>
      {state.notice.message && (
        <div key={state.notice.id} className="av-toast" role="status">
          {state.notice.message}
        </div>
      )}
      {helpOpen && (
        <div
          className="av-modal-cover"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setHelpOpen(false);
          }}
        >
          <section className="av-modal" role="dialog" aria-modal="true" aria-label="How Aviator works">
            <button className="av-close" aria-label="Close" onClick={() => setHelpOpen(false)}>
              ×
            </button>
            <h2>HOW TO PLAY</h2>
            <ol>
              <li>Choose an amount on either of the two independent panels.</li>
              <li>
                Tap <b>BET</b> while the next flight is waiting.{' '}
                {cashMode ? 'Accepted entries are final.' : 'You can cancel queued bets before takeoff.'}
              </li>
              <li>
                After takeoff, the multiplier increases. Tap <b>CASH OUT</b> before the plane flies away.
              </li>
              <li>
                Use <b>Auto</b> to set a cash-out multiplier and optionally repeat a bet on the next round.
              </li>
            </ol>
            <button className="av-info-button" onClick={() => setHelpOpen(false)}>
              LET'S PLAY
            </button>
          </section>
        </div>
      )}
      {histOpen && (
        <div
          className="av-modal-cover"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setHistOpen(false);
          }}
        >
          <section className="av-modal" role="dialog" aria-modal="true" aria-label="Flight history">
            <button className="av-close" aria-label="Close" onClick={() => setHistOpen(false)}>
              ×
            </button>
            <h2>ROUND HISTORY</h2>
            <div className="av-modal-chips">
              {recent.map((m, i) => (
                <span key={i} className={`av-h-chip av-chip-${multColor(m)}`}>
                  {m.toFixed(2)}x
                </span>
              ))}
            </div>
            <button className="av-info-button" onClick={() => setHistOpen(false)}>
              CLOSE
            </button>
          </section>
        </div>
      )}
    </div>
  );
}