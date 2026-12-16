import { useEffect, useState } from 'react';
import type { PublicRoom } from '../../shared/protocol';
import Game from './components/Game';
import Home from './components/Home';
import Lobby from './components/Lobby';
import { api, loadSeat, saveSeat, socket, type SavedSeat } from './socket';

export default function App() {
  const [seat, setSeat] = useState<SavedSeat | null>(loadSeat());
  const [room, setRoom] = useState<PublicRoom | null>(null);
  const [connected, setConnected] = useState(socket.connected);
  const [toast, setToast] = useState<string | null>(null);

  const notify = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((t) => (t === msg ? null : t)), 3500);
  };

  useEffect(() => {
    const onConnect = () => {
      setConnected(true);
      const s = loadSeat();
      if (s) {
        api.rejoin(s.code, s.token).catch((e) => {
          saveSeat(null);
          setSeat(null);
          setRoom(null);
          notify(e.message);
        });
      }
    };
    const onDisconnect = () => setConnected(false);
    const onState = (r: PublicRoom) => setRoom(r);
    const onKicked = () => {
      saveSeat(null);
      setSeat(null);
      setRoom(null);
      notify('The host removed you from the room.');
    };
    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('room:state', onState);
    socket.on('room:kicked', onKicked);
    if (socket.connected) onConnect();
    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('room:state', onState);
      socket.off('room:kicked', onKicked);
    };
  }, []);

  const entered = (s: SavedSeat) => {
    saveSeat(s);
    setSeat(s);
    const url = new URL(window.location.href);
    url.searchParams.set('room', s.code);
    window.history.replaceState(null, '', url);
  };

  const leave = async () => {
    try {
      await api.leave();
    } catch {
      /* ignore */
    }
    saveSeat(null);
    setSeat(null);
    setRoom(null);
    const url = new URL(window.location.href);
    url.searchParams.delete('room');
    window.history.replaceState(null, '', url);
  };

  let view;
  if (!seat || !room) view = <Home onEntered={entered} notify={notify} waiting={!!seat} />;
  else if (!room.game) view = <Lobby room={room} me={seat.seatId} onLeave={leave} notify={notify} />;
  else view = <Game room={room} me={seat.seatId} onLeave={leave} notify={notify} />;

  return (
    <>
      {!connected && <div className="banner">Reconnecting to the server…</div>}
      {view}
      {toast && <div className="toast">{toast}</div>}
    </>
  );
}
