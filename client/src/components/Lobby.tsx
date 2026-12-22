import { MAX_PLAYERS, MIN_PLAYERS, TOKEN_COLORS, TOKEN_NAMES } from '../../../shared/board';
import type { PublicRoom } from '../../../shared/protocol';
import { Icon } from '../icons';
import { api } from '../socket';
import { Logo, PieceIcon } from './ui';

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
  const emptySeats = Math.max(0, MAX_PLAYERS - room.seats.length);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      notify('Invite link copied.');
    } catch {
      notify(link);
    }
  };

  return (
    <div className="page">
      <header className="page-head narrow">
        <Logo height={48} />
        <button className="link" onClick={onLeave}>Leave room</button>
      </header>
      <main className="lobby-main">
        <section className="code-panel">
          <span className="label">Room code</span>
          <div className="code-tiles" aria-label={`Room code ${room.code.split('').join(' ')}`}>
            {room.code.split('').map((c, i) => (
              <div key={i}>{c}</div>
            ))}
          </div>
          <button className="btn btn-accent" onClick={copy}>
            <Icon name="copy" /> Copy invite link
          </button>
          <p>Friends open the link or type this code on the home screen. The game locks once it starts.</p>
        </section>

        <section className="card players-card">
          <div className="row-between">
            <h1>Players</h1>
            <span className="muted-ink">
              {room.seats.length} of {MAX_PLAYERS} joined
            </span>
          </div>
          <ul className="seat-list">
            {room.seats.map((s) => (
              <li key={s.id} className={`seat ${s.connected ? '' : 'offline'}`}>
                <PieceIcon color={s.color} size={36} label={s.name} />
                <span className="seat-name">{s.name}</span>
                {s.id === room.hostId && <span className="badge badge-host">Host</span>}
                {s.id === me && <span className="badge badge-you">You</span>}
                {!s.connected && <span className="badge badge-off">Offline</span>}
                {isHost && s.id !== me ? (
                  <button className="icon-btn" aria-label={`Remove ${s.name}`} onClick={() => run(api.kick(s.id))}>
                    <Icon name="x" />
                  </button>
                ) : (
                  <span style={{ width: 44 }} />
                )}
              </li>
            ))}
            {Array.from({ length: emptySeats }, (_, i) => (
              <li key={`e${i}`} className="seat-empty">
                <span />
                Waiting for a player…
              </li>
            ))}
          </ul>
          <div className="field" role="group" aria-label="Your piece">
            Your piece
            <div className="piece-picker">
              {TOKEN_COLORS.map((c, i) => {
                const taken = room.seats.some((s) => s.color === c && s.id !== me);
                return (
                  <button
                    key={c}
                    className={`piece-opt ${mine?.color === c ? 'on' : ''}`}
                    disabled={taken}
                    aria-label={`${TOKEN_NAMES[i]}${taken ? ' (taken)' : ''}`}
                    aria-pressed={mine?.color === c}
                    onClick={() => run(api.color(c))}
                  >
                    <PieceIcon color={taken ? '#C9B3AB' : c} shape={i} size={30} />
                    <span>{taken ? 'Taken' : TOKEN_NAMES[i]}</span>
                  </button>
                );
              })}
            </div>
          </div>
          {isHost ? (
            <>
              <button className="btn btn-primary btn-lg" disabled={room.seats.length < MIN_PLAYERS} onClick={() => run(api.start())}>
                {room.seats.length < MIN_PLAYERS ? 'Waiting for players…' : 'Start game'}
              </button>
              <p className="hint">You need at least {MIN_PLAYERS} players to start.</p>
            </>
          ) : (
            <p className="hint">Waiting for the host to start the game…</p>
          )}
        </section>
      </main>
    </div>
  );
}
