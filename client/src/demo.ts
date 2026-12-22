import { BOARD, TOKEN_COLORS, isOwnable } from '../../shared/board';
import type { GameState, PropState } from '../../shared/engine';

/** A mid-game table used as the moving picture on the home screen. */
export function demoGame(): GameState {
  const ids = ['a', 'b', 'c', 'd'];
  const props: Record<number, PropState> = {};
  for (const s of BOARD) if (isOwnable(s)) props[s.id] = { owner: null, houses: 0, mortgaged: false };
  const own = (who: number, squares: number[], houses: number[] = []) =>
    squares.forEach((sq, i) => (props[sq] = { owner: ids[who], houses: houses[i] ?? 0, mortgaged: false }));
  own(0, [19, 21, 22, 5], [2, 2, 3]);
  own(1, [6, 8, 14, 26], [1, 1]);
  own(2, [32, 34, 35, 11], [4, 5, 5]);
  own(3, [10, 12, 13, 28], [1, 1, 2]);
  return {
    players: ids.map((id, i) => ({
      id,
      name: ['Aarav', 'Diya', 'Kabir', 'Meera'][i],
      color: TOKEN_COLORS[i],
      money: 900,
      pos: [22, 7, 30, 15][i],
      inJail: false,
      jailTries: 0,
      jailCards: 0,
      bankrupt: false,
    })),
    props,
    turn: 0,
    phase: 'end',
    dice: [4, 5],
    doubles: 0,
    rollAgain: false,
    decks: { chance: [], community: [] },
    lastCard: null,
    debt: null,
    trade: null,
    nextTradeId: 1,
    winner: null,
    log: [],
    version: 1,
  };
}
