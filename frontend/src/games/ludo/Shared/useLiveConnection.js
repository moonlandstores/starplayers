import {useEffect} from 'react';
import {io} from 'socket.io-client';
import {lobbyStatus} from '../../shared/playOnline.js';
export default function useLiveConnection({mode, applyServerRoom, cleanupSocket, socketRef, gameRef, setLiveLobby, setResumeRoom, setError, setSocketConnected, getSocketUrl}){
  // Connect Socket.IO once for live online & friends modes
  useEffect(() => {
    if (mode !== 'online' && mode !== 'friends') {
      cleanupSocket();
      return;
    }

    let stopped = false;
    let pollTimer;

    const socket = io(getSocketUrl(), {
      path: window.LUDO_SOCKET_PATH || '/socket.io',
      transports: ['websocket', 'polling'],
      withCredentials: true,
      reconnection: true,
      reconnectionDelay: 500,
      reconnectionDelayMax: 4000,
    });
    socketRef.current = socket;

    const refreshLobby = async () => {
      try {
        const status = await lobbyStatus('ludo');
        if (stopped) return;
        setLiveLobby({
          online: status?.online ?? 0,
          friends: Array.isArray(status?.friends) ? status.friends : [],
          invites: Array.isArray(status?.invites) ? status.invites : [],
        });
        if (status?.room) {
          if(gameRef.current.stage==='lobby')setResumeRoom(status.room);else applyServerRoom(status.room, mode);
        } else setResumeRoom(null);
      } catch {
        /* Ignore transient lobby poll error while socket is active */
      } finally {
        if (!stopped) {
          pollTimer = setTimeout(refreshLobby, socket.connected ? 12000 : 3500);
        }
      }
    };

    socket.on('connect', () => {
      if (stopped) return;
      setError('');
      socket.emit('board:watch', { game: 'ludo' }, (res) => {
        if (stopped) return;
        if (!res?.ok) {
          setSocketConnected(false);
          setError(res?.message || 'Could not join live Ludo.');
        } else {
          setSocketConnected(true);
          setError('');
          if (res.room) {if(gameRef.current.stage==='lobby')setResumeRoom(res.room);else applyServerRoom(res.room, mode);}
        }
      });
      refreshLobby();
    });

    socket.on('connect_error', (err) => {
      if (stopped) return;
      setSocketConnected(false);
      setError(
        err?.message === 'Login required'
          ? 'Sign in to play online.'
          : 'Reconnecting…'
      );
    });

    socket.on('disconnect', () => {
      if (!stopped) setSocketConnected(false);
    });

    socket.on('board:state', (payload) => {
      if (stopped || payload?.game !== 'ludo') return;
      setSocketConnected(true);
      setLiveLobby((old) => ({
        ...old,
        online: payload.online ?? old.online,
        friends: Array.isArray(payload.friends) ? payload.friends : old.friends,
        invites: Array.isArray(payload.invites) ? payload.invites : old.invites,
      }));
      if (payload.room) {
        if(gameRef.current.stage==='lobby')setResumeRoom(payload.room);else applyServerRoom(payload.room, mode);
      } else setResumeRoom(null);
    });

    refreshLobby();

    return () => {
      stopped = true;
      clearTimeout(pollTimer);
      socket.removeAllListeners?.();
      socket.disconnect();
      if (socketRef.current === socket) socketRef.current = null;
      setSocketConnected(false);
    };
  }, [mode, applyServerRoom, cleanupSocket]);

}
