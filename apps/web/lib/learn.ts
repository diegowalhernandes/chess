import { chessgroundDests } from 'chessops/compat';
import { Chess } from 'chessops/chess';
import { makeFen, parseFen } from 'chessops/fen';
import { isNormal, type NormalMove } from 'chessops/types';
import { makeSquare, opposite, parseSquare, parseUci } from 'chessops/util';

export type Side = 'white' | 'black';

export type Goal =
  | { kind: 'visit'; from: string; stars: string[] }
  | { kind: 'capture'; squares: string[]; strict?: boolean; safe?: boolean; miss?: string }
  | { kind: 'defend'; square: string }
  | { kind: 'check' }
  | { kind: 'escape' }
  | { kind: 'mate' }
  | { kind: 'castle' }
  | { kind: 'ep' }
  | { kind: 'stalemate' };

export type Level = {
  fen: string;
  goal: string;
  objective: Goal;
};

export type Stage = {
  id: string;
  title: string;
  category: string;
  intro: string;
  levels: Level[];
};

export type LessonState = {
  fen: string;
  actor: string | null;
  stars: string[];
  captures: string[];
};

export type Mark = { orig: string; brush: 'green' | 'red' | 'blue' };

export const LEARN_KEY = 'chess.learn';

const HANG = 'Essa casa é atacada. A sua peça seria capturada.';
const LOST = 'Desse jeito não dá para chegar no objetivo.';

function load(fen: string): Chess {
  const setup = parseFen(fen);
  if (setup.isErr) throw new Error(`FEN inválido: ${fen}`);
  const pos = Chess.fromSetup(setup.value);
  if (pos.isErr) throw new Error(`Posição inválida: ${fen}`);
  return pos.value;
}

function epd(pos: Chess): string {
  return makeFen(pos.toSetup(), { epd: true });
}

function playTo(fen: string, move: NormalMove): Chess {
  const pos = load(fen);
  pos.play(move);
  return pos;
}

function promotion(pos: Chess, from: number, to: number): NormalMove {
  const move: NormalMove = { from, to };
  const piece = pos.board.get(from);
  const rank = to >> 3;
  if (piece?.role === 'pawn' && (rank === 0 || rank === 7)) move.promotion = 'queen';
  return move;
}

export function readProgress(raw: string | null): Record<string, number> {
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    const progress: Record<string, number> = {};
    for (const [id, value] of Object.entries(parsed)) {
      if (typeof value === 'number' && value >= 0) progress[id] = value;
    }
    return progress;
  } catch {
    return {};
  }
}

export function recordProgress(current: Record<string, number>, stageId: string, completed: number): Record<string, number> {
  if (completed <= (current[stageId] ?? 0)) return current;
  return { ...current, [stageId]: completed };
}

export function startLevel(level: Level): LessonState {
  if (level.objective.kind === 'visit') {
    return { fen: level.fen, actor: level.objective.from, stars: [...level.objective.stars], captures: [] };
  }
  if (level.objective.kind === 'capture') {
    return { fen: level.fen, actor: null, stars: [], captures: [...level.objective.squares] };
  }
  return { fen: level.fen, actor: null, stars: [], captures: [] };
}

export function lessonSide(fen: string): Side {
  return load(fen).turn;
}

export function lessonCheck(fen: string): boolean {
  return load(fen).isCheck();
}

export function lessonMarks(level: Level, state: LessonState): Mark[] {
  const marks: Mark[] = state.stars.map((orig) => ({ orig, brush: 'green' }));
  for (const orig of state.captures) marks.push({ orig, brush: 'red' });
  if (level.objective.kind === 'defend') marks.push({ orig: level.objective.square, brush: 'blue' });
  return marks;
}

export function lessonDests(state: LessonState): Map<string, string[]> {
  const dests = new Map<string, string[]>();
  for (const [from, tos] of chessgroundDests(load(state.fen))) {
    if (state.actor && from !== state.actor) continue;
    dests.set(from, tos);
  }
  return dests;
}

function reachableVisit(fen: string, actor: string, stars: string[]): boolean {
  if (stars.length === 0) return true;
  const queue = [{ fen, actor, left: stars }];
  const seen = new Set<string>();
  while (queue.length) {
    const node = queue.shift();
    if (!node) break;
    const pos = load(node.fen);
    const stamp = `${epd(pos)}|${node.left.join(',')}`;
    if (seen.has(stamp)) continue;
    seen.add(stamp);
    const from = parseSquare(node.actor);
    if (from === undefined) return false;
    for (const to of pos.dests(from)) {
      const move = promotion(pos, from, to);
      if (!pos.isLegal(move)) continue;
      const dest = makeSquare(to);
      const left = node.left.filter((star) => star !== dest);
      if (left.length === 0) return true;
      const next = pos.clone();
      next.play(move);
      if (next.isCheck()) continue;
      next.turn = opposite(next.turn);
      next.epSquare = undefined;
      queue.push({ fen: makeFen(next.toSetup()), actor: dest, left });
    }
  }
  return false;
}

function reachableCapture(fen: string, captures: string[], safe: boolean, strict: boolean): boolean {
  const queue = [fen];
  const seen = new Set<string>();
  while (queue.length) {
    const current = queue.shift();
    if (!current) break;
    const pos = load(current);
    const stamp = epd(pos);
    if (seen.has(stamp)) continue;
    seen.add(stamp);
    const remaining = captures.filter((sq) => pos.board.get(parseSquare(sq) ?? 0)?.color === opposite(pos.turn));
    if (remaining.length === 0) return true;
    for (const [from, dests] of pos.allDests()) {
      for (const to of dests) {
        const move = promotion(pos, from, to);
        if (!pos.isLegal(move)) continue;
        const dest = makeSquare(to);
        if (strict && !remaining.includes(dest)) continue;
        const next = pos.clone();
        next.play(move);
        if (safe && next.kingAttackers(to, next.turn, next.board.occupied).nonEmpty()) continue;
        const left = captures.filter((sq) => next.board.get(parseSquare(sq) ?? 0)?.color === next.turn);
        if (left.length === 0) return true;
        if (next.isCheck()) continue;
        next.turn = opposite(next.turn);
        next.epSquare = undefined;
        queue.push(makeFen(next.toSetup()));
      }
    }
  }
  return false;
}

export function playLesson(level: Level, state: LessonState, uci: string): { state: LessonState; done: boolean; fail?: string } {
  const before = load(state.fen);
  const parsed = parseUci(uci);
  if (!parsed || !isNormal(parsed) || !before.isLegal(parsed)) return { state, done: false, fail: 'Lance inválido.' };
  const pos = playTo(state.fen, parsed);
  const fen = makeFen(pos.toSetup());
  const dest = makeSquare(parsed.to);
  const us = opposite(pos.turn);
  const goal = level.objective;

  if (goal.kind === 'visit') {
    const actor = dest;
    const stars = state.stars.filter((star) => star !== dest);
    if (stars.length === 0) {
      if (!pos.isCheck()) {
        pos.turn = us;
        pos.epSquare = undefined;
      }
      return { state: { fen: makeFen(pos.toSetup()), actor, stars, captures: [] }, done: true };
    }
    if (pos.isCheck()) return { state: { fen, actor, stars, captures: [] }, done: false, fail: 'Esse lance dá xeque.' };
    pos.turn = us;
    pos.epSquare = undefined;
    const again = makeFen(pos.toSetup());
    const next = { fen: again, actor, stars, captures: [] as string[] };
    if (!reachableVisit(again, actor, stars)) return { state: next, done: false, fail: LOST };
    return { state: next, done: false };
  }

  if (goal.kind === 'capture') {
    const took = state.captures.includes(dest);
    if (goal.strict && !took) return { state: { ...state, fen }, done: false, fail: goal.miss ?? 'Capture a peça marcada.' };
    if (goal.safe && pos.kingAttackers(parsed.to, pos.turn, pos.board.occupied).nonEmpty()) {
      return { state: { ...state, fen }, done: false, fail: HANG };
    }
    const captures = state.captures.filter((sq) => pos.board.get(parseSquare(sq) ?? 0)?.color === pos.turn);
    if (captures.length === 0) return { state: { fen, actor: null, stars: [], captures }, done: true };
    if (pos.isCheck()) return { state: { fen, actor: null, stars: [], captures }, done: false, fail: 'Esse lance dá xeque.' };
    pos.turn = us;
    pos.epSquare = undefined;
    const again = makeFen(pos.toSetup());
    const next = { fen: again, actor: null, stars: [] as string[], captures };
    if (!reachableCapture(again, captures, !!goal.safe, !!goal.strict)) return { state: next, done: false, fail: LOST };
    return { state: next, done: false };
  }

  if (goal.kind === 'defend') {
    const target = parseSquare(goal.square);
    if (target === undefined) return { state, done: false, fail: 'Lance inválido.' };
    if (parsed.from === target) return { state: { ...state, fen }, done: false, fail: 'A peça marcada precisa continuar nessa casa.' };
    const defended = pos.kingAttackers(target, us, pos.board.occupied).nonEmpty();
    const stayed = pos.board.get(target)?.color === us;
    if (stayed && defended) return { state: { ...state, fen }, done: true };
    return { state: { ...state, fen }, done: false, fail: 'Essa casa ainda está sem proteção.' };
  }

  if (goal.kind === 'check') {
    if (pos.isCheck()) return { state: { ...state, fen }, done: true };
    return { state: { ...state, fen }, done: false, fail: 'Isso não é xeque.' };
  }

  if (goal.kind === 'escape') return { state: { ...state, fen }, done: true };

  if (goal.kind === 'mate') {
    if (pos.isCheckmate()) return { state: { ...state, fen }, done: true };
    if (pos.isStalemate()) return { state: { ...state, fen }, done: false, fail: 'Isso é afogamento, não xeque-mate.' };
    return { state: { ...state, fen }, done: false, fail: 'Ainda não é xeque-mate.' };
  }

  if (goal.kind === 'castle') {
    const king = before.board.get(parsed.from)?.role === 'king';
    const files = Math.abs((parsed.to & 7) - (parsed.from & 7));
    if (king && files > 1) return { state: { ...state, fen }, done: true };
    return { state: { ...state, fen }, done: false, fail: 'O roque anda duas casas com o rei, na direção da torre.' };
  }

  if (goal.kind === 'ep') {
    const pawn = before.board.get(parsed.from)?.role === 'pawn';
    if (pawn && before.epSquare === parsed.to) return { state: { ...state, fen }, done: true };
    return { state: { ...state, fen }, done: false, fail: 'Capture en passant: o peão come na diagonal, na casa que o outro pulou.' };
  }

  if (pos.isStalemate()) return { state: { ...state, fen }, done: true };
  if (pos.isCheckmate()) return { state: { ...state, fen }, done: false, fail: 'Isso é xeque-mate. No afogamento o rei não está em xeque.' };
  return { state: { ...state, fen }, done: false, fail: 'O rei adversário ainda tem lance.' };
}

function solvable(level: Level): boolean {
  const state = startLevel(level);
  const goal = level.objective;
  if (goal.kind === 'visit') return reachableVisit(state.fen, goal.from, goal.stars);
  if (goal.kind === 'capture') return reachableCapture(state.fen, goal.squares, !!goal.safe, !!goal.strict);
  const pos = load(level.fen);
  for (const [from, dests] of pos.allDests()) {
    for (const to of dests) {
      const move = promotion(pos, from, to);
      if (!pos.isLegal(move)) continue;
      const uci = makeSquare(from) + makeSquare(to) + (move.promotion ? move.promotion[0] : '');
      if (playLesson(level, state, uci).done) return true;
    }
  }
  return false;
}

export const STAGES: Stage[] = [
  {
    id: 'torre',
    title: 'A torre',
    category: 'As peças',
    intro: 'A torre anda qualquer número de casas na coluna ou na fileira. Ela não pula peças.',
    levels: [
      { fen: '1k6/8/8/8/3R4/8/8/K7 w - - 0 1', goal: 'Ande na coluna até a estrela.', objective: { kind: 'visit', from: 'd4', stars: ['d7'] } },
      { fen: '1k6/8/8/8/3R4/8/8/K7 w - - 0 1', goal: 'Ande na fileira até a estrela.', objective: { kind: 'visit', from: 'd4', stars: ['h4'] } },
      { fen: '1k6/8/8/8/3R4/8/8/K7 w - - 0 1', goal: 'Passe pelas duas estrelas.', objective: { kind: 'visit', from: 'd4', stars: ['d7', 'h4'] } },
    ],
  },
  {
    id: 'bispo',
    title: 'O bispo',
    category: 'As peças',
    intro: 'O bispo anda na diagonal e fica sempre nas casas da mesma cor. Ele também não pula peças.',
    levels: [
      { fen: '7k/8/8/8/8/8/8/K1B5 w - - 0 1', goal: 'Siga a diagonal até a estrela.', objective: { kind: 'visit', from: 'c1', stars: ['f4'] } },
      { fen: '7k/8/8/3B4/8/8/8/K7 w - - 0 1', goal: 'Chegue na estrela.', objective: { kind: 'visit', from: 'd5', stars: ['f7'] } },
      { fen: '7k/8/8/3B4/8/8/8/K7 w - - 0 1', goal: 'Passe pelas três estrelas.', objective: { kind: 'visit', from: 'd5', stars: ['f7', 'b3', 'h1'] } },
    ],
  },
  {
    id: 'dama',
    title: 'A dama',
    category: 'As peças',
    intro: 'A dama junta a torre e o bispo: coluna, fileira e diagonal. É a peça de maior alcance.',
    levels: [
      { fen: '7k/8/8/3Q4/8/8/8/K7 w - - 0 1', goal: 'Ande na coluna até a estrela.', objective: { kind: 'visit', from: 'd5', stars: ['d7'] } },
      { fen: '7k/8/8/3Q4/8/8/8/K7 w - - 0 1', goal: 'Ande na diagonal até a estrela.', objective: { kind: 'visit', from: 'd5', stars: ['g2'] } },
      { fen: '7k/8/8/3Q4/8/8/8/K7 w - - 0 1', goal: 'Passe pelas três estrelas.', objective: { kind: 'visit', from: 'd5', stars: ['d7', 'a5', 'g2'] } },
    ],
  },
  {
    id: 'rei',
    title: 'O rei',
    category: 'As peças',
    intro: 'O rei anda uma casa em qualquer direção. Ele não pode entrar numa casa atacada.',
    levels: [
      { fen: '7k/8/8/8/4K3/8/8/8 w - - 0 1', goal: 'Ande uma casa até a estrela.', objective: { kind: 'visit', from: 'e4', stars: ['d5'] } },
      { fen: '7k/8/8/8/4K3/8/8/8 w - - 0 1', goal: 'Chegue na estrela. O rei anda devagar.', objective: { kind: 'visit', from: 'e4', stars: ['c5'] } },
      { fen: '7k/8/8/8/4K3/8/8/8 w - - 0 1', goal: 'Passe pelas duas estrelas.', objective: { kind: 'visit', from: 'e4', stars: ['e5', 'd3'] } },
    ],
  },
  {
    id: 'cavalo',
    title: 'O cavalo',
    category: 'As peças',
    intro: 'O cavalo anda em L: duas casas para um lado e uma para o outro. É a única peça que pula.',
    levels: [
      { fen: '7k/8/8/8/3N4/8/8/K7 w - - 0 1', goal: 'Faça o L até a estrela.', objective: { kind: 'visit', from: 'd4', stars: ['c6'] } },
      { fen: '7k/8/8/8/3N4/8/8/K7 w - - 0 1', goal: 'Passe pelas duas estrelas.', objective: { kind: 'visit', from: 'd4', stars: ['c6', 'e2'] } },
      { fen: '7k/8/8/2PPP3/3N4/8/8/K7 w - - 0 1', goal: 'Pule os peões e chegue na estrela.', objective: { kind: 'visit', from: 'd4', stars: ['c6'] } },
    ],
  },
  {
    id: 'peao',
    title: 'O peão',
    category: 'As peças',
    intro: 'O peão anda para a frente. No primeiro lance pode andar duas casas. Captura na diagonal e, na última fileira, vira outra peça.',
    levels: [
      { fen: '7k/8/8/8/8/8/3P4/K7 w - - 0 1', goal: 'Avance até a estrela. No primeiro lance valem duas casas.', objective: { kind: 'visit', from: 'd2', stars: ['d4'] } },
      { fen: '7k/8/8/8/8/3P4/8/K7 w - - 0 1', goal: 'Agora ele só anda uma casa.', objective: { kind: 'visit', from: 'd3', stars: ['d4'] } },
      { fen: '7k/8/8/3p4/4P3/8/8/K7 w - - 0 1', goal: 'Capture na diagonal.', objective: { kind: 'capture', squares: ['d5'], strict: true, safe: true, miss: 'O peão captura na diagonal, não para a frente.' } },
      { fen: '7k/4P3/8/8/8/8/8/K7 w - - 0 1', goal: 'Chegue na última fileira e promova.', objective: { kind: 'visit', from: 'e7', stars: ['e8'] } },
    ],
  },
  {
    id: 'valor',
    title: 'O valor',
    category: 'Fundamentos',
    intro: 'Peão vale 1, cavalo e bispo 3, torre 5 e dama 9. Quando puder escolher, fique com a peça de maior valor.',
    levels: [
      { fen: '7k/1p6/8/8/R6q/8/8/K7 w - - 0 1', goal: 'Capture a dama, não o peão.', objective: { kind: 'capture', squares: ['h4'], strict: true, safe: true, miss: 'Essa peça vale menos. Capture a dama.' } },
      { fen: '7k/3r4/8/8/8/1n6/8/3QK3 w - - 0 1', goal: 'A torre vale mais que o cavalo.', objective: { kind: 'capture', squares: ['d7'], strict: true, safe: true, miss: 'Essa peça vale menos. Capture a torre.' } },
    ],
  },
  {
    id: 'captura',
    title: 'Capturar',
    category: 'Fundamentos',
    intro: 'Para capturar, vá até a casa da peça adversária. Ela sai do tabuleiro e a sua fica no lugar.',
    levels: [
      { fen: '7k/n7/8/8/R7/8/8/K7 w - - 0 1', goal: 'Capture o cavalo.', objective: { kind: 'capture', squares: ['a7'], strict: true, safe: true, miss: 'Capture o cavalo.' } },
      { fen: '3n3k/8/8/r2Q4/8/8/2b5/4K3 w - - 0 1', goal: 'Capture as duas peças marcadas.', objective: { kind: 'capture', squares: ['d8', 'a5'], strict: true, safe: true, miss: 'Capture as peças marcadas, uma de cada vez.' } },
    ],
  },
  {
    id: 'protecao',
    title: 'Proteger',
    category: 'Fundamentos',
    intro: 'Uma peça protegida está defendida por outra. Se o adversário capturar, você pode capturar de volta.',
    levels: [
      { fen: '7k/8/8/3p4/4P3/8/3P4/K7 w - - 0 1', goal: 'Proteja o peão marcado.', objective: { kind: 'defend', square: 'e4' } },
      { fen: 'r6k/8/8/8/R7/8/8/K4B2 w - - 0 1', goal: 'Proteja a torre marcada.', objective: { kind: 'defend', square: 'a4' } },
    ],
  },
  {
    id: 'combate',
    title: 'Combate',
    category: 'Fundamentos',
    intro: 'Capture as peças soltas. Se a casa de destino estiver atacada e ninguém defender, a sua peça se perde.',
    levels: [
      { fen: '7k/b7/8/4p3/3Q4/8/8/K7 w - - 0 1', goal: 'Capture o bispo sem entrar numa casa atacada.', objective: { kind: 'capture', squares: ['a7'], safe: true, miss: 'Capture o bispo.' } },
      { fen: '3n3k/8/8/r2Q4/8/8/2b5/4K3 w - - 0 1', goal: 'Capture as peças marcadas. O bispo ataca algumas casas.', objective: { kind: 'capture', squares: ['d8', 'a5'], safe: true } },
    ],
  },
  {
    id: 'xeque',
    title: 'Xeque',
    category: 'Fundamentos',
    intro: 'Xeque é um ataque direto ao rei. O adversário precisa resolver isso no lance seguinte.',
    levels: [
      { fen: '3k4/8/8/8/4R3/8/K7/8 w - - 0 1', goal: 'Dê xeque com a torre.', objective: { kind: 'check' } },
      { fen: '8/6k1/8/8/8/8/8/2B1K3 w - - 0 1', goal: 'Dê xeque com o bispo.', objective: { kind: 'check' } },
      { fen: '3k4/8/8/8/3N4/8/8/K7 w - - 0 1', goal: 'Dê xeque com o cavalo.', objective: { kind: 'check' } },
    ],
  },
  {
    id: 'sair',
    title: 'Sair do xeque',
    category: 'Fundamentos',
    intro: 'Há três saídas: afastar o rei, bloquear o ataque ou capturar a peça que dá o xeque.',
    levels: [
      { fen: '4k3/8/8/8/8/8/8/4K2r w - - 0 1', goal: 'Tire o rei do xeque.', objective: { kind: 'escape' } },
      { fen: '7k/8/8/R5q1/8/8/6K1/8 w - - 0 1', goal: 'Saia do xeque. Dá para capturar a dama.', objective: { kind: 'escape' } },
    ],
  },
  {
    id: 'mate',
    title: 'Xeque-mate',
    category: 'Fundamentos',
    intro: 'Xeque-mate é um xeque sem saída. A partida termina e quem deu o mate vence.',
    levels: [
      { fen: '7k/8/5KQ1/8/8/8/8/8 w - - 0 1', goal: 'Dê xeque-mate.', objective: { kind: 'mate' } },
      { fen: '7k/R7/6K1/8/8/8/8/8 w - - 0 1', goal: 'Dê xeque-mate com a torre.', objective: { kind: 'mate' } },
      { fen: 'k7/2Q5/1K6/8/8/8/8/8 w - - 0 1', goal: 'Dê xeque-mate com a dama.', objective: { kind: 'mate' } },
    ],
  },
  {
    id: 'roque',
    title: 'Roque',
    category: 'Regras',
    intro: 'No roque, o rei anda duas casas na direção da torre e a torre salta para o outro lado. O caminho precisa estar livre, e o rei não pode estar em xeque.',
    levels: [
      { fen: '4k3/8/8/8/8/8/8/4K2R w K - 0 1', goal: 'Faça o roque na ala do rei.', objective: { kind: 'castle' } },
      { fen: '4k3/8/8/8/8/8/8/R3K3 w Q - 0 1', goal: 'Faça o roque na ala da dama.', objective: { kind: 'castle' } },
    ],
  },
  {
    id: 'passant',
    title: 'En passant',
    category: 'Regras',
    intro: 'Se um peão avançar duas casas e parar ao lado de um peão adversário, esse peão pode capturá-lo como se ele tivesse andado só uma. Só vale no lance seguinte.',
    levels: [
      { fen: '4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1', goal: 'Capture en passant.', objective: { kind: 'ep' } },
      { fen: '4k3/8/8/8/4Pp2/8/8/4K3 b - e3 0 1', goal: 'Capture en passant.', objective: { kind: 'ep' } },
    ],
  },
  {
    id: 'afogamento',
    title: 'Afogamento',
    category: 'Regras',
    intro: 'Afogamento é empate: o rei não está em xeque, mas não tem nenhum lance legal. Xeque-mate ganha; afogamento não.',
    levels: [
      { fen: 'k7/8/2K5/2Q5/8/8/8/8 w - - 0 1', goal: 'Deixe o rei adversário afogado.', objective: { kind: 'stalemate' } },
      { fen: '7k/8/6K1/5Q2/8/8/8/8 w - - 0 1', goal: 'Afogue o rei. Xeque-mate não serve.', objective: { kind: 'stalemate' } },
    ],
  },
];

export function stageById(id: string): Stage | undefined {
  return STAGES.find((stage) => stage.id === id);
}

export function isStageOpen(progress: Record<string, number>, id: string): boolean {
  const index = STAGES.findIndex((stage) => stage.id === id);
  if (index <= 0) return index === 0;
  const prev = STAGES[index - 1];
  return !!prev && (progress[prev.id] ?? 0) >= prev.levels.length;
}

export function auditLessons(): string[] {
  const errors: string[] = [];
  for (const stage of STAGES) {
    stage.levels.forEach((level, index) => {
      const label = `${stage.id} ${index + 1}`;
      try {
        const pos = load(level.fen);
        const escape = level.objective.kind === 'escape';
        if (pos.isCheck() !== escape) errors.push(`${label}: xeque inicial inesperado`);
        if (level.objective.kind === 'visit') {
          const from = parseSquare(level.objective.from);
          if (from === undefined || pos.board.get(from)?.color !== pos.turn) errors.push(`${label}: peça inicial ausente`);
        }
        if (level.objective.kind === 'capture') {
          for (const sq of level.objective.squares) {
            const piece = pos.board.get(parseSquare(sq) ?? 0);
            if (piece?.color !== opposite(pos.turn)) errors.push(`${label}: alvo ${sq} não é do adversário`);
          }
        }
        if (level.objective.kind === 'defend') {
          const target = parseSquare(level.objective.square);
          if (target === undefined || pos.board.get(target)?.color !== pos.turn) errors.push(`${label}: nada para proteger`);
          else if (pos.kingAttackers(target, pos.turn, pos.board.occupied).nonEmpty()) errors.push(`${label}: já está protegida`);
        }
        if (!solvable(level)) errors.push(`${label}: sem solução`);
      } catch (error) {
        errors.push(`${label}: ${error instanceof Error ? error.message : 'erro'}`);
      }
    });
  }
  return errors;
}
