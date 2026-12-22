import type { Square } from '../../shared/board';

export const ICON_PATHS: Record<string, string[]> = {
  start: ['M5 12h14', 'M13 6l6 6-6 6'],
  train: ['M8 3h8a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3z', 'M5 11h14', 'M9 15h.01', 'M15 15h.01', 'M8 21l2-3', 'M16 21l-2-3'],
  bus: ['M6 3h12a2 2 0 0 1 2 2v12H4V5a2 2 0 0 1 2-2z', 'M4 11h16', 'M8 15h.01', 'M16 15h.01', 'M6 17v3', 'M18 17v3'],
  plane: ['M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z'],
  ship: ['M2 20c2 1 4 1 6 0s4-1 6 0 4 1 6 0', 'M4 17l-1-5h18l-1 5', 'M6 12V7h12v5', 'M12 3v4'],
  bolt: ['M13 2 3 14h9l-1 8 10-12h-9l1-8z'],
  drop: ['M12 2.7s7 7.3 7 12.3a7 7 0 0 1-14 0c0-5 7-12.3 7-12.3z'],
  chance: ['M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3', 'M12 17h.01', 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z'],
  gift: ['M20 12v10H4V12', 'M2 7h20v5H2z', 'M12 22V7', 'M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7z', 'M12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z'],
  tax: ['M4 2v20l3-2 3 2 3-2 3 2 3-2 1 .7V2l-1 .7-3-2-3 2-3-2-3 2-3-2z', 'M8 8h8', 'M8 12h8', 'M8 16h5'],
  lock: ['M5 11h14v10H5z', 'M8 11V7a4 4 0 0 1 8 0v4'],
  coffee: ['M17 8h1a4 4 0 0 1 0 8h-1', 'M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4z', 'M6 2v2', 'M10 2v2', 'M14 2v2'],
  police: ['M12 2 4 5v6c0 5 3.5 9.7 8 11 4.5-1.3 8-6 8-11V5z', 'M9 12l2 2 4-4'],
  city: ['M3 21h18', 'M5 21V7l6-4v18', 'M19 21V11l-8-4', 'M9 9h.01', 'M9 13h.01', 'M9 17h.01'],
  copy: ['M9 9h11v11H9z', 'M5 15H4V4h11v1'],
  x: ['M18 6 6 18', 'M6 6l12 12'],
  dice: ['M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z', 'M8 8h.01', 'M16 16h.01', 'M12 12h.01'],
  trade: ['M7 10h14l-4-4', 'M17 14H3l4 4'],
  book: ['M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5z', 'M4 19.5V21h16'],
  exit: ['M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4', 'M16 17l5-5-5-5', 'M21 12H9'],
  trophy: ['M8 21h8', 'M12 17v4', 'M7 4h10v5a5 5 0 0 1-10 0z', 'M17 5h3v2a3 3 0 0 1-3 3', 'M7 5H4v2a3 3 0 0 0 3 3'],
  users: ['M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2', 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', 'M22 21v-2a4 4 0 0 0-3-3.9', 'M16 3.1a4 4 0 0 1 0 7.8'],
  home: ['M3 21h18', 'M5 21V8l7-5 7 5v13', 'M9 21v-6h6v6'],
  cube: ['M21 16V8a2 2 0 0 0-1-1.7l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.7l7 4a2 2 0 0 0 2 0l7-4a2 2 0 0 0 1-1.7z', 'M3.3 7 12 12l8.7-5', 'M12 22V12'],
  grid: ['M3 3h18v18H3z', 'M3 9h18', 'M3 15h18', 'M9 3v18', 'M15 3v18'],
  sound: ['M11 5 6 9H2v6h4l5 4z', 'M15.5 8.5a5 5 0 0 1 0 7', 'M18.5 5.5a9 9 0 0 1 0 13'],
  mute: ['M11 5 6 9H2v6h4l5 4z', 'M22 9l-6 6', 'M16 9l6 6'],
  list: ['M8 6h13', 'M8 12h13', 'M8 18h13', 'M3 6h.01', 'M3 12h.01', 'M3 18h.01'],
  plus: ['M12 5v14', 'M5 12h14'],
  minus: ['M5 12h14'],
  wallet: ['M20 12V8H6a2 2 0 0 1 0-4h12v4', 'M4 6v12a2 2 0 0 0 2 2h14v-4', 'M18 12a2 2 0 0 0 0 4h4v-4z'],
};

export type IconName = keyof typeof ICON_PATHS;

export function Icon({ name, size = 18, color = 'currentColor', label }: { name: IconName; size?: number; color?: string; label?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      style={{ flex: 'none' }}
    >
      {ICON_PATHS[name].map((d, i) => (
        <path key={i} d={d} />
      ))}
    </svg>
  );
}

/** The icon for a board square, or null for cities. */
export function squareIcon(s: Square): IconName | null {
  switch (s.kind) {
    case 'start': return 'start';
    case 'transport': return ({ 5: 'train', 14: 'bus', 23: 'plane', 30: 'ship' } as Record<number, IconName>)[s.id] ?? 'train';
    case 'utility': return s.id === 11 ? 'bolt' : 'drop';
    case 'chance': return 'chance';
    case 'community': return 'gift';
    case 'tax': return 'tax';
    case 'jail': return 'lock';
    case 'rest': return 'coffee';
    case 'gotojail': return 'police';
    default: return null;
  }
}
