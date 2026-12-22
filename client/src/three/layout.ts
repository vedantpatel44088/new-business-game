/** Board geometry shared by the 3D scene: where each of the 36 squares sits, in world units. */

export type Side = 'b' | 'l' | 't' | 'r' | 'c';

export interface TileBox {
  /** Centre of the square on the table (x to the right, z toward the viewer). */
  x: number;
  z: number;
  /** Size along x and along z. */
  w: number;
  d: number;
  side: Side;
}

const EDGE = 4.75;

/** Start is the near-right corner; squares run clockwise as seen from above, like the 2D board. */
export function tileBox(i: number): TileBox {
  if (i === 0) return { x: EDGE, z: EDGE, w: 1.5, d: 1.5, side: 'c' };
  if (i < 9) return { x: 3.5 - (i - 1), z: EDGE, w: 1, d: 1.5, side: 'b' };
  if (i === 9) return { x: -EDGE, z: EDGE, w: 1.5, d: 1.5, side: 'c' };
  if (i < 18) return { x: -EDGE, z: 3.5 - (i - 10), w: 1.5, d: 1, side: 'l' };
  if (i === 18) return { x: -EDGE, z: -EDGE, w: 1.5, d: 1.5, side: 'c' };
  if (i < 27) return { x: -3.5 + (i - 19), z: -EDGE, w: 1, d: 1.5, side: 't' };
  if (i === 27) return { x: EDGE, z: -EDGE, w: 1.5, d: 1.5, side: 'c' };
  return { x: EDGE, z: -3.5 + (i - 28), w: 1.5, d: 1, side: 'r' };
}

export const BAND = 0.3;

/** Centre of the colour band (inner edge of the square) and whether it runs along x. */
export function bandBox(b: TileBox): { x: number; z: number; w: number; d: number; alongX: boolean } {
  switch (b.side) {
    case 'b': return { x: b.x, z: b.z - b.d / 2 + BAND / 2, w: b.w, d: BAND, alongX: true };
    case 't': return { x: b.x, z: b.z + b.d / 2 - BAND / 2, w: b.w, d: BAND, alongX: true };
    case 'l': return { x: b.x + b.w / 2 - BAND / 2, z: b.z, w: BAND, d: b.d, alongX: false };
    default: return { x: b.x - b.w / 2 + BAND / 2, z: b.z, w: BAND, d: b.d, alongX: false };
  }
}

/** Where the owner's ribbon sits: along the outer edge of the square. */
export function ribbonBox(b: TileBox): { x: number; z: number; w: number; d: number } {
  const T = 0.13;
  switch (b.side) {
    case 'b': return { x: b.x, z: b.z + b.d / 2 - T / 2 - 0.05, w: b.w - 0.16, d: T };
    case 't': return { x: b.x, z: b.z - b.d / 2 + T / 2 + 0.05, w: b.w - 0.16, d: T };
    case 'l': return { x: b.x - b.w / 2 + T / 2 + 0.05, z: b.z, w: T, d: b.d - 0.16 };
    default: return { x: b.x + b.w / 2 - T / 2 - 0.05, z: b.z, w: T, d: b.d - 0.16 };
  }
}

/** Depth of the outer part of a side square that is kept free of text, for pieces to stand on. */
export const STAND = 0.42;

/** Where the owner's medallion sits: at one end of the ribbon, so a piece on the square does not hide it. */
export function medalSpot(b: TileBox): { x: number; z: number } {
  const edge = 0.2;
  switch (b.side) {
    case 'b': return { x: b.x + b.w / 2 - 0.25, z: b.z + b.d / 2 - edge };
    case 't': return { x: b.x + b.w / 2 - 0.25, z: b.z - b.d / 2 + edge };
    case 'l': return { x: b.x - b.w / 2 + edge, z: b.z - b.d / 2 + 0.25 };
    default: return { x: b.x + b.w / 2 - edge, z: b.z - b.d / 2 + 0.25 };
  }
}

/** The area where pieces stand: centre and size. */
function standZone(b: TileBox): { x: number; z: number; w: number; d: number } {
  switch (b.side) {
    case 'b': return { x: b.x, z: b.z + b.d / 2 - 0.36, w: 0.9, d: 0.6 };
    case 't': return { x: b.x, z: b.z - b.d / 2 + 0.36, w: 0.9, d: 0.6 };
    case 'l': return { x: b.x - b.w / 2 + 0.34, z: b.z, w: 0.58, d: 0.92 };
    case 'r': return { x: b.x + b.w / 2 - 0.34, z: b.z, w: 0.58, d: 0.92 };
    default: return { x: b.x, z: b.z - 0.3, w: 1.25, d: 0.72 };
  }
}

/** Position and scale of piece k of n standing on square i. */
export function pieceSlot(i: number, k: number, n: number): { x: number; z: number; s: number } {
  const zone = standZone(tileBox(i));
  const wide = zone.w >= zone.d;
  // Lay pieces out along the long side of the zone, in two lines when there are more than three.
  const lines = n > 3 ? 2 : 1;
  const perLine = Math.ceil(n / lines);
  const cols = wide ? perLine : lines;
  const rows = wide ? lines : perLine;
  const s = Math.min(1, zone.w / (cols * 0.6), zone.d / (rows * 0.6));
  const step = 0.6 * s;
  const line = Math.floor(k / perLine);
  const at = k % perLine;
  const inLine = line === lines - 1 ? n - perLine * (lines - 1) : perLine;
  const along = (at - (inLine - 1) / 2) * step;
  const across = (line - (lines - 1) / 2) * step;
  return wide ? { x: zone.x + along, z: zone.z + across, s } : { x: zone.x + across, z: zone.z + along, s };
}
