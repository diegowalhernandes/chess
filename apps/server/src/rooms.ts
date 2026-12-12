import { randomBytes, randomInt } from 'node:crypto';
import { WebSocket } from 'ws';
import {
  ROOM_ALPHABET,
  createGame,
  isAllowedTimeControl,
  playMove,
  resign,
  startGame,
  toPublic,
  expireClock,
  type ClientMessage,
  type Color,
  type GameState,
  type ServerMessage,
} from '@chess/shared';

type Seat = { token: string; socket: WebSocket | null };

type Room = {
  id: string;
  game: GameState;
  white: Seat | null;
  black: Seat | null;
  sockets: Set<WebSocket>;
  touched: number;
};

function send(socket: WebSocket, message: ServerMessage) {
  if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
}

export class RoomStore {
  private rooms = new Map<string, Room>();
  private bySocket = new Map<WebSocket, string>();

  handle(socket: WebSocket, message: ClientMessage, now = Date.now()) {
    switch (message.t) {
      case 'create':
        this.create(socket, message.initialMs, message.incrementMs, now);
        break;
      case 'join':
        this.join(socket, message.roomId, now);
        break;
      case 'rejoin':
        this.rejoin(socket, message.roomId, message.token, now);
        break;
      case 'move':
        this.move(socket, message.token, message.uci, now);
        break;
      case 'resign':
        this.resign(socket, message.token, now);
        break;
    }
  }

  tick(now = Date.now()) {
    for (const room of this.rooms.values()) {
      const next = expireClock(room.game, now);
      if (next === room.game) continue;
      room.game = next;
      room.touched = now;
      this.emitGame(room, now);
    }
  }

  cleanup(now = Date.now()) {
    for (const [id, room] of this.rooms) {
      if (room.sockets.size === 0 && now - room.touched > 30 * 60 * 1000) this.rooms.delete(id);
    }
  }

  detach(socket: WebSocket, notify = true) {
    const roomId = this.bySocket.get(socket);
    if (!roomId) return;
    const room = this.rooms.get(roomId);
    this.bySocket.delete(socket);
    if (!room) return;
    room.sockets.delete(socket);
    if (room.white?.socket === socket) room.white.socket = null;
    if (room.black?.socket === socket) room.black.socket = null;
    room.touched = Date.now();
    if (notify) this.emitGame(room);
  }

  private create(socket: WebSocket, initialMs: number, incrementMs: number, now: number) {
    if (this.bySocket.has(socket)) {
      send(socket, { t: 'error', message: 'Já está numa sala' });
      return;
    }
    if (!isAllowedTimeControl(initialMs, incrementMs)) {
      send(socket, { t: 'error', message: 'Controle de tempo inválido' });
      return;
    }
    const room: Room = {
      id: this.newId(),
      game: createGame({ initialMs, incrementMs, timed: true, started: false, now }),
      white: { token: randomBytes(16).toString('hex'), socket: null },
      black: null,
      sockets: new Set(),
      touched: now,
    };
    this.rooms.set(room.id, room);
    this.attach(socket, room, 'white');
    this.sendSeat(socket, room, 'white', now);
  }

  private join(socket: WebSocket, roomId: string, now: number) {
    const room = this.rooms.get(roomId);
    if (!room) {
      send(socket, { t: 'error', message: 'Sala não encontrada' });
      return;
    }
    if (room.white?.socket === socket || room.black?.socket === socket) {
      send(socket, { t: 'error', message: 'Você já está nesta partida' });
      return;
    }
    if (room.black || room.game.status !== 'waiting') {
      send(socket, { t: 'error', message: 'Partida cheia' });
      return;
    }
    room.black = { token: randomBytes(16).toString('hex'), socket: null };
    room.game = startGame(room.game, now);
    this.attach(socket, room, 'black');
    this.sendSeat(socket, room, 'black', now);
    this.emitGame(room, now);
  }

  private rejoin(socket: WebSocket, roomId: string, token: string, now: number) {
    const room = this.rooms.get(roomId);
    if (!room) {
      send(socket, { t: 'error', message: 'Sala não encontrada' });
      return;
    }
    const color: Color | null = room.white?.token === token ? 'white' : room.black?.token === token ? 'black' : null;
    if (!color) {
      send(socket, { t: 'error', message: 'Assento não encontrado' });
      return;
    }
    const seat = room[color];
    if (!seat) return;
    const previous = seat.socket;
    if (previous && previous !== socket) {
      this.attach(socket, room, color);
      this.detach(previous, false);
      previous.close();
    } else {
      this.attach(socket, room, color);
    }
    this.sendSeat(socket, room, color, now);
    this.emitGame(room, now);
  }

  private move(socket: WebSocket, token: string, uci: string, now: number) {
    const located = this.locate(socket, token);
    if (!located) return;
    const { room, color } = located;
    if (room.game.status === 'waiting') {
      send(socket, { t: 'error', message: 'Partida ainda não começou' });
      return;
    }
    if (room.game.status !== 'playing') {
      send(socket, { t: 'error', message: 'Partida encerrada' });
      return;
    }
    if (room.game.turn !== color) {
      send(socket, { t: 'error', message: 'Não é a sua vez' });
      return;
    }
    const result = playMove(room.game, uci, now);
    if (result.game !== room.game) {
      room.game = result.game;
      room.touched = now;
      this.emitGame(room, now);
    }
    if (!result.ok) send(socket, { t: 'error', message: result.reason });
  }

  private resign(socket: WebSocket, token: string, now: number) {
    const located = this.locate(socket, token);
    if (!located) return;
    const { room, color } = located;
    const next = resign(room.game, color);
    if (next === room.game) {
      send(socket, { t: 'error', message: 'Partida encerrada' });
      return;
    }
    room.game = next;
    room.touched = now;
    this.emitGame(room, now);
  }

  private locate(socket: WebSocket, token: string): { room: Room; color: Color } | null {
    const roomId = this.bySocket.get(socket);
    const room = roomId ? this.rooms.get(roomId) : undefined;
    if (!room) {
      send(socket, { t: 'error', message: 'Entre na partida' });
      return null;
    }
    const color: Color | null = room.white?.socket === socket ? 'white' : room.black?.socket === socket ? 'black' : null;
    if (!color || room[color]?.token !== token) {
      send(socket, { t: 'error', message: 'Assento não encontrado' });
      return null;
    }
    return { room, color };
  }

  private attach(socket: WebSocket, room: Room, color: Color) {
    const current = this.bySocket.get(socket);
    if (current && current !== room.id) this.detach(socket, true);
    const seat = room[color];
    if (!seat) return;
    seat.socket = socket;
    room.sockets.add(socket);
    this.bySocket.set(socket, room.id);
    room.touched = Date.now();
  }

  private sendSeat(socket: WebSocket, room: Room, color: Color, now: number) {
    const seat = room[color];
    if (!seat) return;
    send(socket, { t: 'seat', roomId: room.id, token: seat.token, color, game: this.pub(room, now) });
  }

  private emitGame(room: Room, now = Date.now()) {
    const data = JSON.stringify({ t: 'game', game: this.pub(room, now) } satisfies ServerMessage);
    for (const socket of room.sockets) {
      if (socket.readyState === WebSocket.OPEN) socket.send(data);
    }
  }

  private pub(room: Room, now: number) {
    return toPublic(
      room.game,
      {
        white: room.white?.socket?.readyState === WebSocket.OPEN,
        black: room.black?.socket?.readyState === WebSocket.OPEN,
      },
      now,
    );
  }

  private newId(): string {
    for (let attempt = 0; attempt < 8; attempt++) {
      let id = '';
      for (let i = 0; i < 6; i++) id += ROOM_ALPHABET[randomInt(ROOM_ALPHABET.length)];
      if (!this.rooms.has(id)) return id;
    }
    throw new Error('Sem códigos livres');
  }
}
