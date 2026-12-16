import { useEffect, useMemo, useRef, useState } from 'react';
import { BOARD, GROUP_COLORS, HOUSE_MULTIPLIER, JAIL_FINE, SHORT_NAMES, baseRent, isOwnable, type Square } from '../../../shared/board';
import { current, liquidValue, ownsGroup, unmortgageCost, type Action, type GameState, type Player } from '../../../shared/engine';
import type { PublicRoom } from '../../../shared/protocol';
import { Icon, squareIcon } from '../icons';
import { useCityPhoto } from '../photos';
import { api } from '../socket';
import TradePanel from './TradePanel';
import { Avatar, Die, Logo, money } from './ui';

interface Props {
  room: PublicRoom;
  me: string;
  onLeave: () => void;
  notify: (m: string) => void;
}

/** Grid row/column (1-based) for square i on a 10x10 board, Start at bottom-right. */
function cell(i: number): { row: number; col: number } {
  if (i <= 9) return { row: 10, col: 10 - i };
  if (i <= 18) return { row: 10 - (i - 9), col: 1 };
  if (i <= 27) return { row: 1, col: 1 + (i - 18) };
  return { row: 1 + (i - 27), col: 10 };
}
const side = (i: number) => (i % 9 === 0 ? 'corner' : i < 9 ? 'side-b' : i < 18 ? 'side-l' : i < 27 ? 'side-t' : 'side-r');
const GROUP_LABEL: Record<string, string> = {
  brown: 'Brown', lightblue: 'Light blue', pink: 'Pink', orange: 'Orange', red: 'Red', yellow: 'Yellow', green: 'Green', darkblue: 'Dark blue',
};
const headColor = (s: Square) => (s.group ? GROUP_COLORS[s.group] : s.kind === 'utility' ? '#0894B3' : '#4F6B60');
const lightHead = (s: Square) => s.group === 'yellow' || s.group === 'lightblue';

function squareSub(s: Square) {
  if (s.price) return money(s.price);
  if (s.kind === 'tax') return `Pay ${money(s.tax!)}`;
  if (s.kind === 'start') return 'Collect ₹200';
  if (s.kind === 'jail') return 'Just visiting';
  if (s.kind === 'rest') return 'Free stop';
  return '';
}

export default function Game({ room, me, onLeave, notify }: Props) {
  const g = room.game as GameState;
  const [selected, setSelected] = useState<number | null>(null);
  const [trading, setTrading] = useState(false);
  const [busy, setBusy] = useState(false);
  const logRef = useRef<HTMLDivElement>(null);

  const meP = g.players.find((p) => p.id === me);
  const turnP = current(g);
  const myTurn = turnP.id === me && g.phase !== 'over';
  const seatOf = (id: string) => room.seats.find((s) => s.id === id);
  const colorOf = (id: string | null) => g.players.find((p) => p.id === id)?.color;

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
  }, [g.log.length]);

  const run = async (a: Action) => {
    setBusy(true);
    try {
      await api.act(a);
    } catch (e: any) {
      notify(e.message);
    } finally {
      setBusy(false);
    }
  };

  const tokensAt = useMemo(() => {
    const m = new Map<number, Player[]>();
    for (const p of g.players) if (!p.bankrupt) m.set(p.pos, [...(m.get(p.pos) ?? []), p]);
    return m;
  }, [g]);

  const turnText = myTurn
    ? `Your turn${g.dice ? ` · rolled ${g.dice[0]} + ${g.dice[1]}` : ''}`
    : `${turnP.name}'s turn${g.dice ? ` · rolled ${g.dice[0]} + ${g.dice[1]}` : ''}`;

  const turnLine = (
    <div className="turn-line">
      <span className="dot" style={{ background: turnP.color }} />
      {turnText}
      {seatOf(turnP.id)?.connected === false && <span style={{ color: '#4F6B60', fontWeight: 500 }}>(offline, auto-plays in 2 min)</span>}
    </div>
  );

  const cardBox = g.lastCard && (
    <div className={`game-card ${g.lastCard.deck}`}>
      <small>{g.lastCard.deck === 'chance' ? 'Chance' : 'Community'}</small>
      {g.lastCard.text}
    </div>
  );

  const actionPanel =
    g.phase === 'over' ? null : (
      <ActionPanel g={g} me={me} meP={meP} myTurn={myTurn} busy={busy} run={run} turnName={turnP.name} />
    );

  return (
    <div className="game-page">
      <header className="game-head">
        <div className="left">
          <Logo size={36} />
          <span className="pill">
            Room <b>{room.code}</b>
          </span>
        </div>
        <div className="right">
          <a className="btn btn-ghost" href="#rules" onClick={(e) => { e.preventDefault(); setSelected(-1); }}>
            <Icon name="book" size={16} /> <span className="lbl">Rules</span>
          </a>
          <button className="btn btn-ghost" onClick={() => confirm('Leave the game? You will be out.') && onLeave()}>
            <Icon name="exit" size={16} /> <span className="lbl">Leave</span>
          </button>
        </div>
      </header>

      <div className="game-body">
        <div className="board-wrap">
          <div className="board">
            {BOARD.map((s) => {
              const { row, col } = cell(s.id);
              const ps = g.props[s.id];
              const oc = colorOf(ps?.owner ?? null);
              const icon = squareIcon(s);
              const here = s.id === turnP.pos && g.phase !== 'over';
              return (
                <button
                  key={s.id}
                  className={`sq ${side(s.id)} ${ps?.mortgaged ? 'mortgaged' : ''} ${here ? 'current' : ''} ${s.id % 9 === 0 ? 'corner' : ''}`}
                  style={{ gridRow: row, gridColumn: col }}
                  onClick={() => setSelected(s.id)}
                  aria-label={`${s.name}${ps?.owner ? `, owned by ${g.players.find((p) => p.id === ps.owner)?.name}` : ''}`}
                >
                  {s.group && <span className="band" style={{ background: GROUP_COLORS[s.group] }} />}
                  {icon && (
                    <span className="sq-icon">
                      <Icon name={icon} size={s.id % 9 === 0 ? 22 : 15} />
                    </span>
                  )}
                  <span className="sq-name">{s.name}</span>
                  <span className="sq-short">{SHORT_NAMES[s.id]}</span>
                  {squareSub(s) && <span className="sq-sub">{squareSub(s)}</span>}
                  {ps && ps.houses > 0 && (
                    <span className="houses">
                      {ps.houses === 5 ? <span className="hotel" /> : Array.from({ length: ps.houses }, (_, i) => <span key={i} />)}
                    </span>
                  )}
                  {oc && <span className="owner-dot" style={{ background: oc }} />}
                  <span className="tokens">
                    {(tokensAt.get(s.id) ?? []).map((p) => (
                      <span
                        key={p.id}
                        className={`token ${p.id === turnP.id ? 'active' : ''} ${p.inJail ? 'jailed' : ''}`}
                        style={{ background: p.color }}
                        title={p.name}
                      />
                    ))}
                  </span>
                </button>
              );
            })}

            <div className="center">
              <div className="center-title">NEW BUSINESS</div>
              {g.phase === 'over' ? (
                <div className="winner">
                  <Icon name="trophy" size={48} color="#E9B824" />
                  <b>{g.players.find((p) => p.id === g.winner)?.name} wins!</b>
                  <button className="btn btn-primary" onClick={onLeave}>Back to home</button>
                </div>
              ) : (
                <>
                  {turnLine}
                  <div className="dice">
                    <Die value={g.dice?.[0] ?? null} />
                    <Die value={g.dice?.[1] ?? null} />
                  </div>
                  {cardBox}
                  {actionPanel}
                </>
              )}
            </div>
          </div>
        </div>

        {g.phase !== 'over' && (
          <div className="sheet">
            {turnLine}
            {cardBox}
            {actionPanel}
          </div>
        )}

        <aside className="side">
          <section className="panel">
            <h2>Players</h2>
            {g.players.map((p) => (
              <div key={p.id} className={`pcard ${p.id === turnP.id && g.phase !== 'over' ? 'turn' : ''} ${p.bankrupt ? 'out' : ''}`}>
                <div className="pcard-top">
                  <Avatar name={p.name} color={p.color} size={28} />
                  <span className="pcard-name">
                    {p.name}
                    {p.id === me && ' (you)'}
                  </span>
                  {p.id === turnP.id && g.phase !== 'over' && <span className="tag">TURN</span>}
                  {p.inJail && <span className="tag dim">IN JAIL</span>}
                  {seatOf(p.id)?.connected === false && !p.bankrupt && <span className="tag dim">OFFLINE</span>}
                  <span className="pcard-money">{p.bankrupt ? 'Out' : money(p.money)}</span>
                </div>
                <div className="chips">
                  {p.jailCards > 0 && <span className="chip">Jail card ×{p.jailCards}</span>}
                  {BOARD.filter((s) => g.props[s.id]?.owner === p.id).map((s) => (
                    <button key={s.id} className={`chip ${g.props[s.id].mortgaged ? 'mortgaged' : ''}`} onClick={() => setSelected(s.id)}>
                      <i style={{ background: headColor(s) }} />
                      {s.name}
                    </button>
                  ))}
                </div>
              </div>
            ))}
            {meP && !meP.bankrupt && g.phase !== 'over' && (
              <>
                {g.trade ? (
                  <IncomingTrade g={g} me={me} run={run} />
                ) : trading ? (
                  <TradePanel g={g} me={me} onClose={() => setTrading(false)} run={run} />
                ) : (
                  <button className="btn btn-gold" onClick={() => setTrading(true)}>
                    <Icon name="trade" /> Propose a trade
                  </button>
                )}
              </>
            )}
          </section>

          <section className="panel">
            <h2>Activity</h2>
            <div className="log" ref={logRef}>
              {g.log.slice(-60).map((l, i) => {
                const who = g.players.find((p) => l.startsWith(p.name));
                return (
                  <div key={g.log.length - 60 + i}>
                    <i style={who ? { background: who.color } : undefined} />
                    {l}
                  </div>
                );
              })}
            </div>
          </section>
        </aside>
      </div>

      {selected === -1 && <RulesModal onClose={() => setSelected(null)} />}
      {selected !== null && selected >= 0 && (
        <SquareInfo s={BOARD[selected]} g={g} me={me} myTurn={myTurn} busy={busy} run={run} onClose={() => setSelected(null)} />
      )}
    </div>
  );
}

function ActionPanel(props: {
  g: GameState;
  me: string;
  meP: Player | undefined;
  myTurn: boolean;
  busy: boolean;
  run: (a: Action) => void;
  turnName: string;
}) {
  const { g, me, meP, myTurn, busy, run, turnName } = props;
  if (!myTurn || !meP) {
    const here = BOARD[current(g).pos];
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
        <PropertyCard s={here} g={g}>
          <div className="row">
            <button className="btn btn-primary" disabled={busy || meP.money < here.price!} onClick={() => run({ type: 'buy' })}>
              Buy for {money(here.price!)}
            </button>
            <button className="btn" disabled={busy} onClick={() => run({ type: 'skip' })}>
              Don't buy
            </button>
          </div>
          {meP.money < here.price! && <p>You need {money(here.price! - meP.money)} more to buy this.</p>}
        </PropertyCard>
      )}
      {g.phase === 'debt' && (
        <>
          <p>
            You owe <b>{money(debtTotal)}</b> and have {money(meP.money)}. Sell houses or mortgage your properties (tap them), then pay.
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

function PropertyCard({ s, g, children }: { s: Square; g: GameState; children?: React.ReactNode }) {
  const photo = useCityPhoto(s.kind === 'city' ? s.name : null);
  const icon = squareIcon(s);
  const base = baseRent(s);
  const label = s.group ? `${GROUP_LABEL[s.group]} group` : s.kind === 'transport' ? 'Transport' : s.kind === 'utility' ? 'Utility' : '';
  return (
    <div className="prop-card">
      {s.kind === 'city' ? (
        <div className="prop-photo" style={{ background: headColor(s) }}>
          {photo && <img src={photo.src} alt={`${s.name} city`} />}
          <span className="stripe" style={{ background: headColor(s) }} />
          {photo && (
            <a href={photo.page} target="_blank" rel="noreferrer">
              Photo: Wikipedia
            </a>
          )}
          <div className="over">
            <b>{s.name}</b>
            <span>{label}</span>
          </div>
        </div>
      ) : (
        <div className={`prop-head ${lightHead(s) ? 'light' : ''}`} style={{ background: headColor(s) }}>
          <b style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {icon && <Icon name={icon} size={20} />} {s.name}
          </b>
          <span>{label}</span>
        </div>
      )}
      <div className="prop-body">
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
            <b>₹25 – ₹200</b>
          </div>
        )}
        {s.kind === 'utility' && (
          <div className="kv">
            <span>Rent</span>
            <b>4× or 10× dice</b>
          </div>
        )}
        {g.props[s.id]?.mortgaged && <p>Mortgaged: no rent is collected.</p>}
        {children}
      </div>
    </div>
  );
}

function IncomingTrade({ g, me, run }: { g: GameState; me: string; run: (a: Action) => void }) {
  const t = g.trade!;
  const nm = (id: string) => g.players.find((p) => p.id === id)?.name ?? '?';
  const list = (sqs: number[], cash: number) =>
    [...sqs.map((s) => BOARD[s].name), cash ? money(cash) : ''].filter(Boolean).join(', ') || 'nothing';
  return (
    <div className="offer">
      <b>Trade offer</b>
      <p>
        {nm(t.from)} gives {list(t.giveProps, t.giveMoney)}
        <br />
        {nm(t.to)} gives {list(t.getProps, t.getMoney)}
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
      {t.to !== me && t.from !== me && <p style={{ color: '#A9C2B7' }}>Waiting for {nm(t.to)}…</p>}
    </div>
  );
}

function SquareInfo(props: { s: Square; g: GameState; me: string; myTurn: boolean; busy: boolean; run: (a: Action) => void; onClose: () => void }) {
  const { s, g, me, myTurn, busy, run, onClose } = props;
  const ps = g.props[s.id];
  const owner = ps?.owner ? g.players.find((p) => p.id === ps.owner) : null;
  const mine = ps?.owner === me;
  const canManage = mine && myTurn;
  const base = baseRent(s);
  const icon = squareIcon(s);

  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal" role="dialog" aria-label={s.name} onClick={(e) => e.stopPropagation()}>
        {isOwnable(s) ? (
          <>
            <PropertyCard s={s} g={g}>
              <div className="kv">
                <span>Owner</span>
                <b>{owner ? owner.name : 'Nobody yet'}</b>
              </div>
              {s.kind === 'city' && (
                <table className="rent">
                  <tbody>
                    <tr><td>Rent</td><td>{money(base)}</td></tr>
                    <tr><td>Whole colour group</td><td>{money(base * 2)}</td></tr>
                    {[1, 2, 3, 4].map((h) => (
                      <tr key={h} className={ps.houses === h ? 'now' : ''}>
                        <td>With {h} house{h > 1 ? 's' : ''}</td>
                        <td>{money(base * HOUSE_MULTIPLIER[h])}</td>
                      </tr>
                    ))}
                    <tr className={ps.houses === 5 ? 'now' : ''}><td>With hotel</td><td>{money(base * HOUSE_MULTIPLIER[5])}</td></tr>
                    <tr><td>House cost</td><td>{money(s.houseCost!)}</td></tr>
                    <tr><td>Mortgage value</td><td>{money(s.price! / 2)}</td></tr>
                  </tbody>
                </table>
              )}
              {canManage && (
                <div className="action" style={{ maxWidth: 'none' }}>
                  {s.kind === 'city' && ownsGroup(g, me, s.id) && ps.houses < 5 && (
                    <button className="btn btn-primary" disabled={busy} onClick={() => run({ type: 'build', square: s.id })}>
                      Build {ps.houses === 4 ? 'hotel' : 'house'} ({money(s.houseCost!)})
                    </button>
                  )}
                  {ps.houses > 0 && (
                    <button className="btn" disabled={busy} onClick={() => run({ type: 'sell', square: s.id })}>
                      Sell {ps.houses === 5 ? 'hotel' : 'house'} (+{money(s.houseCost! / 2)})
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
          </>
        ) : (
          <>
            <div className="prop-head" style={{ background: '#1F8A5B' }}>
              <b style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                {icon && <Icon name={icon} size={20} />} {s.name}
              </b>
            </div>
            <div className="prop-body">
              <p>{describe(s)}</p>
              <button className="btn" onClick={onClose}>Close</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function RulesModal({ onClose }: { onClose: () => void }) {
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal" role="dialog" aria-label="Rules" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 460 }}>
        <div className="prop-head" style={{ background: '#1F8A5B' }}>
          <b style={{ display: 'flex', alignItems: 'center', gap: 8 }}><Icon name="book" size={20} /> How to play</b>
        </div>
        <div className="prop-body">
          <p>Roll two dice and move. Buy unowned cities, transport and utilities you land on. Others pay you rent when they land on yours.</p>
          <p>Own a whole colour group to double its rent and build houses (up to 4, then a hotel). Passing Start pays ₹200.</p>
          <p>Doubles give another roll; three doubles send you to Jail. Short on cash? Sell houses or mortgage. The last player not bankrupt wins.</p>
          <button className="btn" onClick={onClose}>Got it</button>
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
