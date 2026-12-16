import { io, type Socket } from 'socket.io-client';
import type { Action } from '../../shared/engine';
import type { ClientToServer, JoinResult, ServerToClient } from '../../shared/protocol';

export const socket: Socket<ServerToClient, ClientToServer> = io({ autoConnect: true });

type Res<T> = T | { ok: false; error: string };

function call<T>(fn: (ack: (r: Res<T>) => void) => void): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('The server did not answer. Check your connection.')), 8000);
    fn((r) => {
      clearTimeout(timer);
      if ((r as any).ok === false) reject(new Error((r as any).error));
      else resolve(r as T);
    });
  });
}

export const api = {
  create: (name: string) => call<JoinResult>((ack) => socket.emit('room:create', { name }, ack)),
  join: (code: string, name: string) => call<JoinResult>((ack) => socket.emit('room:join', { code, name }, ack)),
  rejoin: (code: string, token: string) => call<JoinResult>((ack) => socket.emit('room:rejoin', { code, token }, ack)),
  leave: () => call((ack) => socket.emit('room:leave', ack)),
  color: (color: string) => call((ack) => socket.emit('lobby:color', { color }, ack)),
  kick: (seatId: string) => call((ack) => socket.emit('lobby:kick', { seatId }, ack)),
  start: () => call((ack) => socket.emit('lobby:start', ack)),
  act: (a: Action) => call((ack) => socket.emit('game:action', a, ack)),
};

const KEY = 'nbg-seat';
export interface SavedSeat {
  code: string;
  token: string;
  seatId: string;
}
export const saveSeat = (s: SavedSeat | null) =>
  s ? sessionStorage.setItem(KEY, JSON.stringify(s)) : sessionStorage.removeItem(KEY);
export const loadSeat = (): SavedSeat | null => {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) ?? 'null');
  } catch {
    return null;
  }
};
