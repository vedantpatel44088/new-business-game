import { useEffect, useRef, useState, type MutableRefObject, type ReactNode } from 'react';
import { BOARD, GROUP_COLORS, HOUSE_MULTIPLIER, JAIL_FINE, baseRent, isOwnable, type Square } from '../../../shared/board';
import { current, liquidValue, ownsGroup, unmortgageCost, type Action, type GameState, type Player } from '../../../shared/engine';
import type { PublicRoom } from '../../../shared/protocol';
import { Icon, squareIcon } from '../icons';
import { useCityPhoto } from '../photos';
import { play, setSound, soundOn } from '../sfx';
import { api } from '../socket';
import Board3D from '../three/Board3D';
import type { BoardScene, View } from '../three/BoardScene';
import Board2D from './Board2D';
import TradePanel from './TradePanel';
import { Die, Logo, PieceIcon, money } from './ui';

interface Props {
  room: PublicRoom;
  me: string;
  onLeave: () => void;
  notify: (m: string) => void;
}

const GROUP_LABEL: Record<string, string> = {
  brown: 'Brown', lightblue: 'Sky', pink: 'Pink', orange: 'Orange', red: 'Red', yellow: 'Yellow', green: 'Green', darkblue: 'Navy',
};
const headColor = (s: Square) => (s.group ? GROUP_COLORS[s.group] : s.kind === 'utility' ? '#0C8FA8' : '#6B4A66');
const lightHead = (s: Square) => s.group === 'yellow' || s.group === 'lightblue' || s.group === 'orange';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * The state the screen shows. It trails the server by the length of the 3D animation,
 * so the buy panel appears when the piece lands, not while the dice are still in the air.
 */
function useStaged(latest: GameState, sceneRef: MutableRefObject<BoardScene | null>, sceneReady: number): GameState {
  const [shown, setShown] = useState(latest);
  const shownRef = useRef(latest);
  const latestRef = useRef(latest);
  const running = useRef(false);
  latestRef.current = latest;

  useEffect(() => {
    if (running.current) return;
    running.current = true;
    (async () => {
      while (shownRef.current !== latestRef.current) {
        const next = latestRef.current;
        const scene = sceneRef.current;
        if (scene) {
          try {
            await Promise.race([scene.transition(shownRef.current, next), wait(7000)]);
          } catch {
            /* show the new state anyway */
          }
        }
        shownRef.current = next;
        setShown(next);
      }
      running.current = false;
    })();
  }, [latest, sceneReady, sceneRef]);

  return shown;
}

const netWorth = (g: GameState, id: string) => {
  let v = g.players.find((p) => p.id === id)?.money ?? 0;
  for (const [k, ps] of Object.entries(g.props)) {
    if (ps.owner !== id) continue;
    const s = BOARD[+k];
    v += (ps.mortgaged ? (s.price ?? 0) / 2 : s.price ?? 0) + ps.houses * (s.houseCost ?? 0);
  }
  return Math.floor(v);
};

export default function Game({ room, me, onLeave, notify }: Props) {
  const latest = room.game as GameState;
  const sceneRef = useRef<BoardScene | null>(null);
  const [sceneReady, setSceneReady] = useState(0);
  const [mode, setMode] = useState<'3d' | '2d'>(() => (localStorage.getItem('nbg-board') === '2d' ? '2d' : '3d'));
  const [view, setView] = useState<View>('angle');
  const [sound, setSoundState] = useState(soundOn());
  const g = useStaged(latest, sceneRef, sceneReady);
  const settling = g !== latest;

  const [selected, setSelected] = useState<number | null>(null);
  const [drawer, setDrawer] = useState<'players' | 'log' | 'trade' | 'rules' | null>(null);
  const [busy, setBusy] = useState(false);

  const meP = g.players.find((p) => p.id === me);
  const turnP = current(g);
  const over = g.phase === 'over';
  const myTurn = turnP.id === me && !over;
  const seatOf = (id: string) => room.seats.find((s) => s.id === id);

  // Sounds that follow the state rather than the 3D scene.
  const prev = useRef(g);
  useEffect(() => {
    const before = prev.current;
    prev.current = g;
    if (before === g) return;
    if (g.phase === 'over' && before.phase !== 'over') return play('win');
    if (current(g).id === me && (current(before).id !== me || before.phase === 'over')) return play('turn');
    const was = before.players.find((p) => p.id === me)?.money;
    if (meP && was !== undefined && meP.money > was) play('coin');
  }, [g, me, meP]);

  const run = async (a: Action): Promise<boolean> => {
    setBusy(true);
    try {
      await api.act(a);
      return true;
    } catch (e) {
      notify((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const switchMode = (m: '3d' | '2d') => {
    setMode(m);
    try {
      localStorage.setItem('nbg-board', m);
    } catch {
      /* ignore */
    }
  };

  const toggleSound = () => {
    setSound(!sound);
    setSoundState(!sound);
    if (!sound) play('coin');
  };

  const turnLine = (
    <div className="turn-line">
      <PieceIcon color={(over && g.players.find((p) => p.id === g.winner)?.color) || turnP.color} size={26} />
      <b>{over ? 'Game over' : myTurn ? 'Your turn' : `${turnP.name}'s turn`}</b>
      {!over && seatOf(turnP.id)?.connected === false && <span className="tag dim">Offline, auto-plays in 2 min</span>}
    </div>
  );

  const diceRow = g.dice && !over && (
    <div className="dice-row">
      <Die value={g.dice[0]} />
      <Die value={g.dice[1]} />
      <span className="dice-sum">= {g.dice[0] + g.dice[1]}</span>
      {g.dice[0] === g.dice[1] && <span className="tag">Double</span>}
    </div>
  );

  const cardBox = g.lastCard && !over && (
    <div className={`game-card ${g.lastCard.deck}`}>
      <small>{g.lastCard.deck === 'chance' ? 'Chance' : 'Community'}</small>
      {g.lastCard.text}
    </div>
  );

  const canTrade = !!meP && !meP.bankrupt && !over && g.players.filter((p) => !p.bankrupt).length > 1;

  const playersPanel = (
    <PlayersPanel g={g} me={me} room={room} onSelect={(sq) => { setDrawer(null); setSelected(sq); }} />
  );
  const logPanel = <ActivityLog g={g} />;

  return (
    <div className="game">
      <header className="g-head">
        <div className="g-brand">
          <span className="only-wide"><Logo height={38} /></span>
          <span className="only-narrow"><Logo height={36} markOnly /></span>
          <span className="pill">
            <span className="lbl">Room </span>
            <b>{room.code}</b>
          </span>
        </div>
        <div className="g-tools">
          {mode === '3d' && (
            <button className="tool" onClick={() => setView(view === 'angle' ? 'top' : 'angle')} aria-pressed={view === 'top'} title="Switch between the table view and a straight-down view">
              <Icon name={view === 'angle' ? 'grid' : 'cube'} size={18} /> <span className="lbl">{view === 'angle' ? 'Top view' : 'Table view'}</span>
            </button>
          )}
          <button className="tool" onClick={() => switchMode(mode === '3d' ? '2d' : '3d')} title="Switch between the 3D table and the flat board">
            <span className="lbl-fixed">{mode === '3d' ? '2D' : '3D'}</span>
          </button>
          <button className="tool" onClick={toggleSound} aria-pressed={sound} aria-label={sound ? 'Turn sound off' : 'Turn sound on'}>
            <Icon name={sound ? 'sound' : 'mute'} size={18} />
          </button>
          <button className="tool hide-narrow" onClick={() => setDrawer('rules')}>
            <Icon name="book" size={18} /> <span className="lbl">Rules</span>
          </button>
          <button className="tool" onClick={() => confirm(over ? 'Leave the room?' : 'Leave the game? You will be out.') && onLeave()}>
            <Icon name="exit" size={18} /> <span className="lbl">Leave</span>
          </button>
        </div>
      </header>

      <div className="g-strip" aria-label="Players">
        {g.players.map((p) => (
          <button key={p.id} className={`strip-chip ${p.id === turnP.id && !over ? 'turn' : ''} ${p.bankrupt ? 'out' : ''}`} onClick={() => setDrawer('players')}>
            <PieceIcon color={p.color} size={20} />
            <span className="strip-name">{p.id === me ? 'You' : p.name}</span>
            <b>{p.bankrupt ? 'Out' : money(p.money)}</b>
          </button>
        ))}
      </div>

      <div className="g-body">
        <aside className="rail rail-left">
          {playersPanel}
        </aside>

        <main className="stage">
          {mode === '3d' ? (
            <Board3D
              game={g}
              me={me}
              view={view}
              sceneRef={sceneRef}
              onReady={() => setSceneReady((n) => n + 1)}
              onSelect={setSelected}
              onSfx={play}
              onFail={() => {
                switchMode('2d');
                notify('3D is not available on this device, so the flat board is showing.');
              }}
            />
          ) : (
            <Board2D g={g} onSelect={setSelected} />
          )}
          {mode === '3d' && <p className="stage-hint">Drag to turn the table, pinch or scroll to zoom, tap a square for details.</p>}
        </main>

        <aside className="rail rail-right">
          <section className="panel turn-panel" aria-live="polite">
            <div className="turn-top">
              {turnLine}
              {diceRow}
            </div>
            {cardBox}
            {g.trade && !over && <IncomingTrade g={g} me={me} run={run} />}
            {over ? (
              <p className="action-wait">{g.players.find((p) => p.id === g.winner)?.name} wins the game.</p>
            ) : settling ? (
              <p className="action-wait">{latest.dice && latest.dice !== g.dice ? 'Rolling…' : 'Moving…'}</p>
            ) : (
              <ActionPanel g={g} me={me} meP={meP} myTurn={myTurn} busy={busy} run={run} turnName={turnP.name} />
            )}
          </section>
          {canTrade && !g.trade && (
            <button className="btn trade-btn" onClick={() => setDrawer('trade')}>
              <Icon name="trade" /> Propose a trade
            </button>
          )}
          <section className="panel log-panel">
            <h2>Activity</h2>
            {logPanel}
          </section>
        </aside>
      </div>

      <nav className="g-tabs" aria-label="More">
        <button onClick={() => setDrawer('players')}>
          <Icon name="users" /> Players
        </button>
        <button onClick={() => setDrawer('trade')} disabled={!canTrade || !!g.trade}>
          <Icon name="trade" /> Trade
        </button>
        <button onClick={() => setDrawer('log')}>
          <Icon name="list" /> Activity
        </button>
        <button onClick={() => setDrawer('rules')}>
          <Icon name="book" /> Rules
        </button>
      </nav>

      {drawer === 'players' && (
        <Modal title="Players" onClose={() => setDrawer(null)} sheet>
          {playersPanel}
        </Modal>
      )}
      {drawer === 'log' && (
        <Modal title="Activity" onClose={() => setDrawer(null)} sheet>
          {logPanel}
        </Modal>
      )}
      {drawer === 'trade' && canTrade && (
        <Modal title="Propose a trade" onClose={() => setDrawer(null)} wide sheet>
          <TradePanel g={g} me={me} onClose={() => setDrawer(null)} run={run} />
        </Modal>
      )}
      {drawer === 'rules' && <RulesModal onClose={() => setDrawer(null)} />}
      {selected !== null && (
        <SquareInfo s={BOARD[selected]} g={g} me={me} myTurn={myTurn && !settling} busy={busy} run={run} onClose={() => setSelected(null)} />
      )}
      {over && <Results g={g} me={me} onLeave={onLeave} />}
    </div>
  );
}

/** Cash that briefly shows what was just gained or lost. */
function Cash({ value }: { value: number }) {
  const prev = useRef(value);
  const [delta, setDelta] = useState<{ n: number; key: number } | null>(null);
  useEffect(() => {
    if (prev.current === value) return;
    const n = value - prev.current;
    prev.current = value;
    const key = Date.now();
    setDelta({ n, key });
    const t = setTimeout(() => setDelta((d) => (d?.key === key ? null : d)), 2200);
    return () => clearTimeout(t);
  }, [value]);
  return (
    <span className="cash">
      {delta && (
        <span key={delta.key} className={`delta ${delta.n > 0 ? 'up' : 'down'}`}>
          {delta.n > 0 ? '+' : '−'}
          {money(Math.abs(delta.n))}
        </span>
      )}
      <b>{money(value)}</b>
    </span>
  );
}

function PlayersPanel({ g, me, room, onSelect }: { g: GameState; me: string; room: PublicRoom; onSelect: (sq: number) => void }) {
  const turnP = current(g);
  const over = g.phase === 'over';
  return (
    <div className="players">
      {g.players.map((p) => {
        const owned = BOARD.filter((s) => g.props[s.id]?.owner === p.id);
        const offline = room.seats.find((s) => s.id === p.id)?.connected === false;
        return (
          <div key={p.id} className={`pcard ${p.id === turnP.id && !over ? 'turn' : ''} ${p.bankrupt ? 'out' : ''}`}>
            <div className="pcard-top">
              <PieceIcon color={p.color} size={32} label={p.name} />
              <span className="pcard-name">
                {p.name}
                {p.id === me && <small> (you)</small>}
              </span>
              {p.bankrupt ? <b className="cash">Out</b> : <Cash value={p.money} />}
            </div>
            {(p.inJail || offline || p.jailCards > 0 || (p.id === turnP.id && !over)) && !p.bankrupt && (
              <div className="pcard-tags">
                {p.id === turnP.id && !over && <span className="tag">Turn</span>}
                {p.inJail && <span className="tag dim">In jail</span>}
                {offline && <span className="tag dim">Offline</span>}
                {p.jailCards > 0 && <span className="tag dim">Jail card ×{p.jailCards}</span>}
              </div>
            )}
            {owned.length > 0 && (
              <div className="chips">
                {owned.map((s) => (
                  <button key={s.id} className={`chip ${g.props[s.id].mortgaged ? 'mortgaged' : ''}`} onClick={() => onSelect(s.id)}>
                    <i style={{ background: headColor(s) }} />
                    {s.name}
                    {g.props[s.id].houses > 0 && <em>{g.props[s.id].houses === 5 ? 'Hotel' : `${g.props[s.id].houses}H`}</em>}
                  </button>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function ActivityLog({ g }: { g: GameState }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.scrollTo({ top: ref.current.scrollHeight });
  }, [g.log.length, g.version]);
  const lines = g.log.slice(-60);
  return (
    <div className="log" ref={ref}>
      {lines.map((l, i) => {
        const who = g.players.find((p) => l.startsWith(p.name));
        return (
          <div key={`${g.log.length - lines.length + i}-${l}`}>
            <i style={who ? { background: who.color } : undefined} />
            {l}
          </div>
        );
      })}
    </div>
  );
}

function useEscape(onClose: () => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
}

function Modal({ title, onClose, children, wide, sheet }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean; sheet?: boolean }) {
  useEscape(onClose);
  return (
    <div className={`modal-bg ${sheet ? 'as-sheet' : ''}`} onClick={onClose}>
      <div className={`modal ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="icon-btn" aria-label="Close" onClick={onClose}>
            <Icon name="x" />
          </button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}

function ActionPanel(props: {
  g: GameState;
  me: string;
  meP: Player | undefined;
  myTurn: boolean;
  busy: boolean;
  run: (a: Action) => Promise<boolean>;
  turnName: string;
}) {
  const { g, me, meP, myTurn, busy, run, turnName } = props;
  if (!myTurn || !meP) {
    const here = BOARD[current(g).pos];
    if (meP?.bankrupt) return <p className="action-wait">You are out of the game. You can keep watching.</p>;
    if (g.phase === 'buy') return <p className="action-wait">{turnName} is deciding whether to buy {here.name}…</p>;
    return <p className="action-wait">Waiting for {turnName}…</p>;
  }
  const here = BOARD[meP.pos];
  const debtTotal = g.debt?.payees.reduce((s, x) => s + x.amount, 0) ?? 0;
  return (
    <div className="action">
      {g.phase === 'roll' && meP.inJail && (
        <>
          <p>You are in Jail (try {meP.jailTries + 1} of 3). Roll a double, pay {money(JAIL_FINE)}, or use a card.</p>
          <div className="row">
            <button className="btn" disabled={busy || meP.money < JAIL_FINE} onClick={() => run({ type: 'payJail' })}>
              Pay {money(JAIL_FINE)}
            </button>
            {meP.jailCards > 0 && (
              <button className="btn" disabled={busy} onClick={() => run({ type: 'useJailCard' })}>
                Use card
              </button>
            )}
          </div>
        </>
      )}
      {g.phase === 'roll' && (
        <button className="btn btn-primary btn-lg" disabled={busy} onClick={() => run({ type: 'roll' })}>
          <Icon name="dice" /> {meP.inJail ? 'Roll for a double' : g.dice ? 'Roll again' : 'Roll dice'}
        </button>
      )}
      {g.phase === 'buy' && (
        <>
          <PropertyCard s={here} g={g} compact />
          <div className="row">
            <button className="btn btn-primary" disabled={busy || meP.money < here.price!} onClick={() => run({ type: 'buy' })}>
              Buy for {money(here.price!)}
            </button>
            <button className="btn" disabled={busy} onClick={() => run({ type: 'skip' })}>
              Skip
            </button>
          </div>
          {meP.money < here.price! && <p>You need {money(here.price! - meP.money)} more to buy this.</p>}
        </>
      )}
      {g.phase === 'debt' && (
        <>
          <p>
            You owe <b>{money(debtTotal)}</b> and have {money(meP.money)}. Sell houses or mortgage your cities (tap them), then pay.
          </p>
          <button className="btn btn-primary btn-lg" disabled={busy || meP.money < debtTotal} onClick={() => run({ type: 'payDebt' })}>
            Pay {money(debtTotal)}
          </button>
          {liquidValue(g, me) < debtTotal && <p>You can't raise enough money.</p>}
          <button className="btn btn-danger" disabled={busy} onClick={() => confirm('Declare bankruptcy and leave the game?') && run({ type: 'bankrupt' })}>
            Declare bankruptcy
          </button>
        </>
      )}
      {g.phase === 'end' && (
        <button className="btn btn-primary btn-lg" disabled={busy} onClick={() => run({ type: 'endTurn' })}>
          End turn
        </button>
      )}
    </div>
  );
}

function PropertyCard({ s, g, children, compact }: { s: Square; g: GameState; children?: ReactNode; compact?: boolean }) {
  const photo = useCityPhoto(s.kind === 'city' && !compact ? s.name : null);
  const icon = squareIcon(s);
  const base = baseRent(s);
  const label = s.group ? `${GROUP_LABEL[s.group]} set` : s.kind === 'transport' ? 'Transport' : s.kind === 'utility' ? 'Utility' : '';
  return (
    <div className={`deed ${compact ? 'compact' : ''}`}>
      <div className={`deed-head ${lightHead(s) ? 'light' : ''}`} style={{ background: headColor(s) }}>
        <b>
          {icon && <Icon name={icon} size={20} />} {s.name}
        </b>
        <span>{label}</span>
      </div>
      {photo && (
        <div className="deed-photo">
          <img src={photo.src} alt={`${s.name} city`} />
          <a href={photo.page} target="_blank" rel="noreferrer">
            Photo: Wikipedia
          </a>
        </div>
      )}
      <div className="deed-body">
        {s.price && (
          <div className="kv">
            <span>Price</span>
            <b>{money(s.price)}</b>
          </div>
        )}
        {s.kind === 'city' && (
          <div className="kv">
            <span>Rent · with hotel</span>
            <b>
              {money(base)} · {money(base * HOUSE_MULTIPLIER[5])}
            </b>
          </div>
        )}
        {s.kind === 'transport' && (
          <div className="kv">
            <span>Rent (1 to 4 owned)</span>
            <b>₹25 to ₹200</b>
          </div>
        )}
        {s.kind === 'utility' && (
          <div className="kv">
            <span>Rent</span>
            <b>4× or 10× the dice</b>
          </div>
        )}
        {g.props[s.id]?.mortgaged && <p>Mortgaged: no rent is collected.</p>}
        {children}
      </div>
    </div>
  );
}

function IncomingTrade({ g, me, run }: { g: GameState; me: string; run: (a: Action) => Promise<boolean> }) {
  const t = g.trade!;
  const nm = (id: string) => (id === me ? 'You' : g.players.find((p) => p.id === id)?.name ?? '?');
  const verb = (id: string) => (id === me ? 'give' : 'gives');
  const list = (sqs: number[], cash: number) =>
    [...sqs.map((s) => BOARD[s].name), cash ? money(cash) : ''].filter(Boolean).join(', ') || 'nothing';
  return (
    <div className="offer">
      <b>Trade offer</b>
      <p>
        {nm(t.from)} {verb(t.from)} {list(t.giveProps, t.giveMoney)}.
        <br />
        {nm(t.to)} {verb(t.to)} {list(t.getProps, t.getMoney)}.
      </p>
      {t.to === me && (
        <div className="row">
          <button className="btn btn-primary" onClick={() => run({ type: 'acceptTrade' })}>Accept</button>
          <button className="btn" onClick={() => run({ type: 'rejectTrade' })}>Decline</button>
        </div>
      )}
      {t.from === me && (
        <button className="btn" onClick={() => run({ type: 'rejectTrade' })}>Cancel offer</button>
      )}
      {t.to !== me && t.from !== me && <p className="muted">Waiting for {nm(t.to)}…</p>}
    </div>
  );
}

function SquareInfo(props: { s: Square; g: GameState; me: string; myTurn: boolean; busy: boolean; run: (a: Action) => Promise<boolean>; onClose: () => void }) {
  const { s, g, me, myTurn, busy, run, onClose } = props;
  useEscape(onClose);
  const ps = g.props[s.id];
  const owner = ps?.owner ? g.players.find((p) => p.id === ps.owner) : null;
  const mine = ps?.owner === me;
  const canManage = mine && myTurn;
  const base = baseRent(s);

  if (!isOwnable(s)) {
    return (
      <Modal title={s.name} onClose={onClose}>
        <p className="muted">{describe(s)}</p>
        <button className="btn" onClick={onClose}>Close</button>
      </Modal>
    );
  }
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal bare" role="dialog" aria-modal="true" aria-label={s.name} onClick={(e) => e.stopPropagation()}>
        <PropertyCard s={s} g={g}>
          <div className="kv">
            <span>Owner</span>
            <b className="owner">
              {owner && <PieceIcon color={owner.color} size={18} />}
              {owner ? (owner.id === me ? 'You' : owner.name) : 'Nobody yet'}
            </b>
          </div>
          {s.kind === 'city' && (
            <table className="rent">
              <tbody>
                <tr className={ps.houses === 0 && !ownsGroup(g, ps.owner ?? '', s.id) && ps.owner ? 'now' : ''}><td>Rent</td><td>{money(base)}</td></tr>
                <tr className={ps.houses === 0 && ps.owner && ownsGroup(g, ps.owner, s.id) ? 'now' : ''}><td>With the whole colour set</td><td>{money(base * 2)}</td></tr>
                {[1, 2, 3, 4].map((h) => (
                  <tr key={h} className={ps.houses === h ? 'now' : ''}>
                    <td>With {h} house{h > 1 ? 's' : ''}</td>
                    <td>{money(base * HOUSE_MULTIPLIER[h])}</td>
                  </tr>
                ))}
                <tr className={ps.houses === 5 ? 'now' : ''}><td>With a hotel</td><td>{money(base * HOUSE_MULTIPLIER[5])}</td></tr>
                <tr><td>House cost</td><td>{money(s.houseCost!)}</td></tr>
                <tr><td>Mortgage value</td><td>{money(s.price! / 2)}</td></tr>
              </tbody>
            </table>
          )}
          {canManage && (
            <div className="action wide">
              {s.kind === 'city' && ownsGroup(g, me, s.id) && ps.houses < 5 && (
                <button className="btn btn-primary" disabled={busy} onClick={() => run({ type: 'build', square: s.id })}>
                  Build a {ps.houses === 4 ? 'hotel' : 'house'} ({money(s.houseCost!)})
                </button>
              )}
              {ps.houses > 0 && (
                <button className="btn" disabled={busy} onClick={() => run({ type: 'sell', square: s.id })}>
                  Sell {ps.houses === 5 ? 'the hotel' : 'a house'} (+{money(s.houseCost! / 2)})
                </button>
              )}
              {!ps.mortgaged && ps.houses === 0 && (
                <button className="btn" disabled={busy} onClick={() => run({ type: 'mortgage', square: s.id })}>
                  Mortgage (+{money(s.price! / 2)})
                </button>
              )}
              {ps.mortgaged && (
                <button className="btn" disabled={busy} onClick={() => run({ type: 'unmortgage', square: s.id })}>
                  Lift mortgage ({money(unmortgageCost(s.id))})
                </button>
              )}
            </div>
          )}
          {mine && !myTurn && <p>You can build or mortgage on your turn.</p>}
          <button className="btn" onClick={onClose}>Close</button>
        </PropertyCard>
      </div>
    </div>
  );
}

function RulesModal({ onClose }: { onClose: () => void }) {
  return (
    <Modal title="How to play" onClose={onClose}>
      <p className="muted">Roll two dice and move. Buy unowned cities, transport and utilities you land on. Others pay you rent when they land on yours.</p>
      <p className="muted">Own a whole colour set to double its rent and build houses (up to 4, then a hotel). Passing Start pays ₹200.</p>
      <p className="muted">Doubles give another roll; three doubles send you to Jail. Short on cash? Sell houses or mortgage. The last player not bankrupt wins.</p>
      <button className="btn btn-primary" onClick={onClose}>Got it</button>
    </Modal>
  );
}

function Results({ g, me, onLeave }: { g: GameState; me: string; onLeave: () => void }) {
  const [open, setOpen] = useState(true);
  const winner = g.players.find((p) => p.id === g.winner);
  const rows = g.players
    .map((p) => ({ p, worth: netWorth(g, p.id), cities: BOARD.filter((s) => g.props[s.id]?.owner === p.id).length }))
    .sort((a, b) => (a.p.id === g.winner ? -1 : b.p.id === g.winner ? 1 : b.worth - a.worth));
  if (!open) {
    return (
      <button className="btn btn-primary results-reopen" onClick={() => setOpen(true)}>
        <Icon name="trophy" /> Show results
      </button>
    );
  }
  return (
    <div className="modal-bg">
      <div className="modal results" role="dialog" aria-modal="true" aria-label="Game over">
        <div className="results-head">
          <Icon name="trophy" size={44} />
          <h2>{winner ? (winner.id === me ? 'You win!' : `${winner.name} wins!`) : 'Game over'}</h2>
          <p>Last business standing.</p>
        </div>
        <table className="standings">
          <thead>
            <tr><th>Place</th><th>Player</th><th>Cities</th><th>Worth</th></tr>
          </thead>
          <tbody>
            {rows.map(({ p, worth, cities }, i) => (
              <tr key={p.id} className={p.id === me ? 'me' : ''}>
                <td>{i + 1}</td>
                <td>
                  <span className="who">
                    <PieceIcon color={p.color} size={22} /> {p.name}
                    {p.id === me && ' (you)'}
                  </span>
                </td>
                <td>{cities}</td>
                <td>{p.bankrupt ? 'Bankrupt' : money(worth)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="row">
          <button className="btn" onClick={() => setOpen(false)}>Look at the board</button>
          <button className="btn btn-primary" onClick={onLeave}>Back to home</button>
        </div>
      </div>
    </div>
  );
}

function describe(s: Square) {
  switch (s.kind) {
    case 'start': return 'Collect ₹200 every time you pass or land here.';
    case 'jail': return 'Just visiting, unless you were sent to Jail.';
    case 'rest': return 'Take a rest. Nothing happens here.';
    case 'gotojail': return 'Go straight to Jail. Do not collect ₹200.';
    case 'tax': return `Pay ₹${s.tax} to the bank.`;
    case 'chance': return 'Draw a Chance card.';
    case 'community': return 'Draw a Community card.';
    default: return '';
  }
}
