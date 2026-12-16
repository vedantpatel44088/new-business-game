import { MAX_PLAYERS, MIN_PLAYERS, TOKEN_COLORS } from '../../../shared/board';
import type { PublicRoom } from '../../../shared/protocol';
import { api } from '../socket';

interface Props {
  room: PublicRoom;
  me: string;
  onLeave: () => void;
  notify: (m: string) => void;
}

export default function Lobby({ room, me, onLeave, notify }: Props) {
  const isHost = room.hostId === me;
  const link = `${window.location.origin}/?room=${room.code}`;
  const run = (p: Promise<unknown>) => p.catch((e) => notify(e.message));
  const mine = room.seats.find((s) => s.id === me);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      notify('Invite link copied.');
    } catch {
      notify(link);
    }
  };

  return (
    <div className="center-screen">
      <div className="card lobby">
        <p className="muted">Room code</p>
        <div className="room-code">{room.code}</div>
        <button onClick={copy}>Copy invite link</button>
        <h2>
          Players ({room.seats.length}/{MAX_PLAYERS})
        </h2>
        <ul className="seat-list">
          {room.seats.map((s) => (
            <li key={s.id}>
              <span className="token" style={{ background: s.color }} />
              <span className={s.connected ? '' : 'muted'}>
                {s.name}
                {s.id === room.hostId && ' (host)'}
                {s.id === me && ' (you)'}
                {!s.connected && ' · offline'}
              </span>
              {isHost && s.id !== me && (
                <button className="small" onClick={() => run(api.kick(s.id))}>
                  Remove
                </button>
              )}
            </li>
          ))}
        </ul>
        <p className="muted">Your colour</p>
        <div className="colors">
          {TOKEN_COLORS.map((c) => {
            const taken = room.seats.some((s) => s.color === c && s.id !== me);
            return (
              <button
                key={c}
                className={`swatch ${mine?.color === c ? 'selected' : ''}`}
                style={{ background: c }}
                disabled={taken}
                aria-label={`colour ${c}`}
                onClick={() => run(api.color(c))}
              />
            );
          })}
        </div>
        {isHost ? (
          <button className="primary" disabled={room.seats.length < MIN_PLAYERS} onClick={() => run(api.start())}>
            {room.seats.length < MIN_PLAYERS ? `Waiting for players…` : 'Start game'}
          </button>
        ) : (
          <p className="muted">Waiting for the host to start…</p>
        )}
        <button className="link" onClick={onLeave}>
          Leave room
        </button>
      </div>
    </div>
  );
}
