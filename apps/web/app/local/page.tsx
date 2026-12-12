'use client';

import { createGame, expireClock, playMove, resign, TIME_CONTROLS, type Color, type GameState } from '@chess/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { GameView } from '@/components/GameView';
import { TimeControls } from '@/components/TimeControls';

function make(id: string, now = Date.now()): GameState {
  if (id === 'untimed') {
    return createGame({ initialMs: 0, incrementMs: 0, timed: false, started: true, now });
  }
  const preset = TIME_CONTROLS.find((control) => control.id === id) ?? TIME_CONTROLS[2];
  return createGame({
    initialMs: preset.initialMs,
    incrementMs: preset.incrementMs,
    timed: true,
    started: true,
    now,
  });
}

const names: Record<Color, string> = { white: 'Brancas', black: 'Pretas' };

export default function LocalPage() {
  const [game, setGame] = useState<GameState | null>(null);
  const [nonce, setNonce] = useState(0);
  const [choice, setChoice] = useState('5+0');
  const orientationRef = useRef<Color>('white');

  useEffect(() => {
    setGame(make('5+0'));
    const id = window.setInterval(() => {
      setGame((current) => (current ? expireClock(current, Date.now()) : current));
    }, 200);
    return () => window.clearInterval(id);
  }, []);

  const onMove = useCallback((uci: string) => {
    setNonce((n) => n + 1);
    setGame((current) => (current ? playMove(current, uci, Date.now()).game : current));
  }, []);

  if (game?.status === 'playing') orientationRef.current = game.turn;

  function begin(id: string) {
    setChoice(id);
    orientationRef.current = 'white';
    setNonce((n) => n + 1);
    setGame(make(id));
  }

  function giveUp() {
    setGame((current) => {
      if (!current || current.status !== 'playing') return current;
      return resign(current, current.turn);
    });
  }

  if (!game) return <p className="boot">Preparando o tabuleiro…</p>;

  return (
    <GameView
      game={game}
      serverNow={null}
      orientation={orientationRef.current}
      names={names}
      canMove={game.status === 'playing'}
      nonce={nonce}
      onMove={onMove}
    >
      <p className="muted">O tabuleiro gira para quem vai jogar.</p>
      <div className="stack">
        <button type="button" className="danger" onClick={giveUp} disabled={game.status !== 'playing'}>
          Desistir
        </button>
        <div>
          <p className="muted">Nova partida</p>
          <TimeControls value={choice} onChange={begin} allowUntimed />
        </div>
      </div>
    </GameView>
  );
}
