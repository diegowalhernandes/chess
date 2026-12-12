import assert from 'node:assert/strict';
import { WebSocket, type RawData } from 'ws';
import type { ServerMessage } from '../packages/shared/src/protocol';

const url = process.env.WS_URL ?? 'ws://localhost:3001';
const moves = ['e2e4', 'e7e5', 'd1h5', 'b8c6', 'f1c4', 'g8f6', 'h5f7'];

function text(data: RawData): string {
  if (typeof data === 'string') return data;
  if (Array.isArray(data)) return Buffer.concat(data).toString('utf8');
  if (Buffer.isBuffer(data)) return data.toString('utf8');
  return Buffer.from(new Uint8Array(data)).toString('utf8');
}

function connect(): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(url);
    const timer = setTimeout(() => {
      socket.close();
      reject(new Error(`sem resposta de ${url}`));
    }, 4000);
    socket.once('open', () => {
      clearTimeout(timer);
      resolve(socket);
    });
    socket.once('error', () => {
      clearTimeout(timer);
      reject(new Error(`não conectou em ${url}`));
    });
  });
}

function waitFor(socket: WebSocket, pred: (message: ServerMessage) => boolean): Promise<ServerMessage> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off('message', onMessage);
      reject(new Error('tempo esgotado esperando mensagem'));
    }, 4000);
    const onMessage = (data: RawData) => {
      const message = JSON.parse(text(data)) as ServerMessage;
      if (!pred(message)) return;
      clearTimeout(timer);
      socket.off('message', onMessage);
      resolve(message);
    };
    socket.on('message', onMessage);
  });
}

async function main() {
const health = await fetch(url.replace('ws://', 'http://').replace('wss://', 'https://') + '/health');
assert.equal(health.status, 200);

const creator = await connect();
const createdPromise = waitFor(creator, (message) => message.t === 'seat' || message.t === 'error');
creator.send(JSON.stringify({ t: 'create', initialMs: 300_000, incrementMs: 0 }));
const created = await createdPromise;
assert.equal(created.t, 'seat');
if (created.t !== 'seat') throw new Error('sala não criada');
assert.equal(created.color, 'white');
assert.equal(created.game.status, 'waiting');
creator.close();

const white = await connect();
const rejoinedPromise = waitFor(white, (message) => message.t === 'seat');
white.send(JSON.stringify({ t: 'rejoin', roomId: created.roomId, token: created.token }));
const rejoined = await rejoinedPromise;
assert.equal(rejoined.t, 'seat');
if (rejoined.t !== 'seat') throw new Error('rejoin falhou');
assert.equal(rejoined.color, 'white');

const black = await connect();
const whiteStarted = waitFor(white, (message) => message.t === 'game' && message.game.status === 'playing');
const blackSeatPromise = waitFor(black, (message) => message.t === 'seat');
black.send(JSON.stringify({ t: 'join', roomId: created.roomId }));
const blackSeat = await blackSeatPromise;
assert.equal(blackSeat.t, 'seat');
if (blackSeat.t !== 'seat') throw new Error('join falhou');
assert.equal(blackSeat.color, 'black');
await whiteStarted;

const early = waitFor(white, (message) => message.t === 'error');
white.send(JSON.stringify({ t: 'move', token: created.token, uci: 'e2e5' }));
const rejected = await early;
assert.equal(rejected.t, 'error');

const blackToken = blackSeat.t === 'seat' ? blackSeat.token : '';
for (let i = 0; i < moves.length; i++) {
  const whiteTurn = i % 2 === 0;
  const socket = whiteTurn ? white : black;
  const token = whiteTurn ? created.token : blackToken;
  const seen = waitFor(whiteTurn ? black : white, (message) => message.t === 'game' && message.game.sans.length === i + 1);
  socket.send(JSON.stringify({ t: 'move', token, uci: moves[i] }));
  const update = await seen;
  assert.equal(update.t, 'game');
  if (update.t === 'game' && i === moves.length - 1) {
    assert.equal(update.game.status, 'mate');
    assert.equal(update.game.winner, 'white');
  }
}

white.close();
black.close();
console.log('online ok');
process.exit(0);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
