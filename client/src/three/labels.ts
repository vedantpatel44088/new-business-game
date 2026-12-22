import { SHORT_NAMES, type Square } from '../../../shared/board';
import { ICON_PATHS, squareIcon } from '../icons';
import { C, FONT_BODY, FONT_DISPLAY } from '../theme';
import { BAND, STAND, type TileBox } from './layout';

/** Texture pixels per world unit. */
export const PX = 256;

const money = (n: number) => `₹${n.toLocaleString('en-IN')}`;

export const displayName = (s: Square) => (s.name === 'Visakhapatnam' ? 'Vizag' : s.name);

function sub(s: Square): string {
  if (s.price) return money(s.price);
  if (s.kind === 'tax') return `Pay ${money(s.tax!)}`;
  if (s.kind === 'start') return 'Collect ₹200';
  if (s.kind === 'jail') return 'Just visiting';
  if (s.kind === 'rest') return 'Free stop';
  if (s.kind === 'gotojail') return 'Off you go';
  return '';
}

const ICON_COLOR: Partial<Record<Square['kind'], string>> = {
  chance: '#C97800',
  community: C.teal,
  tax: '#C2410C',
  transport: C.plum,
  utility: C.plum,
  start: C.teal,
  jail: C.plum,
  rest: C.teal,
  gotojail: '#C2410C',
};

function drawIcon(ctx: CanvasRenderingContext2D, name: string, cx: number, cy: number, size: number, color: string) {
  const paths = ICON_PATHS[name];
  if (!paths) return;
  ctx.save();
  ctx.translate(cx - size / 2, cy - size / 2);
  ctx.scale(size / 24, size / 24);
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const d of paths) ctx.stroke(new Path2D(d));
  ctx.restore();
}

/** Rounded rectangle path, without relying on the newer canvas roundRect call. */
function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

interface TextBlock {
  lines: string[];
  px: number;
  height: number;
  font: string;
}

/** Fit text into `maxW` on up to two lines, shrinking the type if it has to. */
function layoutText(ctx: CanvasRenderingContext2D, text: string, maxW: number, size: number, weight: number, family: string): TextBlock {
  const font = (px: number) => `${weight} ${px}px ${family}`;
  ctx.font = font(size);
  let lines = [text];
  if (ctx.measureText(text).width > maxW && text.includes(' ')) {
    const words = text.split(' ');
    const mid = Math.ceil(words.length / 2);
    lines = [words.slice(0, mid).join(' '), words.slice(mid).join(' ')];
  }
  let px = size;
  while (px > 14 && lines.some((l) => ctx.measureText(l).width > maxW)) ctx.font = font(--px);
  return { lines, px, height: lines.length * px * 1.04, font: font(px) };
}

function drawText(ctx: CanvasRenderingContext2D, t: TextBlock, cx: number, top: number, color: string) {
  ctx.font = t.font;
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  t.lines.forEach((l, i) => ctx.fillText(l, cx, top + i * t.px * 1.04));
}

/**
 * The printed face of one square: its name and price, or an icon for special squares.
 * `compact` is for small screens: a short code in large type and no price.
 */
export function drawLabel(s: Square, b: TileBox, compact: boolean): HTMLCanvasElement {
  const W = Math.round(b.w * PX);
  const H = Math.round(b.d * PX);
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext('2d')!;
  const band = BAND * PX;
  const icon = squareIcon(s);
  const iconColor = ICON_COLOR[s.kind] ?? C.plum;
  const name = compact ? SHORT_NAMES[s.id] : displayName(s);
  const subText = compact ? '' : sub(s);
  const nameSize = compact ? 74 : 50;
  const subSize = 40;

  if (b.side === 'c') {
    const size = compact ? 110 : 96;
    if (icon) drawIcon(ctx, icon, W / 2, H * 0.27, size, iconColor);
    const title = layoutText(ctx, compact ? name : s.name, W - 36, compact ? 64 : 56, 700, FONT_DISPLAY);
    drawText(ctx, title, W / 2, H * 0.56, C.plum);
    if (subText) drawText(ctx, layoutText(ctx, subText, W - 36, subSize, 800, FONT_BODY), W / 2, H * 0.56 + title.height + 6, C.muted);
    return cv;
  }

  // The colour band is on the inner edge. Pieces and the owner's mark use the outer part,
  // and the name goes in between so it stays readable.
  const stand = STAND * PX;
  let tx = 0, ty = 0, tw = W, th = H; // text area
  let bx = 0, by = 0; // band centre
  if (b.side === 'b') { ty = band; th = H - band - stand; bx = W / 2; by = band / 2; }
  else if (b.side === 't') { ty = stand; th = H - band - stand; bx = W / 2; by = H - band / 2; }
  else if (b.side === 'l') { tx = stand; tw = W - band - stand; bx = W - band / 2; by = H / 2; }
  else { tx = band; tw = W - band - stand; bx = band / 2; by = H / 2; }

  if (icon && !s.group) drawIcon(ctx, icon, bx, by, band * (compact ? 0.92 : 0.86), iconColor);

  const sideways = b.side === 'l' || b.side === 'r';
  const maxW = tw - (sideways ? 10 : 20);
  const title = layoutText(ctx, name, maxW, compact ? (sideways ? 70 : 74) : sideways ? 46 : 50, compact ? 700 : 600, FONT_DISPLAY);
  const price = subText ? layoutText(ctx, subText, maxW, sideways ? 38 : subSize, 800, FONT_BODY) : null;
  const total = title.height + (price ? price.height + 2 : 0);
  // Bottom and top rows: the name hugs the band. Side columns: centred.
  const top = b.side === 'b' ? ty + 10 : b.side === 't' ? ty + th - total - 6 : ty + (th - total) / 2 + 4;
  const cx = tx + tw / 2;
  drawText(ctx, title, cx, top, C.plum);
  if (price) drawText(ctx, price, cx, top + title.height + 2, C.muted);
  return cv;
}

/** A rounded outline used to highlight the square of the player whose turn it is. */
export function drawRing(w: number, d: number): HTMLCanvasElement {
  const W = Math.round(w * PX);
  const H = Math.round(d * PX);
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext('2d')!;
  const t = 22;
  ctx.strokeStyle = C.saffron;
  ctx.lineWidth = t;
  roundRect(ctx, t / 2 + 6, t / 2 + 6, W - t - 12, H - t - 12, 26);
  ctx.stroke();
  return cv;
}

/** The top of a card deck. */
export function drawDeck(kind: 'chance' | 'community'): HTMLCanvasElement {
  const W = 280, H = 384;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext('2d')!;
  const ink = kind === 'chance' ? C.plum : C.teal;
  ctx.strokeStyle = ink;
  ctx.globalAlpha = 0.35;
  ctx.lineWidth = 6;
  roundRect(ctx, 22, 22, W - 44, H - 44, 26);
  ctx.stroke();
  ctx.globalAlpha = 1;
  drawIcon(ctx, kind === 'chance' ? 'chance' : 'gift', W / 2, H / 2 - 34, 130, ink);
  ctx.fillStyle = ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.font = `700 40px ${FONT_DISPLAY}`;
  ctx.fillText(kind === 'chance' ? 'Chance' : 'Community', W / 2, H / 2 + 60);
  return cv;
}
