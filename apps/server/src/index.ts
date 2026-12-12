import { createServer } from 'node:http';
import { WebSocketServer, type RawData } from 'ws';
import { parseClientMessage, type ServerMessage } from '@chess/shared';
import { RoomStore } from './rooms';

const port = Number(process.env.GAME_PORT ?? 3001);
const store = new RoomStore();

function text(data: RawData): string {
  if (typeof data === 'string') return data;
  if (Array.isArray(data)) return Buffer.concat(data).toString('utf8');
  if (Buffer.isBuffer(data)) return data.toString('utf8');
  return Buffer.from(new Uint8Array(data)).toString('utf8');
}

function send(socket: import('ws').WebSocket, message: ServerMessage) {
  if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(message));
}

const httpServer = createServer((req, res) => {
  if (req.url === '/health') {
    res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('ok');
    return;
  }
  res.writeHead(404);
  res.end();
});

const wss = new WebSocketServer({ server: httpServer, maxPayload: 4096 });

wss.on('connection', (socket) => {
  socket.on('message', (data) => {
    try {
      const message = parseClientMessage(text(data));
      if (!message) {
        send(socket, { t: 'error', message: 'Mensagem inválida' });
        return;
      }
      store.handle(socket, message);
    } catch (error) {
      console.error(error);
      send(socket, { t: 'error', message: 'Erro interno' });
    }
  });
  socket.on('close', () => store.detach(socket));
  socket.on('error', () => store.detach(socket));
});

setInterval(() => store.tick(), 200);
setInterval(() => store.cleanup(), 60_000);

httpServer.listen(port, () => {
  console.log(`partidas em memória · ws://localhost:${port}`);
});
