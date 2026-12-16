export function Logo({ size = 40 }: { size?: number }) {
  return (
    <div className="brand">
      <div className="brand-mark" style={{ width: size, height: size }}>
        <svg width={size * 0.55} height={size * 0.55} viewBox="0 0 24 24" fill="none" stroke="#0B241D" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M3 21h18" />
          <path d="M5 21V8l7-5 7 5v13" />
          <path d="M9 21v-6h6v6" />
        </svg>
      </div>
      <span className="brand-name">New Business</span>
    </div>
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

export function Die({ value, size = 64 }: { value: number | null; size?: number }) {
  const on = value ? PIPS[value] : [];
  return (
    <div className="die" style={{ width: size, height: size, padding: size * 0.15 }} role="img" aria-label={value ? `die showing ${value}` : 'die'}>
      {Array.from({ length: 9 }, (_, k) => (
        <span key={k} className="pip" style={{ width: size * 0.16, height: size * 0.16, background: on.includes(k) ? '#10231C' : 'transparent' }} />
      ))}
    </div>
  );
}

export function Avatar({ name, color, size = 36 }: { name: string; color: string; size?: number }) {
  return (
    <span className="avatar" style={{ width: size, height: size, background: color, fontSize: size * 0.42 }}>
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}

export const money = (n: number) => `₹${n.toLocaleString('en-IN')}`;
