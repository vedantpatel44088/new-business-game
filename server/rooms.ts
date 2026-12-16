import { randomBytes, randomInt } from 'node:crypto';
import { MAX_PLAYERS, MIN_PLAYERS, TOKEN_COLORS } from '../shared/board';
import { applyAction, autoAction, bankruptPlayer, createGame, current, GameError, type Action, type GameState } from '../shared/engine';
import type { PublicRoom } from '../shared/protocol';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I
const AWAY_TURN_MS = 2 * 60 * 1000;
const EMPTY_ROOM_MS = 30 * 60 * 1000;

export interface Seat {
  id: string;
  token: string; // secret, lets a browser rejoin its seat
  name: string;
  color: string;
  connected: boolean;
  socketId: string | null;
}

export interface Room {
  code: string;
  hostId: string;
  seats: Seat[];
  game: GameState | null;
  emptySince: number | null;
  awayTimer: NodeJS.Timeout | null;
}

export class RoomError extends Error {}

const rooms = new Map<string, Room>();

const newCode = () => {
  for (;;) {
    let c = '';
    for (let i = 0; i < 6; i++) c += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
    if (!rooms.has(c)) return c;
  }
};

const cleanName = (raw: unknown) => {
  const n = String(raw ?? '').replace(/\s+/g, ' ').trim().slice(0, 16);
  if (!n) throw new RoomError('Please enter a name.');
  return n;
};

const newSeat = (name: string, color: string, socketId: string): Seat => ({
  id: randomBytes(6).toString('hex'),
  token: randomBytes(16).toString('hex'),
  name,
  color,
  connected: true,
  socketId,
});

export function getRoom(code: unknown): Room {
  const r = rooms.get(String(code ?? '').trim().toUpperCase());
  if (!r) throw new RoomError('Room not found. Check the code.');
  return r;
}

export function createRoom(name: unknown, socketId: string) {
  const code = newCode();
  const seat = newSeat(cleanName(name), TOKEN_COLORS[0], socketId);
  const room: Room = { code, hostId: seat.id, seats: [seat], game: null, emptySince: null, awayTimer: null };
  rooms.set(code, room);
  return { room, seat };
}

export function joinRoom(code: unknown, name: unknown, socketId: string) {
  const room = getRoom(code);
  if (room.game) throw new RoomError('This game has already started.');
  if (room.seats.length >= MAX_PLAYERS) throw new RoomError(`Room is full (${MAX_PLAYERS} players).`);
  const n = cleanName(name);
  if (room.seats.some((s) => s.name.toLowerCase() === n.toLowerCase())) throw new RoomError('That name is taken in this room.');
  const color = TOKEN_COLORS.find((c) => !room.seats.some((s) => s.color === c))!;
  const seat = newSeat(n, color, socketId);
  room.seats.push(seat);
  room.emptySince = null;
  return { room, seat };
}

export function rejoinRoom(code: unknown, token: unknown, socketId: string) {
  const room = getRoom(code);
  const seat = room.seats.find((s) => s.token === token);
  if (!seat) throw new RoomError('Your seat in this room was not found.');
  seat.connected = true;
  seat.socketId = socketId;
  room.emptySince = null;
  return { room, seat };
}

export function leaveRoom(room: Room, seatId: string) {
  if (room.game) {
    const p = room.game.players.find((x) => x.id === seatId);
    if (p && !p.bankrupt && room.game.phase !== 'over') bankruptPlayer(room.game, seatId, null);
    room.game.version++;
    const seat = room.seats.find((s) => s.id === seatId);
    if (seat) {
      seat.connected = false;
      seat.socketId = null;
      seat.token = randomBytes(16).toString('hex'); // cannot rejoin after leaving
    }
  } else {
    room.seats = room.seats.filter((s) => s.id !== seatId);
  }
  if (room.hostId === seatId) {
    const next = room.seats.find((s) => s.connected && s.id !== seatId);
    if (next) room.hostId = next.id;
  }
  if (room.seats.every((s) => !s.connected)) room.emptySince = Date.now();
}

export function disconnect(room: Room, socketId: string) {
  const seat = room.seats.find((s) => s.socketId === socketId);
  if (!seat) return;
  seat.connected = false;
  seat.socketId = null;
  if (room.seats.every((s) => !s.connected)) room.emptySince = Date.now();
}

export function setColor(room: Room, seatId: string, color: unknown) {
  if (room.game) throw new RoomError('Game already started.');
  if (!TOKEN_COLORS.includes(String(color))) throw new RoomError('Unknown colour.');
  if (room.seats.some((s) => s.color === color && s.id !== seatId)) throw new RoomError('That colour is taken.');
  room.seats.find((s) => s.id === seatId)!.color = String(color);
}

export function kick(room: Room, hostId: string, seatId: unknown) {
  if (room.hostId !== hostId) throw new RoomError('Only the host can remove players.');
  if (seatId === hostId) throw new RoomError('You cannot remove yourself.');
  const seat = room.seats.find((s) => s.id === seatId);
  if (!seat) throw new RoomError('Player not found.');
  const sid = seat.socketId;
  leaveRoom(room, seat.id);
  return sid;
}

export function startGame(room: Room, seatId: string) {
  if (room.hostId !== seatId) throw new RoomError('Only the host can start.');
  if (room.game) throw new RoomError('Game already started.');
  if (room.seats.length < MIN_PLAYERS) throw new RoomError(`Need at least ${MIN_PLAYERS} players.`);
  room.game = createGame(room.seats.map((s) => ({ id: s.id, name: s.name, color: s.color })));
}

export function act(room: Room, seatId: string, action: Action) {
  if (!room.game) throw new RoomError('Game has not started.');
  try {
    applyAction(room.game, seatId, action);
  } catch (e) {
    if (e instanceof GameError) throw new RoomError(e.message);
    throw e;
  }
}

/** If the current player is offline, play simple moves for them after a wait. */
export function scheduleAway(room: Room, onChange: () => void) {
  if (room.awayTimer) clearTimeout(room.awayTimer);
  room.awayTimer = null;
  const g = room.game;
  if (!g || g.phase === 'over') return;
  const seat = room.seats.find((s) => s.id === current(g).id);
  if (!seat || seat.connected) return;
  room.awayTimer = setTimeout(() => {
    room.awayTimer = null;
    const gg = room.game;
    if (!gg || gg.phase === 'over' || current(gg).id !== seat.id || seat.connected) return;
    // Play out the rest of this player's turn.
    for (let i = 0; i < 20 && (gg.phase as string) !== 'over' && current(gg).id === seat.id; i++) {
      const a = autoAction(gg);
      if (!a) break;
      try {
        applyAction(gg, seat.id, a);
      } catch {
        break;
      }
    }
    onChange();
    scheduleAway(room, onChange);
  }, AWAY_TURN_MS);
}

export function publicRoom(room: Room): PublicRoom {
  return {
    code: room.code,
    hostId: room.hostId,
    seats: room.seats.map((s) => ({ id: s.id, name: s.name, color: s.color, connected: s.connected })),
    game: room.game,
  };
}

/** Delete rooms that have been empty for a while. */
export function sweepRooms() {
  const now = Date.now();
  for (const [code, r] of rooms) {
    if (r.emptySince && now - r.emptySince > EMPTY_ROOM_MS) {
      if (r.awayTimer) clearTimeout(r.awayTimer);
      rooms.delete(code);
    }
  }
}
