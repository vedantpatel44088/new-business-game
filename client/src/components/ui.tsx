import { TOKEN_NAMES, tokenShape } from '../../../shared/board';
import logoMark from '../assets/logo-mark.svg';
import logo from '../assets/logo.svg';

export function Logo({ height = 44, markOnly = false }: { height?: number; markOnly?: boolean }) {
  return <img className="logo" src={markOnly ? logoMark : logo} alt="New Business" style={{ height, width: 'auto' }} />;
}

/** Outline of each piece on a 24 by 24 grid: Disc, Block, Gem, Peak, Hex, Star. */
const SHAPE_PATHS = [
  'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z',
  'M7 3.5h10A3.5 3.5 0 0 1 20.5 7v10a3.5 3.5 0 0 1-3.5 3.5H7A3.5 3.5 0 0 1 3.5 17V7A3.5 3.5 0 0 1 7 3.5z',
  'M12 2 21.5 12 12 22 2.5 12z',
  'M12 3 22 20.5H2z',
  'M7 3.3h10l5 8.7-5 8.7H7L2 12z',
  'M12 2l2.9 6.3 6.9.8-5.1 4.7 1.4 6.8L12 17.2 5.9 20.6l1.4-6.8L2.2 9.1l6.9-.8z',
];

/** A player's piece as a flat icon: colour and shape together. */
export function PieceIcon({ color, size = 32, label, shape: fixed }: { color: string; size?: number; label?: string; shape?: number }) {
  const shape = fixed ?? tokenShape(color);
  return (
    <svg
      className="piece"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      role={label ? 'img' : undefined}
      aria-label={label ? `${label} (${TOKEN_NAMES[shape]})` : undefined}
      aria-hidden={label ? undefined : true}
      style={{ flex: 'none' }}
    >
      <path d={SHAPE_PATHS[shape]} fill={color} stroke="#FFFCFA" strokeWidth="1.6" strokeLinejoin="round" />
    </svg>
  );
}

const PIPS: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

export function Die({ value, size = 44 }: { value: number | null; size?: number }) {
  const on = value ? PIPS[value] : [];
  return (
    <div className="die" style={{ width: size, height: size, padding: size * 0.16 }} role="img" aria-label={value ? `die showing ${value}` : 'die'}>
      {Array.from({ length: 9 }, (_, k) => (
        <span key={k} className="pip" style={{ width: size * 0.17, height: size * 0.17, background: on.includes(k) ? '#3B1D3F' : 'transparent' }} />
      ))}
    </div>
  );
}

export const money = (n: number) => `₹${n.toLocaleString('en-IN')}`;
