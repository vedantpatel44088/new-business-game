import { useState } from 'react';
import { useCityPhoto } from '../photos';
import { api, type SavedSeat } from '../socket';
import { Logo } from './ui';

interface Props {
  onEntered: (s: SavedSeat) => void;
  notify: (m: string) => void;
  waiting: boolean;
}

function CityTile({ city, color }: { city: string; color: string }) {
  const photo = useCityPhoto(city);
  return (
    <div className="city-tile" style={{ background: color }}>
      {photo && <img src={photo.src} alt={`${city}`} loading="lazy" />}
      <span>{city}</span>
    </div>
  );
}

export default function Home({ onEntered, notify, waiting }: Props) {
  const fromUrl = new URLSearchParams(window.location.search).get('room') ?? '';
  const [tab, setTab] = useState<'create' | 'join'>(fromUrl ? 'join' : 'create');
  const [name, setName] = useState(localStorage.getItem('nbg-name') ?? '');
  const [code, setCode] = useState(fromUrl.toUpperCase());
  const [busy, setBusy] = useState(false);

  const go = async () => {
    if (!name.trim()) return notify('Please enter your name.');
    if (tab === 'join' && code.trim().length !== 6) return notify('Room codes have 6 characters.');
    localStorage.setItem('nbg-name', name.trim());
    setBusy(true);
    try {
      const r = tab === 'create' ? await api.create(name) : await api.join(code, name);
      onEntered({ code: r.code, token: r.token, seatId: r.seatId });
    } catch (e: any) {
      notify(e.message);
    } finally {
      setBusy(false);
    }
  };

  if (waiting) return <div className="center-screen">Joining your room…</div>;

  return (
    <div className="page">
      <header className="page-head">
        <Logo />
        <a href="#how">How to play</a>
      </header>

      <main className="home-main">
        <section className="hero">
          <span className="eyebrow">Multiplayer board game · 2 to 6 players</span>
          <h1>Buy the cities. Build the empire.</h1>
          <p>Roll the dice across Agra to Mumbai, collect rent, trade with friends and be the last business standing. No sign-up: share a room code and play.</p>
          <div className="city-strip">
            <CityTile city="Mumbai" color="#2B3FA0" />
            <CityTile city="Jaipur" color="#8B5A2B" />
            <CityTile city="Kolkata" color="#D7263D" />
            <CityTile city="Bengaluru" color="#E9B824" />
          </div>
          <div className="stats">
            <div className="stat"><b>36</b><span>squares</span></div>
            <div className="stat"><b>20</b><span>cities to own</span></div>
            <div className="stat"><b>₹1,500</b><span>to start</span></div>
          </div>
        </section>

        <form
          className="card join-card"
          onSubmit={(e) => {
            e.preventDefault();
            go();
          }}
        >
          <div className="tabs" role="tablist">
            <button type="button" role="tab" aria-selected={tab === 'create'} className={tab === 'create' ? 'on' : ''} onClick={() => setTab('create')}>
              Create room
            </button>
            <button type="button" role="tab" aria-selected={tab === 'join'} className={tab === 'join' ? 'on' : ''} onClick={() => setTab('join')}>
              Join room
            </button>
          </div>
          <label className="field">
            Your name
            <input value={name} maxLength={16} onChange={(e) => setName(e.target.value)} placeholder="Enter a display name" autoComplete="nickname" />
          </label>
          {tab === 'join' ? (
            <>
              <label className="field">
                Room code
                <input
                  className="code"
                  value={code}
                  maxLength={6}
                  onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                  placeholder="K7QM2P"
                  autoCapitalize="characters"
                />
              </label>
              <button className="btn btn-primary btn-lg" disabled={busy}>Join game</button>
              <p className="hint">Ask the host for the 6-character code, or open their invite link.</p>
            </>
          ) : (
            <>
              <button className="btn btn-primary btn-lg" disabled={busy}>Create a room</button>
              <p className="hint">You become the host and get a code to share with up to 5 friends.</p>
            </>
          )}
        </form>
      </main>

      <footer id="how" className="steps">
        <div><b>1. Create</b><br />Start a room and share the code.</div>
        <div><b>2. Gather</b><br />Up to 6 players join from any device.</div>
        <div><b>3. Play</b><br />Roll, buy, build and trade live.</div>
      </footer>
      <p className="credits">City photos load from Wikipedia and belong to their authors under their stated licences.</p>
    </div>
  );
}
