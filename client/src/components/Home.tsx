import { useState } from 'react';
import { api, type SavedSeat } from '../socket';

interface Props {
  onEntered: (s: SavedSeat) => void;
  notify: (m: string) => void;
  waiting: boolean;
}

export default function Home({ onEntered, notify, waiting }: Props) {
  const fromUrl = new URLSearchParams(window.location.search).get('room') ?? '';
  const [name, setName] = useState(localStorage.getItem('nbg-name') ?? '');
  const [code, setCode] = useState(fromUrl.toUpperCase());
  const [busy, setBusy] = useState(false);

  const go = async (kind: 'create' | 'join') => {
    if (!name.trim()) return notify('Please enter your name.');
    if (kind === 'join' && code.trim().length !== 6) return notify('Room codes have 6 characters.');
    localStorage.setItem('nbg-name', name.trim());
    setBusy(true);
    try {
      const r = kind === 'create' ? await api.create(name) : await api.join(code, name);
      onEntered({ code: r.code, token: r.token, seatId: r.seatId });
    } catch (e: any) {
      notify(e.message);
    } finally {
      setBusy(false);
    }
  };

  if (waiting) return <div className="center-screen"><p>Joining your room…</p></div>;

  return (
    <div className="center-screen">
      <div className="card home">
        <h1>New Business</h1>
        <p className="muted">Buy cities, collect rent, and be the last one standing. 2 to 6 players.</p>
        <label>
          Your name
          <input value={name} maxLength={16} onChange={(e) => setName(e.target.value)} placeholder="Your name" />
        </label>
        <button className="primary" disabled={busy} onClick={() => go('create')}>
          Create a room
        </button>
        <div className="divider">or join a friend</div>
        <label>
          Room code
          <input
            value={code}
            maxLength={6}
            onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
            placeholder="K7QM2P"
            className="code-input"
          />
        </label>
        <button disabled={busy} onClick={() => go('join')}>
          Join room
        </button>
      </div>
    </div>
  );
}
