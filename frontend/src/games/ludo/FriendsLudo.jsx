import React, { useCallback, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { api } from '../../practice';
import LudoScreen from './LudoScreen';
import { legalPawns } from './ludoEngine';
import { ludoSound } from './ludoSound';
import './FriendsLudo.css';

const sound = (k) => {
  try {
    ludoSound[k]?.();
  } catch {}
};

function getSocketUrl() {
  if (typeof window === 'undefined') return '';
  if (window.LUDO_SOCKET_URL) return window.LUDO_SOCKET_URL;
  if (location.hostname === 'localhost' || location.hostname === '127.0.0.1') {
    return `http://${location.hostname}:5001`;
  }
  return location.origin;
}

export default function FriendsLudo({ count, onBack }) {
  const [code, setCode] = useState(() => new URLSearchParams(location.search).get('room') || '');
  const [room, setRoom] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [connected, setConnected] = useState(true);
  const [rolling, setRolling] = useState(null);

  const current = useRef(null);
  const lock = useRef(false);
  const alive = useRef(true);
  const animation = useRef(null);
  const socketRef = useRef(null);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      clearTimeout(animation.current);
      if (socketRef.current) {
        socketRef.current.removeAllListeners?.();
        socketRef.current.disconnect();
        socketRef.current = null;
      }
    };
  }, []);

  const apply = useCallback((next) => {
    if (!alive.current || !next) return;
    const data = next.room || next;
    if (!data?.code) return;

    const prev = current.current;
    if (
      prev?.code === data.code &&
      prev.revision != null &&
      data.revision != null &&
      prev.revision >= data.revision
    ) {
      return;
    }

    if (prev?.code === data.code) {
      const changed = data.players?.find(
        (p) => prev.players?.find((x) => x.color === p.color)?.diceValue !== p.diceValue
      );
      if (changed) {
        sound('dice');
        setRolling(changed.color);
        clearTimeout(animation.current);
        animation.current = setTimeout(() => setRolling(null), 420);
      }
      if (
        data.pawns?.some((p) => prev.pawns?.find((x) => x.id === p.id)?.pos !== p.pos) &&
        prev.stage === 'playing'
      ) {
        sound('step');
      }
      if (data.winner && !prev.winner) sound('win');
    }

    current.current = data;
    setRoom(data);
    setCode(data.code);
  }, []);

  const roomCode = room?.code;

  useEffect(() => {
    if (!roomCode) return;

    let fallbackTimer;
    let stopped = false;

    const socket = io(getSocketUrl(), {
      path: window.LUDO_SOCKET_PATH || '/socket.io',
      transports: ['websocket', 'polling'],
      withCredentials: true,
      reconnectionAttempts: 5,
    });
    socketRef.current = socket;

    const syncHttp = async () => {
      try {
        const next = await api('/ludo/friends/state?code=' + encodeURIComponent(roomCode));
        if (!stopped && alive.current && current.current?.code === roomCode) {
          apply(next);
          setConnected(true);
        }
      } catch (e) {
        if (!stopped && alive.current) {
          setConnected(false);
          if ([401, 403, 404].includes(e.status)) setError(e.message);
        }
      }
    };

    socket.on('connect', () => {
      if (stopped || !alive.current) return;
      setConnected(true);
      socket.emit('friends:watch', { code: roomCode });
      socket.emit('room:join', { mode: 'friends', roomCode, count });
      syncHttp();
    });

    const onRoomUpdate = (payload) => {
      if (stopped || !alive.current) return;
      const incoming = payload?.room || payload?.game || payload;
      if (incoming?.code && incoming.code !== roomCode) return;
      apply(payload);
      setConnected(true);
    };

    socket.on('friends:state', onRoomUpdate);
    socket.on('room:state', onRoomUpdate);
    socket.on('room:joined', onRoomUpdate);
    socket.on('started', onRoomUpdate);
    socket.on('state', onRoomUpdate);
    socket.on('game:state', onRoomUpdate);

    socket.on('friends:error', (err) => {
      if (!stopped && alive.current) {
        setError(typeof err === 'string' ? err : err?.message || 'Room error');
      }
    });

    socket.on('connect_error', () => {
      if (!stopped && alive.current) {
        setConnected(false);
      }
    });

    socket.on('disconnect', () => {
      if (!stopped && alive.current) {
        setConnected(false);
      }
    });

    fallbackTimer = setInterval(() => {
      if (!stopped && !socket.connected) {
        syncHttp();
      }
    }, 3500);

    return () => {
      stopped = true;
      clearInterval(fallbackTimer);
      socket.removeAllListeners?.();
      socket.disconnect();
      if (socketRef.current === socket) {
        socketRef.current = null;
      }
    };
  }, [roomCode, count, apply]);

  async function run(path, body, after) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      if (socketRef.current?.connected && path === 'action' && body?.code) {
        socketRef.current.emit('friends:action', body);
      }
      const next = await api('/ludo/friends/' + path, body);
      if (!alive.current) return;
      apply(next);
      setConnected(true);
      after?.();
    } catch (e) {
      if (alive.current) setError(e.message);
    } finally {
      lock.current = false;
      if (alive.current) setBusy(false);
    }
  }

  const action = (act, pawnId) => {
    const r = current.current;
    if (!r) return;
    return run(
      'action',
      { code: r.code, revision: r.revision, action: act, ...(pawnId ? { pawnId } : {}) },
      act === 'leave' ? onBack : undefined
    );
  };

  async function copyInvite(link) {
    try {
      await navigator.clipboard.writeText(
        link ? `${location.origin}/ludo?room=${room.code}` : room.code
      );
      setNotice(link ? 'Invite link copied.' : 'Room code copied.');
    } catch {
      setNotice('Copy the room code manually: ' + room.code);
    }
  }

  async function shareInvite() {
    const url = `${location.origin}/ludo?room=${room.code}`;
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'StarPlayers — Friends Ludo',
          text: 'Join my free Ludo room',
          url,
        });
        return;
      } catch (e) {
        if (e.name === 'AbortError') return;
      }
    }
    await copyInvite(true);
  }

  const leave = () => {
    if (room?.stage === 'playing' && !window.confirm('Leave and cancel the match for everyone?')) return;
    if (room && room.stage !== 'cancelled' && connected) action('leave');
    else onBack();
  };

  if (!room) {
    return (
      <div className="ludo-lobby">
        <section className="ludo-lobby-card friends-card">
          <h1 className="ludo-lobby-title">👥 Play with Friends</h1>
          <p>
            Private online rooms • {count} players • Free play
          </p>
          <button className="ludo-play-button" disabled={busy} onClick={() => run('create', { count })}>
            Create {count}-Player Room
          </button>
          <div className="friends-divider">OR JOIN A FRIEND</div>
          <label>
            Room code
            <input
              value={code}
              maxLength={12}
              autoCapitalize="characters"
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="12-character code"
            />
          </label>
          <button
            className="ludo-play-button"
            disabled={busy || code.trim().length !== 12}
            onClick={() => run('join', { code })}
          >
            Join / Reconnect
          </button>
          {error && (
            <p role="alert" className="ludo-lobby-error">
              {error}
            </p>
          )}
          <button className="ludo-back-button" onClick={onBack} disabled={busy}>
            ← Back to Ludo
          </button>
        </section>
      </div>
    );
  }

  if (room.stage === 'waiting' || room.stage === 'cancelled') {
    return (
      <div className="ludo-lobby">
        <section className="ludo-lobby-card friends-card">
          <h1>{room.stage === 'cancelled' ? 'Room closed' : 'Waiting for friends'}</h1>
          <p>
            {room.players.length} / {room.count} players joined
          </p>
          <div className="friends-code">{room.code}</div>
          <div className="friends-buttons">
            <button className="ludo-option" onClick={() => copyInvite(false)}>
              Copy code
            </button>
            <button className="ludo-option" onClick={() => copyInvite(true)}>
              Copy invite link
            </button>
            <button className="ludo-option" onClick={shareInvite}>
              Share invite
            </button>
          </div>
          <p className="ludo-small">
            Friends log in, open Ludo → Online Friends and enter the room code. Match starts automatically when full.
          </p>
          <div className="friends-roster">
            {room.players.map((p) => (
              <div key={p.color}>
                <span className={'friend-dot ' + p.color} />
                {p.name}
                {p.color === room.meColor ? ' (You)' : ''}
              </div>
            ))}
          </div>
          {notice && <p role="status">{notice}</p>}
          {!connected && <p role="status">Live socket reconnecting…</p>}
          {error && (
            <p className="ludo-lobby-error" role="alert">
              {error}
            </p>
          )}
          <button className="ludo-back-button" disabled={busy} onClick={leave}>
            ← Leave room
          </button>
          <button className="ludo-option" onClick={onBack} disabled={busy}>
            Back without leaving (rejoin by code)
          </button>
        </section>
      </div>
    );
  }

  const canPlay = connected && !busy && !rolling && room.stage === 'playing' && room.turn === room.meColor;
  const movableIds =
    canPlay && room.phase === 'select'
      ? legalPawns(room.pawns, room.meColor, room.dice).map((p) => p.id)
      : [];
  const turnName = room.players.find((p) => p.color === room.turn)?.name;

  return (
    <>
      <div className="friends-match-bar">
        <span>
          Room {room.code} · You: {room.meColor}
        </span>
        <button onClick={() => copyInvite(false)}>Copy</button>
        <button disabled={busy} onClick={onBack}>
          Back (rejoin)
        </button>
        {notice && <span role="status">{notice}</span>}
      </div>
      <LudoScreen
        players={room.players}
        pawns={room.pawns}
        turn={room.turn}
        rollingColor={rolling}
        canRoll={canPlay && room.phase === 'roll'}
        canRollColor={room.meColor}
        onRoll={() => action('roll')}
        onPawnClick={(p) => action('move', p.id)}
        movableIds={movableIds}
        winner={room.winner}
        onExit={leave}
        modeLabel="Online Friends"
        status={`${!connected ? 'Reconnecting… ' : ''}${error ? error + ' · ' : ''}${room.status}${
          room.stage === 'playing' ? ' · Turn: ' + turnName : ''
        }`}
      />
      {room.stage === 'finished' && (
        <div className="ludo-end-modal" role="dialog" aria-modal="true" aria-label="Match finished">
          <section className="ludo-end-card">
            <h2>🏆 {room.players.find((p) => p.color === room.winner)?.name} wins!</h2>
            <p>Free friends match completed.</p>
            {room.isHost ? (
              <button
                className="ludo-play-button"
                disabled={busy || !connected}
                onClick={() => action('rematch')}
              >
                Play again
              </button>
            ) : (
              <p>Waiting for host to start a rematch.</p>
            )}
            {error && <p role="alert">{error}</p>}
            <button className="ludo-back-button" disabled={busy} onClick={leave}>
              Leave room
            </button>
            <button className="ludo-option" disabled={busy} onClick={onBack}>
              Back (rejoin by code)
            </button>
          </section>
        </div>
      )}
    </>
  );
}