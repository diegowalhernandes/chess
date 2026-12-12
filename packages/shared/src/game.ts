import { Chess } from 'chessops/chess';
import { chessgroundDests } from 'chessops/compat';
import { INITIAL_FEN, makeFen, parseFen } from 'chessops/fen';
import { makeSan } from 'chessops/san';
import { type Color, isNormal } from 'chessops/types';
import { makeSquare, opposite, parseSquare, parseUci } from 'chessops/util';

export type { Color };

export type GameStatus = 'waiting' | 'playing' | 'mate' | 'draw' | 'timeout' | 'resign';

export type ClockState = {
  fen: string;
  sans: string[];
  turn: Color;
  initialMs: number;
  whiteMs: number;
  blackMs: number;
  incrementMs: number;
  turnStartedAt: number | null;
  timed: boolean;
  status: GameStatus;
  winner: Color | null;
  detail: string | null;
  lastMove: [string, string] | null;
  check: boolean;
};

export type GameState = ClockState & {
  repetitions: Record<string, number>;
};

export type PublicGame = ClockState & {
  serverNow: number;
  present: { white: boolean; black: boolean };
};

export const TIME_CONTROLS = [
  { id: '1+0', initialMs: 60_000, incrementMs: 0, label: '1 min' },
  { id: '3+2', initialMs: 180_000, incrementMs: 2_000, label: '3+2' },
  { id: '5+0', initialMs: 300_000, incrementMs: 0, label: '5 min' },
  { id: '10+0', initialMs: 600_000, incrementMs: 0, label: '10 min' },
  { id: '15+10', initialMs: 900_000, incrementMs: 10_000, label: '15+10' },
] as const;

export function isAllowedTimeControl(initialMs: number, incrementMs: number): boolean {
  return TIME_CONTROLS.some((tc) => tc.initialMs === initialMs && tc.incrementMs === incrementMs);
}

export function timeControlLabel(game: Pick<ClockState, 'timed' | 'initialMs' | 'incrementMs'>): string {
  if (!game.timed) return 'Sem relógio';
  const preset = TIME_CONTROLS.find((tc) => tc.initialMs === game.initialMs && tc.incrementMs === game.incrementMs);
  if (preset) return preset.label;
  const minutes = Math.round(game.initialMs / 60_000);
  if (game.incrementMs > 0) return `${minutes}+${game.incrementMs / 1000}`;
  return `${minutes} min`;
}

export type MoveResult = { ok: true; game: GameState } | { ok: false; reason: string; game: GameState };

function load(fen: string): Chess {
  const setup = parseFen(fen);
  if (setup.isErr) throw new Error('FEN inválido');
  const pos = Chess.fromSetup(setup.value);
  if (pos.isErr) throw new Error('Posição inválida');
  return pos.value;
}

function positionKey(pos: Chess): string {
  return makeFen(pos.toSetup(), { epd: true });
}

function finish(pos: Chess, repetitions: Record<string, number>, key: string): Pick<ClockState, 'status' | 'winner' | 'detail' | 'check'> {
  const outcome = pos.outcome();
  if (outcome) {
    if (outcome.winner) {
      return { status: 'mate', winner: outcome.winner, detail: 'Xeque-mate', check: true };
    }
    if (pos.isStalemate()) {
      return { status: 'draw', winner: null, detail: 'Afogamento', check: false };
    }
    return { status: 'draw', winner: null, detail: 'Material insuficiente', check: false };
  }
  if (pos.halfmoves >= 100) {
    return { status: 'draw', winner: null, detail: 'Regra dos 50 lances', check: false };
  }
  if ((repetitions[key] ?? 0) >= 3) {
    return { status: 'draw', winner: null, detail: 'Repetição tripla', check: false };
  }
  return { status: 'playing', winner: null, detail: null, check: pos.isCheck() };
}

export function createGame(opts: {
  initialMs: number;
  incrementMs: number;
  timed: boolean;
  started: boolean;
  now: number;
  fen?: string;
}): GameState {
  const fen = opts.fen ?? INITIAL_FEN;
  const pos = load(fen);
  const key = positionKey(pos);
  const end = finish(pos, { [key]: 1 }, key);
  const playing = opts.started && end.status === 'playing';
  return {
    fen: makeFen(pos.toSetup()),
    sans: [],
    turn: pos.turn,
    initialMs: opts.initialMs,
    whiteMs: opts.initialMs,
    blackMs: opts.initialMs,
    incrementMs: opts.incrementMs,
    turnStartedAt: playing && opts.timed ? opts.now : null,
    timed: opts.timed,
    status: opts.started ? end.status : 'waiting',
    winner: opts.started ? end.winner : null,
    detail: opts.started ? end.detail : null,
    lastMove: null,
    check: opts.started ? end.check : pos.isCheck(),
    repetitions: { [key]: 1 },
  };
}

export function startGame(game: GameState, now: number): GameState {
  if (game.status !== 'waiting') return game;
  return {
    ...game,
    status: 'playing',
    turnStartedAt: game.timed ? now : null,
  };
}

export function expireClock(game: GameState, now: number): GameState {
  if (game.status !== 'playing' || !game.timed || game.turnStartedAt == null) return game;
  const elapsed = now - game.turnStartedAt;
  const base = game.turn === 'white' ? game.whiteMs : game.blackMs;
  if (base - elapsed > 0) return game;
  const pos = load(game.fen);
  const opponent = opposite(game.turn);
  const draw = pos.hasInsufficientMaterial(opponent);
  return {
    ...game,
    whiteMs: game.turn === 'white' ? 0 : game.whiteMs,
    blackMs: game.turn === 'black' ? 0 : game.blackMs,
    turnStartedAt: null,
    status: draw ? 'draw' : 'timeout',
    winner: draw ? null : opponent,
    detail: draw ? 'Tempo esgotado sem material' : 'Tempo esgotado',
    check: false,
  };
}

export function playMove(game: GameState, uci: string, now: number): MoveResult {
  if (game.status !== 'playing') {
    return { ok: false, reason: 'Partida encerrada', game };
  }
  const expired = expireClock(game, now);
  if (expired !== game) {
    return { ok: false, reason: 'Tempo esgotado', game: expired };
  }

  const pos = load(game.fen);
  const move = parseUci(uci.trim().toLowerCase());
  if (!move || !isNormal(move) || !pos.isLegal(move)) {
    return { ok: false, reason: 'Lance ilegal', game };
  }

  let whiteMs = game.whiteMs;
  let blackMs = game.blackMs;
  if (game.timed && game.turnStartedAt != null) {
    const spent = Math.max(0, now - game.turnStartedAt);
    if (game.turn === 'white') whiteMs = whiteMs - spent + game.incrementMs;
    else blackMs = blackMs - spent + game.incrementMs;
  }

  const san = makeSan(pos, move);
  const lastMove: [string, string] = [makeSquare(move.from), makeSquare(move.to)];
  pos.play(move);

  const key = positionKey(pos);
  const repetitions = { ...game.repetitions, [key]: (game.repetitions[key] ?? 0) + 1 };
  const end = finish(pos, repetitions, key);

  return {
    ok: true,
    game: {
      ...game,
      fen: makeFen(pos.toSetup()),
      sans: [...game.sans, san],
      turn: pos.turn,
      whiteMs,
      blackMs,
      turnStartedAt: end.status === 'playing' && game.timed ? now : null,
      status: end.status,
      winner: end.winner,
      detail: end.detail,
      lastMove,
      check: end.check,
      repetitions,
    },
  };
}

export function resign(game: GameState, color: Color): GameState {
  if (game.status !== 'playing') return game;
  return {
    ...game,
    status: 'resign',
    winner: opposite(color),
    detail: color === 'white' ? 'Brancas desistiram' : 'Pretas desistiram',
    turnStartedAt: null,
    check: false,
  };
}

export function legalDests(fen: string): Map<string, string[]> {
  const dests = new Map<string, string[]>();
  for (const [from, tos] of chessgroundDests(load(fen))) dests.set(from, tos);
  return dests;
}

export function isPromotion(fen: string, from: string, to: string): boolean {
  if (to[1] !== '8' && to[1] !== '1') return false;
  const square = parseSquare(from);
  if (square === undefined) return false;
  return load(fen).board.get(square)?.role === 'pawn';
}

export function remainingMs(game: Pick<ClockState, 'whiteMs' | 'blackMs' | 'turn' | 'turnStartedAt' | 'status' | 'timed'>, color: Color, now: number): number {
  const base = color === 'white' ? game.whiteMs : game.blackMs;
  if (!game.timed || game.status !== 'playing' || game.turn !== color || game.turnStartedAt == null) return base;
  return Math.max(0, base - (now - game.turnStartedAt));
}

export function formatClock(ms: number): string {
  const safe = Math.max(0, ms);
  if (safe < 10_000) {
    const seconds = Math.floor(safe / 1000);
    const tenths = Math.floor((safe % 1000) / 100);
    return `${seconds}.${tenths}`;
  }
  const total = Math.floor(safe / 1000);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const pad = (n: number) => n.toString().padStart(2, '0');
  if (hours > 0) return `${hours}:${pad(minutes)}:${pad(seconds)}`;
  return `${minutes}:${pad(seconds)}`;
}

export function statusText(game: Pick<ClockState, 'status' | 'winner' | 'detail' | 'turn'>): string {
  switch (game.status) {
    case 'waiting':
      return 'Aguardando oponente';
    case 'playing':
      return game.turn === 'white' ? 'Vez das brancas' : 'Vez das pretas';
    case 'mate':
      return game.winner === 'white' ? 'Xeque-mate · Brancas vencem' : 'Xeque-mate · Pretas vencem';
    case 'timeout':
      return game.winner === 'white' ? 'Tempo esgotado · Brancas vencem' : 'Tempo esgotado · Pretas vencem';
    case 'resign':
      return game.detail ?? 'Desistência';
    case 'draw':
      return game.detail ? `Empate · ${game.detail}` : 'Empate';
  }
}

export function toPublic(game: GameState, present: { white: boolean; black: boolean }, now: number): PublicGame {
  const { repetitions: _repetitions, ...rest } = game;
  return { ...rest, present, serverNow: now };
}
