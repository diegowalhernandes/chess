'use client';

import { statusText, timeControlLabel, type ClockState, type Color } from '@chess/shared';
import type { ReactNode } from 'react';
import { ChessBoard } from './ChessBoard';
import { Clock } from './Clock';
import { MoveList } from './MoveList';

type Props = {
  game: ClockState;
  serverNow: number | null;
  orientation: Color;
  names: Record<Color, string>;
  canMove: boolean;
  nonce: number;
  onMove: (uci: string) => void;
  children?: ReactNode;
};

export function GameView({ game, serverNow, orientation, names, canMove, nonce, onMove, children }: Props) {
  const top: Color = orientation === 'white' ? 'black' : 'white';
  const ended = game.status !== 'playing' && game.status !== 'waiting';

  return (
    <div className="play">
      <div className="board-col">
        {game.timed ? (
          <Clock
            label={names[top]}
            baseMs={top === 'white' ? game.whiteMs : game.blackMs}
            running={game.status === 'playing' && game.turn === top}
            startedAt={game.turnStartedAt}
            serverNow={serverNow}
            active={game.status === 'playing' && game.turn === top}
          />
        ) : (
          <p className="seat">{names[top]}</p>
        )}
        <div className="board-frame">
          <ChessBoard
            fen={game.fen}
            orientation={orientation}
            turnColor={game.turn}
            lastMove={game.lastMove}
            check={game.check}
            canMove={canMove}
            nonce={nonce}
            onMove={onMove}
          />
          {ended && (
            <div className="result">
              <span>{statusText(game)}</span>
            </div>
          )}
        </div>
        {game.timed ? (
          <Clock
            label={names[orientation]}
            baseMs={orientation === 'white' ? game.whiteMs : game.blackMs}
            running={game.status === 'playing' && game.turn === orientation}
            startedAt={game.turnStartedAt}
            serverNow={serverNow}
            active={game.status === 'playing' && game.turn === orientation}
          />
        ) : (
          <p className="seat">{names[orientation]}</p>
        )}
      </div>
      <aside className="side">
        <div>
          <p className="status" aria-live="polite">
            {statusText(game)}
          </p>
          <p className="muted">{timeControlLabel(game)}</p>
        </div>
        <MoveList sans={game.sans} />
        {children}
      </aside>
    </div>
  );
}
