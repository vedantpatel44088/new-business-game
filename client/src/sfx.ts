/** Tiny synthesised sounds, so the game needs no audio files. */
const KEY = 'nbg-sound';
let ctx: AudioContext | null = null;
let on = (() => {
  try {
    return localStorage.getItem(KEY) !== 'off';
  } catch {
    return true;
  }
})();

export const soundOn = () => on;
export function setSound(v: boolean) {
  on = v;
  try {
    localStorage.setItem(KEY, v ? 'on' : 'off');
  } catch {
    /* ignore */
  }
}

function audio(): AudioContext | null {
  if (!on) return null;
  try {
    ctx ??= new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function tone(freq: number, dur: number, opts: { type?: OscillatorType; gain?: number; to?: number; delay?: number } = {}) {
  const a = audio();
  if (!a) return;
  const t = a.currentTime + (opts.delay ?? 0);
  const osc = a.createOscillator();
  const g = a.createGain();
  osc.type = opts.type ?? 'sine';
  osc.frequency.setValueAtTime(freq, t);
  if (opts.to) osc.frequency.exponentialRampToValueAtTime(opts.to, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(opts.gain ?? 0.12, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g).connect(a.destination);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

export type Sound = 'dice' | 'hop' | 'land' | 'card' | 'build' | 'coin' | 'turn' | 'win';

export function play(s: Sound) {
  switch (s) {
    case 'dice':
      for (let i = 0; i < 7; i++) tone(520 + Math.random() * 500, 0.045, { type: 'triangle', gain: 0.09, delay: i * 0.12 * (1 + i * 0.06) });
      break;
    case 'hop':
      tone(420, 0.07, { type: 'triangle', gain: 0.06, to: 640 });
      break;
    case 'land':
      tone(300, 0.12, { type: 'sine', gain: 0.1, to: 180 });
      break;
    case 'card':
      tone(700, 0.09, { type: 'triangle', gain: 0.07, to: 1100 });
      tone(1100, 0.1, { type: 'triangle', gain: 0.06, delay: 0.09 });
      break;
    case 'build':
      tone(520, 0.08, { type: 'square', gain: 0.04 });
      tone(780, 0.1, { type: 'square', gain: 0.04, delay: 0.07 });
      break;
    case 'coin':
      tone(1180, 0.08, { gain: 0.08 });
      tone(1570, 0.16, { gain: 0.08, delay: 0.07 });
      break;
    case 'turn':
      tone(660, 0.12, { gain: 0.09 });
      tone(880, 0.18, { gain: 0.09, delay: 0.12 });
      try {
        navigator.vibrate?.(30);
      } catch {
        /* not supported */
      }
      break;
    case 'win':
      [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.22, { gain: 0.1, delay: i * 0.13 }));
      break;
  }
}
