import type { Action, GameState } from './engine';

export interface PublicSeat {
  id: string;
  name: string;
  color: string;
  connected: boolean;
}

export interface PublicRoom {
  code: string;
  hostId: string;
  seats: PublicSeat[];
  game: GameState | null;
}

export interface JoinResult {
  ok: true;
  code: string;
  seatId: string;
  token: string;
}

export type Ack<T = { ok: true }> = (res: T | { ok: false; error: string }) => void;

export interface ClientToServer {
  'room:create': (p: { name: string }, ack: Ack<JoinResult>) => void;
  'room:join': (p: { code: string; name: string }, ack: Ack<JoinResult>) => void;
  'room:rejoin': (p: { code: string; token: string }, ack: Ack<JoinResult>) => void;
  'room:leave': (ack: Ack) => void;
  'lobby:color': (p: { color: string }, ack: Ack) => void;
  'lobby:kick': (p: { seatId: string }, ack: Ack) => void;
  'lobby:start': (ack: Ack) => void;
  'game:action': (a: Action, ack: Ack) => void;
}

export interface ServerToClient {
  'room:state': (room: PublicRoom) => void;
  'room:kicked': () => void;
}
