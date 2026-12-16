import express from 'express';
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server, type Socket } from 'socket.io';
import type { Action } from '../shared/engine';
import type { Ack, ClientToServer, ServerToClient } from '../shared/protocol';
import {
  act,
  createRoom,
  disconnect,
  joinRoom,
  kick,
  leaveRoom,
  publicRoom,
  rejoinRoom,
  RoomError,
  scheduleAway,
  setColor,
  startGame,
  sweepRooms,
  type Room,
  type Seat,
} from './rooms';

const PORT = Number(process.env.PORT ?? 3001);
const app = express();
const http = createServer(app);
const io = new Server<ClientToServer, ServerToClient>(http, { cors: { origin: true } });

// Serve the built website when it exists (npm run build).
const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../dist');
if (existsSync(dist)) {
  app.use(express.static(dist));
  app.get(/^(?!\/socket\.io).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}

interface Conn {
  room: Room | null;
  seat: Seat | null;
}

const broadcast = (room: Room) => {
  io.to(room.code).emit('room:state', publicRoom(room));
  scheduleAway(room, () => io.to(room.code).emit('room:state', publicRoom(room)));
};

/** Wrap a handler so errors go back through the ack instead of crashing. */
function handle<A extends unknown[]>(fn: (...args: A) => void) {
  return (...args: A) => {
    const ack = args[args.length - 1] as Ack<any>;
    try {
      fn(...args);
    } catch (e) {
      const msg = e instanceof RoomError ? e.message : 'Something went wrong.';
      if (!(e instanceof RoomError)) console.error(e);
      if (typeof ack === 'function') ack({ ok: false, error: msg });
    }
  };
}

io.on('connection', (socket: Socket<ClientToServer, ServerToClient>) => {
  const c: Conn = { room: null, seat: null };

  const enter = (room: Room, seat: Seat, ack: Ack<any>) => {
    if (c.room && c.room !== room) socket.leave(c.room.code);
    c.room = room;
    c.seat = seat;
    socket.join(room.code);
    ack({ ok: true, code: room.code, seatId: seat.id, token: seat.token });
    broadcast(room);
  };

  const need = () => {
    if (!c.room || !c.seat) throw new RoomError('You are not in a room.');
    return { room: c.room, seat: c.seat };
  };

  socket.on('room:create', handle((p: { name: string }, ack: Ack<any>) => {
    const { room, seat } = createRoom(p?.name, socket.id);
    enter(room, seat, ack);
  }));

  socket.on('room:join', handle((p: { code: string; name: string }, ack: Ack<any>) => {
    const { room, seat } = joinRoom(p?.code, p?.name, socket.id);
    enter(room, seat, ack);
  }));

  socket.on('room:rejoin', handle((p: { code: string; token: string }, ack: Ack<any>) => {
    const { room, seat } = rejoinRoom(p?.code, p?.token, socket.id);
    enter(room, seat, ack);
  }));

  socket.on('room:leave', handle((ack: Ack) => {
    const { room, seat } = need();
    leaveRoom(room, seat.id);
    socket.leave(room.code);
    c.room = null;
    c.seat = null;
    ack({ ok: true });
    broadcast(room);
  }));

  socket.on('lobby:color', handle((p: { color: string }, ack: Ack) => {
    const { room, seat } = need();
    setColor(room, seat.id, p?.color);
    ack({ ok: true });
    broadcast(room);
  }));

  socket.on('lobby:kick', handle((p: { seatId: string }, ack: Ack) => {
    const { room, seat } = need();
    const sid = kick(room, seat.id, p?.seatId);
    if (sid) {
      const s = io.sockets.sockets.get(sid);
      s?.emit('room:kicked');
      s?.leave(room.code);
    }
    ack({ ok: true });
    broadcast(room);
  }));

  socket.on('lobby:start', handle((ack: Ack) => {
    const { room, seat } = need();
    startGame(room, seat.id);
    ack({ ok: true });
    broadcast(room);
  }));

  socket.on('game:action', handle((a: Action, ack: Ack) => {
    const { room, seat } = need();
    if (!a || typeof a !== 'object') throw new RoomError('Bad action.');
    act(room, seat.id, a);
    ack({ ok: true });
    broadcast(room);
  }));

  socket.on('disconnect', () => {
    if (!c.room) return;
    disconnect(c.room, socket.id);
    broadcast(c.room);
  });
});

setInterval(sweepRooms, 60 * 1000).unref();

http.listen(PORT, () => {
  console.log(`New Business Game server on http://localhost:${PORT}`);
});
