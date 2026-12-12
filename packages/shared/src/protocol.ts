import { type Color, type PublicGame } from './game';

export const ROOM_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
export const ROOM_CODE = new RegExp(`^[${ROOM_ALPHABET}]{6}$`);

export type ClientMessage =
  | { t: 'create'; initialMs: number; incrementMs: number }
  | { t: 'join'; roomId: string }
  | { t: 'rejoin'; roomId: string; token: string }
  | { t: 'move'; token: string; uci: string }
  | { t: 'resign'; token: string };

export type ServerMessage =
  | { t: 'seat'; roomId: string; token: string; color: Color; game: PublicGame }
  | { t: 'game'; game: PublicGame }
  | { t: 'error'; message: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function num(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function str(value: unknown): value is string {
  return typeof value === 'string';
}

export function parseClientMessage(raw: string): ClientMessage | null {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(data)) return null;
  switch (data.t) {
    case 'create':
      if (!num(data.initialMs) || !num(data.incrementMs)) return null;
      return { t: 'create', initialMs: data.initialMs, incrementMs: data.incrementMs };
    case 'join':
      if (!str(data.roomId)) return null;
      return { t: 'join', roomId: data.roomId };
    case 'rejoin':
      if (!str(data.roomId) || !str(data.token)) return null;
      return { t: 'rejoin', roomId: data.roomId, token: data.token };
    case 'move':
      if (!str(data.token) || !str(data.uci)) return null;
      return { t: 'move', token: data.token, uci: data.uci };
    case 'resign':
      if (!str(data.token)) return null;
      return { t: 'resign', token: data.token };
    default:
      return null;
  }
}
