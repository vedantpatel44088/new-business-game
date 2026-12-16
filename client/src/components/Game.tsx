import { useEffect, useMemo, useRef, useState } from 'react';
import { BOARD, GROUP_COLORS, HOUSE_MULTIPLIER, JAIL_FINE, baseRent, isOwnable, type Square } from '../../../shared/board';
import { current, liquidValue, ownsGroup, unmortgageCost, type Action, type GameState, type Player } from '../../../shared/engine';
import type { PublicRoom } from '../../../shared/protocol';
import { api } from '../socket';
import TradePanel from './TradePanel';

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

const side = (i: number) => (i % 9 === 0 ? 'corner' : i < 9 ? 'bottom' : i < 18 ? 'left' : i < 27 ? 'top' : 'right');

const DIE = ['', '⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];
const money = (n: number) => `₹${n.toLocaleString('en-IN')}`;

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

  const ownerColor = (sq: number) => {
    const o = g.props[sq]?.owner;
    return o ? g.players.find((p) => p.id === o)?.color : undefined;
  };

  const here = BOARD[turnP.pos];
  const debtTotal = g.debt?.payees.reduce((s, x) => s + x.amount, 0) ?? 0;

  return (
    <div className="game">
      <div className="board">
        {BOARD.map((s) => {
          const { row, col } = cell(s.id);
          const ps = g.props[s.id];
          const oc = ownerColor(s.id);
          return (
            <button
              key={s.id}
              className={`sq ${side(s.id)} kind-${s.kind} ${ps?.mortgaged ? 'mortgaged' : ''}`}
              style={{ gridRow: row, gridColumn: col }}
              onClick={() => setSelected(s.id)}
              title={s.name}
            >
              {s.group && <span className="band" style={{ background: GROUP_COLORS[s.group] }} />}
              <span className="sq-name">{s.name}</span>
              {s.price && <span className="sq-price">{money(s.price)}</span>}
              {s.kind === 'tax' && <span className="sq-price">pay {money(s.tax!)}</span>}
              {ps && ps.houses > 0 && <span className="houses">{ps.houses === 5 ? '🏨' : '🏠'.repeat(ps.houses)}</span>}
              {oc && <span className="owner" style={{ background: oc }} />}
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
          <div className="title">NEW BUSINESS</div>
          {g.phase === 'over' ? (
            <div className="winner">
              🏆 {g.players.find((p) => p.id === g.winner)?.name} wins!
              <button className="primary" onClick={onLeave}>
                Back to home
              </button>
            </div>
          ) : (
            <>
              <div className="turn">
                <span className="token" style={{ background: turnP.color }} />
                {myTurn ? 'Your turn' : `${turnP.name}'s turn`}
                {seatOf(turnP.id)?.connected === false && <span className="muted"> (offline, auto-plays in 2 min)</span>}
              </div>
              <div className="dice">{g.dice ? `${DIE[g.dice[0]]} ${DIE[g.dice[1]]}` : '🎲'}</div>
              {g.lastCard && (
                <div className={`game-card ${g.lastCard.deck}`}>
                  <b>{g.lastCard.deck === 'chance' ? 'Chance' : 'Community'}</b>
                  <div>{g.lastCard.text}</div>
                </div>
              )}
              {myTurn && meP && (
                <div className="actions">
                  {g.phase === 'roll' && meP.inJail && (
                    <>
                      <p className="muted">You are in Jail (try {meP.jailTries + 1} of 3).</p>
                      <button disabled={busy || meP.money < JAIL_FINE} onClick={() => run({ type: 'payJail' })}>
                        Pay {money(JAIL_FINE)}
                      </button>
                      {meP.jailCards > 0 && (
                        <button disabled={busy} onClick={() => run({ type: 'useJailCard' })}>
                          Use Get Out of Jail card
                        </button>
                      )}
                    </>
                  )}
                  {g.phase === 'roll' && (
                    <button className="primary" disabled={busy} onClick={() => run({ type: 'roll' })}>
                      {meP.inJail ? 'Roll for a double' : g.dice ? 'Roll again' : 'Roll dice'}
                    </button>
                  )}
                  {g.phase === 'buy' && (
                    <>
                      <p>
                        Buy <b>{here.name}</b> for {money(here.price!)}?
                      </p>
                      <button className="primary" disabled={busy || meP.money < here.price!} onClick={() => run({ type: 'buy' })}>
                        Buy
                      </button>
                      <button disabled={busy} onClick={() => run({ type: 'skip' })}>
                        Don't buy
                      </button>
                    </>
                  )}
                  {g.phase === 'debt' && (
                    <>
                      <p>
                        You owe <b>{money(debtTotal)}</b> and have {money(meP.money)}. Sell houses or mortgage
                        properties (tap your squares), then pay.
                      </p>
                      <button className="primary" disabled={busy || meP.money < debtTotal} onClick={() => run({ type: 'payDebt' })}>
                        Pay {money(debtTotal)}
                      </button>
                      {liquidValue(g, me) < debtTotal && <p className="muted">You cannot raise enough money.</p>}
                      <button className="danger" disabled={busy} onClick={() => confirm('Declare bankruptcy and leave the game?') && run({ type: 'bankrupt' })}>
                        Declare bankruptcy
                      </button>
                    </>
                  )}
                  {g.phase === 'end' && (
                    <button className="primary" disabled={busy} onClick={() => run({ type: 'endTurn' })}>
                      End turn
                    </button>
                  )}
                </div>
              )}
            </>
          )}
          <div className="log" ref={logRef}>
            {g.log.slice(-40).map((l, i) => (
              <div key={g.log.length - 40 + i}>{l}</div>
            ))}
          </div>
        </div>
      </div>

      <aside className="side">
        <div className="room-bar">
          Room <b>{room.code}</b>
          <button className="link" onClick={() => confirm('Leave the game? You will be out.') && onLeave()}>
            Leave
          </button>
        </div>
        <ul className="players">
          {g.players.map((p) => (
            <li key={p.id} className={`${p.id === turnP.id ? 'is-turn' : ''} ${p.bankrupt ? 'out' : ''}`}>
              <span className="token" style={{ background: p.color }} />
              <span className="pname">
                {p.name}
                {p.id === me && ' (you)'}
                {seatOf(p.id)?.connected === false && !p.bankrupt && ' · offline'}
              </span>
              <span className="pmoney">{p.bankrupt ? 'Bankrupt' : money(p.money)}</span>
              <div className="pprops">
                {p.inJail && <span className="tag">In Jail</span>}
                {p.jailCards > 0 && <span className="tag">Jail card ×{p.jailCards}</span>}
                {BOARD.filter((s) => g.props[s.id]?.owner === p.id).map((s) => (
                  <button
                    key={s.id}
                    className={`chip ${g.props[s.id].mortgaged ? 'mortgaged' : ''}`}
                    style={{ borderColor: s.group ? GROUP_COLORS[s.group] : '#888' }}
                    onClick={() => setSelected(s.id)}
                  >
                    {s.name}
                  </button>
                ))}
              </div>
            </li>
          ))}
        </ul>
        {meP && !meP.bankrupt && g.phase !== 'over' && (
          <div className="trade-box">
            {g.trade ? (
              <IncomingTrade g={g} me={me} run={run} />
            ) : trading ? (
              <TradePanel g={g} me={me} onClose={() => setTrading(false)} run={run} />
            ) : (
              <button onClick={() => setTrading(true)}>Propose a trade</button>
            )}
          </div>
        )}
      </aside>

      {selected !== null && (
        <SquareInfo
          s={BOARD[selected]}
          g={g}
          me={me}
          myTurn={myTurn}
          busy={busy}
          run={run}
          onClose={() => setSelected(null)}
        />
      )}
    </div>
  );
}

function IncomingTrade({ g, me, run }: { g: GameState; me: string; run: (a: Action) => void }) {
  const t = g.trade!;
  const nm = (id: string) => g.players.find((p) => p.id === id)?.name ?? '?';
  const list = (sqs: number[], cash: number) =>
    [...sqs.map((s) => BOARD[s].name), cash ? money(cash) : ''].filter(Boolean).join(', ') || 'nothing';
  return (
    <div className="incoming">
      <b>Trade offer</b>
      <p>
        {nm(t.from)} gives {list(t.giveProps, t.giveMoney)}
        <br />
        {nm(t.to)} gives {list(t.getProps, t.getMoney)}
      </p>
      {t.to === me && (
        <>
          <button className="primary" onClick={() => run({ type: 'acceptTrade' })}>
            Accept
          </button>
          <button onClick={() => run({ type: 'rejectTrade' })}>Decline</button>
        </>
      )}
      {t.from === me && <button onClick={() => run({ type: 'rejectTrade' })}>Cancel offer</button>}
      {t.to !== me && t.from !== me && <p className="muted">Waiting for {nm(t.to)}…</p>}
    </div>
  );
}

function SquareInfo(props: {
  s: Square;
  g: GameState;
  me: string;
  myTurn: boolean;
  busy: boolean;
  run: (a: Action) => void;
  onClose: () => void;
}) {
  const { s, g, me, myTurn, busy, run, onClose } = props;
  const ps = g.props[s.id];
  const owner = ps?.owner ? g.players.find((p) => p.id === ps.owner) : null;
  const mine = ps?.owner === me;
  const canManage = mine && myTurn;
  const base = baseRent(s);
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        {s.group && <div className="modal-band" style={{ background: GROUP_COLORS[s.group] }} />}
        <h3>{s.name}</h3>
        {isOwnable(s) ? (
          <>
            <p>
              Price {money(s.price!)} · Owner: {owner ? owner.name : 'none'}
              {ps.mortgaged && ' · mortgaged'}
            </p>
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
                </tbody>
              </table>
            )}
            {s.kind === 'transport' && <p>Rent: ₹25 / ₹50 / ₹100 / ₹200 for 1 to 4 transport squares owned.</p>}
            {s.kind === 'utility' && <p>Rent: 4× the dice roll, or 10× if both utilities are owned.</p>}
            <p className="muted">Mortgage value {money(s.price! / 2)}</p>
            {canManage && (
              <div className="actions">
                {s.kind === 'city' && ownsGroup(g, me, s.id) && ps.houses < 5 && (
                  <button disabled={busy} onClick={() => run({ type: 'build', square: s.id })}>
                    Build {ps.houses === 4 ? 'hotel' : 'house'} ({money(s.houseCost!)})
                  </button>
                )}
                {ps.houses > 0 && (
                  <button disabled={busy} onClick={() => run({ type: 'sell', square: s.id })}>
                    Sell {ps.houses === 5 ? 'hotel' : 'house'} (+{money(s.houseCost! / 2)})
                  </button>
                )}
                {!ps.mortgaged && ps.houses === 0 && (
                  <button disabled={busy} onClick={() => run({ type: 'mortgage', square: s.id })}>
                    Mortgage (+{money(s.price! / 2)})
                  </button>
                )}
                {ps.mortgaged && (
                  <button disabled={busy} onClick={() => run({ type: 'unmortgage', square: s.id })}>
                    Lift mortgage ({money(unmortgageCost(s.id))})
                  </button>
                )}
              </div>
            )}
            {mine && !myTurn && <p className="muted">You can build or mortgage on your turn.</p>}
          </>
        ) : (
          <p>{describe(s)}</p>
        )}
        <button className="link" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
}

function describe(s: Square) {
  switch (s.kind) {
    case 'start':
      return 'Collect ₹200 every time you pass or land here.';
    case 'jail':
      return 'Just visiting, unless you were sent to Jail.';
    case 'rest':
      return 'Take a rest. Nothing happens here.';
    case 'gotojail':
      return 'Go straight to Jail. Do not collect ₹200.';
    case 'tax':
      return `Pay ₹${s.tax} to the bank.`;
    case 'chance':
      return 'Draw a Chance card.';
    case 'community':
      return 'Draw a Community card.';
    default:
      return '';
  }
}
