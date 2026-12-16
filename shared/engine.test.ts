import { describe, expect, it } from 'vitest';
import { applyAction, createGame, rentFor, type GameState } from './engine';

/** rng that makes each die show the given faces, in order. */
const dice = (...faces: number[]) => {
  const q = [...faces];
  return () => ((q.shift() ?? 1) - 1) / 6 + 0.01;
};
const noShuffle = () => 0.999;

const newGame = (n = 2): GameState => {
  const players = Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}`, color: '#000' }));
  const g = createGame(players, noShuffle);
  // fix turn order to p0, p1, ...
  g.players.sort((a, b) => a.id.localeCompare(b.id));
  return g;
};

describe('engine', () => {
  it('moves, buys and charges rent', () => {
    const g = newGame();
    applyAction(g, 'p0', { type: 'roll' }, dice(2, 4)); // to 6 Kochi
    expect(g.players[0].pos).toBe(6);
    expect(g.phase).toBe('buy');
    applyAction(g, 'p0', { type: 'buy' });
    expect(g.props[6].owner).toBe('p0');
    expect(g.players[0].money).toBe(1400);
    applyAction(g, 'p0', { type: 'endTurn' });
    applyAction(g, 'p1', { type: 'roll' }, dice(1, 5));
    expect(g.players[1].pos).toBe(6);
    expect(g.players[1].money).toBe(1490);
    expect(g.players[0].money).toBe(1410);
  });

  it('rejects actions out of turn', () => {
    const g = newGame();
    expect(() => applyAction(g, 'p1', { type: 'roll' })).toThrow();
  });

  it('gives another roll on a double and jails on the third', () => {
    const g = newGame();
    applyAction(g, 'p0', { type: 'roll' }, dice(1, 1)); // 2 community
    expect(['roll', 'debt', 'end']).toContain(g.phase);
    g.phase = 'roll';
    g.lastCard = null;
    g.players[0].pos = 0;
    applyAction(g, 'p0', { type: 'roll' }, dice(3, 3)); // 6
    applyAction(g, 'p0', { type: 'skip' });
    expect(g.phase).toBe('roll');
    applyAction(g, 'p0', { type: 'roll' }, dice(2, 2));
    expect(g.players[0].inJail).toBe(true);
    expect(g.players[0].pos).toBe(9);
    expect(g.phase).toBe('end');
  });

  it('collects 200 when passing Start', () => {
    const g = newGame();
    g.players[0].pos = 33;
    applyAction(g, 'p0', { type: 'roll' }, dice(2, 3)); // 38 -> 2
    expect(g.players[0].pos).toBe(2);
    expect(g.players[0].money).toBeGreaterThanOrEqual(1700 - 100);
  });

  it('doubles rent on a full group and builds evenly', () => {
    const g = newGame();
    g.props[1].owner = 'p0';
    g.props[3].owner = 'p0';
    expect(rentFor(g, 1, 7)).toBe(12);
    applyAction(g, 'p0', { type: 'build', square: 1 });
    expect(() => applyAction(g, 'p0', { type: 'build', square: 1 })).toThrow(/evenly/);
    applyAction(g, 'p0', { type: 'build', square: 3 });
    expect(rentFor(g, 1, 7)).toBe(30);
  });

  it('handles debt and bankruptcy to the creditor', () => {
    const g = newGame();
    g.props[35].owner = 'p1';
    g.props[34].owner = 'p1';
    g.props[32].owner = 'p1';
    g.props[35].houses = 5;
    g.players[0].money = 100;
    g.players[0].pos = 30;
    applyAction(g, 'p0', { type: 'roll' }, dice(2, 3));
    expect(g.phase).toBe('debt');
    applyAction(g, 'p0', { type: 'bankrupt' });
    expect(g.players[0].bankrupt).toBe(true);
    expect(g.phase).toBe('over');
    expect(g.winner).toBe('p1');
  });

  it('trades property and money', () => {
    const g = newGame(3);
    g.props[6].owner = 'p0';
    applyAction(g, 'p1', { type: 'proposeTrade', to: 'p0', giveProps: [], getProps: [6], giveMoney: 300, getMoney: 0 });
    applyAction(g, 'p0', { type: 'acceptTrade' });
    expect(g.props[6].owner).toBe('p1');
    expect(g.players[0].money).toBe(1800);
    expect(g.players[1].money).toBe(1200);
  });

  it('leaves Jail on a double without an extra roll', () => {
    const g = newGame();
    g.players[0].inJail = true;
    g.players[0].pos = 9;
    applyAction(g, 'p0', { type: 'roll' }, dice(4, 4)); // 17 Ahmedabad
    expect(g.players[0].inJail).toBe(false);
    expect(g.phase).toBe('buy');
    applyAction(g, 'p0', { type: 'skip' });
    expect(g.phase).toBe('end');
  });
});
