'use client';

import { isPromotion, legalDests, type Color } from '@chess/shared';
import type { Api } from '@lichess-org/chessground/api';
import { Chessground } from '@lichess-org/chessground/chessground';
import type { Key } from '@lichess-org/chessground/types';
import { memo, useEffect, useRef, useState } from 'react';

type Promotion = { orig: string; dest: string };
type Role = 'q' | 'r' | 'b' | 'n';

const glyphs: Record<Color, Record<Role, string>> = {
  white: { q: '♕', r: '♖', b: '♗', n: '♘' },
  black: { q: '♛', r: '♜', b: '♝', n: '♞' },
};

const roleName: Record<Role, string> = {
  q: 'Dama',
  r: 'Torre',
  b: 'Bispo',
  n: 'Cavalo',
};

type Mark = { orig: string; brush?: string };

type Props = {
  fen: string;
  orientation: Color;
  turnColor: Color;
  lastMove: [string, string] | null;
  check: boolean;
  canMove: boolean;
  nonce: number;
  onMove: (uci: string) => void;
  dests?: Map<string, string[]>;
  marks?: Mark[];
};

export const ChessBoard = memo(function ChessBoard({
  fen,
  orientation,
  turnColor,
  lastMove,
  check,
  canMove,
  nonce,
  onMove,
  dests,
  marks,
}: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const groundRef = useRef<Api | null>(null);
  const fenRef = useRef(fen);
  const onMoveRef = useRef(onMove);
  const sending = useRef(false);
  const [pending, setPending] = useState<Promotion | null>(null);
  const [shownFen, setShownFen] = useState(fen);
  const seenNonce = useRef(nonce);

  fenRef.current = fen;
  onMoveRef.current = onMove;

  if (fen !== shownFen) {
    setShownFen(fen);
    setPending(null);
    sending.current = false;
  }
  if (nonce !== seenNonce.current) {
    seenNonce.current = nonce;
    sending.current = false;
  }

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const ground = Chessground(root, {
      coordinates: true,
      animation: { enabled: true, duration: 180 },
      movable: {
        free: false,
        showDests: true,
        events: {
          after: (orig, dest) => {
            if (isPromotion(fenRef.current, orig, dest)) {
              setPending({ orig, dest });
              return;
            }
            onMoveRef.current(`${orig}${dest}`);
          },
        },
      },
      premovable: { enabled: false },
      drawable: { enabled: true, eraseOnMovablePieceClick: true },
      highlight: { lastMove: true, check: true },
      disableContextMenu: true,
      blockTouchScroll: true,
    });
    groundRef.current = ground;
    return () => {
      ground.destroy();
      groundRef.current = null;
    };
  }, []);

  useEffect(() => {
    const ground = groundRef.current;
    if (!ground || pending) return;
    ground.set({
      fen,
      orientation,
      turnColor,
      check: check ? turnColor : false,
      lastMove: lastMove ? [lastMove[0] as Key, lastMove[1] as Key] : undefined,
      viewOnly: !canMove,
      movable: {
        free: false,
        color: canMove ? turnColor : undefined,
        dests: canMove ? (dests ?? legalDests(fen)) : new Map(),
        showDests: true,
      },
      ...(marks
        ? {
            drawable: {
              enabled: true,
              visible: true,
              autoShapes: marks.map((mark) => ({
                orig: mark.orig as Key,
                brush: mark.brush ?? 'green',
                below: true,
              })),
            },
          }
        : {}),
    });
  }, [fen, orientation, turnColor, lastMove, check, canMove, nonce, pending, dests, marks]);

  useEffect(() => {
    if (!pending) return;
    const onKey = (event: KeyboardEvent) => {
      const target = event.target;
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) return;
      if (event.key === 'Escape') {
        setPending(null);
        return;
      }
      const key = event.key.toLowerCase();
      if (key === 'q' || key === 'r' || key === 'b' || key === 'n') choose(key);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pending]);

  function choose(role: Role) {
    if (!pending || sending.current) return;
    sending.current = true;
    onMoveRef.current(`${pending.orig}${pending.dest}${role}`);
  }

  return (
    <div className="board-slot">
      <div ref={rootRef} className="cg-wrap" />
      {pending && (
        <div className="promo" role="dialog" aria-label="Escolha a promoção">
          <div className="pieces">
            {(['q', 'r', 'b', 'n'] as const).map((role) => (
              <button key={role} type="button" aria-label={roleName[role]} onClick={() => choose(role)}>
                {glyphs[turnColor][role]}
              </button>
            ))}
          </div>
          <button type="button" className="ghost" onClick={() => setPending(null)}>
            Cancelar
          </button>
        </div>
      )}
    </div>
  );
});
