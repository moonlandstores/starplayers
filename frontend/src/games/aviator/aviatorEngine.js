export const WAIT_MS = 5900;
export const CRASH_HOLD_MS = 2900;
const ROUND_LIMIT = 90;
export const round2 = (v) => Math.round((v + Number.EPSILON) * 100) / 100;
export const curve = (seconds) => round2(Math.min(100, Math.exp(Math.max(0, seconds) * 0.23)));
export const formatCredits = (value) =>
  Number(value || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function sampleCrashPoint() {
  let random = Math.random();
  try {
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      const a = new Uint32Array(1);
      crypto.getRandomValues(a);
      random = a[0] / 4294967296;
    }
  } catch { /* fallback */ }
  return round2(Math.max(1.0, Math.min(ROUND_LIMIT, Math.floor(97 / (1 - random)) / 100)));
}

function freshBet(index) {
  return {
    id: index,
    amount: index === 0 ? 20 : 10,
    status: 'idle',
    forRound: null,
    autoMode: false,
    autoTarget: 2.0,
    autoRepeat: false,
    paid: 0,
    exitMult: null,
  };
}

export function makeInitialState(credits = 1000, now = Date.now()) {
  return {
    phase: 'waiting',
    clock: now,
    phaseStarted: now,
    phaseEnds: now + WAIT_MS,
    roundId: 1,
    multiplier: 1,
    crashPoint: null,
    bets: [freshBet(0), freshBet(1)],
    credits: round2(Number(credits) || 0),
    history: [],
    records: [],
    notice: { id: 0, message: '' },
    lastWin: 0,
    totalWins: 0,
    totalFlights: 0,
  };
}

function notice(state, message) {
  return { ...state, notice: { id: state.notice.id + 1, message } };
}
function changeBet(state, id, fn) {
  return { ...state, bets: state.bets.map((b) => (b.id === id ? fn(b) : b)) };
}
function appendRecord(list, rec) {
  return [rec, ...list].slice(0, 50);
}

function settleOne(state, betId, amount, multiplier, mode = 'manual') {
  const b = state.bets.find((bet) => bet.id === betId);
  if (!b || b.status !== 'active') return state;
  const paid = round2(amount * multiplier);
  const bets = state.bets.map((bet) =>
    bet.id === betId ? { ...bet, status: 'cashed', paid, exitMult: multiplier } : bet
  );
  return {
    ...state,
    bets,
    credits: round2(state.credits + paid),
    lastWin: paid,
    totalWins: state.totalWins + 1,
    records: appendRecord(state.records, {
      id: `${state.roundId}-${betId}`,
      round: state.roundId,
      amount,
      paid,
      multiplier,
      result: 'cashout',
      mode,
    }),
    notice: {
      id: state.notice.id + 1,
      message: `Panel ${betId + 1} • Cashed out ₹${formatCredits(paid)} at ${multiplier.toFixed(2)}x`,
    },
  };
}

export function aviatorReducer(state, action) {
  const now = action.now ?? Date.now();
  switch (action.type) {
    case 'SYNC_SERVER': {
      const round = action.round;
      if (!round || !['waiting', 'flying', 'crashed'].includes(round.phase) || !Number.isInteger(round.roundId)) {
        return state;
      }
      if (round.roundId < state.roundId) return state;

      // Agar current round crash ho chuka hai, toh usi roundId ke stale 'flying' packet se wapas mat jaayein
      if (state.phase === 'crashed' && round.roundId === state.roundId && round.phase === 'flying') {
        return {
          ...state,
          clock: round.serverNow || round.serverTime || now,
          history: Array.isArray(round.history) ? round.history.slice(0, 25) : state.history,
        };
      }

      let bets = state.bets;
      let credits = state.credits;
      let history = state.history;
      let totalFlights = state.totalFlights;
      let records = state.records;
      let lastWin = state.lastWin;
      let totalWins = state.totalWins;

      if (Array.isArray(round.history)) history = round.history.slice(0, 25);
      if (state.phase === 'waiting' && round.phase === 'flying') {
        bets = bets.map((b) => (b.status === 'queued' && b.forRound === round.roundId ? { ...b, status: 'active' } : b));
      }
      if (round.phase === 'flying') {
        let settled = { ...state, bets, credits, records, lastWin, totalWins };
        for (const bet of bets) {
          if (bet.status === 'active' && bet.autoMode && round.multiplier >= bet.autoTarget) {
            settled = settleOne(settled, bet.id, bet.amount, bet.autoTarget, 'auto');
          }
        }
        bets = settled.bets;
        credits = settled.credits;
        records = settled.records;
        lastWin = settled.lastWin;
        totalWins = settled.totalWins;
      }
      if (state.phase === 'flying' && round.phase === 'crashed') {
        let settled = { ...state, bets, credits, records, lastWin, totalWins };
        for (const bet of bets) {
          if (bet.status === 'active' && bet.autoMode && bet.autoTarget < round.multiplier) {
            settled = settleOne(settled, bet.id, bet.amount, bet.autoTarget, 'auto');
          }
        }
        bets = settled.bets;
        credits = settled.credits;
        records = settled.records;
        lastWin = settled.lastWin;
        totalWins = settled.totalWins;
        bets = bets.map((b) => (b.status === 'active' ? { ...b, status: 'lost', paid: 0, exitMult: null } : b));
        totalFlights += 1;
      }
      if (state.phase === 'crashed' && round.phase === 'waiting' && round.roundId > state.roundId) {
        bets = bets.map((b) => {
          if (b.status === 'queued') return b;
          if (b.autoRepeat && (b.status === 'cashed' || b.status === 'lost') && credits >= b.amount) {
            credits = round2(credits - b.amount);
            return { ...b, forRound: round.roundId, status: 'queued', paid: 0, exitMult: null };
          }
          return { ...b, status: 'idle', forRound: null, paid: 0, exitMult: null };
        });
      }

      const nextCrashPoint =
        round.phase === 'crashed'
          ? round.multiplier
          : typeof round.crashPoint === 'number'
            ? round.crashPoint
            : round.phase === 'waiting'
              ? null
              : state.crashPoint;

      const sameFlyingRound = state.phase === 'flying' && round.phase === 'flying' && round.roundId === state.roundId;
      const nextMultiplier =
        round.phase === 'waiting'
          ? 1
          : round.phase === 'crashed'
            ? round.multiplier
            : sameFlyingRound
              ? Math.max(state.multiplier || 1, round.multiplier || 1)
              : round.multiplier;

      return {
        ...state,
        phase: round.phase,
        roundId: round.roundId,
        multiplier: nextMultiplier,
        phaseStarted: sameFlyingRound && state.phaseStarted ? state.phaseStarted : round.phaseStarted,
        phaseEnds: round.phaseEnds,
        clock: round.serverNow || round.serverTime || now,
        crashPoint: nextCrashPoint,
        bets,
        credits,
        history,
        totalFlights,
        records,
        lastWin,
        totalWins,
      };
    }
    case 'SET_CREDITS': {
      const nextCredits = round2(Number(action.credits));
      if (!Number.isFinite(nextCredits) || nextCredits < 0 || state.credits === nextCredits) return state;
      return { ...state, credits: nextCredits };
    }
    case 'TICK': {
      if (state.phase === 'waiting') {
        if (now < state.phaseEnds) return { ...state, clock: now };
        return {
          ...state,
          phase: 'flying',
          phaseStarted: now,
          multiplier: 1,
          crashPoint: action.crashPoint ?? sampleCrashPoint(),
          bets: state.bets.map((b) =>
            b.status === 'queued' && b.forRound === state.roundId ? { ...b, status: 'active' } : b
          ),
        };
      }
      if (state.phase === 'flying') {
        const elapsed = Math.max(0, (now - state.phaseStarted) / 1000);
        const rawMult = curve(elapsed);
        const nextMult = Math.max(state.multiplier || 1, rawMult);
        let result = state;
        for (const bet of state.bets) {
          if (
            bet.status === 'active' &&
            bet.autoMode &&
            state.crashPoint != null &&
            bet.autoTarget < state.crashPoint &&
            nextMult >= bet.autoTarget
          ) {
            result = settleOne(result, bet.id, bet.amount, bet.autoTarget, 'auto');
          }
        }
        const reachedCrash =
          (state.crashPoint != null && nextMult >= state.crashPoint) || elapsed > 22;

        if (!reachedCrash) {
          return result.multiplier === nextMult ? result : { ...result, multiplier: nextMult, clock: now };
        }

        if (action.serverManaged) {
          return { ...result, multiplier: Math.min(state.crashPoint ?? nextMult, nextMult), clock: now };
        }

        const point = state.crashPoint ?? nextMult;
        const remainingBets = result.bets.map((b) =>
          b.status === 'active' ? { ...b, status: 'lost', paid: 0 } : b
        );
        let records = result.records;
        for (const bet of result.bets) {
          if (bet.status === 'active') {
            records = appendRecord(records, {
              id: `${state.roundId}-${bet.id}`,
              round: state.roundId,
              amount: bet.amount,
              paid: 0,
              multiplier: point,
              result: 'lost',
              mode: 'manual',
            });
          }
        }
        return {
          ...result,
          bets: remainingBets,
          records,
          phase: 'crashed',
          phaseStarted: now,
          phaseEnds: now + CRASH_HOLD_MS,
          multiplier: point,
          totalFlights: state.totalFlights + 1,
          history: [{ id: state.roundId, mult: point }, ...state.history].slice(0, 25),
        };
      }
      if (!action.serverManaged && state.phase === 'crashed' && now >= state.phaseEnds) {
        let credits = state.credits;
        const nextId = state.roundId + 1;
        const bets = state.bets.map((b) => {
          if (b.status === 'queued') return b;
          if (b.autoRepeat && (b.status === 'cashed' || b.status === 'lost') && credits >= b.amount) {
            credits = round2(credits - b.amount);
            return { ...b, forRound: nextId, status: 'queued', paid: 0, exitMult: null };
          }
          return { ...b, status: 'idle', forRound: null, paid: 0, exitMult: null };
        });
        return {
          ...state,
          credits,
          bets,
          clock: now,
          roundId: nextId,
          phase: 'waiting',
          phaseStarted: now,
          phaseEnds: now + WAIT_MS,
          multiplier: 1,
          crashPoint: null,
        };
      }
      return state;
    }
    case 'SET_AMOUNT': {
      const amount = round2(Number(action.amount));
      if (!Number.isFinite(amount) || amount < 1 || amount > 10000) return state;
      return changeBet(state, action.id, (b) =>
        b.status === 'idle' || b.status === 'lost' || b.status === 'cashed' ? { ...b, amount } : b
      );
    }
    case 'SET_AUTO_MODE':
      return changeBet(state, action.id, (b) => ({ ...b, autoMode: Boolean(action.enabled) }));
    case 'SET_AUTO_TARGET': {
      const target = round2(Number(action.value));
      if (!Number.isFinite(target) || target < 1.01 || target > 100) return state;
      return changeBet(state, action.id, (b) => ({ ...b, autoTarget: target }));
    }
    case 'SET_AUTO_REPEAT':
      return changeBet(state, action.id, (b) => ({ ...b, autoRepeat: Boolean(action.enabled) }));
    case 'PLACE': {
      const b = state.bets.find((bet) => bet.id === action.id);
      if (!b || b.status === 'queued' || b.status === 'active') return state;
      if (state.credits < b.amount) return notice(state, 'Your wallet balance is too low.');
      const roundId = state.phase === 'waiting' ? state.roundId : state.roundId + 1;
      const s = changeBet(state, action.id, (bet) => ({
        ...bet,
        status: 'queued',
        forRound: roundId,
        paid: 0,
        exitMult: null,
      }));
      return notice(
        { ...s, credits: round2(state.credits - b.amount) },
        `Panel ${action.id + 1} • ₹${formatCredits(b.amount)} queued for round #${roundId}`
      );
    }
    case 'CANCEL': {
      const b = state.bets.find((bet) => bet.id === action.id);
      if (!b || b.status !== 'queued') return state;
      const s = changeBet(state, action.id, (bet) => ({ ...bet, status: 'idle', forRound: null }));
      return notice(
        { ...s, credits: round2(state.credits + b.amount) },
        `Panel ${action.id + 1} • Bet cancelled; ₹${formatCredits(b.amount)} refunded`
      );
    }
    case 'CASH_OUT': {
      const b = state.bets.find((bet) => bet.id === action.id);
      if (!b || state.phase !== 'flying' || b.status !== 'active') return state;
      const current = state.crashPoint == null ? state.multiplier : curve((now - state.phaseStarted) / 1000);
      if (state.crashPoint != null && current >= state.crashPoint) return state;
      return settleOne(state, b.id, b.amount, current);
    }
    case 'RESET':
      return makeInitialState(action.credits ?? 0, now);
    default:
      return state;
  }
}
