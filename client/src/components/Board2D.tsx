import { useMemo } from 'react';
import { BOARD, GROUP_COLORS, SHORT_NAMES, type Square } from '../../../shared/board';
import { current, type GameState, type Player } from '../../../shared/engine';
import logo from '../assets/logo-stacked.svg';
import { Icon, squareIcon } from '../icons';
import { Die, PieceIcon, money } from './ui';

/** Grid row/column (1-based) for square i on a 10x10 board, Start at bottom-right. */
function cell(i: number): { row: number; col: number } {
  if (i <= 9) return { row: 10, col: 10 - i };
  if (i <= 18) return { row: 10 - (i - 9), col: 1 };
  if (i <= 27) return { row: 1, col: 1 + (i - 18) };
  return { row: 1 + (i - 27), col: 10 };
}
const side = (i: number) => (i % 9 === 0 ? 'corner' : i < 9 ? 'side-b' : i < 18 ? 'side-l' : i < 27 ? 'side-t' : 'side-r');

export function squareSub(s: Square) {
  if (s.price) return money(s.price);
  if (s.kind === 'tax') return `Pay ${money(s.tax!)}`;
  if (s.kind === 'start') return 'Collect ₹200';
  if (s.kind === 'jail') return 'Just visiting';
  if (s.kind === 'rest') return 'Free stop';
  return '';
}

/** The flat board: used when 3D is switched off or the device cannot draw it. */
export default function Board2D({ g, onSelect }: { g: GameState; onSelect: (sq: number) => void }) {
  const turnP = current(g);
  const tokensAt = useMemo(() => {
    const m = new Map<number, Player[]>();
    for (const p of g.players) if (!p.bankrupt) m.set(p.pos, [...(m.get(p.pos) ?? []), p]);
    return m;
  }, [g]);
  const colorOf = (id: string | null) => g.players.find((p) => p.id === id)?.color;

  return (
    <div className="board2d-wrap">
      <div className="board2d">
        {BOARD.map((s) => {
          const { row, col } = cell(s.id);
          const ps = g.props[s.id];
          const oc = colorOf(ps?.owner ?? null);
          const icon = squareIcon(s);
          const here = s.id === turnP.pos && g.phase !== 'over';
          return (
            <button
              key={s.id}
              className={`sq ${side(s.id)} ${ps?.mortgaged ? 'mortgaged' : ''} ${here ? 'current' : ''}`}
              style={{ gridRow: row, gridColumn: col }}
              onClick={() => onSelect(s.id)}
              aria-label={`${s.name}${ps?.owner ? `, owned by ${g.players.find((p) => p.id === ps.owner)?.name}` : ''}`}
            >
              {s.group && <span className="band" style={{ background: GROUP_COLORS[s.group] }} />}
              {icon && (
                <span className="sq-icon">
                  <Icon name={icon} size={s.id % 9 === 0 ? 22 : 15} />
                </span>
              )}
              <span className="sq-name">{s.name === 'Visakhapatnam' ? 'Vizag' : s.name}</span>
              <span className="sq-short">{SHORT_NAMES[s.id]}</span>
              {squareSub(s) && <span className="sq-sub">{squareSub(s)}</span>}
              {ps && ps.houses > 0 && (
                <span className="houses">
                  {ps.houses === 5 ? <span className="hotel" /> : Array.from({ length: ps.houses }, (_, i) => <span key={i} />)}
                </span>
              )}
              {oc && (
                <span className="owner-mark">
                  <PieceIcon color={oc} size={14} />
                </span>
              )}
              <span className="tokens">
                {(tokensAt.get(s.id) ?? []).map((p) => (
                  <span key={p.id} className={`token ${p.id === turnP.id ? 'active' : ''}`} title={p.name}>
                    <PieceIcon color={p.color} size={18} />
                  </span>
                ))}
              </span>
            </button>
          );
        })}
        <div className="center2d">
          <img src={logo} alt="New Business" />
          <div className="dice-row">
            <Die value={g.dice?.[0] ?? null} size={52} />
            <Die value={g.dice?.[1] ?? null} size={52} />
          </div>
        </div>
      </div>
    </div>
  );
}
