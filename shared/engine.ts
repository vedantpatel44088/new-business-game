import {
  BOARD,
  BOARD_SIZE,
  CHANCE,
  COMMUNITY,
  HOUSE_MULTIPLIER,
  JAIL_FINE,
  JAIL_POS,
  PASS_START,
  START_MONEY,
  baseRent,
  groupMembers,
  isOwnable,
  type Card,
} from './board';

export type Phase = 'roll' | 'buy' | 'end' | 'debt' | 'over';

export interface Player {
  id: string;
  name: string;
  color: string;
  money: number;
  pos: number;
  inJail: boolean;
  jailTries: number;
  jailCards: number;
  bankrupt: boolean;
}

export interface PropState {
  owner: string | null;
  houses: number; // 0-4 houses, 5 = hotel
  mortgaged: boolean;
}

export interface Payee {
  to: string | null; // null = bank
  amount: number;
}

export interface Debt {
  payees: Payee[];
  after: Phase; // phase to resume once paid
}

export interface Trade {
  id: number;
  from: string;
  to: string;
  giveProps: number[];
  getProps: number[];
  giveMoney: number;
  getMoney: number;
}

export interface GameState {
  players: Player[];
  props: Record<number, PropState>;
  turn: number; // index into players
  phase: Phase;
  dice: [number, number] | null;
  doubles: number;
  /** True when the current roll earns another roll (a double, not leaving Jail). */
  rollAgain: boolean;
  decks: { chance: number[]; community: number[] };
  lastCard: { deck: 'chance' | 'community'; text: string } | null;
  debt: Debt | null;
  trade: Trade | null;
  nextTradeId: number;
  winner: string | null;
  log: string[];
  /** Increments on every change so clients can animate. */
  version: number;
}

export type Action =
  | { type: 'roll' }
  | { type: 'buy' }
  | { type: 'skip' }
  | { type: 'endTurn' }
  | { type: 'payJail' }
  | { type: 'useJailCard' }
  | { type: 'build'; square: number }
  | { type: 'sell'; square: number }
  | { type: 'mortgage'; square: number }
  | { type: 'unmortgage'; square: number }
  | { type: 'payDebt' }
  | { type: 'bankrupt' }
  | { type: 'proposeTrade'; to: string; giveProps: number[]; getProps: number[]; giveMoney: number; getMoney: number }
  | { type: 'acceptTrade' }
  | { type: 'rejectTrade' };

export type Rng = () => number;

export class GameError extends Error {}

const fail = (msg: string): never => {
  throw new GameError(msg);
};

const shuffle = (n: number, rng: Rng) => {
  const a = Array.from({ length: n }, (_, i) => i);
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

export function createGame(players: { id: string; name: string; color: string }[], rng: Rng = Math.random): GameState {
  const order = shuffle(players.length, rng).map((i) => players[i]);
  const props: Record<number, PropState> = {};
  for (const s of BOARD) if (isOwnable(s)) props[s.id] = { owner: null, houses: 0, mortgaged: false };
  return {
    players: order.map((p) => ({
      ...p,
      money: START_MONEY,
      pos: 0,
      inJail: false,
      jailTries: 0,
      jailCards: 0,
      bankrupt: false,
    })),
    props,
    turn: 0,
    phase: 'roll',
    dice: null,
    doubles: 0,
    rollAgain: false,
    decks: { chance: shuffle(CHANCE.length, rng), community: shuffle(COMMUNITY.length, rng) },
    lastCard: null,
    debt: null,
    trade: null,
    nextTradeId: 1,
    winner: null,
    log: [`Game started. ${order[0].name} goes first.`],
    version: 1,
  };
}

// ---------- helpers ----------

const player = (g: GameState, id: string) => g.players.find((p) => p.id === id) ?? fail('Unknown player');
export const current = (g: GameState) => g.players[g.turn];
const log = (g: GameState, msg: string) => {
  g.log.push(msg);
  if (g.log.length > 200) g.log.splice(0, g.log.length - 200);
};
const name = (g: GameState, id: string | null) => (id ? player(g, id).name : 'the bank');

export const ownsGroup = (g: GameState, ownerId: string, square: number) => {
  const grp = BOARD[square].group;
  if (!grp) return false;
  return groupMembers(grp).every((id) => g.props[id].owner === ownerId);
};

export function rentFor(g: GameState, square: number, diceTotal: number): number {
  const s = BOARD[square];
  const ps = g.props[square];
  if (!ps || !ps.owner || ps.mortgaged) return 0;
  if (s.kind === 'city') {
    const base = baseRent(s);
    if (ps.houses === 0) return ownsGroup(g, ps.owner, square) ? base * 2 : base;
    return base * HOUSE_MULTIPLIER[ps.houses];
  }
  if (s.kind === 'transport') {
    const n = BOARD.filter((b) => b.kind === 'transport' && g.props[b.id].owner === ps.owner).length;
    return 25 * 2 ** (n - 1);
  }
  if (s.kind === 'utility') {
    const n = BOARD.filter((b) => b.kind === 'utility' && g.props[b.id].owner === ps.owner).length;
    return diceTotal * (n === 2 ? 10 : 4);
  }
  return 0;
}

export const unmortgageCost = (square: number) => Math.ceil(((BOARD[square].price ?? 0) / 2) * 1.1);

/** Total cash a player could raise by selling all houses and mortgaging everything. */
export function liquidValue(g: GameState, id: string): number {
  let v = player(g, id).money;
  for (const [k, ps] of Object.entries(g.props)) {
    if (ps.owner !== id) continue;
    const s = BOARD[+k];
    v += (ps.houses * (s.houseCost ?? 0)) / 2;
    if (!ps.mortgaged) v += (s.price ?? 0) / 2;
  }
  return Math.floor(v);
}

const phaseAfterMove = (g: GameState): Phase => {
  const p = current(g);
  if (p.inJail) return 'end';
  if (g.rollAgain) return 'roll';
  return 'end';
};

/** Pay or go into debt. Returns true if paid immediately. */
function charge(g: GameState, fromId: string, payees: Payee[], after: Phase): boolean {
  const p = player(g, fromId);
  const total = payees.reduce((s, x) => s + x.amount, 0);
  if (total <= 0) return true;
  if (p.money >= total) {
    p.money -= total;
    for (const x of payees) if (x.to) player(g, x.to).money += x.amount;
    return true;
  }
  g.debt = { payees, after };
  g.phase = 'debt';
  log(g, `${p.name} owes ₹${total} but has only ₹${p.money}. Raise money or declare bankruptcy.`);
  return false;
}

function sendToJail(g: GameState, p: { id: string }) {
  const pl = player(g, p.id);
  pl.pos = JAIL_POS;
  pl.inJail = true;
  pl.jailTries = 0;
  g.doubles = 0;
  g.rollAgain = false;
  log(g, `${pl.name} goes to Jail.`);
}

function moveTo(g: GameState, target: number, collectIfPass: boolean) {
  const p = current(g);
  if (collectIfPass && target < p.pos) {
    p.money += PASS_START;
    log(g, `${p.name} passes Start and collects ₹${PASS_START}.`);
  }
  p.pos = target;
}

function moveBy(g: GameState, steps: number) {
  const p = current(g);
  const target = (p.pos + steps) % BOARD_SIZE;
  if (p.pos + steps >= BOARD_SIZE) {
    p.money += PASS_START;
    log(g, `${p.name} passes Start and collects ₹${PASS_START}.`);
  }
  p.pos = target;
}

function land(g: GameState, rentMultiplier = 1) {
  const p = current(g);
  const s = BOARD[p.pos];
  log(g, `${p.name} lands on ${s.name}.`);
  const after = phaseAfterMove(g);
  g.phase = after;

  if (isOwnable(s)) {
    const ps = g.props[s.id];
    if (!ps.owner) {
      g.phase = 'buy';
      return;
    }
    if (ps.owner === p.id) return;
    if (ps.mortgaged) {
      log(g, `${s.name} is mortgaged, no rent due.`);
      return;
    }
    const total = g.dice ? g.dice[0] + g.dice[1] : 7;
    const rent = rentFor(g, s.id, total) * rentMultiplier;
    log(g, `${p.name} pays ₹${rent} rent to ${name(g, ps.owner)}.`);
    charge(g, p.id, [{ to: ps.owner, amount: rent }], after);
    return;
  }
  switch (s.kind) {
    case 'tax':
      log(g, `${p.name} pays ₹${s.tax} ${s.name}.`);
      charge(g, p.id, [{ to: null, amount: s.tax! }], after);
      return;
    case 'gotojail':
      sendToJail(g, p);
      g.phase = 'end';
      return;
    case 'chance':
    case 'community':
      drawCard(g, s.kind);
      return;
    default:
      return;
  }
}

function drawCard(g: GameState, deck: 'chance' | 'community') {
  const cards = deck === 'chance' ? CHANCE : COMMUNITY;
  const pile = g.decks[deck];
  if (pile.length === 0) g.decks[deck] = shuffle(cards.length, Math.random);
  const idx = g.decks[deck].shift()!;
  const card: Card = cards[idx];
  g.decks[deck].push(idx);
  g.lastCard = { deck, text: card.text };
  const p = current(g);
  log(g, `${p.name} draws ${deck === 'chance' ? 'Chance' : 'Community'}: "${card.text}"`);
  const after = phaseAfterMove(g);
  const e = card.effect;
  switch (e.type) {
    case 'advance':
      moveTo(g, e.to, true);
      if (e.to === 0) {
        g.phase = after; // moveTo already paid ₹200 for reaching Start
        return;
      }
      land(g);
      return;
    case 'nearestTransport': {
      let pos = p.pos;
      do pos = (pos + 1) % BOARD_SIZE;
      while (BOARD[pos].kind !== 'transport');
      moveTo(g, pos, true);
      land(g, 2);
      return;
    }
    case 'back':
      p.pos = (p.pos - e.steps + BOARD_SIZE) % BOARD_SIZE;
      land(g);
      return;
    case 'jail':
      sendToJail(g, p);
      g.phase = 'end';
      return;
    case 'jailCard':
      p.jailCards++;
      g.phase = after;
      return;
    case 'money':
      g.phase = after;
      if (e.amount > 0) p.money += e.amount;
      else charge(g, p.id, [{ to: null, amount: -e.amount }], after);
      return;
    case 'eachPlayer': {
      g.phase = after;
      const others = g.players.filter((o) => o.id !== p.id && !o.bankrupt);
      if (e.amount > 0) {
        for (const o of others) {
          const amt = Math.min(o.money, e.amount);
          o.money -= amt;
          p.money += amt;
        }
      } else {
        charge(g, p.id, others.map((o) => ({ to: o.id, amount: -e.amount })), after);
      }
      return;
    }
    case 'repairs': {
      g.phase = after;
      let cost = 0;
      for (const ps of Object.values(g.props)) {
        if (ps.owner !== p.id) continue;
        cost += ps.houses === 5 ? e.perHotel : ps.houses * e.perHouse;
      }
      if (cost > 0) charge(g, p.id, [{ to: null, amount: cost }], after);
      return;
    }
  }
}

function nextTurn(g: GameState) {
  g.doubles = 0;
  g.rollAgain = false;
  g.dice = null;
  g.lastCard = null;
  const n = g.players.length;
  for (let i = 1; i <= n; i++) {
    const idx = (g.turn + i) % n;
    if (!g.players[idx].bankrupt) {
      g.turn = idx;
      break;
    }
  }
  g.phase = 'roll';
  log(g, `It's ${current(g).name}'s turn.`);
}

function checkWinner(g: GameState) {
  const alive = g.players.filter((p) => !p.bankrupt);
  if (alive.length === 1) {
    g.winner = alive[0].id;
    g.phase = 'over';
    g.trade = null;
    log(g, `${alive[0].name} wins the game!`);
    return true;
  }
  return false;
}

/** Remove a player from the game; their assets go to creditor (or the bank). */
export function bankruptPlayer(g: GameState, id: string, creditor: string | null) {
  const p = player(g, id);
  if (p.bankrupt) return;
  const wasTurn = current(g).id === id;
  // Sell houses back to the bank first.
  for (const [k, ps] of Object.entries(g.props)) {
    if (ps.owner !== id) continue;
    p.money += (ps.houses * (BOARD[+k].houseCost ?? 0)) / 2;
    ps.houses = 0;
  }
  for (const ps of Object.values(g.props)) {
    if (ps.owner !== id) continue;
    if (creditor) ps.owner = creditor;
    else Object.assign(ps, { owner: null, mortgaged: false });
  }
  if (creditor) {
    player(g, creditor).money += Math.max(0, Math.floor(p.money));
    player(g, creditor).jailCards += p.jailCards;
  }
  p.money = 0;
  p.jailCards = 0;
  p.bankrupt = true;
  log(g, `${p.name} is bankrupt. Their assets go to ${name(g, creditor)}.`);
  if (g.trade && (g.trade.from === id || g.trade.to === id)) g.trade = null;
  if (checkWinner(g)) return;
  if (wasTurn) {
    g.debt = null;
    nextTurn(g);
  }
}

// ---------- main reducer ----------

export function applyAction(g: GameState, actorId: string, a: Action, rng: Rng = Math.random): void {
  if (g.phase === 'over') fail('The game is over.');
  const actor = player(g, actorId);
  if (actor.bankrupt) fail('You are out of the game.');
  const isTurn = current(g).id === actorId;
  const needTurn = () => {
    if (!isTurn) fail("It's not your turn.");
  };

  switch (a.type) {
    case 'roll': {
      needTurn();
      if (g.phase !== 'roll') fail('You cannot roll now.');
      const d1 = 1 + Math.floor(rng() * 6);
      const d2 = 1 + Math.floor(rng() * 6);
      g.dice = [d1, d2];
      g.lastCard = null;
      const isDouble = d1 === d2;
      g.rollAgain = isDouble && !actor.inJail;
      log(g, `${actor.name} rolls ${d1} + ${d2}${isDouble ? ' (double)' : ''}.`);
      if (actor.inJail) {
        if (isDouble) {
          actor.inJail = false;
          actor.jailTries = 0;
          log(g, `${actor.name} rolls a double and leaves Jail.`);
          moveBy(g, d1 + d2);
          land(g);
          // No extra turn after leaving jail with a double.
          if (g.phase === 'roll') g.phase = 'end';
          break;
        }
        actor.jailTries++;
        if (actor.jailTries >= 3) {
          actor.inJail = false;
          actor.jailTries = 0;
          if (actor.money < JAIL_FINE) {
            log(g, `${actor.name} must pay ₹${JAIL_FINE} after 3 tries.`);
            charge(g, actor.id, [{ to: null, amount: JAIL_FINE }], 'end');
            break;
          }
          actor.money -= JAIL_FINE;
          log(g, `${actor.name} pays ₹${JAIL_FINE} after 3 tries and leaves Jail.`);
          moveBy(g, d1 + d2);
          land(g);
          if (g.phase === 'roll') g.phase = 'end';
        } else {
          g.phase = 'end';
        }
        break;
      }
      if (isDouble) {
        g.doubles++;
        if (g.doubles >= 3) {
          log(g, `${actor.name} rolls three doubles.`);
          sendToJail(g, actor);
          g.phase = 'end';
          break;
        }
      }
      moveBy(g, d1 + d2);
      land(g);
      break;
    }
    case 'buy': {
      needTurn();
      if (g.phase !== 'buy') fail('Nothing to buy.');
      const s = BOARD[actor.pos];
      if (actor.money < s.price!) fail('Not enough money.');
      actor.money -= s.price!;
      g.props[s.id].owner = actor.id;
      log(g, `${actor.name} buys ${s.name} for ₹${s.price}.`);
      g.phase = phaseAfterMove(g);
      break;
    }
    case 'skip': {
      needTurn();
      if (g.phase !== 'buy') fail('Nothing to skip.');
      log(g, `${actor.name} does not buy ${BOARD[actor.pos].name}.`);
      g.phase = phaseAfterMove(g);
      break;
    }
    case 'endTurn': {
      needTurn();
      if (g.phase !== 'end') fail('You cannot end your turn yet.');
      nextTurn(g);
      break;
    }
    case 'payJail': {
      needTurn();
      if (!actor.inJail || g.phase !== 'roll') fail('You are not in Jail.');
      if (actor.money < JAIL_FINE) fail('Not enough money.');
      actor.money -= JAIL_FINE;
      actor.inJail = false;
      actor.jailTries = 0;
      log(g, `${actor.name} pays ₹${JAIL_FINE} to leave Jail.`);
      break;
    }
    case 'useJailCard': {
      needTurn();
      if (!actor.inJail || g.phase !== 'roll') fail('You are not in Jail.');
      if (actor.jailCards < 1) fail('You have no Get Out of Jail card.');
      actor.jailCards--;
      actor.inJail = false;
      actor.jailTries = 0;
      log(g, `${actor.name} uses a Get Out of Jail card.`);
      break;
    }
    case 'build': {
      needTurn();
      if (g.phase === 'debt') fail('Pay your debt first.');
      const s = BOARD[a.square];
      const ps = g.props[a.square];
      if (s?.kind !== 'city' || ps.owner !== actor.id) fail('You can only build on your own cities.');
      if (!ownsGroup(g, actor.id, a.square)) fail('You need the whole colour group first.');
      const members = groupMembers(s.group!);
      if (members.some((m) => g.props[m].mortgaged)) fail('Lift all mortgages in this group first.');
      if (ps.houses >= 5) fail('Already has a hotel.');
      const min = Math.min(...members.map((m) => g.props[m].houses));
      if (ps.houses > min) fail('Build evenly across the group.');
      if (actor.money < s.houseCost!) fail('Not enough money.');
      actor.money -= s.houseCost!;
      ps.houses++;
      log(g, `${actor.name} builds ${ps.houses === 5 ? 'a hotel' : 'a house'} on ${s.name}.`);
      break;
    }
    case 'sell': {
      needTurn();
      const s = BOARD[a.square];
      const ps = g.props[a.square];
      if (s?.kind !== 'city' || ps.owner !== actor.id || ps.houses === 0) fail('No houses to sell there.');
      const members = groupMembers(s.group!);
      const max = Math.max(...members.map((m) => g.props[m].houses));
      if (ps.houses < max) fail('Sell evenly across the group.');
      ps.houses--;
      actor.money += s.houseCost! / 2;
      log(g, `${actor.name} sells a house on ${s.name} for ₹${s.houseCost! / 2}.`);
      break;
    }
    case 'mortgage': {
      needTurn();
      const s = BOARD[a.square];
      const ps = g.props[a.square];
      if (!ps || ps.owner !== actor.id) fail('Not your property.');
      if (ps.mortgaged) fail('Already mortgaged.');
      if (s.group && groupMembers(s.group).some((m) => g.props[m].houses > 0)) fail('Sell the houses in this group first.');
      ps.mortgaged = true;
      actor.money += s.price! / 2;
      log(g, `${actor.name} mortgages ${s.name} for ₹${s.price! / 2}.`);
      break;
    }
    case 'unmortgage': {
      needTurn();
      if (g.phase === 'debt') fail('Pay your debt first.');
      const s = BOARD[a.square];
      const ps = g.props[a.square];
      if (!ps || ps.owner !== actor.id || !ps.mortgaged) fail('Nothing to unmortgage.');
      const cost = unmortgageCost(a.square);
      if (actor.money < cost) fail('Not enough money.');
      actor.money -= cost;
      ps.mortgaged = false;
      log(g, `${actor.name} lifts the mortgage on ${s.name} for ₹${cost}.`);
      break;
    }
    case 'payDebt': {
      needTurn();
      const debt = g.phase === 'debt' && g.debt ? g.debt : fail('No debt to pay.');
      const total = debt.payees.reduce((s, x) => s + x.amount, 0);
      if (actor.money < total) fail(`You need ₹${total - actor.money} more.`);
      actor.money -= total;
      for (const x of debt.payees) if (x.to) player(g, x.to).money += x.amount;
      log(g, `${actor.name} pays the ₹${total} owed.`);
      g.phase = debt.after;
      g.debt = null;
      break;
    }
    case 'bankrupt': {
      // Allowed any time (resign), but mostly used in debt.
      let creditor: string | null = null;
      if (isTurn && g.phase === 'debt' && g.debt) {
        const creditors = g.debt.payees.filter((x) => x.to);
        creditor = creditors.length === 1 && g.debt.payees.length === 1 ? creditors[0].to : null;
      }
      bankruptPlayer(g, actor.id, creditor);
      break;
    }
    case 'proposeTrade': {
      if (g.trade) fail('Another trade is waiting for an answer.');
      if (a.to === actor.id) fail('Pick another player.');
      const other = player(g, a.to);
      if (other.bankrupt) fail('That player is out.');
      validateTrade(g, actor.id, a.to, a.giveProps, a.getProps, a.giveMoney, a.getMoney);
      if (!a.giveProps.length && !a.getProps.length && !a.giveMoney && !a.getMoney) fail('Empty trade.');
      g.trade = {
        id: g.nextTradeId++,
        from: actor.id,
        to: a.to,
        giveProps: a.giveProps,
        getProps: a.getProps,
        giveMoney: a.giveMoney,
        getMoney: a.getMoney,
      };
      log(g, `${actor.name} offers a trade to ${other.name}.`);
      break;
    }
    case 'acceptTrade': {
      const t = g.trade ?? fail('No trade to accept.');
      if (t.to !== actorId) fail('This trade is not for you.');
      validateTrade(g, t.from, t.to, t.giveProps, t.getProps, t.giveMoney, t.getMoney);
      const from = player(g, t.from);
      const to = player(g, t.to);
      for (const sq of t.giveProps) g.props[sq].owner = t.to;
      for (const sq of t.getProps) g.props[sq].owner = t.from;
      from.money += t.getMoney - t.giveMoney;
      to.money += t.giveMoney - t.getMoney;
      g.trade = null;
      log(g, `${to.name} accepts the trade from ${from.name}.`);
      break;
    }
    case 'rejectTrade': {
      const t = g.trade ?? fail('No trade to reject.');
      if (t.to !== actorId && t.from !== actorId) fail('This trade is not yours.');
      g.trade = null;
      log(g, `${actor.name} ${t.from === actorId ? 'cancels' : 'declines'} the trade.`);
      break;
    }
    default:
      fail('Unknown action.');
  }
  g.version++;
}

function validateTrade(
  g: GameState,
  fromId: string,
  toId: string,
  giveProps: number[],
  getProps: number[],
  giveMoney: number,
  getMoney: number,
) {
  const okMoney = (m: number) => Number.isInteger(m) && m >= 0;
  if (!okMoney(giveMoney) || !okMoney(getMoney)) fail('Money must be a whole number, 0 or more.');
  if (player(g, fromId).money < giveMoney) fail(`${player(g, fromId).name} does not have ₹${giveMoney}.`);
  if (player(g, toId).money < getMoney) fail(`${player(g, toId).name} does not have ₹${getMoney}.`);
  const check = (sqs: number[], owner: string) => {
    for (const sq of sqs) {
      const ps = g.props[sq];
      if (!ps || ps.owner !== owner) fail(`${BOARD[sq]?.name ?? 'That square'} is not owned by ${player(g, owner).name}.`);
      const grp = BOARD[sq].group;
      if (grp && groupMembers(grp).some((m) => g.props[m].houses > 0)) fail(`Sell the houses in ${BOARD[sq].name}'s group first.`);
    }
  };
  check(giveProps, fromId);
  check(getProps, toId);
}

/** A simple move for a player who is away, so the game keeps going. */
export function autoAction(g: GameState): Action | null {
  switch (g.phase) {
    case 'roll':
      return { type: 'roll' };
    case 'buy':
      return { type: 'skip' };
    case 'end':
      return { type: 'endTurn' };
    case 'debt':
      return { type: 'bankrupt' };
    default:
      return null;
  }
}
